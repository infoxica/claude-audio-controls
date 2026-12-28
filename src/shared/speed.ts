import { SPEED_PRESETS } from './constants';

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
const TICKS = 20;
export const SPEED_STEP = 1 / TICKS;

// Reading an older setting must not quantize it to today's slider steps.
export function validSpeed(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_SPEED && value <= MAX_SPEED;
}

export function normalizeSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(MIN_SPEED, Math.min(MAX_SPEED, Math.round(value * TICKS) / TICKS));
}

export function stepSpeed(value: number, direction: -1 | 1): number {
  // An off-grid legacy rate moves to the first tick in the requested direction.
  const ticks = value * TICKS;
  return normalizeSpeed(((direction > 0 ? Math.floor(ticks) : Math.ceil(ticks)) + direction) / TICKS);
}

export function adjacentPreset(value: number, direction: -1 | 1): number {
  const current = validSpeed(value) ? value : 1;
  const ordered = direction > 0 ? SPEED_PRESETS : [...SPEED_PRESETS].reverse();
  return ordered.find(rate => (rate - current) * direction > 0) ?? current;
}

export function speedFormatter(locale: string, precise = false) {
  const formatter = new Intl.NumberFormat(locale, { minimumFractionDigits: precise ? 2 : 0, maximumFractionDigits: 6 });
  return (value: number) => formatter.format(value) + '×';
}
