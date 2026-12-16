/**
 * ISOTHERM atlas — colour tokens and thermal "moods" for the luminous field.
 *
 * Palette values mirror src/styles/tokens.css (six core tokens plus the tonal
 * ink steps and the jade / cobalt accents already defined there). No colour
 * outside the design tokens is introduced. Mood profiles only blend these tokens; the
 * shader interpolates between profiles in real time when activeMood changes.
 */
import { MOODS, ACCENTS } from '../../data/taxonomy';
import type { MoodId } from '../../types/domain';
import { isMoodId } from './atlasModel';

export type Rgb = readonly [number, number, number];

function fromHex(hex: string): Rgb {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16) / 255, parseInt(value.slice(2, 4), 16) / 255, parseInt(value.slice(4, 6), 16) / 255];
}

/** sRGB-normalised (0..1) mirrors of the stylesheet tokens. */
export const TOKEN_RGB = {
  ink: fromHex('#06151D'),
  inkRaised: fromHex('#0A1F29'),
  inkSoft: fromHex('#11303D'),
  inkDeep: fromHex('#030C11'),
  frost: fromHex('#A9D8D4'),
  paper: fromHex('#F4F1E8'),
  ember: fromHex('#D96F4E'),
  gold: fromHex('#D8B875'),
  cinnabar: fromHex('#B94F3C'),
  jade: fromHex(ACCENTS.jade.color),
  cobalt: fromHex(ACCENTS.cobalt.color),
} as const satisfies Record<string, Rgb>;

export function mixRgb(a: Rgb, b: Rgb, amount: number): Rgb {
  const t = Math.min(Math.max(amount, 0), 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export interface MoodField {
  /** Scalar temperature offset: negative expands the frozen north, positive expands warm gold. */
  bias: number;
  /** Multiplies the signed temperature around zero; higher means crisper separation. */
  contrast: number;
  /** Emission multiplier for the plasma, contours and band. */
  energy: number;
  /** Multiplier for thermal time — "slow stay" breathes at a lower tempo. */
  tempo: number;
  /** Emission tint on the cold side of the zero line. */
  coolTint: Rgb;
  /** Emission tint on the warm side of the zero line. */
  warmTint: Rgb;
}

const { cobalt, gold } = TOKEN_RGB;

/** One restrained polar palette: cold cobalt and warm brass carry every mood. */
export const NEUTRAL_FIELD: MoodField = {
  bias: 0,
  contrast: 1,
  energy: 0.94,
  tempo: 1,
  coolTint: cobalt,
  warmTint: gold,
};

const MOOD_FIELDS: Record<MoodId, MoodField> = {
  /* 追雪 — colder bias and calmer emission; the palette stays fixed. */
  snow: {
    bias: -0.235,
    contrast: 1.08,
    energy: 0.88,
    tempo: 0.92,
    coolTint: cobalt,
    warmTint: gold,
  },
  /* 避寒 — the zero line climbs north; warmth spreads through bias, not new tints. */
  warm: {
    bias: 0.225,
    contrast: 0.98,
    energy: 0.96,
    tempo: 1.04,
    coolTint: cobalt,
    warmTint: gold,
  },
  /* 慢住 — softer presence and slower thermal breath, without swapping hues. */
  slow: {
    bias: 0.05,
    contrast: 0.95,
    energy: 0.88,
    tempo: 0.7,
    coolTint: cobalt,
    warmTint: gold,
  },
  /* 逛吃 — slightly quicker tempo and warmer bias on the shared palette. */
  food: {
    bias: 0.14,
    contrast: 1.04,
    energy: 0.96,
    tempo: 1.08,
    coolTint: cobalt,
    warmTint: gold,
  },
  /* 出片 — crispest separation and highest (still restrained) energy. */
  photo: {
    bias: -0.015,
    contrast: 1.13,
    energy: 0.98,
    tempo: 1.03,
    coolTint: cobalt,
    warmTint: gold,
  },
};

const MOOD_KEYS = MOODS.map((mood) => mood.id);

/** Normalises unknown/null moods to the neutral plate. */
export function resolveMoodField(mood: MoodId | null | undefined): MoodField {
  return isMoodId(mood) ? MOOD_FIELDS[mood] : NEUTRAL_FIELD;
}

/** Exposed for unit tests and documentation of the five-field palette. */
export const MOOD_FIELD_TABLE = MOOD_FIELDS;

/** Linear interpolation of complete mood profiles; used by the rAF loop and static reduced-motion renders. */
export function blendMoodFields(from: MoodField, to: MoodField, amount: number): MoodField {
  if (!(amount > 0)) return { ...from };
  if (amount >= 1) return { ...to };
  const t = amount;
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    bias: lerp(from.bias, to.bias),
    contrast: lerp(from.contrast, to.contrast),
    energy: lerp(from.energy, to.energy),
    tempo: lerp(from.tempo, to.tempo),
    coolTint: mixRgb(from.coolTint, to.coolTint, t),
    warmTint: mixRgb(from.warmTint, to.warmTint, t),
  };
}

/** Copy for the tiny temperature legend in the atlas plate. */
export const MOOD_FIELD_CAPTIONS: Record<'neutral' | MoodId, string> = {
  neutral: '寒青 · 金橙',
  snow: '霜青',
  warm: '暖金',
  slow: '松绿',
  food: '橙金',
  photo: '青金',
};

/** Keys in canonical order for deterministic tests. */
export const KNOWN_MOOD_IDS: readonly MoodId[] = MOOD_KEYS;
