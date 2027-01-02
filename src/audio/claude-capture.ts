import { isClaudeChatRoute, READ_ACTION, nativeState } from '../shared/claude-route';
import { nativeFormat, isNativeSpeechSocket } from './formats';
import { relaySpeech, speechUrl } from './http-speech';
import { StreamPlayer, supported } from './stream-player';
import { emptyState, type PlaybackState } from './types';
import type { ListeningActivity } from '../content/listening-use';
const COMPATIBILITY = 'Audio controls could not take over this reply. Use Claude’s native Read aloud button to continue.';
type Intent = { button: HTMLButtonElement; path: string; time: number };

type Session = {
  id: number; player: StreamPlayer; intent: Intent; controller: AbortController;
  icons?: { playing: Element; paused: Element };
  proxy?: HTMLButtonElement; originalHidden: boolean; ready: boolean;
};

/** Captures only a native reply requested by a Read aloud action in this tab. */
export class ClaudePlayback {

  private active: Session | null = null;
  private pending: Session | null = null;
  private intent: Intent | null = null;
  private nativeClick = false;
  private serial = 0;
  private stopped = false;
  private timeout?: ReturnType<typeof setTimeout>;
  private get player() { return this.active?.player; }
  get readButton() { return this.active?.intent.button; }
  get switching() { return !!this.pending || !!this.intent; }
  get isStopped() { return this.stopped; }
  private capabilities = { pcm_16000: false, opus_48000_32: false };

  constructor(
    private changed: (media: HTMLAudioElement | null) => void,
    private failed: (message: string) => void,
    private retained: (ready: boolean) => void = () => {},
    private activity: (activity: ListeningActivity) => void = () => {},
    private actionLabel: (paused: boolean) => string = paused => paused ? 'Resume read aloud' : 'Pause read aloud',
    private selected: (button: HTMLButtonElement | null) => void = () => {},
  ) {}
  get media(): HTMLAudioElement | null { return this.player?.media || null; }
  get state(): PlaybackState { return this.player?.state || emptyState(); }
  get time(): number { return this.state.position; }
  get duration(): number { return this.state.duration || 0; }
  get playing(): boolean { return this.state.status === 'playing'; }
  get paused() { return !['playing','buffering'].includes(this.state.status); }
  get loading() { return this.switching || this.state.status === 'buffering'; }
  setSpeed(rate: number) { this.player?.changeRate(rate); }
  seek(seconds: number) {
    this.stopped = false;
    this.player?.seek(seconds);
    if (this.active) this.report(this.active, 'seek');
  }
  stop() {
    const waiting = this.switching;
    this.cancelRequest(true);
    if (waiting) this.selected(null);
    this.stopped = true;
    this.player?.pause();
    this.player?.seek(0);
    if (this.active) this.report(this.active, 'stop');
    this.changed(this.media);
  }
  toggle() {
    if (!this.player || this.switching) return;
    this.stopped = false;
    if (this.paused) void this.player.play().catch(() => this.failed(COMPATIBILITY));
    else this.player.pause();
  }
  requestFresh(button: HTMLButtonElement, cached: () => void) {
    if (this.switching || button !== this.readButton) return;
    // A remounted or disabled native action cannot start a new stream.
    if (!button.isConnected || button.disabled || button.getAttribute('aria-disabled') === 'true') {
      cached();
      return;
    }
    button.click();
    const request = this.intent;
    // A new socket consumes the intent. Otherwise Claude can resume cached
    // speech or leave the button unchanged. Both cases need reload recovery.
    if (request?.button !== button) return;
    const check = () => {
      if (this.intent !== request || location.pathname !== request.path) return;
      if (button.isConnected && nativeState(button) !== 'playing' && performance.now() - request.time < 1500) {
        setTimeout(check, 100);
        return;
      }
      this.cancelRequest(true);
      this.selected(null);
      this.changed(this.media);
      cached();
    };
    setTimeout(check, 400);
  }
  get format() { return this.player?.format; }
  blob(format: 'native' | 'wav' = 'native'): Promise<Blob> { return this.player ? this.player.download(format) : Promise.reject(new Error('No completed reply')); }

  install(): void {
    if (window.top !== window || location.origin !== 'https://claude.ai') return;
    for (const format of ['pcm_16000', 'opus_48000_32'] as const) void supported(format).then(ok => { this.capabilities[format] = ok; });
    window.addEventListener('click', event => {
      if (this.nativeClick || !isClaudeChatRoute() || !(event.target instanceof Element)) return;

      const button = event.target.closest<HTMLButtonElement>(READ_ACTION);
      if (!button) return;
      this.cancelRequest(true);
      this.player?.pause();
      this.intent = { button, path: location.pathname, time: performance.now() };
      this.selected(button);
      this.timeout = setTimeout(() => this.rejectRequest(), 15000);
    }, true);
    const Original = window.WebSocket;
    const self = this;
    window.WebSocket = new Proxy(Original, {
      construct(target, args, newTarget) {
        const socket: WebSocket = Reflect.construct(target, args, newTarget);
        self.claim(args[0], () => socket);
        return socket;
      },
    });
    window.fetch = new Proxy(window.fetch, {
      apply(target, receiver, args) {
        const response: Promise<Response> = Reflect.apply(target, receiver, args);
        const sink = self.claim(speechUrl(args[0]), () => new EventTarget());
        if (sink) void response.then(r => {
          if (!r.ok || !r.body) throw new Error('No speech stream');
          // Claude reads the original. The clone must be taken before it does.
          return relaySpeech(r.clone().body!, sink);
        }).catch(() => sink.dispatchEvent(new Event('error')));
        return response;
      },
    });
    window.addEventListener('pagehide', () => this.dispose());
    window.addEventListener('popstate', () => this.dispose());
  }

  /** Bind a speech connection to the Read aloud click that requested it. */
  private claim(url: string | URL, connect: () => EventTarget): EventTarget | null {
    const intent = this.intent;
    if (!isClaudeChatRoute() || !isNativeSpeechSocket(url) || !intent || intent.path !== location.pathname || !intent.button.isConnected || performance.now() - intent.time > 15000) return null;
    this.intent = null;
    const format = nativeFormat(url);
    if (!format || !this.capabilities[format]) { this.rejectRequest(); return null; }
    const connection = connect();
    this.capture(connection, format, intent);
    return connection;
  }

  private report(session: Session, event: ListeningActivity['event']) {
    const state = session.player.state;
    this.activity({session: session.id, event, position: state.position, duration: state.duration || 0,
      rate: state.rate, advancing: state.status === 'playing', now: performance.now()});
  }

  private pauseNative(button: HTMLButtonElement) {
    if (!button.isConnected || nativeState(button) !== 'playing') return;
    this.nativeClick = true;
    try { button.click(); } finally { this.nativeClick = false; }
  }
  private cancelRequest(pause = false) {
    clearTimeout(this.timeout);
    const intent = this.pending?.intent ?? this.intent;
    if (pause && intent?.path === location.pathname) this.pauseNative(intent.button);
    this.intent = null;
    if (this.pending) this.release(this.pending);
    this.pending = null;
  }
  private rejectRequest() {
    this.cancelRequest();
    this.selected(null);
    this.changed(this.media);
    this.failed(COMPATIBILITY);
  }
  private release(s: Session) {
    s.controller.abort();
    s.proxy?.remove();
    if (s.proxy) s.intent.button.hidden = s.originalHidden;
    s.player.dispose();
  }
  private capture(socket: EventTarget, format: 'pcm_16000' | 'opus_48000_32', intent: Intent) {
    const id = ++this.serial;
    const player = new StreamPlayer(String(id), format);
    const s: Session = {id, player, intent, controller: new AbortController(), originalHidden: intent.button.hidden, ready: false};
    this.pending = s;
    const {signal} = s.controller;
    const fail = () => {
      if (signal.aborted) return;
      if (this.pending === s) this.rejectRequest();
      else if (this.active === s) { this.dispose(); this.failed(COMPATIBILITY); }
    };
    let terminal = false, taking = false, lastData = performance.now();
    const unwatch = player.subscribe(state => {
      if (state.error) { fail(); return; }
      if (s !== this.active) return;
      this.syncProxy();
      this.changed(player.media);
      if (state.capabilities.download && !s.ready) { s.ready = true; this.retained(true); }
      this.report(s, state.status === 'ended' ? 'ended' : state.status === 'paused' ? 'pause' : 'progress');
    });
    // Serialize Blob reads with binary frames and the final protocol event.
    // A close queued behind the last frame must not truncate the recording.
    let queue = Promise.resolve();
    socket.addEventListener('message', raw => {
      const event = raw as MessageEvent;
      lastData = performance.now();
      queue = queue.then(async () => {
        if (signal.aborted) return;
        const data = event.data instanceof Blob ? await event.data.arrayBuffer() : event.data;
        if (signal.aborted) return;
        if (data instanceof ArrayBuffer) {
          if (terminal) { fail(); return; }
          player.enqueue(data);
          if (!taking && !signal.aborted) {
            taking = true;
            void this.takeover(s).catch(fail);
          }
        } else if (typeof data === 'string') {
          const message = JSON.parse(data);
          if (message.type === 'SpeechComplete') { terminal = true; player.finish(); }
          else if (message.type === 'SpeechError' || message.type === 'error') fail();
        } else fail();
      }).catch(fail);
    }, {signal});
    const closed = () => { void queue.then(() => { if (!terminal) fail(); }); };
    socket.addEventListener('error', closed, {signal});
    socket.addEventListener('close', closed, {signal});
    const watchdog = setInterval(() => {
      if (location.pathname !== intent.path || !isClaudeChatRoute()) { this.dispose(); return; }
      if (!terminal && performance.now() - lastData > 60000) fail();
    }, 500);
    signal.addEventListener('abort', () => { clearInterval(watchdog); unwatch(); }, {once:true});
  }

  private async takeover(s: Session) {
    const native = s.intent.button;
    const waitFor = async (state: 'playing' | 'paused') => {
      for (let i = 0; i < 75 && this.pending === s; i++) {
        if (!native.isConnected || s.intent.path !== location.pathname) break;
        if (nativeState(native) === state) return;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error('Unconfirmed native state');
    };
    // Let the initiating keyboard click finish before triggering Claude's
    // pause action. Browsers suppress a reentrant click on the same button.
    await new Promise(resolve => setTimeout(resolve, 0));
    await waitFor('playing');
    if (this.pending !== s) return;
    // Snapshot Claude's own glyphs before and after pausing its player.
    // Keep the native button shell, spacing, theme and interaction styles.
    const iconSelector = '[data-cds="Icon"], svg';
    const pauseIcon = native.querySelector(iconSelector)?.cloneNode(true) as Element | undefined;
    this.pauseNative(native);
    await waitFor('paused');
    const playIcon = native.querySelector(iconSelector);
    if (pauseIcon && playIcon && !pauseIcon.isEqualNode(playIcon)) {
      s.icons = { playing: pauseIcon, paused: playIcon.cloneNode(true) as Element };
    }
    // Retain the previous recording until a replacement produces playable data.
    while (this.active && this.pending === s && !s.player.state.capabilities.seek) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    if (this.pending !== s) return;
    // Only replace the previous recording once the new stream is confirmed.
    clearTimeout(this.timeout);
    this.pending = null;
    if (this.active) {
      if (this.readButton === native) s.originalHidden = this.active.originalHidden;
      this.release(this.active);
    }
    this.active = s;
    this.stopped = false;
    const proxy = s.proxy = native.cloneNode(true) as HTMLButtonElement;
    proxy.hidden = false;
    proxy.removeAttribute('aria-pressed');
    proxy.removeAttribute('data-testid'); proxy.removeAttribute('id');
    proxy.dataset.claudeRaAction = '';
    proxy.addEventListener('click', event => { event.preventDefault(); this.toggle(); });
    const focused = document.activeElement === native;
    native.hidden = true; native.after(proxy);
    this.syncProxy();
    if (focused) proxy.focus({ preventScroll: true });
    this.retained(false);
    this.changed(s.player.media);
    this.report(s, 'start');
    void s.player.play().catch(() => { if (this.active === s) this.failed(COMPATIBILITY); });
  }

  private syncProxy() {
    const proxy = this.active?.proxy;
    if (!proxy) return;
    const status = this.paused ? 'paused' : 'playing';
    if (proxy.dataset.state === status && proxy.hasAttribute('aria-pressed')) return;
    proxy.dataset.state = status;
    proxy.setAttribute('aria-label', this.actionLabel(this.paused));
    proxy.setAttribute('aria-pressed', String(!this.paused));
    proxy.title = proxy.getAttribute('aria-label')!;
    const icon = this.active?.icons?.[status];
    if (icon) {
      const slot = proxy.querySelector('[data-cds="Icon"], svg');
      if (slot) { slot.replaceWith(icon); return; }
    }
    // Some clients expose no separate state glyphs. Inherit the toolbar
    // color rather than relying on SVG's default black fill.
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', this.paused ? 'M4 3.4a.8.8 0 0 1 1.2-.7l8 4.6a.8.8 0 0 1 0 1.4l-8 4.6a.8.8 0 0 1-1.2-.7Z' : 'M4 3h3v10H4zm5 0h3v10H9z');
    svg.append(path);
    proxy.replaceChildren(svg);
  }

  dispose() {
    this.cancelRequest(true);
    if (this.active) {
      this.report(this.active, 'dispose');
      this.release(this.active);
    }
    this.active = null;
    this.stopped = false;
    this.retained(false); this.changed(null);
  }
}
