import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
execFileSync('bun', ['build', 'tests/browser/fixture.ts', '--target=browser', '--outfile=build/audio-fixture.js']);
const bundle = readFileSync('build/audio-fixture.js', 'utf8');
test.beforeEach(async ({ page }) => {
  await page.route('https://claude.ai/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body><button data-testid="action-bar-read-aloud" data-state="paused">Read aloud</button></body></html>' }));
  await page.goto('https://claude.ai/chat/fictional-test');
  await page.addScriptTag({ content: bundle });
});

for (const format of ['pcm_16000', 'opus_48000_32']) test(`${format}: streaming, early pause, seek, speed, complete download and independent decode`, async ({ page }) => {
  const warnings = [];
  page.on('console', message => { if (message.type() === 'warning') warnings.push(message.text()); });
  await page.evaluate(async format => {
    window.player = new StreamPlayer('fixture', format);
    const pcm = new Int16Array(16000 * 12);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(i * Math.PI * 2 * 440 / 16000) * 4000;
    window.frames = [];
    if (format === 'pcm_16000') {
      // Odd frame boundaries deliberately split a 16-bit sample.
      const bytes = new Uint8Array(pcm.buffer); for (let i = 0; i < bytes.length; i += 6401) frames.push(bytes.slice(i, i + 6401).buffer);
    } else {
      const encoder = new AudioEncoder({ output: chunk => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); frames.push(bytes.buffer); }, error: e => { throw e; } });
      encoder.configure({ codec: 'opus', sampleRate: 16000, numberOfChannels: 1, bitrate: 32000 });
      const data = new AudioData({ format: 's16', sampleRate: 16000, numberOfChannels: 1, numberOfFrames: pcm.length, timestamp: 0, data: pcm });
      encoder.encode(data); data.close(); await encoder.flush(); encoder.close();
    }
    player.pause();
    const half = Math.floor(frames.length / 2);
    frames.slice(0, half).forEach(f => player.enqueue(f)); window.half = half;
  }, format);
  await expect.poll(() => page.evaluate(() => player.state.buffered.end)).toBeGreaterThan(.5);
  expect(await page.evaluate(() => player.state.duration)).toBeNull();
  expect(await page.evaluate(() => player.state.status)).toBe('paused');
  await page.evaluate(() => { player.changeRate(1.5); player.changeVolume(.4); player.seek(.4); void player.play(); });
  await expect.poll(() => page.evaluate(() => player.state.position)).toBeGreaterThan(.5);
  await page.evaluate(() => { player.pause(); player.play(); player.pause(); frames.slice(half).forEach(f => player.enqueue(f)); player.finish(); });
  await expect.poll(() => page.evaluate(() => player.state.capabilities.download)).toBe(true);
  const result = await page.evaluate(async () => {
    const state = player.state, blob = await player.download();
    const decoder = new AudioContext(); const decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
    const compatible = await player.download('wav'); const compatibleAudio = await decoder.decodeAudioData(await compatible.arrayBuffer());
    const result = { compatibleType: compatible.type, compatibleDuration: compatibleAudio.duration, state, type: blob.type, duration: decoded.duration, peak: Math.max(...decoded.getChannelData(0).subarray(0, 16000)) };
    await decoder.close(); player.dispose(); player.dispose(); return result;
  });
  expect(result.compatibleType).toBe('audio/wav'); expect(result.compatibleDuration).toBeCloseTo(result.duration, 1);
  expect(result.type).toBe(format === 'pcm_16000' ? 'audio/wav' : 'audio/webm');
  expect(result.duration).toBeGreaterThanOrEqual(11.99); expect(result.duration).toBeLessThan(12.08);
  expect(result.peak).toBeGreaterThan(.05); expect(result.state.rate).toBe(1.5); expect(result.state.volume).toBe(.4);
  expect(await page.evaluate(() => ({ status: player.state.status, src: player.media.getAttribute('src') }))).toEqual({ status: 'idle', src: null });
  expect(warnings).not.toContain('Output has already been finalized.');
});

test('malformed frames and memory limits stop ownership', async ({ page }) => {
  const errors = await page.evaluate(async () => {
    const a = new StreamPlayer('bad', 'opus_48000_32'); a.enqueue(new Uint8Array([0x9b, 0]).buffer);
    const b = new StreamPlayer('limit', 'pcm_16000', 100000); b.enqueue(new ArrayBuffer(20000));
    await new Promise(r => setTimeout(r, 300)); return [a.state, b.state];
  });
  expect(errors.every(state => state.status === 'error' && !state.capabilities.download)).toBe(true);
});

test('capture pauses native before owned playback and restores it on disconnect', async ({ page }) => {
  await page.evaluate(async () => {
    window.sockets = []; window.nativeFrames = 0; window.doubleAudio = false;
    window.WebSocket = class extends EventTarget { constructor() { super(); sockets.push(this); } };
    window.capture = new ClaudePlayback(media => { window.owned = media; }, message => { window.failure = message; }); capture.install();
    const button = document.querySelector('button');
    button.addEventListener('click', () => {
      if (button.dataset.state === 'playing') { button.dataset.state = 'paused'; return; }
      button.dataset.state = 'playing';
      window.socket = new WebSocket('wss://claude.ai/api/ws/text_to_speech/text_stream?output_format=pcm_16000');
      socket.addEventListener('message', () => { if (button.dataset.state === 'playing') nativeFrames++; if (owned && !owned.paused && button.dataset.state === 'playing') doubleAudio = true; });
    });
    await new Promise(r => setTimeout(r, 100));
  });
  await page.locator('button').click();
  await page.evaluate(() => { for (let i = 0; i < 10; i++) socket.dispatchEvent(new MessageEvent('message', { data: new ArrayBuffer(6400) })); });
  await expect(page.locator('[data-claude-ra-action]')).toHaveCount(1);
  expect(await page.evaluate(() => doubleAudio)).toBe(false);
  expect(await page.locator('[data-testid="action-bar-read-aloud"]').getAttribute('data-state')).toBe('paused');
  await page.evaluate(() => socket.dispatchEvent(new Event('close')));
  await expect(page.locator('[data-testid="action-bar-read-aloud"]')).toBeVisible();
  expect(await page.evaluate(() => owned)).toBeNull();
  expect(await page.evaluate(() => failure)).toContain('native Read aloud');
});

for (const truncated of [false, true]) test(`HTTP speech stream ${truncated ? 'cut off early restores native controls' : 'plays and leaves the native response intact'}`, async ({ page }) => {
  await page.evaluate(async truncated => {
    const frame = (head, data) => {
      const size = data.length < 126 ? [data.length] : [126, data.length >> 8, data.length & 255];
      return [head, ...size, ...data];
    };
    const bytes = new Uint8Array([
      ...Array.from({ length: 10 }, () => frame(0x82, new Uint8Array(6400))).flat(),
      ...(truncated ? [] : [...frame(0x81, new TextEncoder().encode('{"type":"SpeechComplete"}')), ...frame(0x88, [3, 232])]),
    ]);
    window.sent = bytes.length; window.nativeBytes = 0;
    window.fetch = async url => {
      if (!String(url).includes('text_to_speech')) return new Response('unrelated');
      // Chunk boundaries deliberately split frame headers and payloads.
      let at = 0, turn = 0;
      return new Response(new ReadableStream({ pull(controller) {
        if (at >= bytes.length) { controller.close(); return; }
        const size = [1, 2, 3, 297, 1764][turn++ % 5];
        controller.enqueue(bytes.slice(at, at + size)); at += size;
      } }));
    };
    window.capture = new ClaudePlayback(media => { window.owned = media; }, message => { window.failure = message; }); capture.install();
    const button = document.querySelector('button');
    button.addEventListener('click', async () => {
      if (button.dataset.state === 'playing') { button.dataset.state = 'paused'; return; }
      button.dataset.state = 'playing';
      const response = await fetch('/api/ws/text_to_speech/text_stream?output_format=pcm_16000', { method: 'POST' });
      const reader = response.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; nativeBytes += value.length; }
    });
    await new Promise(r => setTimeout(r, 100));
  }, truncated);
  expect(await page.evaluate(async () => (await fetch('/api/unrelated')).text())).toBe('unrelated');
  await page.locator('button').click();
  await expect.poll(() => page.evaluate(() => nativeBytes === sent)).toBe(true);
  if (truncated) {
    await expect.poll(() => page.evaluate(() => window.failure)).toContain('native Read aloud');
    await expect(page.locator('[data-claude-ra-action]')).toHaveCount(0);
    await expect(page.getByTestId('action-bar-read-aloud')).toBeVisible();
  } else {
    await expect.poll(() => page.evaluate(() => capture.state.capabilities.download)).toBe(true);
    await expect(page.locator('[data-claude-ra-action]')).toHaveCount(1);
    expect(await page.evaluate(() => capture.state.duration)).toBeCloseTo(2, 1);
    expect(await page.evaluate(() => window.failure)).toBeUndefined();
  }
});

test('replacement rejects old frames and navigation restores native controls', async ({page}) => {
  await page.evaluate(async () => {
    window.sockets = []; window.WebSocket = class extends EventTarget { constructor() { super(); sockets.push(this); } };
    window.capture = new ClaudePlayback(media => { window.owned = media; }, message => { window.failure = message; }); capture.install();
    const first = document.querySelector('button'); const second = first.cloneNode(true); document.body.append(second);
    for (const button of [first,second]) button.addEventListener('click', () => {
      if (button.dataset.state === 'playing') {button.dataset.state='paused'; return;}
      button.dataset.state='playing'; new WebSocket('wss://claude.ai/api/ws/text_to_speech/text_stream?output_format=pcm_16000');
    });
    await new Promise(r=>setTimeout(r,100));
  });
  await page.getByTestId('action-bar-read-aloud').nth(0).click();
  await page.evaluate(() => sockets[0].dispatchEvent(new MessageEvent('message',{data:new ArrayBuffer(32000)})));
  await expect(page.locator('[data-claude-ra-action]')).toHaveCount(1);
  await page.evaluate(()=>{window.oldMedia=owned;});
  await page.getByTestId('action-bar-read-aloud').nth(1).click();
  await page.evaluate(() => {
    sockets[0].dispatchEvent(new MessageEvent('message',{data:new ArrayBuffer(320000)}));
    sockets[0].dispatchEvent(new MessageEvent('message',{data:'{"type":"SpeechComplete"}'}));
    sockets[1].dispatchEvent(new MessageEvent('message',{data:new ArrayBuffer(64000)}));
    sockets[1].dispatchEvent(new MessageEvent('message',{data:'{"type":"SpeechComplete"}'}));
  });
  await expect.poll(()=>page.evaluate(()=>capture.state.capabilities.download)).toBe(true);
  expect(await page.evaluate(()=>capture.state.duration)).toBeCloseTo(2,1);
  expect(await page.evaluate(()=>oldMedia.paused)).toBe(true);
  await expect(page.getByTestId('action-bar-read-aloud').nth(0)).toBeVisible();
  await page.evaluate(()=>history.pushState(null,'','/chat/fictional-replacement'));
  await expect(page.locator('[data-claude-ra-action]')).toHaveCount(0);
  expect(await page.evaluate(()=>owned)).toBeNull();
  await expect(page.getByTestId('action-bar-read-aloud').nth(1)).toBeVisible();
});

test('unknown native format leaves the original action usable with a compatibility message', async ({page})=>{
  await page.evaluate(()=>{
    window.WebSocket=class extends EventTarget {};
    window.capture=new ClaudePlayback(media=>{window.owned=media;}, message=>{window.failure=message;}); capture.install();
    document.querySelector('button').addEventListener('click',()=>new WebSocket('wss://claude.ai/api/ws/text_to_speech/text_stream?output_format=unknown'));
  });
  await page.getByTestId('action-bar-read-aloud').click();
  await expect(page.getByTestId('action-bar-read-aloud')).toBeVisible();
  expect(await page.evaluate(()=>failure)).toContain('native Read aloud');
  expect(await page.locator('[data-claude-ra-action]').count()).toBe(0);
});


test('buffered start waits across delivery bursts and an early pause cancels autoplay', async ({page}) => {
  await page.evaluate(() => { window.player=new StreamPlayer('bursts','pcm_16000'); player.enqueue(new ArrayBuffer(32000)); void player.play(); });
  await expect.poll(()=>page.evaluate(()=>player.state.buffered.end)).toBeGreaterThan(.5);
  expect(await page.evaluate(()=>player.media.paused)).toBe(true);
  expect(await page.evaluate(()=>player.state.status)).toBe('buffering');
  await page.evaluate(()=>{player.pause(); player.enqueue(new ArrayBuffer(128000));});
  await expect.poll(()=>page.evaluate(()=>player.state.buffered.end)).toBeGreaterThan(4);
  expect(await page.evaluate(()=>player.media.paused)).toBe(true);
  await page.evaluate(()=>{void player.play();});
  await expect.poll(()=>page.evaluate(()=>player.state.position)).toBeGreaterThan(.2);
  await page.evaluate(()=>{player.pause();player.finish();player.dispose();});
});


test('underrun waits for a fresh buffer instead of restarting on every small delivery', async ({page}) => {
  await page.evaluate(()=>{window.player=new StreamPlayer('underrun','pcm_16000');player.enqueue(new ArrayBuffer(128000));void player.play();});
  await expect.poll(()=>page.evaluate(()=>player.state.position)).toBeGreaterThan(.1);
  await expect.poll(()=>page.evaluate(()=>player.state.status),{timeout:10000}).toBe('buffering');
  await page.evaluate(()=>player.enqueue(new ArrayBuffer(32000)));
  await expect.poll(()=>page.evaluate(()=>player.state.buffered.end)).toBeGreaterThan(4.5);
  expect(await page.evaluate(()=>player.media.paused)).toBe(true);
  await page.evaluate(()=>player.enqueue(new ArrayBuffer(96000)));
  await expect.poll(()=>page.evaluate(()=>player.state.status)).toBe('playing');
  await page.evaluate(()=>player.dispose());
});

for (const rate of [2,4]) for (const format of ['pcm_16000', 'opus_48000_32']) test(format + ': ' + rate + '× plays through a delayed final paragraph exactly once', async ({page}) => {
  // Exercise real-time cutoffs beyond 20–30 seconds during release checks.
  const listeningSeconds = process.env.CLAUDE_LONG_PLAYBACK === '1' ? 36 : 6;
  test.setTimeout((listeningSeconds + 25) * 1000);
  await page.evaluate(async ({format,rate,listeningSeconds}) => {
    window.player = new StreamPlayer('fixture', format);
    const seconds=rate*listeningSeconds;
    const pcm = new Int16Array(16000 * seconds);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(i * Math.PI * 2 * (i >= pcm.length - 16000 ? 880 : 440) / 16000) * 4000;
    window.packets = [];
    if (format === 'pcm_16000') {
      // Odd frame boundaries deliberately split a 16-bit sample.
      const bytes = new Uint8Array(pcm.buffer); for (let i = 0; i < bytes.length; i += 6401) packets.push(bytes.slice(i, i + 6401).buffer);
    } else {
      const encoder = new AudioEncoder({ output: chunk => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); packets.push(bytes.buffer); }, error: e => { throw e; } });
      encoder.configure({ codec: 'opus', sampleRate: 16000, numberOfChannels: 1, bitrate: 32000 });
      const data = new AudioData({ format: 's16', sampleRate: 16000, numberOfChannels: 1, numberOfFrames: pcm.length, timestamp: 0, data: pcm });
      encoder.encode(data); data.close(); await encoder.flush(); encoder.close();
    }

    window.endCount = 0;
    player.media.addEventListener('ended', () => endCount++);
    player.changeRate(rate);
    window.split = Math.floor(packets.length * .7);
    for (const packet of packets.slice(0, split)) player.enqueue(packet);
    void player.play();
  }, {format,rate,listeningSeconds});
  await expect.poll(() => page.evaluate(() => player.state.position)).toBeGreaterThan(.2);
  expect(await page.evaluate(()=>player.state.rate)).toBe(rate);
  await expect.poll(() => page.evaluate(() => player.state.status), {timeout:(listeningSeconds+5)*1000}).toBe('buffering');
  await page.evaluate(() => {
    for (const packet of packets.slice(split)) player.enqueue(packet);
    player.finish();
  });
  await expect.poll(() => page.evaluate(() => endCount), {timeout:(listeningSeconds/2+5)*1000}).toBe(1);
  expect(await page.evaluate(() => player.media.currentTime)).toBeCloseTo(rate*listeningSeconds,1);
  const lastHz = await page.evaluate(async () => {
    const decoder = new AudioContext();
    const audio = await decoder.decodeAudioData(await (await player.download()).arrayBuffer());
    const tail = audio.getChannelData(0).slice(-audio.sampleRate * .75, -audio.sampleRate * .25);
    await decoder.close();
    return tail.reduce((n,value,i)=>n+Number(value>0 && tail[i-1]<=0),0)*2;
  });
  expect(Math.abs(lastHz-880)).toBeLessThan(12);
  expect(await page.evaluate(() => player.state.capabilities.download)).toBe(true);
});

test('remounting the native button and receiving Blob frames do not cut off a long reply', async ({page}) => {
  await page.evaluate(async () => {
    window.WebSocket = class extends EventTarget { constructor() { super(); window.socket = this; } };
    window.capture = new ClaudePlayback(() => {}, () => { window.failed = true; });
    capture.install();
    const btn = document.querySelector('button');
    btn.onclick = () => {
      if (btn.dataset.state === 'playing') {btn.dataset.state='paused'; return;}
      btn.dataset.state='playing';
      new WebSocket('wss://claude.ai/api/ws/text_to_speech/text_stream?output_format=pcm_16000');
    };
    await new Promise(r => setTimeout(r, 100));
    btn.click();
    socket.dispatchEvent(new MessageEvent('message',{data:new ArrayBuffer(256000)}));
  });
  await expect(page.locator('[data-claude-ra-action]')).toBeVisible();
  await page.evaluate(() => {
    capture.setSpeed(2);
    document.querySelector('[data-testid="action-bar-read-aloud"]').remove();
  });
  await expect.poll(() => page.evaluate(() => capture.time)).toBeGreaterThan(1.5);
  await page.evaluate(() => {
    capture.toggle();
    socket.dispatchEvent(new MessageEvent('message',{data:new Blob([new ArrayBuffer(320000)])}));
    socket.dispatchEvent(new MessageEvent('message',{data:'{"type":"SpeechComplete"}'}));
    socket.dispatchEvent(new Event('close'));
  });
  await expect.poll(() => page.evaluate(() => capture.duration)).toBe(18);
  expect(await page.evaluate(() => capture.paused && !window.failed)).toBe(true);
});
