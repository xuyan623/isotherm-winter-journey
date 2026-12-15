import { MAX_STOP_DAYS, MAX_TRIP_STOPS, MIN_STOP_DAYS } from '../data/taxonomy';
import type { Destination, TripStop } from '../types/domain';
import { formatBudget, formatTempRange } from './format';

/** One validated stop enriched with its budget contribution. */
export interface TripSummaryStop {
  destination: Destination;
  days: number;
  budgetLow: number;
  budgetHigh: number;
}

/** Aggregate values for the boarding-pass stub. All zeros for an empty trip. */
export interface TripSummary {
  stops: TripSummaryStop[];
  count: number;
  totalDays: number;
  budgetLow: number;
  budgetHigh: number;
  tempLow: number;
  tempHigh: number;
  tempSpan: number;
}

export type ToggleStopResult = 'added' | 'removed' | 'full' | 'unchanged';

export interface ToggleStopOutcome {
  stops: TripStop[];
  result: ToggleStopResult;
}

/** Lookup table that keeps the first definition of every destination id. */
function indexDestinations(destinations: readonly Destination[]): Map<string, Destination> {
  const byId = new Map<string, Destination>();
  if (!Array.isArray(destinations)) return byId;
  for (const destination of destinations) {
    if (destination && typeof destination.id === 'string' && !byId.has(destination.id)) {
      byId.set(destination.id, destination);
    }
  }
  return byId;
}

/** Round to a whole day and clamp into the supported 1..8 stay window. */
function clampDays(value: number): number {
  return Math.min(MAX_STOP_DAYS, Math.max(MIN_STOP_DAYS, Math.round(value)));
}

/** A missing, non-numeric or non-finite day count falls back to the recommended stay. */
function resolveDays(value: unknown, destination: Destination): number {
  if (typeof value === 'number' && Number.isFinite(value)) return clampDays(value);
  const recommended = destination.recommendedDays;
  return typeof recommended === 'number' && Number.isFinite(recommended) ? clampDays(recommended) : MIN_STOP_DAYS;
}

/** Narrow a readonly stop list for callers that return it untouched on no-op branches. */
function asMutable(stops: readonly TripStop[]): TripStop[] {
  return stops as TripStop[];
}

/**
 * Sanitises an unknown trip value: known ids only, first occurrence wins, at most four
 * stops, days rounded and clamped to 1..8, original selection order preserved.
 */
export function normalizeTrip(input: unknown, destinations: readonly Destination[]): TripStop[] {
  if (!Array.isArray(input)) return [];
  const byId = indexDestinations(destinations);
  const seen = new Set<string>();
  const stops: TripStop[] = [];

  for (const item of input) {
    if (stops.length >= MAX_TRIP_STOPS) break;
    if (!item || typeof item !== 'object') continue;
    const record = item as { id?: unknown; days?: unknown };
    if (typeof record.id !== 'string' || seen.has(record.id)) continue;
    const destination = byId.get(record.id);
    if (!destination) continue;
    seen.add(destination.id);
    stops.push({ id: destination.id, days: resolveDays(record.days, destination) });
  }
  return stops;
}

/**
 * Parses `harbin:4,sanya:5` (commas or whitespace between pairs). Malformed tokens are
 * skipped and everything else flows through normalizeTrip, so this never throws.
 */
export function decodeTrip(raw: string | null | undefined, destinations: readonly Destination[]): TripStop[] {
  if (typeof raw !== 'string') return [];
  const candidates: TripStop[] = [];
  for (const token of raw.split(/[\s,，、;；]+/)) {
    if (!token) continue;
    const separator = token.indexOf(':');
    if (separator <= 0) continue;
    const id = token.slice(0, separator);
    const rawDays = token.slice(separator + 1);
    if (!rawDays || rawDays.includes(':')) continue;
    candidates.push({ id, days: Number(rawDays) });
  }
  return normalizeTrip(candidates, destinations);
}

/** Serialises normalised stops as `id:days` pairs for the address bar. */
export function encodeTrip(stops: readonly TripStop[]): string {
  if (!Array.isArray(stops)) return '';
  return stops
    .filter((stop): stop is TripStop => Boolean(stop) && typeof stop.id === 'string')
    .map((stop) => `${stop.id}:${stop.days}`)
    .join(',');
}

/** A trip is full once it holds the maximum number of stops. */
export function isTripFull(stops: readonly TripStop[]): boolean {
  return Array.isArray(stops) && stops.length >= MAX_TRIP_STOPS;
}

/**
 * Adds or removes a destination in one action. Removing an existing id always works,
 * even on a full trip. A full or unknown addition returns the original array untouched.
 */
export function toggleStop(
  stops: readonly TripStop[],
  destinationId: string,
  destinations: readonly Destination[],
): ToggleStopOutcome {
  const source = Array.isArray(stops) ? stops : [];
  if (source.some((stop) => stop && stop.id === destinationId)) {
    return { stops: source.filter((stop) => stop.id !== destinationId), result: 'removed' };
  }
  const destination = indexDestinations(destinations).get(destinationId);
  if (!destination) return { stops: asMutable(source), result: 'unchanged' };
  if (source.length >= MAX_TRIP_STOPS) return { stops: asMutable(source), result: 'full' };
  return {
    stops: [...source, { id: destination.id, days: resolveDays(undefined, destination) }],
    result: 'added',
  };
}

/**
 * Sets the stay length of one stop without changing the order. Non-finite input and
 * unknown ids leave the trip untouched. Finite values are rounded and clamped to 1..8.
 */
export function setStopDays(stops: readonly TripStop[], id: string, days: number): TripStop[] {
  const source = Array.isArray(stops) ? stops : [];
  if (typeof days !== 'number' || !Number.isFinite(days)) return asMutable(source);
  const nextDays = clampDays(days);
  let changed = false;
  const next = source.map((stop) => {
    if (!stop || stop.id !== id) return stop;
    if (stop.days === nextDays) return stop;
    changed = true;
    return { ...stop, days: nextDays };
  });
  return changed ? next : asMutable(source);
}

/**
 * Swaps a stop with its neighbour. Out-of-range indexes or directions return the
 * original array; every real move returns a new array and leaves the input untouched.
 */
export function moveStop(stops: readonly TripStop[], index: number, direction: -1 | 1): TripStop[] {
  const source = Array.isArray(stops) ? stops : [];
  if (direction !== -1 && direction !== 1) return asMutable(source);
  if (!Number.isInteger(index) || index < 0 || index >= source.length) return asMutable(source);
  const target = index + direction;
  if (target < 0 || target >= source.length) return asMutable(source);
  const next = [...source];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Drops one stop by id and returns a new array. */
export function removeStop(stops: readonly TripStop[], id: string): TripStop[] {
  const source = Array.isArray(stops) ? stops : [];
  return source.filter((stop) => stop && stop.id !== id);
}

/**
 * Summarises a trip after normalisation. Budget bounds add each stop's daily range
 * multiplied by its days; the temperature span runs from the coldest nightly low to
 * the warmest daytime high across the selected destinations.
 */
export function summarizeTrip(stops: readonly TripStop[], destinations: readonly Destination[]): TripSummary {
  const normalized = normalizeTrip(stops, destinations);
  const summary: TripSummary = {
    stops: [],
    count: 0,
    totalDays: 0,
    budgetLow: 0,
    budgetHigh: 0,
    tempLow: 0,
    tempHigh: 0,
    tempSpan: 0,
  };
  if (normalized.length === 0) return summary;

  const byId = indexDestinations(destinations);
  let tempLow = Number.POSITIVE_INFINITY;
  let tempHigh = Number.NEGATIVE_INFINITY;

  for (const stop of normalized) {
    const destination = byId.get(stop.id);
    if (!destination) continue;
    const budgetLow = destination.dailyBudget.low * stop.days;
    const budgetHigh = destination.dailyBudget.high * stop.days;
    summary.stops.push({ destination, days: stop.days, budgetLow, budgetHigh });
    summary.count += 1;
    summary.totalDays += stop.days;
    summary.budgetLow += budgetLow;
    summary.budgetHigh += budgetHigh;
    tempLow = Math.min(tempLow, destination.winter.low);
    tempHigh = Math.max(tempHigh, destination.winter.high);
  }

  if (summary.count === 0 || !Number.isFinite(tempLow) || !Number.isFinite(tempHigh)) {
    return { stops: [], count: 0, totalDays: 0, budgetLow: 0, budgetHigh: 0, tempLow: 0, tempHigh: 0, tempSpan: 0 };
  }

  summary.tempLow = tempLow;
  summary.tempHigh = tempHigh;
  summary.tempSpan = tempHigh - tempLow;
  return summary;
}

/** Per-person whole-trip budget range, formatted with the shared currency helper. */
export function formatTripBudget(summary: Pick<TripSummary, 'budgetLow' | 'budgetHigh'>): string {
  return formatBudget({ low: summary.budgetLow, high: summary.budgetHigh });
}

/** Coldest-low to warmest-high span, formatted with the shared temperature helper. */
export function formatTripTempRange(summary: Pick<TripSummary, 'tempLow' | 'tempHigh'>): string {
  return formatTempRange({ low: summary.tempLow, high: summary.tempHigh });
}

/**
 * Maps a temperature onto a 0..1 instrument scale. Degenerate scales (no span or
 * non-finite bounds) pin the marker to the middle so ticks never leave the band.
 */
export function temperaturePosition(value: number, low: number, high: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(low) || !Number.isFinite(high) || high <= low) return 0.5;
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}
