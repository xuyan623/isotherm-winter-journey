import { describe, expect, it } from 'vitest';
import { DESTINATIONS } from '../../src/data/destinations';
import { SITE, STORAGE_KEY } from '../../src/data/taxonomy';
import { getPhoto } from '../../src/lib/media';
import {
  buildShareSearch,
  normalizePair,
  parseUrlState,
  readStoredTrip,
  resolveInitialTrip,
  updateSearchParams,
  writeStoredTrip,
  type StorageLike,
} from '../../src/lib/urlState';
import { encodeTrip, normalizeTrip } from '../../src/lib/trip';

const validIds = new Set(DESTINATIONS.map((destination) => destination.id));

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { value: Record<string, string> } {
  const value = { ...initial };
  return {
    value,
    getItem: (key) => value[key] ?? null,
    setItem: (key, next) => {
      value[key] = next;
    },
  };
}

describe('URL state', () => {
  it('parses a valid deep link and sanitises the trip', () => {
    const state = parseUrlState('?place=harbin&vs=sanya,lijiang&trip=harbin:4,unknown:3,sanya:99,harbin:2,lijiang:0', DESTINATIONS);
    expect(state.place).toBe('harbin');
    expect(state.versus).toEqual(['sanya', 'lijiang']);
    expect(state.trip).toEqual([
      { id: 'harbin', days: 4 },
      { id: 'sanya', days: 8 },
      { id: 'lijiang', days: 1 },
    ]);
  });

  it('falls back cleanly on malformed place, versus and empty trip params', () => {
    const state = parseUrlState('?place=unknown&vs=sanya,sanya&trip=', DESTINATIONS);
    expect(state.place).toBeNull();
    expect(new Set(state.versus).size).toBe(2);
    expect(state.versus.every((id) => validIds.has(id))).toBe(true);
    expect(state.trip).toEqual([]);
    const plain = parseUrlState('', DESTINATIONS);
    expect(plain.place).toBeNull();
    expect(plain.versus).toEqual([...SITE.defaultVersus]);
    expect(plain.trip).toBeNull();
  });

  it('never returns the same destination on both sides', () => {
    for (const raw of ['harbin,harbin', 'nope,sanya', 'harbin,nope', 'nope,nope', 'sanya']) {
      const pair = normalizePair(raw, DESTINATIONS, SITE.defaultVersus);
      expect(new Set(pair).size, raw).toBe(2);
      expect(pair.every((id) => validIds.has(id)), raw).toBe(true);
    }
  });

  it('patches and removes query parameters without dropping unrelated ones', () => {
    const updated = updateSearchParams('?utm=winter&place=harbin', {
      versus: ['lhasa', 'sanya'],
      trip: [{ id: 'harbin', days: 4 }],
    });
    const params = new URLSearchParams(updated);
    expect(params.get('utm')).toBe('winter');
    expect(params.get('place')).toBe('harbin');
    expect(params.get('vs')).toBe('lhasa,sanya');
    expect(params.get('trip')).toBe('harbin:4');
    const stripped = new URLSearchParams(updateSearchParams(`?${updated}`, { place: null, versus: null, trip: [] }));
    expect(stripped.get('place')).toBeNull();
    expect(stripped.get('vs')).toBeNull();
    expect(stripped.get('trip')).toBeNull();
    expect(stripped.get('utm')).toBe('winter');
  });

  it('builds a share link without the open destination sheet', () => {
    const search = buildShareSearch('?place=harbin&vs=harbin,sanya&trip=harbin:2', [{ id: 'harbin', days: 4 }]);
    const params = new URLSearchParams(search);
    expect(params.get('place')).toBeNull();
    expect(params.get('vs')).toBe('harbin,sanya');
    expect(params.get('trip')).toBe('harbin:4');
  });
});

describe('local trip storage', () => {
  it('reads and writes a sanitised trip', () => {
    const storage = memoryStorage();
    writeStoredTrip(storage, [{ id: 'sanya', days: 5 }, { id: 'harbin', days: 4 }]);
    expect(JSON.parse(storage.value[STORAGE_KEY])).toHaveLength(2);
    expect(readStoredTrip(storage, DESTINATIONS)).toEqual([
      { id: 'sanya', days: 5 },
      { id: 'harbin', days: 4 },
    ]);
  });

  it('survives corrupt or blocked storage', () => {
    const corrupt = memoryStorage({ [STORAGE_KEY]: '{broken json' });
    expect(readStoredTrip(corrupt, DESTINATIONS)).toEqual([]);
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readStoredTrip(blocked, DESTINATIONS)).toEqual([]);
    expect(() => writeStoredTrip(blocked, [])).not.toThrow();
    expect(readStoredTrip(null, DESTINATIONS)).toEqual([]);
  });

  it('lets an explicit URL trip override local storage, including an empty one', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify([{ id: 'harbin', days: 4 }]) });
    expect(resolveInitialTrip('', storage, DESTINATIONS)).toEqual([{ id: 'harbin', days: 4 }]);
    expect(resolveInitialTrip('?trip=sanya:5', storage, DESTINATIONS)).toEqual([{ id: 'sanya', days: 5 }]);
    expect(resolveInitialTrip('?trip=', storage, DESTINATIONS)).toEqual([]);
    expect(encodeTrip(normalizeTrip([{ id: 'sanya', days: 5 }], DESTINATIONS))).toBe('sanya:5');
  });

  it('has working media lookup helpers for the shared components', () => {
    expect(getPhoto({}, 'harbin', 'morning')).toBeUndefined();
  });
});
