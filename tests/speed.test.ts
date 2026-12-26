import { expect, test } from 'bun:test';
import { SETTING_STORAGE_KEYS, SPEED_PRESETS } from '../src/shared/constants';
import { LOCALES } from '../src/shared/i18n/core';
import { adjacentPreset, MAX_SPEED, MIN_SPEED, normalizeSpeed, speedFormatter, stepSpeed } from '../src/shared/speed';
import { getStoredSettings, saveSettings } from '../src/shared/storage';

test('fine speed controls move by twentieths and clamp without accumulating rounding errors', () => {
  expect(stepSpeed(0.5, 1)).toBe(0.55);
  expect(stepSpeed(0.55, 1)).toBe(0.6);
  expect(stepSpeed(0.75, 1)).toBe(0.8);
  expect(stepSpeed(0.95, 1)).toBe(1);
  expect(stepSpeed(0.73, -1)).toBe(0.7);
  expect(stepSpeed(0.73, 1)).toBe(0.75);
  for (let tick = 5; tick <= 80; tick++) {
    expect(stepSpeed(tick / 20, 1)).toBe(Math.min(MAX_SPEED, (tick + 1) / 20));
    expect(stepSpeed(tick / 20, -1)).toBe(Math.max(MIN_SPEED, (tick - 1) / 20));
  }
  expect(normalizeSpeed(NaN)).toBe(1);
  expect(normalizeSpeed(0)).toBe(MIN_SPEED);
  expect(normalizeSpeed(5)).toBe(MAX_SPEED);
});

test('preset shortcuts never skip a neighbor or move in the opposite direction', () => {
  expect(adjacentPreset(0.7, 1)).toBe(0.75);
  expect(adjacentPreset(0.7, -1)).toBe(0.5);
  expect(adjacentPreset(0.25, -1)).toBe(0.25);
  expect(adjacentPreset(4, 1)).toBe(4);
  for (const [i, rate] of SPEED_PRESETS.entries()) {
    expect(adjacentPreset(rate, 1)).toBe(SPEED_PRESETS[i + 1] ?? rate);
    expect(adjacentPreset(rate, -1)).toBe(SPEED_PRESETS[i - 1] ?? rate);
  }
});

test('settings preserve valid off-grid values and reject invalid writes', async () => {
  const read = (speed: number) => getStoredSettings({ [SETTING_STORAGE_KEYS.defaultSpeed]: speed }).defaultSpeed;
  for (const value of [0.25, 0.733, 3.75, 4]) expect(read(value)).toBe(value);
  for (const value of [NaN, Infinity, -1, 4.1]) {
    expect(read(value)).toBe(1);
    await expect(saveSettings({ defaultSpeed: value })).rejects.toThrow('Invalid default speed');
  }
});

test('speed controls have localized labels and decimal formatting in every catalog', () => {
  for (const [locale, t] of Object.entries(LOCALES)) {
    expect(speedFormatter(locale, true)(0.7)).toBe(new Intl.NumberFormat(locale, { minimumFractionDigits: 2 }).format(0.7) + '×');
    for (const label of [t.content.tooltips.speed, t.popup.quickControls.playbackSpeed,
      t.shortcuts.speedDecrease.action, t.shortcuts.speedIncrease.action]) expect(label.trim()).toBeTruthy();
  }
});
