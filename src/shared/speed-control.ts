import { getTranslations, languageDirection, resolveLanguage } from './i18n/core';
import { SPEED_PRESETS } from './constants';
import { rangeFill } from './range-fill';
import { MAX_SPEED, MIN_SPEED, SPEED_STEP, normalizeSpeed, speedFormatter, stepSpeed, validSpeed } from './speed';

// One native control for the injected player, standalone dialog and React settings.
export function createSpeedControl(language: string | undefined, initial: number, options: {
  preview?: (rate: number) => void;
  commit: (rate: number) => void;
  defaultSetting?: boolean;
}) {
  const root = document.createElement('div');
  root.className = 'claude-ra-rate';
  root.setAttribute('role', 'group');
  const header = document.createElement('div');
  header.className = 'claude-ra-rate-header';
  const title = document.createElement('span');
  const value = document.createElement('bdi');
  value.dir = 'ltr';
  value.className = 'claude-ra-rate-value';
  header.append(title, value);
  const adjust = document.createElement('div');
  adjust.className = 'claude-ra-rate-adjust';
  const grid = document.createElement('div');
  grid.className = 'claude-ra-rate-presets';
  root.append(header, adjust, grid);

  let current = initial;
  let precise: ReturnType<typeof speedFormatter>;
  function button(action: () => void) {
    const el = document.createElement('button');
    el.type = 'button';
    el.onclick = () => {
      if (el.getAttribute('aria-disabled') !== 'true') action();
    };
    return el;
  }
  function stepButton(direction: -1 | 1) {
    const el = button(() => commit(stepSpeed(current, direction)));
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', direction === 1 ? 'M2 8h12 M8 2v12' : 'M2 8h12');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-width', '2');
    svg.append(path);
    el.append(svg);
    return el;
  }
  const minus = stepButton(-1);
  const plus = stepButton(1);
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = String(MIN_SPEED);
  slider.max = String(MAX_SPEED);
  slider.step = String(SPEED_STEP);
  adjust.append(minus, slider, plus);
  const presets = SPEED_PRESETS.map(rate => {
    const el = button(() => commit(rate));
    el.className = 'claude-ra-speed-option speed-chip';
    el.dir = 'ltr';
    el.dataset.speed = String(rate);
    grid.append(el);
    return el;
  });

  function render(rate: number) {
    current = validSpeed(rate) ? rate : 1;
    value.textContent = precise(current);
    slider.value = String(current);
    slider.setAttribute('aria-valuetext', value.textContent);
    slider.style.setProperty('--range-fill', rangeFill(current, MIN_SPEED, MAX_SPEED));
    // Keep focus on the last step so Escape still reaches the popover.
    minus.setAttribute('aria-disabled', String(current <= MIN_SPEED));
    plus.setAttribute('aria-disabled', String(current >= MAX_SPEED));
    presets.forEach((el, index) => {
      const selected = current === SPEED_PRESETS[index];
      el.classList.toggle('active', selected);
      el.setAttribute('aria-pressed', String(selected));
    });
  }
  function commit(rate: number) {
    render(rate);
    options.commit(current);
  }
  // Native change fires at the end of a drag, but once per repeated keydown.
  // Preview each tick and persist once on release, including keyboard holds.
  let adjustingByKey = false;
  let pending = false;
  function finish() {
    adjustingByKey = false;
    if (!pending) return;
    pending = false;
    commit(current);
  }
  slider.onkeydown = event => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
      adjustingByKey = true;
    }
  };
  slider.onkeyup = slider.onblur = () => { if (adjustingByKey) finish(); };
  slider.oninput = () => {
    pending = true;
    render(normalizeSpeed(slider.valueAsNumber));
    options.preview?.(current);
  };
  slider.onchange = () => { if (!adjustingByKey) finish(); };

  function localize(lang: string | undefined) {
    const t = getTranslations(lang);
    root.lang = resolveLanguage(lang);
    root.dir = languageDirection(lang);
    const compact = speedFormatter(root.lang);
    precise = speedFormatter(root.lang, true);
    const label = options.defaultSetting ? t.popup.quickControls.playbackSpeed : t.content.tooltips.speed;
    title.textContent = label;
    root.setAttribute('aria-label', label);
    slider.setAttribute('aria-label', label);
    minus.setAttribute('aria-label', t.shortcuts.speedDecrease.action + ' ' + compact(SPEED_STEP));
    plus.setAttribute('aria-label', t.shortcuts.speedIncrease.action + ' ' + compact(SPEED_STEP));
    presets.forEach((el, index) => { el.textContent = compact(SPEED_PRESETS[index]); });
    render(current);
  }
  localize(language);
  return { root, render, localize };
}
