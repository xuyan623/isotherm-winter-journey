/** Pure palettes and density tuning for the canvas atmosphere layer. */
import type { AtmosphereId, MomentKey } from '../../types/domain';

export const ATMOSPHERE_MIN_COUNT = 40;
export const ATMOSPHERE_MAX_COUNT = 90;
export const MAX_CANVAS_DPR = 2;

export interface AtmosphereProfile {
  kind: AtmosphereId;
  /** Particle budget for this atmosphere, always kept inside 40–90. */
  count: number;
  /** Paper / brand / accent colours; the first entry leads the momentum hue. */
  colors: string[];
  /** Time multiplier. */
  speed: number;
  /** Opacity multiplier. */
  opacity: number;
  /** Horizontal drift multiplier. */
  sway: number;
  /** Size multiplier. */
  scale: number;
}

interface Tuning {
  count: number;
  speed: number;
  opacity: number;
  sway: number;
  scale: number;
}

const PAPER = '#F4F1E8';
const FROST = '#B8F1EC';
const GOLD = '#FFD27A';
const EMBER = '#FF6B3D';
const CINNABAR = '#E5432C';

/** Six atmospheres, three moods each. All counts stay between 40 and 76. */
const TUNING: Record<AtmosphereId, Record<MomentKey, Tuning>> = {
  snow: {
    morning: { count: 64, speed: 0.84, opacity: 0.92, sway: 0.85, scale: 1 },
    afternoon: { count: 78, speed: 1.04, opacity: 1, sway: 1.05, scale: 1.04 },
    night: { count: 56, speed: 0.74, opacity: 0.84, sway: 0.72, scale: 0.96 },
  },
  steam: {
    morning: { count: 42, speed: 0.86, opacity: 0.92, sway: 0.86, scale: 1 },
    afternoon: { count: 48, speed: 1, opacity: 1, sway: 1, scale: 1.04 },
    night: { count: 44, speed: 0.78, opacity: 0.88, sway: 0.78, scale: 1.06 },
  },
  sun: {
    morning: { count: 48, speed: 0.82, opacity: 0.92, sway: 0.9, scale: 0.96 },
    afternoon: { count: 64, speed: 1, opacity: 1.06, sway: 1.05, scale: 1.08 },
    night: { count: 42, speed: 0.76, opacity: 0.8, sway: 0.86, scale: 0.94 },
  },
  sea: {
    morning: { count: 52, speed: 0.86, opacity: 0.9, sway: 0.92, scale: 1 },
    afternoon: { count: 72, speed: 1.04, opacity: 1.06, sway: 1.04, scale: 1.06 },
    night: { count: 48, speed: 0.8, opacity: 0.86, sway: 0.86, scale: 0.98 },
  },
  ember: {
    morning: { count: 44, speed: 0.82, opacity: 0.82, sway: 0.82, scale: 0.95 },
    afternoon: { count: 52, speed: 0.94, opacity: 0.94, sway: 0.94, scale: 1 },
    night: { count: 76, speed: 1.06, opacity: 1.08, sway: 1, scale: 1.08 },
  },
  mist: {
    morning: { count: 56, speed: 0.84, opacity: 1, sway: 1, scale: 1.06 },
    afternoon: { count: 44, speed: 0.94, opacity: 0.92, sway: 1.14, scale: 1 },
    night: { count: 42, speed: 0.72, opacity: 0.86, sway: 0.82, scale: 1.02 },
  },
};

function expandHex(hexColor: string): string | null {
  const raw = hexColor.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return raw
      .split('')
      .map((char) => char + char)
      .join('')
      .toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  return null;
}

/** Convert a #RGB / #RRGGBB colour into a canvas-friendly rgba() string. */
export function withAlpha(hexColor: string, alpha: number): string {
  const safeAlpha = Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 0;
  const rounded = Math.round(safeAlpha * 1000) / 1000;
  const expanded = expandHex(hexColor);
  if (!expanded) return `rgba(244, 241, 232, ${rounded})`;
  const value = Number.parseInt(expanded, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${rounded})`;
}

/** Keep the accent visible in every palette without duplicating brand colours. */
function uniqueColors(colors: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const color of colors) {
    const expanded = expandHex(color);
    if (!expanded) continue;
    const key = expanded.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(`#${expanded}`);
  }
  return result;
}

function paletteFor(atmosphere: AtmosphereId, moment: MomentKey, accent: string): string[] {
  const night = moment === 'night';
  const afternoon = moment === 'afternoon';
  switch (atmosphere) {
    case 'snow':
      if (night) return uniqueColors([FROST, accent, '#DCEBEF', PAPER]);
      if (afternoon) return uniqueColors(['#FFF6E6', '#FFFFFF', accent, PAPER]);
      return uniqueColors([PAPER, '#FFFFFF', FROST, accent]);
    case 'steam':
      if (night) return uniqueColors([accent, '#FFE7CF', PAPER, FROST]);
      if (afternoon) return uniqueColors(['#FFF1DC', PAPER, accent, FROST]);
      return uniqueColors([PAPER, FROST, accent, '#FFFFFF']);
    case 'sun':
      if (night) return uniqueColors([accent, GOLD, '#FFE7AE', PAPER]);
      if (afternoon) return uniqueColors(['#FFE7AE', GOLD, '#FFF7E6', accent]);
      return uniqueColors([GOLD, '#FFE6B0', accent, PAPER]);
    case 'sea':
      if (night) return uniqueColors([accent, GOLD, FROST, PAPER]);
      if (afternoon) return uniqueColors([GOLD, '#FFF0C2', PAPER, accent]);
      return uniqueColors(['#FFE7B0', GOLD, accent, PAPER]);
    case 'ember':
      if (night) return uniqueColors([GOLD, EMBER, CINNABAR, accent, '#FFE0A6']);
      if (afternoon) return uniqueColors([GOLD, EMBER, accent, '#FFE0A6']);
      return uniqueColors([GOLD, EMBER, PAPER, accent]);
    case 'mist':
      if (night) return uniqueColors(['#DCEFE4', '#B9E0CB', '#EAF5EC', accent]);
      if (afternoon) return uniqueColors(['#EAF5EC', '#C3E4D0', FROST, accent]);
      return uniqueColors(['#E6F4EA', '#CDE9D8', '#A8DDC0', accent]);
    default:
      return uniqueColors([PAPER, accent]);
  }
}

/** Build the deterministic per-moment drawing profile consumed by AmbientCanvas. */
export function buildAtmosphereProfile(atmosphere: AtmosphereId, moment: MomentKey, accentColor: string): AtmosphereProfile {
  const tuning = TUNING[atmosphere][moment];
  const accent = expandHex(accentColor) ?? 'B8F1EC';
  return {
    kind: atmosphere,
    count: tuning.count,
    colors: paletteFor(atmosphere, moment, `#${accent}`),
    speed: tuning.speed,
    opacity: tuning.opacity,
    sway: tuning.sway,
    scale: tuning.scale,
  };
}

