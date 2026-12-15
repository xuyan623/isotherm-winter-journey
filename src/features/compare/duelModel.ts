/** Pure state and comparison logic for the bipolar 冰火对决 section. */

import { SITE } from '../../data/taxonomy';
import { formatBudget, signedTemp } from '../../lib/format';
import { getPhoto } from '../../lib/media';
import type { Destination, MediaEntry, TendencyScores } from '../../types/domain';

export type DuelSide = 'left' | 'right';
export type DuelPair = [string, string];
export type TendencyKey = keyof TendencyScores;
export type CompareZone = 'reference' | 'editorial';
export type CompareRowId = 'temperature' | 'budget' | 'days' | TendencyKey;

/** Allowed range for the diagonal seam; the stage accepts a number in this range. */
export const SPLIT_LIMITS = { min: 18, max: 82, initial: 50 } as const;

/** Shared -40…+30°C display axis used only for the temperature bar lengths. */
export const TEMPERATURE_BAR_AXIS = { min: -40, max: 30 } as const;

/** Editorial tendency scores are bounded 1–5; bars use this fixed maximum. */
export const TENDENCY_MAX = 5;

/** Editorial tendency rows in display order, with their short centre labels. */
export const TENDENCY_ROWS: readonly { key: TendencyKey; label: string }[] = [
  { key: 'crowd', label: '人气' },
  { key: 'calm', label: '松弛' },
  { key: 'photo', label: '出片' },
  { key: 'food', label: '逛吃' },
];

/** One side of a spectrum row: always-visible text plus a 0–1 bar strength. */
export interface DuelCompareValue {
  /** Formatted, human-readable value shown at the bar end. */
  text: string;
  /** Normalized bar length (0–1), growing outwards from the centre axis. */
  strength: number;
  /** Optional small qualifier such as 估算 for the budget row. */
  qualifier?: string;
}

/** A single bipolar spectrum row. Zone separates reference readings from editorial scores. */
export interface DuelCompareRow {
  id: CompareRowId;
  /** Short label displayed on the centre axis. */
  label: string;
  zone: CompareZone;
  left: DuelCompareValue;
  right: DuelCompareValue;
}

interface Identified {
  readonly id: string;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** A pair is usable only when it holds two distinct, known destination ids. */
function isUsablePair(raw: readonly unknown[] | null | undefined, known: ReadonlySet<string>): raw is readonly [string, string] {
  if (!raw || raw.length < 2) return false;
  const [first, second] = raw;
  return typeof first === 'string' && typeof second === 'string' && first !== second && known.has(first) && known.has(second);
}

/**
 * Resolves the externally owned versus pair for rendering.
 * A valid, distinct pair is used verbatim (order preserved). Malformed, unknown
 * or identical pairs fall back to SITE.defaultVersus when it is available in the
 * supplied catalogue, otherwise to the first two catalogue entries.
 */
export function normalizeDuelPair(
  pair: readonly unknown[] | null | undefined,
  destinations: readonly Identified[],
  fallback: readonly unknown[] = SITE.defaultVersus,
): DuelPair {
  const known = new Set(destinations.map((destination) => destination.id));
  if (isUsablePair(pair, known)) return [pair[0], pair[1]];
  if (isUsablePair(fallback, known)) return [fallback[0], fallback[1]];
  if (destinations.length >= 2) return [destinations[0].id, destinations[1].id];
  if (destinations.length === 1) return [destinations[0].id, destinations[0].id];
  return ['', ''];
}

/** Exchanges the left and right sides without mutating the input tuple. */
export function swapDuelPair(pair: readonly [string, string]): DuelPair {
  return [pair[1], pair[0]];
}

/**
 * Applies a native select choice on one side.
 * Picking the destination already shown on the other side swaps the two sides
 * (the other side receives this side's previous id), so duplicates never occur.
 */
export function selectDuelSide(current: readonly [string, string], side: DuelSide, nextId: string): DuelPair {
  const [currentLeft, currentRight] = current;
  if (side === 'left') {
    if (nextId === currentLeft) return [currentLeft, currentRight];
    if (nextId === currentRight) return [currentRight, currentLeft];
    return [nextId, currentRight];
  }
  if (nextId === currentRight) return [currentLeft, currentRight];
  if (nextId === currentLeft) return [currentRight, currentLeft];
  return [currentLeft, nextId];
}

/** Left favours morning light, right favours afternoon, each with its sibling as fallback. */
export function getDuelPhoto(
  media: Record<string, MediaEntry>,
  destinationId: string,
  side: DuelSide,
): MediaEntry | undefined {
  if (side === 'left') {
    return getPhoto(media, destinationId, 'morning') ?? getPhoto(media, destinationId, 'afternoon');
  }
  return getPhoto(media, destinationId, 'afternoon') ?? getPhoto(media, destinationId, 'morning');
}

/** Maps a temperature band's midpoint onto the shared winter display axis. */
export function temperatureStrength(range: { low: number; high: number }): number {
  const midpoint = (range.low + range.high) / 2;
  const span = TEMPERATURE_BAR_AXIS.max - TEMPERATURE_BAR_AXIS.min;
  return clamp01((midpoint - TEMPERATURE_BAR_AXIS.min) / span);
}

/**
 * Builds the seven bipolar spectrum rows from two destinations.
 * Reference zone: temperature text (morning-low ~ afternoon-high), formatted
 * budget with 估算, and recommended days. Budget bars compare upper estimates;
 * stay bars compare the longer recommendation; both are relative to this pair.
 * Editorial zone: crowd / calm / photo / food shown as raw 1–5 digits and bars
 * on the fixed 1–5 scale. All values remain readable as text, never colour-only.
 */
export function getCompareRows(left: Destination, right: Destination): DuelCompareRow[] {
  const budgetCeiling = Math.max(left.dailyBudget.high, right.dailyBudget.high, 1);
  const dayCeiling = Math.max(left.recommendedDays, right.recommendedDays, 1);

  const temperatureRow: DuelCompareRow = {
    id: 'temperature',
    label: '参考温区',
    zone: 'reference',
    left: {
      text: `${signedTemp(left.winter.low)} ~ ${signedTemp(left.winter.high)}`,
      strength: temperatureStrength(left.winter),
    },
    right: {
      text: `${signedTemp(right.winter.low)} ~ ${signedTemp(right.winter.high)}`,
      strength: temperatureStrength(right.winter),
    },
  };

  const budgetRow: DuelCompareRow = {
    id: 'budget',
    label: '人均日预算',
    zone: 'reference',
    left: {
      text: formatBudget(left.dailyBudget),
      strength: clamp01(left.dailyBudget.high / budgetCeiling),
      qualifier: '估算',
    },
    right: {
      text: formatBudget(right.dailyBudget),
      strength: clamp01(right.dailyBudget.high / budgetCeiling),
      qualifier: '估算',
    },
  };

  const daysRow: DuelCompareRow = {
    id: 'days',
    label: '建议停留',
    zone: 'reference',
    left: {
      text: `${left.recommendedDays} 天`,
      strength: clamp01(left.recommendedDays / dayCeiling),
    },
    right: {
      text: `${right.recommendedDays} 天`,
      strength: clamp01(right.recommendedDays / dayCeiling),
    },
  };

  const editorialRows: DuelCompareRow[] = TENDENCY_ROWS.map(({ key, label }) => ({
    id: key,
    label,
    zone: 'editorial',
    left: { text: String(left.scores[key]), strength: clamp01(left.scores[key] / TENDENCY_MAX) },
    right: { text: String(right.scores[key]), strength: clamp01(right.scores[key] / TENDENCY_MAX) },
  }));

  return [temperatureRow, budgetRow, daysRow, ...editorialRows];
}
