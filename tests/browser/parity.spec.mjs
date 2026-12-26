import { test, expect } from '@playwright/test';

test.use({ launchOptions: { args: [] } });
const proxy = '[data-claude-ra-action]';
const starts = page => page.evaluate(() => window.requests);
const settings = (page, value) => page.evaluate(settings => window.postMessage({
  source: 'claude-audio-controls-settings-bridge', type: 'CLAUDE_RA_SETTINGS_UPDATE', settings,
}, location.origin), value);

async function fixture(page, path, standalone = false) {
  await page.route('https://claude.ai/**', route => route.fulfill({ contentType: 'text/html', body:
    '<main></main><form style="position:fixed;bottom:12px;left:10%;width:80%;height:85px"><div data-testid="chat-input" contenteditable="true">Draft</div><button type="button" data-testid="chat-input-send">Send</button><button type="button" aria-label="Dictate">Mic</button><button type="button" data-testid="voice-mode-button">Voice</button></form>' }));
  await page.goto('https://claude.ai' + path);
  await mountPlayer(page, standalone);
}

async function mountPlayer(page, standalone, afterReload = false) {
  await page.evaluate(afterReload => {
    window.requests = [];
    window.WebSocket = class extends EventTarget { constructor() { super(); window.socket = this; } };
    window.addTurn = (id, kind = 'final') => {
      const row = document.createElement('article');
      if (location.pathname === '/chat/turn-keys') {
        row.dataset.testid = 'assistant-message';
        row.dataset.isStreaming = 'false';
        row.dataset.turnKey = 'assistant-' + id;
      } else row.dataset.messageId = id;
      if (kind === 'tool') row.dataset.testid = 'tool-result';
      if (kind === 'stream') row.dataset.isStreaming = 'true';
      const code = location.pathname.startsWith('/code/');
      const b = document.createElement('button');
      b.dataset.testid = code ? 'epitaxy-read-aloud' : 'action-bar-read-aloud';
      b.ariaLabel = 'Read aloud';
      b.textContent = id;
      b.onclick = () => {
        const playing = b.ariaLabel === 'Pause' || b.dataset.state === 'playing';
        if (code) b.ariaLabel = playing ? 'Resume' : 'Pause';
        else b.dataset.state = playing ? 'paused' : 'playing';
        if (playing) return;
        requests.push(id);
        if (window.cached) return;
        const ws = new WebSocket('wss://claude.ai/api/ws/text_to_speech/text_stream?output_format=pcm_16000');
        if (kind === 'late') { window.late = ws; return; }
        if (kind === 'error') return ws.dispatchEvent(new Event('close'));
        window.deliver(ws);
      };
      row.append(b);
      document.querySelector('main').append(row);
    };
    window.deliver = ws => {
      for(let i=0; i<24; i++) ws.dispatchEvent(new MessageEvent('message', {data: new ArrayBuffer(32000)}));
      ws.dispatchEvent(new MessageEvent('message', {data: '{"type":"SpeechComplete"}'}));
    };
    if (!afterReload) addTurn('first');
    addTurn('tool', 'tool'); addTurn('last');
  }, afterReload);
  if (!standalone) await page.addStyleTag({ path: 'dist/content/player.css' });
  await page.addScriptTag({ path: standalone ? 'userscript/claude-audio-controls.user.js' : 'dist/content/content.js' });
  await expect(page.locator('#claude-ra-floating-toggle')).toBeVisible();
}

for (const path of ['/chat/example','/code/session_example']) for (const standalone of [false,true]) {
  test((standalone ? 'userscript ' : 'extension ') + path + ' starts latest, pauses, replays, changes speed and navigates replies', async ({page}) => {
    await fixture(page,path,standalone);
    await settings(page,{defaultSpeed:2});
    await page.keyboard.press('k');
    const active = page.locator(proxy);
    await expect(active).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.claude-ra-speed-btn')).toHaveText(/^2/);
    await active.click();
    await expect(active).toHaveAttribute('aria-pressed','false');
    await page.locator('.claude-ra-play').click();
    await expect(active).toHaveAttribute('aria-pressed','true');
    await page.locator('.claude-ra-speed-btn').click();
    await page.locator('.claude-ra-rate-adjust input').fill('0.7');
    await expect(page.locator('.claude-ra-speed-btn')).toHaveText(/^0\.7/);
    await page.locator('.claude-ra-stop').click();
    await expect(active).toHaveAttribute('aria-pressed','false');
    await page.locator('.claude-ra-play').click();
    await expect(active).toHaveAttribute('aria-pressed','true');
    expect(await starts(page)).toEqual(['last']);
    await settings(page,{defaultSpeed:2,firstPlayReply:'in-view'});
    await page.locator('[data-step="-1"]').click();
    await expect(page.locator('article[data-message-id="first"] '+proxy)).toHaveCount(1);
    expect(await starts(page)).toEqual(['last','first']);
    await expect(page.locator('.claude-ra-speed-btn')).toHaveText(/^0\.7/);
    await page.locator('.claude-ra-stop').click({modifiers:['Shift']});
    await expect.poll(()=>starts(page)).toEqual(['last','first','first']);
    await expect(page.locator('.claude-ra-download')).toBeEnabled();
    await page.evaluate(()=>history.pushState(null,'','/code'));
    await expect(active).toHaveCount(0);
    await expect(page.locator('#claude-ra-floating-toggle')).toBeHidden();
    await expect(page.locator('article button').first()).toBeVisible();
  });
}

for (const standalone of [false, true]) {
  test((standalone ? 'userscript' : 'extension') + ' preserves Claude toolbar size, glyphs, hover and keyboard focus', async ({page}) => {
    await fixture(page, '/chat/action', standalone);
    await page.addStyleTag({content: `
      .shell-button { display:grid; place-items:center; width:24px; height:24px; padding:0; border:0; border-radius:6px; color:#ababab; background:transparent }
      .shell-button:hover { background:#383838 }
      .shell-button [data-cds="Icon"] { font-size:16px; line-height:16px }
    `});
    const native = page.getByTestId('action-bar-read-aloud').first();
    await native.evaluate(button => {
      button.className = 'shell-button';
      button.innerHTML = '<span data-cds="Icon" aria-hidden="true">speaker</span>';
      button.addEventListener('click', () => {
        button.firstChild.textContent = button.dataset.state === 'playing' ? 'pause' : 'play';
      });
    });
    await native.focus();
    await page.keyboard.press('Enter');
    const action = page.locator(proxy);
    await expect(action).toBeFocused();
    await expect(action).toHaveCSS('width', '24px');
    await expect(action).toHaveCSS('height', '24px');
    await expect(action).toHaveCSS('border-radius', '6px');
    const icon = action.locator('[data-cds=Icon]');
    await expect(icon).toHaveText('pause');
    await expect(icon).toHaveCSS('font-size', '16px');
    await action.hover();
    await expect(action).toHaveCSS('background-color', 'rgb(56, 56, 56)');
    await action.press('Enter');
    await expect(icon).toHaveText('play');
    await expect(native).toBeHidden();
    await action.click();
    await expect(icon).toHaveText('pause');
    expect(await starts(page)).toEqual(['first']);
  });
}

test('Code ignores history, tools, streaming and busy replies and only starts a final turn once',async({page})=>{
  await fixture(page,'/code/session_autoplay');
  await settings(page,{autoReadResponses:true,floatingUiHidden:true,floatingUiHideMode:'idle-only'});
  await expect(page.locator('#claude-ra-floating-toggle')).toBeHidden();
  await page.getByTestId('chat-input-send').click();
  await page.evaluate(()=>{addTurn('progress','tool');addTurn('final','stream');});
  await page.waitForTimeout(700);
  expect(await starts(page)).toEqual([]);
  await page.evaluate(()=>document.querySelector('article:last-child').dataset.isStreaming='false');
  await expect(page.locator(proxy)).toHaveAttribute('aria-pressed','true');
  await page.getByTestId('chat-input-send').click();
  await page.evaluate(()=>addTurn('busy'));
  await page.waitForTimeout(700);
  expect(await starts(page)).toEqual(['final']);
  await page.locator('.claude-ra-play').click();
  await expect(page.locator('.claude-ra-stop')).toBeVisible();
  await page.locator('.claude-ra-stop').click();
  await expect(page.locator('#claude-ra-floating-toggle')).toBeHidden();
});

test('cancelled and failed requests keep the prior download and reject late audio',async({page})=>{
  await fixture(page,'/chat/example');
  await page.keyboard.press('Space');
  await expect(page.locator('.claude-ra-download')).toBeEnabled();
  await page.evaluate(()=>{addTurn('B','late');addTurn('C','error');});
  await page.getByText('B',{exact:true}).click();
  await page.locator('.claude-ra-stop').click();
  await page.evaluate(()=>deliver(late));
  await page.getByText('C',{exact:true}).click();
  await expect(page.locator('.claude-ra-download')).toBeEnabled();
  await expect(page.locator('[data-message-id="last"] '+proxy)).toHaveCount(1);
  await page.locator('.claude-ra-play').click();
  await expect(page.locator(proxy)).toHaveAttribute('aria-pressed','true');
  expect(await starts(page)).toEqual(['last','B','C']);
});

test('userscript dictation only toggles the confirmed microphone and leaves the draft for review',async({page})=>{
  await fixture(page,'/chat/example',true);
  await page.evaluate(()=>{
    window.actions=[];
    document.querySelector('form').onclick=e=>{
      actions.push(e.target.textContent);
      if(e.target.ariaLabel==='Dictate') e.target.ariaLabel='Finish dictation';
      else if(e.target.ariaLabel==='Finish dictation') e.target.ariaLabel='Dictate';
    };
    window.dictate=()=>window.postMessage({source:'claude-audio-controls-settings-bridge',type:'CLAUDE_RA_COMMAND',command:'toggle-dictation'},location.origin);
    dictate(); dictate();
  });
  await expect(page.getByLabel('Finish dictation')).toBeVisible();
  await page.waitForTimeout(180);
  await page.evaluate(()=>dictate());
  await expect(page.getByLabel('Dictate')).toBeVisible();
  await page.evaluate(()=>{document.querySelector('[aria-label=Dictate]').remove();dictate();});
  expect(await page.evaluate(()=>actions)).toEqual(['Mic','Mic']);
  await expect(page.getByTestId('chat-input')).toHaveText('Draft');
});

for (const standalone of [false, true]) {
  test((standalone ? 'userscript' : 'extension') + ' Shift+Stop reloads once and waits for the exact Claude turn key', async ({page}) => {
    await fixture(page, '/chat/turn-keys', standalone);
    await page.getByTestId('action-bar-read-aloud').first().click();
    await expect(page.locator('.claude-ra-download')).toBeEnabled();
    // Claude may keep a cached action paused without opening a new socket.
    await page.evaluate(() => document.querySelector('[data-testid="action-bar-read-aloud"]').onclick = () => {});
    page.once('dialog', dialog => dialog.accept());
    await Promise.all([
      page.waitForNavigation({waitUntil:'load'}),
      page.locator('.claude-ra-stop').click({modifiers:['Shift']}),
    ]);
    await mountPlayer(page, standalone, true);
    expect(await starts(page)).toEqual([]);
    expect(await page.evaluate(() => sessionStorage.getItem('claude-ra-reload-once'))).toBeNull();
    await page.evaluate(() => addTurn('first'));
    await expect(page.locator(proxy)).toHaveAttribute('aria-pressed','true');
    await page.evaluate(() => addTurn('newer'));
    expect(await starts(page)).toEqual(['first']);
  });
}

test('Code Shift+Stop still targets a remounted reply and cancellation preserves the recording', async ({page}) => {
  await fixture(page, '/code/session_remount');
  await page.keyboard.press('k');
  await expect(page.locator('.claude-ra-download')).toBeEnabled();
  await page.evaluate(() => {
    document.querySelector('article:last-child').remove();
    addTurn('last');
  });
  const confirmation = page.waitForEvent('dialog');
  const click = page.locator('.claude-ra-stop').click({modifiers:['Shift']});
  await (await confirmation).dismiss();
  await click;
  await expect(page.locator('.claude-ra-download')).toBeEnabled();
  expect(await starts(page)).toEqual(['last']);
});

test('cached native replay pauses before requesting a reload and cancellation keeps the audio', async ({page}) => {
  await fixture(page,'/code/session_cached');
  await page.keyboard.press('k');
  await expect(page.locator('.claude-ra-download')).toBeEnabled();
  await page.evaluate(()=>window.cached=true);
  const confirmation = page.waitForEvent('dialog');
  await page.locator('.claude-ra-stop').click({modifiers:['Shift']});
  const dialog = await confirmation;
  expect(dialog.message()).toContain('uploads');
  await dialog.dismiss();
  await expect(page.getByTestId('epitaxy-read-aloud').last()).toHaveAttribute('aria-label','Resume');
  await expect(page.locator('.claude-ra-download')).toBeEnabled();
  await page.locator('.claude-ra-play').click();
  await expect(page.locator(proxy)).toHaveAttribute('aria-pressed','true');
});

test('new chat follows the first send and cancels a pending automatic start on disable', async ({page})=>{
  await fixture(page,'/new');
  await settings(page,{autoReadResponses:true});
  await page.getByTestId('chat-input-send').click();
  await page.evaluate(()=>{history.replaceState(null,'','/chat/created'); addTurn('new','late');});
  await expect.poll(()=>starts(page)).toEqual(['new']);
  await settings(page,{autoReadResponses:false});
  await expect(page.locator('article:last-child button')).toHaveAttribute('data-state','paused');
  await page.evaluate(()=>deliver(late));
  await page.waitForTimeout(600);
  await expect(page.locator(proxy)).toHaveCount(0);
});

test('compact controls, keyboard movement and device-local free placement',async({page})=>{
  await fixture(page,'/chat/compact',true);
  await settings(page,{compactControls:true});
  await page.keyboard.press('k');
  await expect(page.locator('.claude-ra-stop')).toBeVisible();
  await expect(page.locator('.claude-ra-speed-btn')).toBeHidden();
  await page.locator('.claude-ra-more').click();
  await expect(page.locator('.claude-ra-speed-btn')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>window.postMessage({source:'claude-audio-controls-settings-bridge',type:'CLAUDE_RA_LAYOUT_UPDATE',
    layout:{version:3,desktop:{preset:'free',seekFirst:true,position:{x:.5,y:.5}},narrow:{preset:'composer',seekFirst:true}}},location.origin));
  const grip = page.locator('#claude-ra-floating-toggle');
  await expect(grip).toHaveAttribute('data-preset','free');
  await grip.focus();
  const x = async () => (await grip.boundingBox()).x;
  const initial = await x();
  await grip.press('Shift+ArrowRight');
  await expect.poll(x).toBeCloseTo(initial+10,0);
  await grip.press('Escape');
  await expect.poll(x).toBeCloseTo(initial,0);
  await grip.press('ArrowRight');
  await grip.press('Enter');
  await expect.poll(x).toBeCloseTo(initial+1,0);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('claude-ra-layout-v1')).desktop.position.x)).toBeGreaterThan(.5);
});

test('a paused recording and an unfocused tab never consume a new reply', async ({page})=>{
  await fixture(page,'/code/session_paused');
  await settings(page,{autoReadResponses:true});
  await page.keyboard.press('k');
  await expect(page.locator(proxy)).toHaveAttribute('aria-pressed','true');
  await page.locator(proxy).click();
  await page.getByTestId('chat-input-send').click();
  await page.evaluate(()=>addTurn('whilePaused'));
  await page.waitForTimeout(700);
  await page.locator('.claude-ra-stop').click();
  await page.getByTestId('chat-input-send').click();
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    addTurn('hidden');
  });
  await page.waitForTimeout(700);
  await page.evaluate(()=>{delete document.hidden;window.dispatchEvent(new Event('focus'));});
  expect(await starts(page)).toEqual(['last']);
});

test('Play waits for the same completed answer when its toolbar arrives late', async ({page})=>{
  await fixture(page,'/code/session_wait');
  await page.evaluate(()=>{
    addTurn('delayed');
    const row = document.querySelector('article:last-child');
    row.dataset.testid='epitaxy-assistant-message';
    window.delayed=row.querySelector('button');
    delayed.remove();
    row.textContent='Completed reply';
  });
  await page.locator('#claude-ra-floating-toggle').click();
  await page.locator('.claude-ra-play').click();
  await expect(page.locator('.claude-ra-stop')).toBeEnabled();
  expect(await starts(page)).toEqual([]);
  await page.evaluate(()=>document.querySelector('article:last-child').append(delayed));
  await expect(page.locator(proxy)).toHaveAttribute('aria-pressed','true');
  expect(await starts(page)).toEqual(['delayed']);
});

test.describe('small touch screens',()=>{
  test.use({hasTouch:true, viewport:{width:320,height:730}});
  test('Code keeps transport and More usable at 320px',async({page})=>{
    await fixture(page,'/code/session_touch',true);
    await page.getByTestId('epitaxy-read-aloud').last().tap();
    await expect(page.locator(proxy)).toHaveCount(1);
    await page.locator('.claude-ra-more').tap();
    await expect(page.locator('.claude-ra-speed-btn')).toBeInViewport();
    await page.locator('.claude-ra-more').tap();
    await page.locator('.claude-ra-stop').tap();
    await expect(page.locator(proxy)).toHaveAttribute('aria-pressed','false');
  });
});
