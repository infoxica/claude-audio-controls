import { isClaudeChatRoute } from '../shared/claude-route';
import release from '../../config/release.json';
import type { StateMessage } from '../shared/messages';
import { normalizedSettings } from '../shared/validate-settings';
import { readClaudeTheme } from "../shared/claude-theme";
import { ClaudePlayback } from "../audio/claude-capture";
import { rangeFill } from '../shared/range-fill';
import { ResponseLifecycle, canRead, firstPlayTarget, observeResponses, responseForReadButton, responseKey, type ResponseObservation } from './response-lifecycle';
import { toggleDictation } from './dictation';
import { nextCopy } from '../shared/i18n/next';
import { literalColor } from '../shared/accent';
import { openStandaloneSettings } from './standalone-settings';
import { PlayerLayout, responseContainers } from './player-layout';
import { ReadyToast } from './ready-toast';
import { SupportPrompts } from './support-prompts';
import { featureCopy, commandLabels } from '../shared/i18n/features';
import { polishCopy } from '../shared/i18n/polish';
import { languageDirection, resolveLanguage } from '../shared/i18n/core';
import { COMMANDS, isPlayerCommand, matchesShortcut, PlayerCommand } from '../shared/shortcuts';
import { getReleaseCopy } from "../shared/i18n/release-copy";
import { floatingVisibility, isPlayerPage } from "../shared/visibility";
import { playbackAction, platformKeys } from "../shared/shortcuts";
import { getLucideSvg, setIcon } from "./icons";
import { adjacentPreset, speedFormatter, validSpeed } from '../shared/speed';
import { createSpeedControl } from '../shared/speed-control';
import { STORAGE_KEYS, DEFAULT_SETTINGS } from "../shared/constants";
import { ExtensionSettings } from "../shared/types";
import { getTranslations } from "../shared/i18n/core";
import { openStandaloneTour } from '../tour/tour';
import { tourCopy } from '../shared/i18n/tour';

declare const __USERSCRIPT__: boolean;
const standalone = typeof __USERSCRIPT__ !== 'undefined' && __USERSCRIPT__;
(function () {
  "use strict";
  if (window.top !== window || (window as any).__CLAUDE_RA_INSTALLED__) return;
  (window as any).__CLAUDE_RA_INSTALLED__ = true;

  const PAGE: any = typeof window !== "undefined" ? window : globalThis;

  const CONFIG = {
    tapSeekSeconds: 10,
    defaultSpeed: 1,
    defaultVolume: 1,
    speedStorage: STORAGE_KEYS.SPEED,
    volumeStorage: STORAGE_KEYS.VOLUME,
    settingsStorage: STORAGE_KEYS.SETTINGS,
    debug: false,
  };

  const CLAUDE_THEME_KEYS = ["blue", "green", "purple", "orange", "pink", "yellow", "black"];

  let activeMedia: HTMLMediaElement | null = null;
  let settingsCache: ExtensionSettings | null = null;
  let commandBindings: Record<string, string> = {};
  window.addEventListener('message', event => {
    if(event.source === window && event.data?.source === 'claude-audio-controls-settings-bridge' && event.data.type === 'CLAUDE_RA_DICTATION_ERROR') showStatus(nextCopy(settingsCache?.language).dictationUnavailable,true);
  });
  let playerLayout: PlayerLayout | null = null;
  const readyToast = new ReadyToast();
  if (standalone) { try { settingsCache = normalizedSettings(JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || '{}')); } catch { settingsCache = { ...DEFAULT_SETTINGS }; } }
  let sessionSpeed: number | null = null;
  let sessionVolume: number | null = null;
  const mediaListenersInstalled = new WeakSet<HTMLMediaElement>();
  let userForcedExpand = false;
  let userForcedCollapsed = false;

  let leftRail: HTMLElement | null = null;
  let rightRail: HTMLElement | null = null;
  let floatingToggle: HTMLButtonElement | null = null;
  let seekSlider: HTMLInputElement | null = null;
  let currentLabel: HTMLElement | null = null;
  let durationLabel: HTMLElement | null = null;
  let playButton: HTMLButtonElement | null = null;
  let speedButton: HTMLElement | null = null;
  let speedControl: ReturnType<typeof createSpeedControl> | undefined;
  let formatSpeed = speedFormatter(resolveLanguage(settingsCache?.language));
  let volumeWrap: HTMLElement | null = null;
  let volumeSlider: HTMLInputElement | null = null;
  let volumeLabel: HTMLElement | null = null;
  let downloadButton: HTMLElement | null = null;

  let sliderDragging = false;
  const responseLifecycle = new ResponseLifecycle(() => {
    if (getSavedSettings().floatingUiHidden !== true) { userForcedCollapsed = false; userForcedExpand = true; scheduleLayoutSync(); }
  }, () => { userForcedExpand = false; userForcedCollapsed = true; scheduleLayoutSync(); });
  let waitingForAction: { id: string; path: string; expires: number } | null = null;
  function interruptAutomaticStart() {
    waitingForAction = null;
    if (responseLifecycle.startingAutomatically && playback.switching) playback.stop();
    responseLifecycle.interrupted();
  }
  window.addEventListener('blur', interruptAutomaticStart);
  document.addEventListener('visibilitychange', () => { if (document.hidden) interruptAutomaticStart(); });
  let responseRows: ResponseObservation[] = [];
  let pendingRefresh = 0;
  function idlePlayTarget(rows: ResponseObservation[]) {
    if (!rows.length || document.hidden || !pageAllowsPlayer() || responseLifecycle.startDeadline > performance.now()) return null;
    if (getSavedSettings().firstPlayReply !== 'in-view') {
      const latest = rows.at(-1)!;
      // Claude can mount the completed answer before its toolbar.
      if (!latest.streaming && !latest.read && latest.element.getClientRects().length) return latest;
      return firstPlayTarget(rows, null);
    }
    return firstPlayTarget(rows, replyViewport(rows));
  }
  function replyViewport(rows: ResponseObservation[]) {
    const view = window.visualViewport;
    const top = view?.offsetTop ?? 0, bottom = top + (view?.height ?? innerHeight);
    const composer = getComposer()?.getBoundingClientRect();
    const bounds = {top, bottom: composer && composer.bottom > top ? Math.min(bottom, composer.top) : bottom};
    // Claude can scroll the transcript inside a pane beneath its own header.
    for (let pane = rows[0].element.parentElement; pane && pane !== document.body; pane = pane.parentElement) {
      if (pane.scrollHeight <= pane.clientHeight || !/^(auto|scroll)$/.test(getComputedStyle(pane).overflowY)) continue;
      if (!pane.contains(rows[rows.length - 1].element)) continue;
      const rect = pane.getBoundingClientRect();
      bounds.top = Math.max(bounds.top, rect.top + pane.clientTop);
      bounds.bottom = Math.min(bounds.bottom, rect.top + pane.clientTop + pane.clientHeight);
    }
    return bounds;
  }
  function refreshIdlePlay() {
    if (!playButton || activeMedia) return responseLifecycle.messageId;
    const target = idlePlayTarget(responseRows);
    const disabled = !target || !!waitingForAction;
    const stop = rightRail?.querySelector<HTMLButtonElement>('.claude-ra-stop');
    const pending = playback.switching || !!waitingForAction;
    if (stop && stop.disabled === pending) stop.disabled = !pending;
    if (playButton.disabled !== disabled) playButton.disabled = disabled;
    const label = getI18n().content.tooltips.readAloud;
    if (playButton.title !== label) playButton.title = label;
    if (playButton.getAttribute('aria-label') !== label) playButton.setAttribute('aria-label', label);
    clearTimeout(pendingRefresh);
    const delay = (waitingForAction?.expires ?? responseLifecycle.startDeadline) - performance.now();
    playButton.setAttribute('aria-busy', String(delay > 0));
    if (delay > 0) pendingRefresh = window.setTimeout(syncResponses, delay + 1);
    return responseKey(target?.element ?? null);
  }
  let replyButtons: HTMLButtonElement[] = [];
  function anchorId(rows: ResponseObservation[]) {
    return activeMedia ? responseLifecycle.messageId : responseKey(idlePlayTarget(rows)?.element ?? null);
  }
  function neighbor(rows: ResponseObservation[], step: number, id = anchorId(rows)) {
    if (playback.switching || responseLifecycle.startDeadline > performance.now() || !pageAllowsPlayer()) return null;
    if (!id) return null;
    const index = rows.findIndex(row => responseKey(row.element) === id);
    if (index < 0) return null;
    for (let i = index + step; i >= 0 && i < rows.length; i += step) {
      if (canRead(rows[i])) return rows[i];
    }
    return null;
  }
  function refreshNavigation(id?: string | null) {
    const enabled = getSavedSettings().firstPlayReply === 'in-view';
    rightRail?.classList.toggle('claude-ra-with-replies', enabled);
    if (!enabled) return;
    const anchor = id === undefined ? anchorId(responseRows) : id;
    for (const button of replyButtons) {
      const disabled = String(!neighbor(responseRows, Number(button.dataset.step), anchor));
      if (button.getAttribute('aria-disabled') !== disabled) button.setAttribute('aria-disabled', disabled);
    }
  }
  function switchReply(step: number) {
    if (getSavedSettings().firstPlayReply !== 'in-view') return;
    const rows = observeResponses();
    const row = neighbor(rows, step);
    if (!row?.read) return;

    const rect = row.element.getBoundingClientRect();
    const {top, bottom} = replyViewport(rows);
    if (rect.bottom <= top || rect.top >= bottom) row.element.scrollIntoView({block:'start', behavior:'instant'});
    row.read.click();
  }
  let scrollFrame = 0;
  function viewportChanged() {
    if (activeMedia || scrollFrame || getSavedSettings().firstPlayReply !== 'in-view') return;
    scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; refreshNavigation(refreshIdlePlay()); });
  }
  window.addEventListener('scroll', viewportChanged, {capture: true, passive: true});
  window.addEventListener('resize', viewportChanged);
  window.visualViewport?.addEventListener('scroll', viewportChanged);
  window.visualViewport?.addEventListener('resize', viewportChanged);
  function syncResponses() {
    const rows = observeResponses();
    responseRows = rows;
    const foreground = !document.hidden && document.hasFocus() && pageAllowsPlayer();
    if (waitingForAction) {
      const wait = waitingForAction;
      const matching = rows.find(row => row.id === wait.id);
      if (!foreground || activeMedia || playback.switching || wait.path !== location.pathname || performance.now() >= wait.expires) {
        waitingForAction = null;
        if (foreground && !activeMedia && wait.path === location.pathname) showStatus(recoveryCopy().playError, true);
      } else if (matching && canRead(matching)) {
        waitingForAction = null;
        matching.read!.click();
      }
    }
    const automatic = getSavedSettings().autoReadResponses === true;
    if ((!automatic || !foreground) && responseLifecycle.startingAutomatically) interruptAutomaticStart();
    responseLifecycle.scan(location.pathname, automatic, foreground,
      !!waitingForAction || playback.switching || !!activeMedia && !activeMedia.ended && !playback.isStopped, rows);
    refreshNavigation(refreshIdlePlay());
    if (foreground && !activeMedia && !playback.switching && retry) void resumeReload(rows);
  }
  window.addEventListener('submit', event => { if (event.target instanceof Element && event.target.querySelector('[contenteditable], textarea')) responseLifecycle.submitted(); }, true);
  window.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    const editor = event.target instanceof Element && event.target.closest<HTMLElement>('[contenteditable="true"], textarea');
    if (editor && (editor.closest('form') || editor.matches('[data-testid=chat-input]')) &&
        (editor instanceof HTMLTextAreaElement ? editor.value : editor.textContent)?.trim()) responseLifecycle.submitted();
  }, true);
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (event.isTrusted && link?.origin === location.origin && link.pathname !== location.pathname) responseLifecycle.interrupted();
    if (event.target.closest('[data-testid="chat-input-send"], [data-testid="send-button"], [aria-label="Send message" i], form button[type="submit"], form button[aria-label="Send message" i]')) responseLifecycle.submitted();
    if (event.target.closest('[data-testid="stop-generation"], [data-testid="stop-button"], [aria-label="Stop response" i]')) responseLifecycle.interrupted();
  }, true);
  // Cached DOM state to completely eliminate flickering and redundant reflows
  const cache = {
    currentTimeStr: "",
    durationStr: "",
    isPaused: true,
    speed: NaN,
    volume: 1,
    isMuted: false,
    controlsEnabled: false,
    leftWidth: "",
    leftX: "",
    leftY: "",
    rightX: "",
    rightY: "",
    isCollapsed: true,
    floatingHidden: false,
    lastBroadcast: 0,
    lastThemeCheck: "",
  };

  function log(...args: any[]) {
    if (CONFIG.debug) {
      console.log(
        "%c[Claude Audio Controls]",
        "color:#3968c8;font-weight:700",
        ...args,
      );
    }
  }

  function warn(...args: any[]) {
    console.warn("[Claude Audio Controls]", ...args);
  }

  let statusTimer = 0;
  function showStatus(message: string, error = false): void {
    if (!pageAllowsPlayer()) return;
    let status = document.getElementById('claude-ra-status');
    if (!status) { status = document.createElement('div'); status.id = 'claude-ra-status'; status.setAttribute('role', 'status'); document.body.append(status); }
    status.dir = languageDirection(settingsCache?.language);
    status.lang = resolveLanguage(settingsCache?.language);
    status.textContent = message;
    status.hidden = false;
    status.dataset.error = String(error);
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => { if (status) status.hidden = true; }, error ? 12000 : 4000);
  }
  function recoveryCopy() { return getReleaseCopy(settingsCache?.language); }

  function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }

  function formatTime(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";

    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;

    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }

    return `${minutes}:${String(secs).padStart(2, "0")}`;
  }

  function getSavedSpeed(): number {
    if (sessionSpeed !== null) return sessionSpeed;

    const configured = settingsCache?.defaultSpeed;
    if (!standalone && validSpeed(configured)) return configured;
    try {
      const saved = Number(localStorage.getItem(CONFIG.speedStorage));
      if (validSpeed(saved)) return saved;
    } catch { /* Storage may be unavailable. */ }
    return validSpeed(configured) ? configured : CONFIG.defaultSpeed;
  }

  function getSavedVolume(): number {
    if (sessionVolume !== null) return sessionVolume;

    if (standalone) {
      try {
        const saved = parseFloat(localStorage.getItem(CONFIG.volumeStorage) || "");
        if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved;
      } catch (_) {}
    }

    const configuredVolume = Number(settingsCache?.defaultVolume);
    if (Number.isFinite(configuredVolume) && configuredVolume >= 0 && configuredVolume <= 1) {
      return configuredVolume;
    }

    const n = parseFloat(localStorage.getItem(CONFIG.volumeStorage) || "");
    return Number.isFinite(n) && n >= 0 && n <= 1 ? n : CONFIG.defaultVolume;
  }

  function getSavedSettings(): Partial<ExtensionSettings> {
    if (settingsCache) return settingsCache;

    try {
      const raw = localStorage.getItem(CONFIG.settingsStorage);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function getI18n() {
    return getTranslations(settingsCache?.language);
  }

  function applyI18nLabels(): void {
    const t = getI18n();
    const settings = getSavedSettings();
    const step = settings.tapSeekSeconds || CONFIG.tapSeekSeconds;

    seekSlider?.setAttribute('aria-label', polishCopy(settingsCache?.language).seekPosition);

    for (const el of [leftRail, rightRail, floatingToggle]) if (el) { el.dir = languageDirection(settingsCache?.language); el.lang = resolveLanguage(settingsCache?.language); }
    if (floatingToggle) {
      floatingToggle.title = t.common.extensionName;
      floatingToggle.setAttribute("aria-label", t.content.tooltips.expand);
    }

    if (rightRail) {
      const backBtn = rightRail.querySelector<HTMLElement>(".claude-ra-back");
      if (backBtn) backBtn.title = t.content.tooltips.back.replace("{s}", String(step));

      const replyCopy = nextCopy(settingsCache?.language);
      for (const button of replyButtons) {
        const label = button.dataset.step === '1' ? replyCopy.nextReply : replyCopy.previousReply;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.querySelector('span')!.textContent = label;
      }
      const stopBtn = rightRail.querySelector<HTMLElement>(".claude-ra-stop");
      if (stopBtn) {
        const labels = nextCopy(settingsCache?.language);
        stopBtn.title = labels.stop + '\nShift + click · ' + labels.regenerate;
        stopBtn.setAttribute('aria-label', labels.stop);
        stopBtn.setAttribute('aria-description', 'Shift + click · ' + labels.regenerate);
      }
      const playBtn = rightRail.querySelector<HTMLElement>(".claude-ra-play");
      if (playBtn) { playBtn.title = platformKeys(t.content.tooltips.playPause); playBtn.dataset.defaultTitle = playBtn.title; }

      const forwardBtn = rightRail.querySelector<HTMLElement>(".claude-ra-forward");
      if (forwardBtn) forwardBtn.title = t.content.tooltips.forward.replace("{s}", String(step));

      formatSpeed = speedFormatter(resolveLanguage(settingsCache?.language));
      speedControl?.localize(settingsCache?.language);
      cache.speed = NaN;
      updateSpeedDisplay();

      const volBtn = rightRail.querySelector<HTMLElement>(".claude-ra-volume-btn");
      if (volBtn) {
        volBtn.title = `${t.content.tooltips.volume} · ${Math.round((activeMedia?.muted ? 0 : activeMedia?.volume ?? getSavedVolume()) * 100)}%`;
        volBtn.setAttribute('aria-label', volBtn.title);
      }

      const volSlider = rightRail.querySelector<HTMLInputElement>(".claude-ra-volume-slider");
      if (volSlider) volSlider.setAttribute("aria-label", t.content.tooltips.volumeSlider);

      const dlBtn = rightRail.querySelector<HTMLElement>(".claude-ra-download");
      if (dlBtn) dlBtn.title = t.content.tooltips.download;

      const helpBtn = rightRail.querySelector<HTMLElement>(".claude-ra-help-wrap .claude-ra-icon-btn");
      if (helpBtn) helpBtn.title = t.content.tooltips.shortcuts;

      const helpPopover = rightRail.querySelector<HTMLElement>(".claude-ra-popover.claude-ra-help");
      if (helpPopover) {
        helpPopover.innerHTML = `
          <div class="claude-ra-help-title">${t.content.shortcutsPopover.title}</div>
          <div class="claude-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.playPause}</span>
            <span class="claude-ra-shortcut-key">Space / K</span>
          </div>
          <div class="claude-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.back.replace("{s}", String(step))}</span>
            <span class="claude-ra-shortcut-key">${platformKeys("Alt")} + ←</span>
          </div>
          <div class="claude-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.forward.replace("{s}", String(step))}</span>
            <span class="claude-ra-shortcut-key">${platformKeys("Alt")} + →</span>
          </div>
          <div class="claude-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.slower}</span>
            <span class="claude-ra-shortcut-key">${platformKeys("Shift")} + ,</span>
          </div>
          <div class="claude-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.faster}</span>
            <span class="claude-ra-shortcut-key">${platformKeys("Shift")} + .</span>
          </div>
          <div class="claude-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.volumeScroll}</span>
            <span class="claude-ra-shortcut-key">${t.content.shortcutsPopover.volumeScrollKey}</span>
          </div>
          <div class="claude-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.smoothScrub}</span>
            <span class="claude-ra-shortcut-key">${t.content.shortcutsPopover.smoothScrubKey.replace(/{s}/g, String(step))}</span>
          </div>
        `;
        const labels = commandLabels(settingsCache?.language, step);
        for (const command of COMMANDS) {
          if (!commandBindings[command]) continue;
          const commandRow = document.createElement('div'); commandRow.className = 'claude-ra-shortcut-row';
          const label = document.createElement('span'); label.textContent = labels[command].replace('{s}', String(step));
          const key = document.createElement('span'); key.className = 'claude-ra-shortcut-key'; key.textContent = commandBindings[command] ? platformKeys(commandBindings[command]) : recoveryCopy().unassigned;
          commandRow.append(label, key); helpPopover.append(commandRow);
        }
        if (/Android/i.test(navigator.userAgent)) {
          const scope = document.createElement('p'); scope.textContent = featureCopy(settingsCache?.language).desktopShortcuts; helpPopover.append(scope);
        }
        const links = document.createElement('div'); links.className = 'claude-ra-help-links'; helpPopover.append(links);
        const tourButton = document.createElement('button'); tourButton.type = 'button'; tourButton.textContent = tourCopy(settingsCache?.language).title;
        tourButton.onclick = () => {
          if (standalone) openStandaloneTour(settingsCache || DEFAULT_SETTINGS);
          else window.postMessage({ source: 'claude-audio-controls-settings-bridge', type: 'CLAUDE_RA_OPEN_TOUR' }, location.origin);
        };
        links.append(tourButton);
        const settingsButton = document.createElement('button'); settingsButton.type = 'button'; settingsButton.textContent = t.popup.header.openOptions; settingsButton.onclick = () => dispatchAction('open-settings'); links.append(settingsButton);
        const guide = document.createElement('a'); guide.href = release.siteUrl + (resolveLanguage(settingsCache?.language) === 'en' ? '' : resolveLanguage(settingsCache?.language) + '/') + 'guide/'; guide.target = '_blank'; guide.rel = 'noreferrer'; guide.textContent = t.popup.about.documentation; links.append(guide);
      }

      const collapseBtn = rightRail.querySelector<HTMLElement>(".claude-ra-collapse-btn");
      if (collapseBtn) collapseBtn.title = t.content.tooltips.collapse;
    }

  }

  function installSettingsBridge(): void {
    window.addEventListener('message', event => {
      if (event.source === window && event.data?.source === 'claude-audio-controls-settings-bridge' && event.data?.type === 'CLAUDE_RA_COMMAND' && isPlayerCommand(event.data.command) && getSavedSettings().enableShortcuts !== false) dispatchAction(event.data.command);
    });
    window.addEventListener("message", (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.data?.source !== "claude-audio-controls-settings-bridge" ||
        event.data?.type !== "CLAUDE_RA_SETTINGS_UPDATE"
      ) {
        return;
      }

      const updated = normalizedSettings(event.data.settings);
      if (settingsCache && updated.defaultSpeed !== settingsCache.defaultSpeed) sessionSpeed = null;
      if (settingsCache && updated.defaultVolume !== settingsCache.defaultVolume) sessionVolume = null;
      settingsCache = updated;
      syncResponses();
      commandBindings = Object.fromEntries(COMMANDS.map(c => [c, typeof event.data.commands?.[c] === 'string' ? event.data.commands[c].slice(0, 80) : '']));
      if (!settingsCache.notifyDownloadReady) readyToast.clear();

      if (activeMedia) {
        try {
          playback.setSpeed(getSavedSpeed());
          activeMedia.volume = getSavedVolume();
        } catch (_) {}
      }

      applyI18nLabels();
      updateControls();
      scheduleLayoutSync();
    });

    window.postMessage(
      {
        source: "claude-audio-controls-settings-bridge",
        type: "CLAUDE_RA_SETTINGS_REQUEST",
      },
      location.origin,
    );
  }

  function activeThemeElements(): HTMLElement[] {
    const elements: HTMLElement[] = [];
    for (let el = getComposer(); el; el = el.parentElement) elements.push(el);
    if (!elements.includes(document.documentElement)) elements.push(document.body, document.documentElement);
    return elements.filter(Boolean);
  }

  function detectAndCacheClaudeTheme(): void {
    if (!document.body) return;
    const theme = readClaudeTheme(getComposer() || document.documentElement);
    const themeKey = JSON.stringify(theme);
    if (cache.lastThemeCheck === themeKey) return;
    cache.lastThemeCheck = themeKey;
    for (const el of [leftRail, rightRail, floatingToggle]) {
      if (!el) continue;
      for (const [name, value] of Object.entries({ bg: theme.background, 'bg-surface': theme.surface, text: theme.text, muted: theme.muted, border: theme.border, accent: theme.accent, 'accent-text': theme.accentText })) el.style.setProperty('--claude-ra-' + name, value);
    }
    const themeCache = { isDark: theme.mode === 'dark', chatTheme: 'blue', accent: theme.accent, accentText: theme.accentText, updatedAt: Date.now() };
    window.postMessage({ source: 'claude-audio-controls-settings-bridge', type: 'CLAUDE_RA_THEME_UPDATE', theme: themeCache }, location.origin);
  }

  function broadcastLiveAudioState(force = false): void {
    const now = Date.now();
    if (!force && now - cache.lastBroadcast < 500) return;
    cache.lastBroadcast = now;

    window.postMessage({ type: 'CLAUDE_RA_STATE', state: playback.state } satisfies StateMessage, location.origin);
  }

  const supportPrompts = new SupportPrompts(() => ({ language: settingsCache?.language, hidden: !isClaudeChatRoute() || getSavedSettings().floatingUiHidden === true, composer: getComposer() }));
  const playback = new ClaudePlayback(media => {
    const changed = activeMedia !== media;
    activeMedia = media;
    if (media && changed) {
      playback.setSpeed(getSavedSpeed()); media.volume = getSavedVolume();
      installMediaListeners(media); userForcedExpand = true; userForcedCollapsed = false;
    }
    updateControls(); broadcastLiveAudioState(true); scheduleLayoutSync();
  }, _message => showStatus(`${recoveryCopy().playError} ${recoveryCopy().nativeHelp}`, true), ready => {
    readyToast.clear();
    if (ready && isClaudeChatRoute() && getSavedSettings().notifyDownloadReady !== false) readyToast.show(featureCopy(settingsCache?.language).ready, getI18n().content.tooltips.download, recoveryCopy().dismiss, languageDirection(settingsCache?.language), () => void downloadCurrentAudio(), resolveLanguage(settingsCache?.language));
  }, activity => {
    supportPrompts.observe(activity);
    responseLifecycle.activity(activity);
    if (activity.event === 'start' || activity.event === 'stop') { refreshNavigation(); scheduleLayoutSync(); }
  }, () => getI18n().content.tooltips.playPause, button => {
    if (!button) {
      responseLifecycle.interrupted();
      responseLifecycle.restoreAssociation(responseKey(playback.readButton ? responseForReadButton(playback.readButton) : null));
      return;
    }
    retry = null;
    waitingForAction = null;
    const response = responseForReadButton(button);
    if (response && !responseLifecycle.pendingAuto(response)) responseLifecycle.manual(response);
    refreshIdlePlay();
  });

  function getSeekInfo(media = activeMedia): { start: number; end: number; seekable: boolean } {
    const state = playback.state;
    return { start: state.buffered.start, end: state.buffered.end, seekable: Boolean(media && state.capabilities.seek) };
  }

  function installMediaListeners(media: HTMLMediaElement): void {
    if (mediaListenersInstalled.has(media)) return;
    mediaListenersInstalled.add(media);

    [
      "loadedmetadata",
      "durationchange",
      "timeupdate",
      "ratechange",
      "volumechange",
      "play",
      "pause",
      "ended",
      "canplay",
    ].forEach((name) => {
      media.addEventListener(name, () => {
        if (activeMedia === media) {
          updateControls();
          broadcastLiveAudioState();
          if (name === "play" || name === "pause" || name === "ended") {
            scheduleLayoutSync();
          }
        }
      });
    });
  }

  // ---------------------------------------------------------------------
  // UI Building
  // ---------------------------------------------------------------------

  function buildUI(): void {
    if (leftRail || !document.body) return;

    floatingToggle = document.createElement("button");
    floatingToggle.id = "claude-ra-floating-toggle";
    floatingToggle.type = "button";
    floatingToggle.innerHTML = getLucideSvg("chevron-up");

    floatingToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleCollapsed();
    });

    leftRail = document.createElement("div");
    leftRail.id = "claude-ra-left";
    leftRail.className = "claude-ra-no-media claude-ra-collapsed";

    leftRail.innerHTML = `
      <div class="claude-ra-progress-row">
        <span class="claude-ra-time">
          <span class="claude-ra-current">0:00</span>/<span class="claude-ra-duration">0:00</span>
        </span>

        <div class="claude-ra-seek-wrap">
          <input class="claude-ra-range claude-ra-seek-slider claude-ra-media-control"
                 type="range" min="0" max="100" step="0.01" value="0" disabled>
        </div>
      </div>
    `;

    rightRail = document.createElement("div");
    rightRail.id = "claude-ra-right";
    rightRail.className = "claude-ra-no-media claude-ra-collapsed";

    rightRail.innerHTML = `
      <div class="claude-ra-transport-row">
        <button class="claude-ra-icon-btn claude-ra-play claude-ra-media-control"
                disabled>
          ${getLucideSvg("play")}
        </button>

        <button class="claude-ra-icon-btn claude-ra-stop claude-ra-media-control" disabled>${getLucideSvg("square")}</button>
        <button class="claude-ra-icon-btn claude-ra-seek10 claude-ra-back claude-ra-media-control"
                disabled>
          ${getLucideSvg("rotate-ccw")}
          <span class="claude-ra-ten">10</span>
        </button>

        <button class="claude-ra-icon-btn claude-ra-seek10 claude-ra-forward claude-ra-media-control"
                disabled>
          ${getLucideSvg("rotate-cw")}
          <span class="claude-ra-ten">10</span>
        </button>
      </div>

      <div class="claude-ra-reply-nav">
        <button type="button" class="claude-ra-icon-btn" data-step="-1">${getLucideSvg('skip-back')}<span></span></button>
        <button type="button" class="claude-ra-icon-btn" data-step="1">${getLucideSvg('skip-forward')}<span></span></button>
      </div>
      <div class="claude-ra-speed-wrap claude-ra-media-control">
        <button class="claude-ra-icon-btn claude-ra-speed-btn" aria-expanded="false" aria-controls="claude-ra-speed-menu" disabled>
          ${formatSpeed(getSavedSpeed())}
        </button>
        <div class="claude-ra-popover claude-ra-speed-menu" id="claude-ra-speed-menu"></div>
      </div>

      <div class="claude-ra-volume-wrap claude-ra-media-control">
        <button class="claude-ra-icon-btn claude-ra-volume-btn" disabled>
          ${getLucideSvg("volume-2")}
        </button>
        <div class="claude-ra-volume-popover">
          <input class="claude-ra-range claude-ra-volume-slider"
                 type="range" min="0" max="1" step="0.01"
                 value="${getSavedVolume()}">
          <span class="claude-ra-volume-value">${Math.round(getSavedVolume() * 100)}%</span>
        </div>
      </div>

      <div class="claude-ra-download-wrap claude-ra-media-control">
        <button class="claude-ra-icon-btn claude-ra-download" disabled>${getLucideSvg("download")}</button>
        <div class="claude-ra-popover claude-ra-download-menu" role="group">
          <button class="claude-ra-download-format" type="button" data-format="wav">WAV</button>
          <button class="claude-ra-download-format" type="button" data-format="native">WebM / Opus</button>
        </div>
      </div>

      <div class="claude-ra-help-wrap">
        <button class="claude-ra-icon-btn">
          ${getLucideSvg("circle-help")}
        </button>
        <div class="claude-ra-popover claude-ra-help"></div>
      </div>

    `;

    document.body.append(floatingToggle, leftRail, rightRail);

    playerLayout = new PlayerLayout(leftRail, rightRail, floatingToggle, scheduleLayoutSync, () => showStatus(recoveryCopy().savedError, true), () => settingsCache?.language);
    seekSlider = leftRail.querySelector(".claude-ra-seek-slider");
    currentLabel = leftRail.querySelector(".claude-ra-current");
    durationLabel = leftRail.querySelector(".claude-ra-duration");
    playButton = rightRail.querySelector(".claude-ra-play");

    replyButtons = Array.from(rightRail.querySelectorAll<HTMLButtonElement>('.claude-ra-reply-nav button'));
    for (const b of replyButtons) b.onclick = () => switchReply(Number(b.dataset.step));
    speedButton = rightRail.querySelector(".claude-ra-speed-btn");
    volumeWrap = rightRail.querySelector(".claude-ra-volume-wrap");
    volumeSlider = rightRail.querySelector(".claude-ra-volume-slider");
    if (volumeSlider) updateRangeFill(volumeSlider);
    volumeLabel = rightRail.querySelector(".claude-ra-volume-value");
    downloadButton = rightRail.querySelector(".claude-ra-download");

    speedControl = createSpeedControl(settingsCache?.language, getSavedSpeed(), {
      preview: rate => setSpeed(rate, false), commit: setSpeed,
    });
    rightRail.querySelector(".claude-ra-speed-menu")?.append(speedControl.root);
    const speedWrap = rightRail.querySelector<HTMLElement>('.claude-ra-speed-wrap')!;
    speedButton?.addEventListener("click", event => {
      event.stopPropagation();
      rightRail?.querySelectorAll('.claude-ra-help-wrap, .claude-ra-volume-wrap').forEach(el => el.classList.remove('claude-open'));
      speedWrap.classList.toggle("claude-open");
      playerLayout?.positionPopovers();
    });
    rightRail.addEventListener('click', event => {
      if (event.target instanceof Node && !speedWrap.contains(event.target)) speedWrap.classList.remove('claude-open');
    }, true);

    document.addEventListener('click', event => {
      if (!(event.target instanceof Node) || !rightRail?.contains(event.target)) {
        rightRail?.querySelectorAll('.claude-open').forEach(el => el.classList.remove('claude-open'));
        playerLayout?.positionPopovers();
      }
    });
    for (const selector of ['.claude-ra-help-wrap', '.claude-ra-volume-wrap']) {
      const wrap = rightRail.querySelector<HTMLElement>(selector);
      wrap?.querySelector('button')?.addEventListener('click', event => { event.stopPropagation(); wrap.classList.toggle('claude-open'); playerLayout?.positionPopovers(); });
    }
    if (volumeWrap) {
      let closeTimer: ReturnType<typeof setTimeout> | undefined;
      const openVolume = () => { clearTimeout(closeTimer); if (activeMedia) { volumeWrap?.classList.add('claude-open'); playerLayout?.positionPopovers(); } };
      volumeWrap.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') openVolume(); });
      volumeWrap.addEventListener('pointerleave', () => { closeTimer = setTimeout(() => { if (!volumeWrap?.contains(document.activeElement)) { volumeWrap?.classList.remove('claude-open'); playerLayout?.positionPopovers(); } }, 220); });
      volumeWrap.addEventListener('focusin', event => { if (event.target instanceof HTMLElement && event.target.matches(':focus-visible') && (!(event.relatedTarget instanceof Node) || !volumeWrap?.contains(event.relatedTarget))) openVolume(); });
      volumeWrap.addEventListener('focusout', event => { if (!(event.relatedTarget instanceof Node) || !volumeWrap?.contains(event.relatedTarget)) { volumeWrap?.classList.remove('claude-open'); playerLayout?.positionPopovers(); } });
    }
    rightRail.addEventListener('click', () => playerLayout?.positionPopovers());


    playButton?.addEventListener("click", togglePlayback);
    rightRail.querySelector<HTMLButtonElement>(".claude-ra-stop")?.addEventListener("click", event =>
      dispatchAction(event.shiftKey ? 'regenerate-audio' : 'stop-audio'));

    installHoldSeek(rightRail.querySelector(".claude-ra-back") as HTMLElement, -1);
    installHoldSeek(rightRail.querySelector(".claude-ra-forward") as HTMLElement, 1);

    seekSlider?.addEventListener("pointerdown", () => {
      sliderDragging = true;
    });

    seekSlider?.addEventListener("input", () => {
      if (!activeMedia || !seekSlider || !currentLabel) return;
      updateRangeFill(seekSlider);
      const target = parseFloat(seekSlider.value);
      seekAbsolute(target, false);
      currentLabel.textContent = formatTime(target);
    });

    const finishSeek = () => {
      if (!sliderDragging || !seekSlider) return;
      sliderDragging = false;
      seekAbsolute(parseFloat(seekSlider.value), true);
    };

    seekSlider?.addEventListener("pointerup", finishSeek);
    seekSlider?.addEventListener("pointercancel", finishSeek);

    volumeSlider?.addEventListener("input", () => {
      if (!volumeSlider) return;
      setVolume(parseFloat(volumeSlider.value));
    });

    volumeWrap?.addEventListener(
      "wheel",
      (event: WheelEvent) => {
        event.preventDefault();
        event.stopPropagation();
        const delta = event.deltaY < 0 ? 0.05 : -0.05;
        const current = activeMedia ? activeMedia.volume : getSavedVolume();
        setVolume(clamp(current + delta, 0, 1));
        showVolumeLevel();
      },
      { passive: false }
    );

    downloadButton?.addEventListener('click', event => {
      event.stopPropagation();
      if (playback.format !== 'opus_48000_32') { void downloadCurrentAudio(); return; }
      rightRail?.querySelector('.claude-ra-download-wrap')?.classList.toggle('claude-open');
      playerLayout?.positionPopovers();
    });
    rightRail.querySelectorAll<HTMLButtonElement>('.claude-ra-download-format').forEach(button => button.addEventListener('click', () => {
      rightRail?.querySelector('.claude-ra-download-wrap')?.classList.remove('claude-open');
      void downloadCurrentAudio(button.dataset.format === 'wav' ? 'wav' : 'native');
    }));


    applyI18nLabels();
    setControlsEnabled(Boolean(activeMedia));
    refreshNavigation(refreshIdlePlay());
    detectAndCacheClaudeTheme();
    syncComposerLayout();
  }

  function setControlsEnabled(enabled: boolean): void {
    if (!leftRail || !rightRail || cache.controlsEnabled === enabled) return;
    cache.controlsEnabled = enabled;
    if (!enabled) {
      speedButton?.parentElement?.classList.remove('claude-open');
      speedButton?.setAttribute('aria-expanded', 'false');
    }

    leftRail.classList.toggle("claude-ra-no-media", !enabled);
    rightRail.classList.toggle("claude-ra-no-media", !enabled);

    leftRail.querySelectorAll<HTMLButtonElement | HTMLInputElement>("input").forEach((el) => {
      el.disabled = !enabled;
    });

    rightRail
      .querySelectorAll<HTMLButtonElement | HTMLInputElement>(
        ".claude-ra-transport-row button, .claude-ra-speed-btn, .claude-ra-volume-btn, .claude-ra-volume-slider, .claude-ra-download",
      )
      .forEach((el) => {
        el.disabled = !enabled;
      });

    const helpButton = rightRail.querySelector<HTMLButtonElement>(".claude-ra-help-wrap > button");
    if (helpButton) helpButton.disabled = false;

  }

  // ---------------------------------------------------------------------
  // Layout Alignment
  // ---------------------------------------------------------------------

  let layoutRaf: number | null = null;
  function scheduleLayoutSync(): void {
    if (layoutRaf) return;
    layoutRaf = requestAnimationFrame(() => {
      layoutRaf = null;
      syncComposerLayout();
    });
  }

  let observedComposer: HTMLElement | null = null;
  const composerObserver = new ResizeObserver(scheduleLayoutSync);
  const composerAttributes = new MutationObserver(scheduleLayoutSync);
  let conversationPath = location.pathname;
  function pageAllowsPlayer(): boolean {
    if (!isPlayerPage(location)) return false;
    // Settings can be a modal over a chat without changing the pathname.
    return !Array.from(document.querySelectorAll<HTMLElement>('dialog[open], [aria-modal="true"]')).some(el =>
      !el.closest('[id^="claude-ra"], [hidden], [aria-hidden="true"], [inert]') &&
      el.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}));
  }

  function getComposer(): HTMLElement | null {
    const editor = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="chat-input"], [data-cds="ChatComposer"] [contenteditable="true"], .ProseMirror[contenteditable="true"], [data-testid="epitaxy-input"], form textarea')).find(el => !el.closest(responseContainers + ', [inert], [aria-hidden="true"]') && el.getClientRects().length);
    if (!editor) return null;
    for (let parent = editor.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent), r = parent.getBoundingClientRect();
      if (r.width > 180 && parseFloat(style.borderTopLeftRadius) >= 8 && style.backgroundColor !== 'rgba(0, 0, 0, 0)') return parent;
    }
    return editor.closest<HTMLElement>('[data-cds="ChatComposer"]') || editor.parentElement;
  }

  function syncComposerLayout(): void {
    const chat = isClaudeChatRoute();
    document.documentElement.classList.toggle('claude-ra-off-chat', !chat);
    if (!chat) {
      if (activeMedia || playback.media || playback.switching) playback.dispose();
      activeMedia = null; readyToast.clear();
      rightRail?.querySelectorAll('.claude-open').forEach(el => el.classList.remove('claude-open'));
      return;
    }
    if (!leftRail) buildUI();
    if (!leftRail || !rightRail || !floatingToggle) return;
    if (location.pathname !== conversationPath) {
      conversationPath = location.pathname;
      playback.dispose(); activeMedia = null; userForcedExpand = false; userForcedCollapsed = false;
      updateControls();
    }
    const allowed = pageAllowsPlayer();
    if (!allowed) {
      playerLayout?.setPageVisible(false);
      readyToast.clear();
      const status = document.getElementById('claude-ra-status'); if (status) status.hidden = true;
      return;
    }
    const composer = getComposer();
    if (composer !== observedComposer) {
      composerObserver.disconnect();
      composerAttributes.disconnect();
      observedComposer = composer;
      for (let parent: HTMLElement | null = composer; parent; parent = parent.parentElement) {
        composerObserver.observe(parent);
        composerAttributes.observe(parent, { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'data-state'] });
      }
    }
    const settings = getSavedSettings();
    // A paused session still needs Resume. Stop retains the recording but is idle.
    const hasSession = Boolean(activeMedia && !activeMedia.ended && !playback.isStopped);
    const shouldExpand = !userForcedCollapsed && (hasSession || userForcedExpand);
    const visible = floatingVisibility(Boolean(settings.floatingUiHidden), settings.floatingUiHideMode || 'idle-only', hasSession, shouldExpand);
    leftRail.classList.toggle('claude-ra-collapsed', !visible.player);
    rightRail.classList.toggle('claude-ra-collapsed', !visible.player);
    floatingToggle.classList.toggle('claude-ra-hidden', !(visible.launcher || visible.player));
    floatingToggle.setAttribute('aria-expanded', String(visible.player));
    floatingToggle.setAttribute('aria-label', visible.player ? getI18n().content.tooltips.collapse : getI18n().content.tooltips.expand);
    cache.isCollapsed = !visible.player;
    cache.floatingHidden = !visible.launcher;
    playerLayout?.setPageVisible(visible.launcher || visible.player);
    if (visible.launcher || visible.player) playerLayout?.sync(composer, visible.player, settings.compactControls === true);
  }

  function installHoldSeek(button: HTMLElement | null, direction: number): void {
    if (!button) return;

    let holding = false;
    let holdStarted = 0;
    let lastFrame = 0;
    let becameHold = false;
    let smoothScrubbingEnabled = true;
    let raf: number | null = null;
    let pointerId: number | null = null;

    const frame = (now: number) => {
      if (!holding) return;
      if (!smoothScrubbingEnabled) return;

      const heldFor = (now - holdStarted) / 1000;

      if (heldFor < 0.28) {
        raf = requestAnimationFrame(frame);
        return;
      }

      becameHold = true;

      if (!lastFrame) lastFrame = now;
      const dt = Math.max(0, (now - lastFrame) / 1000);
      lastFrame = now;

      let seekRate: number;
      if (heldFor < 1.5) seekRate = 4;
      else if (heldFor < 3) seekRate = 10;
      else if (heldFor < 6) seekRate = 25;
      else seekRate = 50;

      seekRelative(direction * seekRate * dt, false);
      updateControls();

      raf = requestAnimationFrame(frame);
    };

    button.addEventListener("pointerdown", (event: PointerEvent) => {
      if ((button as HTMLButtonElement).disabled || event.button !== 0) return;

      event.preventDefault();

      holding = true;
      pointerId = event.pointerId;
      becameHold = false;
      smoothScrubbingEnabled = getSavedSettings().smoothScrubbing !== false;
      holdStarted = performance.now();
      lastFrame = 0;

      try {
        button.setPointerCapture(event.pointerId);
      } catch (_) {}

      raf = requestAnimationFrame(frame);
    });

    const stop = (event: PointerEvent) => {
      if (!holding) return;
      if (event.pointerId !== pointerId) return;
      holding = false;

      if (raf) cancelAnimationFrame(raf);

      if (!becameHold) {
        const step = getSavedSettings().tapSeekSeconds || CONFIG.tapSeekSeconds;
        seekRelative(direction * step);
      }

      try {
        if (pointerId !== null && button.hasPointerCapture(pointerId)) {
          button.releasePointerCapture(pointerId);
        }
      } catch (_) {}

      pointerId = null;
    };

    button.addEventListener("pointerup", stop);
    button.addEventListener("pointercancel", stop);
    button.addEventListener("lostpointercapture", stop);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function seekAbsolute(target: number, update = true): void {
    if (!activeMedia) return;

    const info = getSeekInfo(activeMedia);
    if (!info.seekable) return;

    target = clamp(target, info.start, info.end);

    try {
      playback.seek(target);
    } catch (error) {
      warn("Seek failed:", error);
    }

    if (update) updateControls();
  }

  function seekRelative(seconds: number, update = true): void {
    if (!activeMedia) return;
    seekAbsolute((playback.time) + seconds, update);
  }

  // ---------------------------------------------------------------------
  // Playback / speed / volume with DOM Cache
  // ---------------------------------------------------------------------

  function togglePlayback(): void {
    if (playback.switching || waitingForAction) { dispatchAction('stop-audio'); return; }
    if (!activeMedia) {
      const row = idlePlayTarget(observeResponses());
      if (!row) return;
      if (!row.read) {
        responseLifecycle.interrupted();
        waitingForAction = { id: row.id, path: location.pathname, expires: performance.now() + 3000 };
        refreshIdlePlay();
        return;
      }
      responseLifecycle.manual(row.element);
      refreshIdlePlay();
      row.read.click();
      return;
    }
    playback.toggle();
    updateControls();
    broadcastLiveAudioState(true);
    scheduleLayoutSync();
  }

  function setSpeed(speed: number, persist = true): void {
    if (!validSpeed(speed)) return;
    sessionSpeed = speed;
    playback.setSpeed(speed);
    if (persist) {
      try { localStorage.setItem(CONFIG.speedStorage, String(speed)); } catch { /* Keep this tab's rate. */ }
    }
    updateControls();
    broadcastLiveAudioState(persist);
  }

  function updateSpeedDisplay(): void {
    const speed = activeMedia?.playbackRate || getSavedSpeed();
    if (cache.speed === speed || !speedButton) return;
    cache.speed = speed;
    speedButton.textContent = formatSpeed(speed);
    speedButton.title = getI18n().content.tooltips.speed;
    speedButton.setAttribute('aria-label', speedButton.title + ' ' + speedButton.textContent);
    speedControl?.render(speed);
  }

  function setVolume(volume: number): void {
    volume = clamp(volume, 0, 1);

    sessionVolume = volume;
    localStorage.setItem(CONFIG.volumeStorage, String(volume));

    if (activeMedia) {
      try {
        activeMedia.volume = volume;
        activeMedia.muted = false;
      } catch (_) {}
    }

    updateControls();
    broadcastLiveAudioState(true);
  }

  let volumeFeedbackTimer: ReturnType<typeof setTimeout> | undefined;
  function showVolumeLevel(): void {
    if (!volumeWrap) return;
    clearTimeout(volumeFeedbackTimer);
    const level = `${Math.round((activeMedia?.muted ? 0 : activeMedia?.volume ?? getSavedVolume()) * 100)}%`;
    let feedback = volumeWrap.querySelector<HTMLElement>('.claude-ra-volume-feedback');
    if (!feedback) {
      feedback = document.createElement('span'); feedback.className = 'claude-ra-volume-feedback';
      feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite'); volumeWrap.append(feedback);
    }
    feedback.textContent = level; feedback.hidden = false;
    const trigger = volumeWrap.getBoundingClientRect(), box = feedback.getBoundingClientRect(), view = window.visualViewport;
    const left = (view?.offsetLeft || 0) + 8, top = (view?.offsetTop || 0) + 8;
    feedback.style.left = Math.max(left, Math.min(left + (view?.width || innerWidth) - box.width - 16, trigger.x + (trigger.width - box.width) / 2)) + 'px';
    feedback.style.top = (trigger.top - box.height - 6 >= top ? trigger.top - box.height - 6 : Math.min(top + (view?.height || innerHeight) - box.height - 16, trigger.bottom + 6)) + 'px';
    volumeFeedbackTimer = setTimeout(() => { if (feedback) feedback.hidden = true; }, 1500);
  }

  function updateRangeFill(slider: HTMLInputElement) {
    slider.style.setProperty('--range-fill', slider.disabled && slider === seekSlider ? '0%' : rangeFill(slider.valueAsNumber, Number(slider.min), Number(slider.max)));
  }
  function updateControls(): void {
    if (!leftRail || !rightRail) return;
    updateSpeedDisplay();

    if (!activeMedia) {
      setControlsEnabled(false);
      cache.currentTimeStr = '0:00'; cache.durationStr = '--:--'; cache.isPaused = true;
      if (currentLabel) currentLabel.textContent = cache.currentTimeStr;
      if (durationLabel) durationLabel.textContent = cache.durationStr;
      if (seekSlider) { seekSlider.min = '0'; seekSlider.max = '1'; seekSlider.value = '0'; seekSlider.disabled = true; }
      sliderDragging = false;
      setIcon(playButton, 'play');
      playButton?.setAttribute('aria-busy', 'false');
      playButton?.classList.remove('claude-ra-buffering');
      downloadButton?.setAttribute('disabled', '');
      rightRail.querySelectorAll('.claude-open').forEach(el => el.classList.remove('claude-open'));
      seekSlider?.style.setProperty("--range-fill", "0%");
      setControlsEnabled(false);
      refreshIdlePlay();
      return;
    }

    setControlsEnabled(true);

    downloadButton?.toggleAttribute("disabled", !playback.state.capabilities.download);
    const wavOption = rightRail.querySelector<HTMLButtonElement>('[data-format="wav"]');
    if (wavOption) wavOption.disabled = typeof AudioDecoder === 'undefined' || !playback.state.capabilities.download;
    downloadButton?.setAttribute('aria-haspopup', playback.format === 'opus_48000_32' ? 'true' : 'false');
    const current = playback.time;
    const info = getSeekInfo(activeMedia);

    const formattedCur = formatTime(current);
    if (currentLabel && cache.currentTimeStr !== formattedCur) {
      cache.currentTimeStr = formattedCur;
      currentLabel.textContent = formattedCur;
    }

    const durationNum = playback.duration;

    const formattedDur = durationNum > 0 ? formatTime(durationNum) : "--:--";
    if (durationLabel && cache.durationStr !== formattedDur) {
      cache.durationStr = formattedDur;
      durationLabel.textContent = formattedDur;
    }

    if (seekSlider) {
      if (info.seekable) {
        if (seekSlider.disabled) seekSlider.disabled = false;
        seekSlider.min = String(info.start);
        seekSlider.max = String(info.end);

        if (!sliderDragging) {
          seekSlider.value = String(clamp(current, info.start, info.end));
        }
      } else if (!seekSlider.disabled) {
        seekSlider.disabled = true;
      }
      updateRangeFill(seekSlider);
    }

    const isPaused = playback.paused;
    const loading = playback.switching || playback.loading;
    playButton?.setAttribute('aria-busy', String(loading));
    playButton?.classList.toggle('claude-ra-buffering', loading);
    if (playButton) {
      playButton.dataset.defaultTitle ||= playButton.title;
      playButton.title = loading ? recoveryCopy().pending : playButton.dataset.defaultTitle;
      playButton.setAttribute('aria-label', playButton.title);
    }
    if (cache.isPaused !== isPaused) {
      cache.isPaused = isPaused;
      setIcon(playButton, isPaused ? "play" : "pause");
    }

    const volume = activeMedia.volume;
    const isMuted = activeMedia.muted || volume <= 0;

    if (cache.volume !== volume || cache.isMuted !== isMuted) {
      cache.volume = volume;
      cache.isMuted = isMuted;

      if (volumeSlider) { volumeSlider.value = String(isMuted ? 0 : volume); updateRangeFill(volumeSlider); }
      if (volumeLabel) volumeLabel.textContent = `${Math.round((isMuted ? 0 : volume) * 100)}%`;

      const volumeButton = rightRail.querySelector<HTMLElement>(".claude-ra-volume-btn");
      if (volumeButton) {
        volumeButton.title = `${getI18n().content.tooltips.volume} · ${Math.round((isMuted ? 0 : volume) * 100)}%`;
        volumeButton.setAttribute('aria-label', volumeButton.title);
      }
      if (isMuted) {
        setIcon(volumeButton, "volume-x");
      } else if (volume < 0.5) {
        setIcon(volumeButton, "volume-1");
      } else {
        setIcon(volumeButton, "volume-2");
      }
    }
  }

  // ---------------------------------------------------------------------
  // Download Audio
  // ---------------------------------------------------------------------

  function extensionFor(mime: string, _url = ''): string {
    if (mime.includes('webm')) return 'webm';
    if (mime.includes('wav')) return 'wav';
    throw new Error('Unsupported download format');
  }

  async function resolveDownloadBlob(format: 'native' | 'wav'): Promise<{ blob: Blob; mime: string; url: string }> {
    const blob = await playback.blob(format);
    return { blob, mime: blob.type, url: activeMedia?.currentSrc || activeMedia?.src || '' };
  }

  async function downloadCurrentAudio(format: 'native' | 'wav' = 'native'): Promise<void> {
    if (!activeMedia || !downloadButton) return;

    const downloadMedia = activeMedia;
    showStatus(recoveryCopy().downloading);
    downloadButton.setAttribute("disabled", "true");
    downloadButton.classList.add("claude-ra-download-busy");
    setIcon(downloadButton, "loader-circle");

    try {
      const { blob, mime, url } = await resolveDownloadBlob(format);

      if (activeMedia !== downloadMedia) throw new Error("The reply changed before the download was ready.");
      const ext = extensionFor(mime || blob.type, url);
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const filename = `claude-read-aloud-${timestamp}.${ext}`;

      const objectURL = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectURL;
      link.download = filename;
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(objectURL), 5000);

      log("Downloaded audio:", filename, blob.size, mime);
    } catch (error) {
      warn("Download failed:", error);
      showStatus(recoveryCopy().downloadError, true);
    } finally {
      downloadButton.classList.remove("claude-ra-download-busy");
      downloadButton.toggleAttribute('disabled', !activeMedia || !playback.state.capabilities.download);
      setIcon(downloadButton, "download");
    }
  }

  // ---------------------------------------------------------------------
  // Shortcuts
  // ---------------------------------------------------------------------

  window.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      const settings = getSavedSettings();
      if (settings.enableShortcuts === false) return;

      const target = event.target instanceof HTMLElement ? event.target : null;
      const action = playbackAction(event);
      const presetKey = (action === 'slower' || action === 'faster') && target?.closest('.claude-ra-speed-wrap button');
      if (!presetKey && (
        target?.matches("input, textarea, select, [contenteditable='true']") ||
        target?.isContentEditable ||
        target?.closest("button, a, input, textarea, select, [role='button']")
      )) {
        return;
      }

      if (!action || Object.values(commandBindings).some(binding => binding && matchesShortcut(event, binding))) return;
      if (!pageAllowsPlayer()) return;
      if (!activeMedia && (action !== 'play' || !idlePlayTarget(observeResponses()))) return;
      event.preventDefault();
      event.stopPropagation();
      if (action === 'play') { event.stopImmediatePropagation(); if (event.repeat) return; }
      const names = { play: 'play-pause', back: 'seek-back', forward: 'seek-forward', slower: 'speed-decrease', faster: 'speed-increase' } as const;
      dispatchAction(names[action]);
    },
    true,
  );

  function toggleCollapsed(): void {
    const expanded = !cache.isCollapsed;
    userForcedExpand = !expanded; userForcedCollapsed = expanded; scheduleLayoutSync();
  }

  // A confirmed reload can request only this same stable reply, once. Store
  // neither the chat path nor the message ID in readable form.
  const retryKey = 'claude-ra-reload-once';
  let retry: { digest: string; expires: number } | null = null;
  try {
    const stored = sessionStorage.getItem(retryKey);
    sessionStorage.removeItem(retryKey);
    if (stored && performance.getEntriesByType('navigation').some(n => (n as PerformanceNavigationTiming).type === 'reload')) {
      const item = JSON.parse(stored);
      if (typeof item.digest === 'string' && item.expires > Date.now() && item.expires <= Date.now() + 30000) retry = item;
    }
  } catch { /* A blocked storage area disables reload recovery. */ }
  async function fingerprint(id: string) {
    const data = new TextEncoder().encode(JSON.stringify([location.pathname, id]));
    return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', data))));
  }
  async function resumeReload(rows: ResponseObservation[]) {
    const pending = retry;
    if (!pending) return;
    if (Date.now() > pending.expires) { retry = null; showStatus(recoveryCopy().playError, true); return; }
    for (const row of rows) {
      if (!canRead(row) || row.id.startsWith('local-')) continue;
      const match = await fingerprint(row.id) === pending.digest;
      if (retry !== pending || !pageAllowsPlayer() || document.hidden || !document.hasFocus() || playback.switching || activeMedia) return;
      if (match && canRead(row) && responseKey(row.element) === row.id &&
          rows.filter(other => other.id === row.id).length === 1) {
        retry = null;
        row.read!.click();
        return;
      }
    }
  }
  function regenerateAudio(): void {
    const button = playback.readButton;
    if (!button || playback.switching || !pageAllowsPlayer()) {
      showStatus(recoveryCopy().playError, true);
      return;
    }
    const id = responseLifecycle.messageId ?? responseKey(responseForReadButton(button));
    const path = location.pathname;
    playback.requestFresh(button, async () => {
      if (!id || id.startsWith('local-')) { showStatus(recoveryCopy().playError, true); return; }
      if (!window.confirm(nextCopy(settingsCache?.language).reloadAudio)) return;
      try {
        const digest = await fingerprint(id);
        if (playback.readButton !== button || playback.switching || location.pathname !== path || !pageAllowsPlayer()) return;
        sessionStorage.setItem(retryKey, JSON.stringify({digest, expires: Date.now() + 30000}));
        location.reload();
      } catch { showStatus(recoveryCopy().playError, true); }
    });
  }

  function dispatchAction(command: PlayerCommand): void {
    if (!pageAllowsPlayer() && command !== 'stop-audio') return;
    if (command === 'toggle-dictation' && standalone) { void toggleDictation().then(result => { if (!result.ok) showStatus(nextCopy(settingsCache?.language).dictationUnavailable, true); }); return; }
    const step = getSavedSettings().tapSeekSeconds || CONFIG.tapSeekSeconds;
    if (command === 'toggle-collapse') return toggleCollapsed();
    if (command === 'reset-layout') { void playerLayout?.reset(); return; }
    if (command === 'open-help') {
      userForcedExpand = true; userForcedCollapsed = false;
      // Compact docks hide Help inside the overflow menu; reveal both ancestors.
      rightRail?.querySelectorAll('.claude-ra-extras, .claude-ra-help-wrap').forEach(el => el.classList.add('claude-open'));
      scheduleLayoutSync(); return;
    }
    if (command === 'open-settings') {
      window.postMessage({ source: 'claude-audio-controls-settings-bridge', type: 'CLAUDE_RA_OPEN_SETTINGS' }, location.origin);
      if (standalone) void openStandaloneSettings(settingsCache || DEFAULT_SETTINGS, (value, speedChanged) => {
        settingsCache = value;
        if (speedChanged) setSpeed(value.defaultSpeed);
        syncResponses(); readyToast.clear(); applyI18nLabels(); scheduleLayoutSync();
      });
      return;
    }
    if (command === 'stop-audio') {
      retry = null;
      waitingForAction = null;
      responseLifecycle.interrupted();
      playback.stop();
      syncResponses();
      return;
    }
    if (command === 'play-pause') return togglePlayback();
    if (!activeMedia) return;
    if (command === 'regenerate-audio') { void regenerateAudio(); return; }
    if (command === 'seek-back') seekRelative(-step);
    if (command === 'seek-forward') seekRelative(step);
    if (command === 'speed-decrease') changeSpeed(-1);
    if (command === 'speed-increase') changeSpeed(1);
    if (command === 'speed-reset') setSpeed(1);
    if (command === 'volume-increase') setVolume(clamp(activeMedia.volume + .05, 0, 1));
    if (command === 'volume-decrease') setVolume(clamp(activeMedia.volume - .05, 0, 1));
    if (command === 'toggle-mute') { activeMedia.muted = !activeMedia.muted; updateControls(); }
    if (command === 'download-audio') void downloadCurrentAudio();
  }

  function changeSpeed(direction: -1 | 1): void {
    const current = activeMedia?.playbackRate || getSavedSpeed();
    const next = adjacentPreset(current, direction);
    if (next !== current) setSpeed(next);
  }

  // ---------------------------------------------------------------------
  // DOM Observer & Poller (Zero Thrashing, Immediate Theme Sync)
  // ---------------------------------------------------------------------

  let observerTimeout: number | null = null;
  let themeTimeout: number | null = null;

  function scheduleThemeSync(): void {
    if (themeTimeout) return;

    themeTimeout = window.setTimeout(() => {
      themeTimeout = null;
      detectAndCacheClaudeTheme();
    }, 250);
  }

  const themeObserver = new MutationObserver(scheduleThemeSync);
  let observedThemeElements: HTMLElement[] = [];
  function bindThemeObservers(): void {
    const elements = activeThemeElements();
    if (elements.length === observedThemeElements.length && elements.every((el, i) => el === observedThemeElements[i])) return;
    themeObserver.disconnect(); observedThemeElements = elements;
    for (const el of elements) themeObserver.observe(el, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-mode', 'data-color-version', 'style'] });
  }

  function startObserver(): void {
    syncResponses();
    // Watch replacement composers and modal visibility, but avoid noisy
    // class/style changes from hover, focus and player animation.
    const observer = new MutationObserver(records => {
      // Updating time, labels or icons must not schedule another transcript scan.
      if (observerTimeout || records.every(record => record.target instanceof Element &&
        record.target.closest('#claude-ra-left, #claude-ra-right, #claude-ra-floating-toggle, [data-claude-ra-action]'))) return;
      observerTimeout = window.setTimeout(() => {
        observerTimeout = null;
        syncResponses();
        bindThemeObservers();
        scheduleThemeSync();
        scheduleLayoutSync();
      }, 500);
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'open', 'aria-modal', 'aria-hidden', 'inert', 'disabled', 'aria-disabled', 'aria-label', 'aria-pressed',
        'data-message-id', 'data-is-streaming', 'data-testid', 'data-state', 'data-turn-id',
      ],
    });

    const resetResponse = () => {
      retry = null;
      waitingForAction = null;
      responseLifecycle.reset();
      syncResponses();
    };
    window.addEventListener('popstate', () => {
      if (location.pathname !== conversationPath && !responseLifecycle.adoptsConversation(location.pathname)) resetResponse();
      else syncResponses();
      scheduleLayoutSync();
    });
    window.addEventListener('hashchange', scheduleLayoutSync);
    for (const method of ['pushState', 'replaceState'] as const) {
      const original = history[method];
      history[method] = function (...args: Parameters<History[typeof method]>) {
        const previous = location.pathname;
        const result = original.apply(this, args);
        if (previous !== location.pathname) {
          if (responseLifecycle.adoptsConversation(location.pathname)) {
            conversationPath = location.pathname;
            syncResponses();
          } else resetResponse();
        }
        scheduleLayoutSync();
        return result;
      };
    }

    bindThemeObservers();
    window.addEventListener('focus', () => { scheduleThemeSync(); syncResponses(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { bindThemeObservers(); scheduleThemeSync(); } });

    window.addEventListener("resize", scheduleLayoutSync, { passive: true });
    window.visualViewport?.addEventListener('resize', scheduleLayoutSync, { passive: true });
    window.visualViewport?.addEventListener('scroll', scheduleLayoutSync, { passive: true });
    window.addEventListener("scroll", scheduleLayoutSync, { passive: true });

    window.setInterval(() => {
      scheduleThemeSync();
      scheduleLayoutSync();
    }, 5000);
  }

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------

  function initUI(): void {
    if (!document.body) {
      requestAnimationFrame(initUI);
      return;
    }

    installSettingsBridge();
    syncComposerLayout();
    startObserver();

    log("Claude Audio Controls Extension Ready");
  }

  playback.install();
  // Capture audio from document_start, but don't insert UI into a partial body.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI, { once: true });
  } else {
    initUI();
  }
})();
