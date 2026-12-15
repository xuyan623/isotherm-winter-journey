/**
 * ISOTHERM atlas — pure mood-filter and random-selection logic.
 *
 * Kept free of React, DOM and three-dimensional rendering so the behaviour that
 * decides *which* winter realms are reachable can be verified in Node. The
 * component and the accessible live region consume these results directly.
 */
import { MOODS, MOOD_LABEL } from '../../data/taxonomy';
import type { Destination, MoodId } from '../../types/domain';

/** Injectable random source so tests can pin every draw. */
export type RandomSource = () => number;

const MOOD_IDS: ReadonlySet<string> = new Set(MOODS.map((mood) => mood.id));

/** Runtime guard for values arriving from URL state or persisted storage. */
export function isMoodId(value: unknown): value is MoodId {
  return typeof value === 'string' && MOOD_IDS.has(value);
}

export type MoodCounts = Record<MoodId, number>;

/** Number of destinations that carry each mood role. Duplicate roles on one destination count once. */
export function countDestinationsByMood(destinations: readonly Destination[]): MoodCounts {
  const counts = Object.fromEntries(MOODS.map((mood) => [mood.id, 0])) as MoodCounts;
  for (const destination of destinations) {
    for (const mood of new Set(destination.moods)) {
      if (isMoodId(mood)) counts[mood] += 1;
    }
  }
  return counts;
}

/**
 * Returns destinations matching a mood. A null or unrecognised mood means
 * "all"; a valid mood returns only destinations that list that role.
 */
export function filterDestinations(destinations: readonly Destination[], mood: MoodId | null | undefined): Destination[] {
  if (!isMoodId(mood)) return destinations.slice();
  return destinations.filter((destination) => destination.moods.includes(mood));
}

export interface MoodView {
  /** Normalised mood actually applied; unknown values collapse to null ("all"). */
  mood: MoodId | null;
  /** Destinations that can currently be opened and are drawn at full strength. */
  pool: Destination[];
  /** Ids in the pool, convenient for button states and tests. */
  matchedIds: ReadonlySet<string>;
  counts: MoodCounts;
  /**
   * True when a valid mood matches nothing in a non-empty atlas. The visual
   * field then falls back to showing every destination rather than trapping
   * the visitor with a dead compass or a button that can never choose.
   */
  isFallback: boolean;
}

/**
 * Single source of truth for filtering, dimming and random-pool membership.
 * Empty catalogue stays empty; a valid but empty mood subset falls back to all.
 */
export function resolveMoodView(destinations: readonly Destination[], mood: MoodId | null | undefined): MoodView {
  const counts = countDestinationsByMood(destinations);
  const requested = isMoodId(mood) ? mood : null;
  let pool = filterDestinations(destinations, requested);
  let isFallback = false;
  if (requested && pool.length === 0 && destinations.length > 0) {
    pool = destinations.slice();
    isFallback = true;
  }
  return {
    mood: requested,
    pool,
    matchedIds: new Set(pool.map((destination) => destination.id)),
    counts,
    isFallback,
  };
}

/**
 * Picks one destination uniformly from the supplied pool. Returns null for an
 * empty pool; out-of-range or non-finite random values are clamped defensively
 * so a broken source can never yield an undefined destination.
 */
export function pickRandomDestination(pool: readonly Destination[], rng: RandomSource = Math.random): Destination | null {
  if (pool.length === 0) return null;
  const raw = rng();
  const sample = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
  return pool[Math.floor(sample * pool.length)] ?? pool[pool.length - 1] ?? null;
}

/** Text for the polite live region, e.g. "追雪：5 个冬境". */
export function describeMoodView(view: MoodView): string {
  if (view.isFallback && view.mood) {
    return `${MOOD_LABEL[view.mood]}：暂无匹配，先看全部 ${view.pool.length} 个冬境`;
  }
  if (view.mood) return `${MOOD_LABEL[view.mood]}：${view.pool.length} 个冬境`;
  return `全部：${view.pool.length} 个冬境`;
}

/** Next mood value when a role button is pressed: pressing the active role clears it back to "all". */
export function nextMoodForToggle(current: MoodId | null, pressed: MoodId): MoodId | null {
  return current === pressed ? null : pressed;
}
