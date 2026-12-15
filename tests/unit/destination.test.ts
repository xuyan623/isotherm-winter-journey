import { describe, expect, it } from 'vitest';
import {
  BACKDROP_CLICK_TOLERANCE,
  SWIPE_MAX_DURATION,
  SWIPE_MIN_DISTANCE,
  TENDENCY_ITEMS,
  TRANSPORT_ICON,
  TRIP_FULL_HINT,
  formatDestinationCounter,
  isDismissBlocked,
  isEditableTarget,
  momentIndex,
  neighborDestinationId,
  normalizeMomentIndex,
  resolveSwipe,
  stepMoment,
} from '../../src/features/destination/destination';

const PLACES = [{ id: 'harbin' }, { id: 'sanya' }, { id: 'hohhot' }, { id: 'chongqing' }];

describe('normalizeMomentIndex', () => {
  it('keeps indexes inside the given range', () => {
    expect(normalizeMomentIndex(0, 3)).toBe(0);
    expect(normalizeMomentIndex(1, 3)).toBe(1);
    expect(normalizeMomentIndex(2, 3)).toBe(2);
  });

  it('wraps forwards and backwards cyclically', () => {
    expect(normalizeMomentIndex(3, 3)).toBe(0);
    expect(normalizeMomentIndex(4, 3)).toBe(1);
    expect(normalizeMomentIndex(-1, 3)).toBe(2);
    expect(normalizeMomentIndex(-4, 3)).toBe(2);
    expect(normalizeMomentIndex(14, 14)).toBe(0);
    expect(normalizeMomentIndex(-15, 14)).toBe(13);
  });

  it('defaults to the three ISOTHERM moments', () => {
    expect(normalizeMomentIndex(5)).toBe(2);
    expect(normalizeMomentIndex(-1)).toBe(2);
  });

  it('falls back safely for invalid counts and numbers', () => {
    expect(normalizeMomentIndex(1, 0)).toBe(0);
    expect(normalizeMomentIndex(1, -3)).toBe(0);
    expect(normalizeMomentIndex(1, Number.NaN)).toBe(0);
    expect(normalizeMomentIndex(Number.NaN, 3)).toBe(0);
    expect(normalizeMomentIndex(Number.POSITIVE_INFINITY, 3)).toBe(0);
    expect(normalizeMomentIndex(1, Number.NEGATIVE_INFINITY)).toBe(0);
    expect(normalizeMomentIndex(2.9, 3)).toBe(2);
  });
});

describe('stepMoment', () => {
  it('moves forward through morning, afternoon and night', () => {
    expect(stepMoment('morning', 1)).toBe('afternoon');
    expect(stepMoment('afternoon', 1)).toBe('night');
  });

  it('loops across both boundaries', () => {
    expect(stepMoment('night', 1)).toBe('morning');
    expect(stepMoment('morning', -1)).toBe('night');
    expect(stepMoment('night', -1)).toBe('afternoon');
    expect(stepMoment('morning', -4)).toBe('night');
    expect(stepMoment('morning', -2)).toBe('afternoon');
    expect(stepMoment('afternoon', 6)).toBe('afternoon');
    expect(stepMoment('afternoon', 7)).toBe('night');
  });

  it('treats zero, NaN and fractional deltas predictably', () => {
    expect(stepMoment('night', 0)).toBe('night');
    expect(stepMoment('night', Number.NaN)).toBe('night');
    expect(stepMoment('morning', 1.9)).toBe('afternoon');
  });

  it('maps keys to their canonical order', () => {
    expect(momentIndex('morning')).toBe(0);
    expect(momentIndex('afternoon')).toBe(1);
    expect(momentIndex('night')).toBe(2);
  });
});

describe('neighborDestinationId', () => {
  it('steps to adjacent destinations', () => {
    expect(neighborDestinationId(PLACES, 'harbin', 1)).toBe('sanya');
    expect(neighborDestinationId(PLACES, 'hohhot', -1)).toBe('sanya');
  });

  it('wraps at both ends of the list', () => {
    expect(neighborDestinationId(PLACES, 'harbin', -1)).toBe('chongqing');
    expect(neighborDestinationId(PLACES, 'chongqing', 1)).toBe('harbin');
    expect(neighborDestinationId(PLACES, 'chongqing', 2)).toBe('sanya');
    expect(neighborDestinationId(PLACES, 'chongqing', 5)).toBe('harbin');
  });

  it('returns the same id when only one destination exists', () => {
    expect(neighborDestinationId([{ id: 'solo' }], 'solo', 1)).toBe('solo');
    expect(neighborDestinationId([{ id: 'solo' }], 'solo', -1)).toBe('solo');
  });

  it('returns null for missing, empty or unknown lists', () => {
    expect(neighborDestinationId([], 'harbin', 1)).toBeNull();
    expect(neighborDestinationId(PLACES, null, 1)).toBeNull();
    expect(neighborDestinationId(PLACES, undefined, 1)).toBeNull();
    expect(neighborDestinationId(PLACES, 'unknown', 1)).toBeNull();
  });

  it('ignores non-finite deltas without moving', () => {
    expect(neighborDestinationId(PLACES, 'sanya', Number.NaN)).toBe('sanya');
    expect(neighborDestinationId(PLACES, 'sanya', Number.POSITIVE_INFINITY)).toBe('sanya');
  });
});

describe('formatDestinationCounter', () => {
  it('zero-pads position and total', () => {
    expect(formatDestinationCounter(0, 14)).toEqual({ current: '01', total: '14' });
    expect(formatDestinationCounter(8, 14)).toEqual({ current: '09', total: '14' });
    expect(formatDestinationCounter(13, 14)).toEqual({ current: '14', total: '14' });
  });

  it('wraps out-of-range indexes and survives an empty list', () => {
    expect(formatDestinationCounter(14, 14)).toEqual({ current: '01', total: '14' });
    expect(formatDestinationCounter(-1, 14)).toEqual({ current: '14', total: '14' });
    expect(formatDestinationCounter(0, 0)).toEqual({ current: '00', total: '00' });
    expect(formatDestinationCounter(0, Number.NaN)).toEqual({ current: '00', total: '00' });
  });
});

describe('resolveSwipe', () => {
  it('maps horizontal swipes to previous / next', () => {
    expect(resolveSwipe({ startX: 300, startY: 300, endX: 200, endY: 304, durationMs: 220 })).toBe('next');
    expect(resolveSwipe({ startX: 100, startY: 300, endX: 220, endY: 296, durationMs: 240 })).toBe('previous');
  });

  it('ignores taps and movement under the threshold', () => {
    expect(resolveSwipe({ startX: 200, startY: 300, endX: 200, endY: 300, durationMs: 80 })).toBeNull();
    expect(resolveSwipe({ startX: 200, startY: 300, endX: 200 - (SWIPE_MIN_DISTANCE - 1), endY: 300, durationMs: 180 })).toBeNull();
    expect(resolveSwipe({ startX: 200, startY: 300, endX: 200 + (SWIPE_MIN_DISTANCE - 1), endY: 300, durationMs: 180 })).toBeNull();
  });

  it('accepts a clean swipe at exactly the minimum distance', () => {
    expect(resolveSwipe({ startX: 200, startY: 300, endX: 200 - SWIPE_MIN_DISTANCE, endY: 300, durationMs: 180 })).toBe('next');
    expect(resolveSwipe({ startX: 200, startY: 300, endX: 200 + SWIPE_MIN_DISTANCE, endY: 300, durationMs: 180 })).toBe('previous');
  });

  it('never hijacks vertical scrolling or diagonal drags', () => {
    expect(resolveSwipe({ startX: 200, startY: 500, endX: 188, endY: 300, durationMs: 220 })).toBeNull();
    expect(resolveSwipe({ startX: 200, startY: 300, endX: 100, endY: 395, durationMs: 220 })).toBeNull();
    expect(resolveSwipe({ startX: 200, startY: 300, endX: 100, endY: 300 - 90, durationMs: 220 })).toBeNull();
  });

  it('rejects slow drags, invalid durations and non-finite coordinates', () => {
    expect(resolveSwipe({ startX: 300, startY: 300, endX: 180, endY: 300, durationMs: SWIPE_MAX_DURATION + 1 })).toBeNull();
    expect(resolveSwipe({ startX: 300, startY: 300, endX: 180, endY: 300, durationMs: -5 })).toBeNull();
    expect(resolveSwipe({ startX: 300, startY: 300, endX: 180, endY: 300, durationMs: Number.NaN })).toBeNull();
    expect(resolveSwipe({ startX: 300, startY: 300, endX: 180, endY: 300 })).toBe('next');
    expect(resolveSwipe({ startX: Number.NaN, startY: 300, endX: 100, endY: 300, durationMs: 200 })).toBeNull();
    expect(resolveSwipe({ startX: 300, startY: 300, endX: 100, endY: Number.POSITIVE_INFINITY, durationMs: 200 })).toBeNull();
  });
});

describe('destination interaction vocabulary', () => {
  it('keeps a short, explicit capacity notice for the in-dialog live region', () => {
    expect(TRIP_FULL_HINT).toBe('登机牌最多 4 站，先取下一枚印章再添');
    expect(TRIP_FULL_HINT.length).toBeLessThanOrEqual(24);
  });

  it('maps transport modes to the shared line icons', () => {
    expect(TRANSPORT_ICON).toEqual({ flight: 'plane', rail: 'train', road: 'road' });
  });

  it('lists the four editorial tendencies in reading order', () => {
    expect(TENDENCY_ITEMS.map((item) => item.label)).toEqual(['人气', '松弛', '出片', '逛吃']);
    expect(TENDENCY_ITEMS.map((item) => item.key)).toEqual(['crowd', 'calm', 'photo', 'food']);
  });

  it('keeps backdrop clicks tolerant of only tiny pointer jitter', () => {
    expect(BACKDROP_CLICK_TOLERANCE).toBeGreaterThan(0);
    expect(BACKDROP_CLICK_TOLERANCE).toBeLessThan(SWIPE_MIN_DISTANCE);
  });

  it('reports false for non-DOM targets without touching browser globals', () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isDismissBlocked(null)).toBe(false);
  });
});

