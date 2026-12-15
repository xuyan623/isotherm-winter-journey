import { SITE, STORAGE_KEY } from '../data/taxonomy';
import type { Destination, RouteState, TripStop } from '../types/domain';
import { decodeTrip, encodeTrip, normalizeTrip } from './trip';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SearchPatch {
  place?: string | null;
  versus?: readonly [string, string] | null;
  trip?: readonly TripStop[] | null;
}

function validId(id: string | undefined | null, destinations: readonly Destination[]): id is string {
  return Boolean(id && destinations.some((destination) => destination.id === id));
}

/**
 * Returns two distinct, existing destination ids. Malformed or identical pairs
 * fall back gracefully rather than breaking the comparison stage.
 */
export function normalizePair(
  raw: string | readonly string[] | null | undefined,
  destinations: readonly Destination[],
  fallbackPair: readonly [string, string] = SITE.defaultVersus,
): [string, string] {
  const parts = typeof raw === 'string' ? raw.split(',') : raw ? [...raw] : [];
  const [rawA, rawB] = [parts[0]?.trim(), parts[1]?.trim()];
  const a = validId(rawA, destinations) ? rawA : null;
  const b = validId(rawB, destinations) && rawB !== a ? rawB : null;
  if (a && b) return [a, b];

  const knownFallback = fallbackPair.filter((id) => validId(id, destinations));
  const fallbackA = knownFallback.find((id) => id !== a) ?? destinations.find((d) => d.id !== (a ?? b))?.id;
  const fallbackB = knownFallback.find((id) => id !== (a ?? fallbackA) && id !== b) ?? destinations.find((d) => d.id !== (a ?? fallbackA) && d.id !== b)?.id;
  if (a) return [a, b ?? fallbackA ?? destinations.find((d) => d.id !== a)?.id ?? a];
  if (b) return [fallbackB ?? fallbackA ?? destinations.find((d) => d.id !== b)?.id ?? b, b];
  if (fallbackA && fallbackB && fallbackA !== fallbackB) return [fallbackA, fallbackB];
  if (destinations.length >= 2) return [destinations[0].id, destinations[1].id];
  if (destinations.length === 1) return [destinations[0].id, destinations[0].id];
  return ['', ''];
}

/** Parse the address bar into validated UI state. Missing trip means "no URL override". */
export function parseUrlState(
  search: string,
  destinations: readonly Destination[],
  fallbackPair: readonly [string, string] = SITE.defaultVersus,
): RouteState {
  const params = new URLSearchParams(search);
  const rawPlace = params.get('place');
  const place = validId(rawPlace, destinations) ? rawPlace : null;
  const rawVs = params.get('vs');
  const versus = rawVs
    ? normalizePair(rawVs, destinations, fallbackPair)
    : normalizePair(null, destinations, fallbackPair);
  const trip = params.has('trip') ? decodeTrip(params.get('trip'), destinations) : null;
  return { place, versus, trip };
}

/** Patch URL query parameters without dropping unrelated values such as analytics tags. */
export function updateSearchParams(search: string, patch: SearchPatch): string {
  const params = new URLSearchParams(search);
  if (Object.prototype.hasOwnProperty.call(patch, 'place')) {
    if (patch.place) params.set('place', patch.place);
    else params.delete('place');
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'versus')) {
    const pair = patch.versus;
    if (pair && pair[0] && pair[1]) params.set('vs', `${pair[0]},${pair[1]}`);
    else params.delete('vs');
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'trip')) {
    const encoded = patch.trip?.length ? encodeTrip(patch.trip) : '';
    if (encoded) params.set('trip', encoded);
    else params.delete('trip');
  }
  return params.toString();
}

/** A shared trip link intentionally omits an open destination sheet. */
export function buildShareSearch(search: string, stops: readonly TripStop[]): string {
  const params = new URLSearchParams(search);
  params.delete('place');
  if (stops.length) params.set('trip', encodeTrip(stops));
  else params.delete('trip');
  return params.toString();
}

export function readStoredTrip(storage: StorageLike | null | undefined, destinations: readonly Destination[]): TripStop[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return normalizeTrip(JSON.parse(raw), destinations);
  } catch {
    return [];
  }
}

export function writeStoredTrip(storage: StorageLike | null | undefined, stops: readonly TripStop[]): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(stops));
  } catch {
    /* Storage can be unavailable in private modes; URL state remains authoritative. */
  }
}

/** URL trip override wins over the local return ticket. */
export function resolveInitialTrip(
  search: string,
  storage: StorageLike | null | undefined,
  destinations: readonly Destination[],
): TripStop[] {
  const params = new URLSearchParams(search);
  if (params.has('trip')) return decodeTrip(params.get('trip'), destinations);
  return readStoredTrip(storage, destinations);
}
