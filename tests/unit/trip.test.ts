import { describe, expect, it } from 'vitest';
import { MAX_STOP_DAYS, MAX_TRIP_STOPS, MIN_STOP_DAYS } from '../../src/data/taxonomy';
import {
  POSTER_FILENAME,
  POSTER_HEIGHT,
  POSTER_SMALL_PRINT,
  POSTER_WIDTH,
  buildPosterModel,
  deriveTicketSerial,
  fitSingleLine,
  formatIssueDate,
  layoutPoster,
  posterFont,
  renderTripPoster,
} from '../../src/lib/poster';
import {
  decodeTrip,
  encodeTrip,
  formatTripBudget,
  formatTripTempRange,
  isTripFull,
  moveStop,
  normalizeTrip,
  removeStop,
  setStopDays,
  summarizeTrip,
  temperaturePosition,
  toggleStop,
} from '../../src/lib/trip';
import type { Destination, TripStop } from '../../src/types/domain';

function makeDestination(overrides: Partial<Destination> & Pick<Destination, 'id' | 'name'>): Destination {
  return {
    shortName: overrides.name,
    region: '测试地区',
    seal: '冬',
    coordinates: [100, 30],
    accent: 'ice',
    atmosphere: 'snow',
    moods: ['snow'],
    invite: '去一处冬境',
    winter: { low: -10, high: 0 },
    dailyBudget: { low: 500, high: 1000 },
    recommendedDays: 4,
    access: ['flight'],
    scores: { crowd: 3, calm: 3, photo: 3, food: 3 },
    moments: {
      morning: { caption: '晨光', photoBrief: '清晨雪景' },
      afternoon: { caption: '午后', photoBrief: '午后雪景' },
      night: { caption: '夜色', photoBrief: '夜间灯火' },
    },
    experiences: [{ label: '落雪', icon: 'snow' }],
    packing: ['厚外套'],
    climateSource: '测试气候参考',
    ...overrides,
  };
}

const HARBIN = makeDestination({
  id: 'harbin',
  name: '哈尔滨',
  region: '黑龙江 · 哈尔滨',
  seal: '冰',
  accent: 'ice',
  winter: { low: -24, high: -10 },
  dailyBudget: { low: 450, high: 900 },
  recommendedDays: 4,
});
const SANYA = makeDestination({
  id: 'sanya',
  name: '三亚',
  seal: '暖',
  accent: 'gold',
  winter: { low: 18, high: 27 },
  dailyBudget: { low: 700, high: 1400 },
  recommendedDays: 5,
});
const HEMU = makeDestination({
  id: 'hemu',
  name: '阿勒泰·禾木',
  shortName: '禾木',
  region: '新疆 · 阿勒泰',
  seal: '雪',
  accent: 'cobalt',
  winter: { low: -32, high: -14 },
  dailyBudget: { low: 600, high: 1200 },
  recommendedDays: 3,
});
const XISHUANGBANNA = makeDestination({
  id: 'xishuangbanna',
  name: '西双版纳',
  shortName: '版纳',
  region: '云南 · 西双版纳',
  seal: '雨',
  accent: 'jade',
  winter: { low: 12, high: 26 },
  dailyBudget: { low: 500, high: 1000 },
  recommendedDays: 4,
});
const FRACTION = makeDestination({ id: 'fraction', name: '小数站', recommendedDays: 2.6, winter: { low: -5, high: 3 }, dailyBudget: { low: 100, high: 200 } });
const HIGH_RECOMMENDED = makeDestination({ id: 'highrec', name: '久留站', recommendedDays: 99, winter: { low: -2, high: 6 } });
const LOW_RECOMMENDED = makeDestination({ id: 'lowrec', name: '短停站', recommendedDays: -4, winter: { low: 0, high: 8 } });
const NAN_RECOMMENDED = makeDestination({ id: 'nanrec', name: '异常推荐', recommendedDays: Number.NaN });
const DESTINATIONS: Destination[] = [HARBIN, SANYA, HEMU, XISHUANGBANNA, FRACTION, HIGH_RECOMMENDED, LOW_RECOMMENDED, NAN_RECOMMENDED];
const FIXED_TIME = new Date(2027, 0, 15, 9, 30, 0);
const FOUR_STOPS: TripStop[] = [
  { id: 'hemu', days: 3 },
  { id: 'xishuangbanna', days: 2 },
  { id: 'harbin', days: 4 },
  { id: 'sanya', days: 5 },
];

describe('trip constants and normalization', () => {
  it('uses the taxonomy limits', () => {
    expect([MAX_TRIP_STOPS, MIN_STOP_DAYS, MAX_STOP_DAYS]).toEqual([4, 1, 8]);
  });

  it('returns an empty trip for non-array input', () => {
    for (const input of [null, undefined, 'harbin:4', 42, {}, true]) {
      expect(normalizeTrip(input, DESTINATIONS)).toEqual([]);
    }
  });

  it('keeps only known ids, dedupes first-wins and preserves input order', () => {
    const result = normalizeTrip(
      [
        { id: 'sanya', days: 3 },
        { id: 'ghost', days: 2 },
        null,
        'harbin',
        { id: 'harbin', days: 6 },
        { id: 'sanya', days: 7 },
        { id: 42, days: 2 },
        { id: 'hemu', days: 2 },
      ],
      DESTINATIONS,
    );
    expect(result).toEqual([
      { id: 'sanya', days: 3 },
      { id: 'harbin', days: 6 },
      { id: 'hemu', days: 2 },
    ]);
  });

  it('caps the trip at four stops after filtering invalid entries', () => {
    const result = normalizeTrip(
      [
        { id: 'ghost', days: 2 },
        { id: 'harbin', days: 1 },
        { id: 'sanya', days: 2 },
        { id: 'hemu', days: 3 },
        { id: 'xishuangbanna', days: 4 },
        { id: 'fraction', days: 5 },
      ],
      DESTINATIONS,
    );
    expect(result.map((stop) => stop.id)).toEqual(['harbin', 'sanya', 'hemu', 'xishuangbanna']);
    expect(result).toHaveLength(MAX_TRIP_STOPS);
  });

  it('rounds finite days, clamps them to 1..8 and falls back to recommendedDays', () => {
    const normalized = normalizeTrip(
      [
        { id: 'harbin', days: 2.4 },
        { id: 'sanya', days: 2.5 },
        { id: 'hemu', days: 0 },
        { id: 'xishuangbanna', days: -6 },
      ],
      DESTINATIONS,
    );
    expect(normalized.map((stop) => stop.days)).toEqual([2, 3, 1, 1]);
    expect(normalizeTrip([{ id: 'sanya', days: 99 }], DESTINATIONS)[0].days).toBe(8);
    expect(normalizeTrip([{ id: 'hemu', days: 8.4 }], DESTINATIONS)[0].days).toBe(8);
    expect(normalizeTrip([{ id: 'hemu', days: 1.4 }], DESTINATIONS)[0].days).toBe(1);
    for (const bad of [undefined, null, '3', true, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(normalizeTrip([{ id: 'sanya', days: bad }], DESTINATIONS)).toEqual([{ id: 'sanya', days: 5 }]);
    }
    expect(normalizeTrip([{ id: 'sanya' }], DESTINATIONS)).toEqual([{ id: 'sanya', days: 5 }]);
  });

  it('clamps and rounds recommendedDays when a stop is added without explicit days', () => {
    expect(normalizeTrip([{ id: 'fraction' }], DESTINATIONS)[0].days).toBe(3);
    expect(normalizeTrip([{ id: 'highrec' }], DESTINATIONS)[0].days).toBe(8);
    expect(normalizeTrip([{ id: 'lowrec' }], DESTINATIONS)[0].days).toBe(1);
    expect(normalizeTrip([{ id: 'nanrec' }], DESTINATIONS)[0].days).toBe(1);
  });

  it('does not mutate its input', () => {
    const input = Object.freeze([Object.freeze({ id: 'harbin', days: 9 }), Object.freeze({ id: 'ghost', days: 2 })]);
    expect(normalizeTrip(input, DESTINATIONS)).toEqual([{ id: 'harbin', days: 8 }]);
    expect(input[0].days).toBe(9);
  });
});

describe('trip encode and decode', () => {
  it('encodes stops as id:days pairs and an empty trip as an empty string', () => {
    expect(encodeTrip(FOUR_STOPS)).toBe('hemu:3,xishuangbanna:2,harbin:4,sanya:5');
    expect(encodeTrip([{ id: 'harbin', days: 4 }, { id: 'sanya', days: 5 }])).toBe('harbin:4,sanya:5');
    expect(encodeTrip([])).toBe('');
  });

  it('round-trips through encode and decode', () => {
    const canonical = normalizeTrip(FOUR_STOPS, DESTINATIONS);
    expect(decodeTrip(encodeTrip(canonical), DESTINATIONS)).toEqual(canonical);
    expect(decodeTrip(encodeTrip([]), DESTINATIONS)).toEqual([]);
  });

  it('accepts comma and whitespace separators', () => {
    expect(decodeTrip('harbin:4,sanya:5', DESTINATIONS)).toEqual([{ id: 'harbin', days: 4 }, { id: 'sanya', days: 5 }]);
   expect(decodeTrip('harbin:4   sanya:5\nhemu:3\txishuangbanna:2', DESTINATIONS)).toEqual(
      [
        { id: 'harbin', days: 4 },
        { id: 'sanya', days: 5 },
        { id: 'hemu', days: 3 },
        { id: 'xishuangbanna', days: 2 },
      ],
   );
    expect(decodeTrip('  harbin:4 ,  sanya:5 , ', DESTINATIONS)).toEqual([{ id: 'harbin', days: 4 }, { id: 'sanya', days: 5 }]);
    expect(decodeTrip('harbin:4，sanya:5', DESTINATIONS)).toEqual([{ id: 'harbin', days: 4 }, { id: 'sanya', days: 5 }]);
  });

  it('returns a valid normalised trip for malformed input without throwing', () => {
    for (const raw of [null, undefined, '', '   ', ',,,', 'garbage', 'harbin', ':4', 'harbin:', 'harbin:4:extra', '%%%']) {
      expect(() => decodeTrip(raw, DESTINATIONS)).not.toThrow();
      expect(decodeTrip(raw, DESTINATIONS)).toEqual([]);
    }
    expect(decodeTrip('harbin:4,,unknown:2,sanya:abc', DESTINATIONS)).toEqual([
      { id: 'harbin', days: 4 },
      { id: 'sanya', days: 5 },
    ]);
    expect(decodeTrip('harbin:Infinity', DESTINATIONS)).toEqual([{ id: 'harbin', days: 4 }]);
  });

  it('normalises duplicates, out-of-range days and excess stops during decode', () => {
    expect(
      decodeTrip('harbin:2,harbin:7,ghost:3,sanya:99,hemu:0,xishuangbanna:2.6,fraction:3', DESTINATIONS),
    ).toEqual([
      { id: 'harbin', days: 2 },
      { id: 'sanya', days: 8 },
      { id: 'hemu', days: 1 },
      { id: 'xishuangbanna', days: 3 },
    ]);
    expect(decodeTrip('fraction:2.5', DESTINATIONS)).toEqual([{ id: 'fraction', days: 3 }]);
  });
});

describe('isTripFull and toggleStop', () => {
  it('reports fullness from the stop count', () => {
    expect(isTripFull([])).toBe(false);
    expect(isTripFull(FOUR_STOPS.slice(0, 3))).toBe(false);
    expect(isTripFull(FOUR_STOPS)).toBe(true);
    expect(isTripFull([...FOUR_STOPS, { id: 'sanya', days: 1 }])).toBe(true);
  });

  it('adds a new stop with rounded, clamped recommendedDays', () => {
    const outcome = toggleStop([{ id: 'harbin', days: 4 }], 'sanya', DESTINATIONS);
    expect(outcome.result).toBe('added');
    expect(outcome.stops).toEqual([{ id: 'harbin', days: 4 }, { id: 'sanya', days: 5 }]);
    expect(toggleStop([], 'hemu', DESTINATIONS).stops).toEqual([{ id: 'hemu', days: 3 }]);
    expect(toggleStop([], 'fraction', DESTINATIONS).stops).toEqual([{ id: 'fraction', days: 3 }]);
    expect(toggleStop([], 'highrec', DESTINATIONS).stops).toEqual([{ id: 'highrec', days: 8 }]);
    expect(toggleStop([], 'lowrec', DESTINATIONS).stops).toEqual([{ id: 'lowrec', days: 1 }]);
    expect(toggleStop([], 'nanrec', DESTINATIONS).stops).toEqual([{ id: 'nanrec', days: 1 }]);
  });

  it('removes an existing stop, including when the trip is full', () => {
    const stops: TripStop[] = [{ id: 'harbin', days: 4 }, { id: 'sanya', days: 5 }];
    const removed = toggleStop(stops, 'harbin', DESTINATIONS);
    expect(removed.result).toBe('removed');
    expect(removed.stops).toEqual([{ id: 'sanya', days: 5 }]);
    expect(removed.stops).not.toBe(stops);
    expect(stops).toHaveLength(2);

    const fromFull = toggleStop(FOUR_STOPS, 'hemu', DESTINATIONS);
    expect(fromFull.result).toBe('removed');
    expect(fromFull.stops.map((stop) => stop.id)).toEqual(['xishuangbanna', 'harbin', 'sanya']);
  });

  it('returns the original stops when the trip is full or the id is unknown', () => {
    const full = toggleStop(FOUR_STOPS, 'fraction', DESTINATIONS);
    expect(full.result).toBe('full');
    expect(full.stops).toBe(FOUR_STOPS);
    expect(full.stops).toEqual(FOUR_STOPS);

    const stops: TripStop[] = [{ id: 'harbin', days: 4 }];
    const unchanged = toggleStop(stops, 'ghost', DESTINATIONS);
    expect(unchanged.result).toBe('unchanged');
    expect(unchanged.stops).toBe(stops);
    const fullUnknown = toggleStop(FOUR_STOPS, 'ghost', DESTINATIONS);
    expect(fullUnknown.result).toBe('unchanged');
    expect(fullUnknown.stops).toBe(FOUR_STOPS);
  });
});

describe('setStopDays, moveStop and removeStop', () => {
  const base: TripStop[] = [{ id: 'harbin', days: 4 }, { id: 'sanya', days: 5 }, { id: 'hemu', days: 3 }];

  it('updates days with rounding and clamping while preserving order', () => {
    const raised = setStopDays(base, 'sanya', 6);
    expect(raised).toEqual([{ id: 'harbin', days: 4 }, { id: 'sanya', days: 6 }, { id: 'hemu', days: 3 }]);
    expect(raised.map((stop) => stop.id)).toEqual(['harbin', 'sanya', 'hemu']);
    expect(setStopDays(base, 'harbin', 0.2)).toEqual([{ id: 'harbin', days: 1 }, { id: 'sanya', days: 5 }, { id: 'hemu', days: 3 }]);
    expect(setStopDays(base, 'harbin', 42)).toEqual([{ id: 'harbin', days: 8 }, { id: 'sanya', days: 5 }, { id: 'hemu', days: 3 }]);
    expect(setStopDays(base, 'hemu', 4.6)[2].days).toBe(5);
    expect(setStopDays(base, 'hemu', -3)[2].days).toBe(1);
  });

  it('leaves stops untouched for unknown ids, non-finite days and no-op values', () => {
    expect(setStopDays(base, 'ghost', 3)).toBe(base);
    expect(setStopDays(base, 'harbin', Number.NaN)).toBe(base);
    expect(setStopDays(base, 'harbin', Number.POSITIVE_INFINITY)).toBe(base);
    expect(setStopDays(base, 'harbin', 4)).toBe(base);
    expect(base[0].days).toBe(4);
    expect(setStopDays(base, 'harbin', 5)[0]).not.toBe(base[0]);
  });

  it('moves stops with its neighbour and returns a new array without mutating the input', () => {
    const down = moveStop(base, 0, 1);
    expect(down.map((stop) => stop.id)).toEqual(['sanya', 'harbin', 'hemu']);
    expect(down).not.toBe(base);
    expect(base.map((stop) => stop.id)).toEqual(['harbin', 'sanya', 'hemu']);
    const up = moveStop(base, 2, -1);
    expect(up.map((stop) => stop.id)).toEqual(['harbin', 'hemu', 'sanya']);
    expect(up[1]).toBe(base[2]);
  });

  it('returns the original array for out-of-range moves', () => {
    expect(moveStop(base, 0, -1)).toBe(base);
    expect(moveStop(base, 2, 1)).toBe(base);
    expect(moveStop(base, -1, 1)).toBe(base);
    expect(moveStop(base, 3, -1)).toBe(base);
    expect(moveStop(base, 1.5, 1)).toBe(base);
    expect(moveStop(base, Number.NaN, 1)).toBe(base);
    expect(moveStop([], 0, 1)).toEqual([]);
    expect(moveStop([{ id: 'harbin', days: 4 }], 0, 1)).toEqual([{ id: 'harbin', days: 4 }]);
    expect(moveStop(base, 1, 0 as unknown as -1 | 1)).toBe(base);
  });

  it('removes one stop without touching the original array', () => {
    const next = removeStop(base, 'sanya');
    expect(next).toEqual([{ id: 'harbin', days: 4 }, { id: 'hemu', days: 3 }]);
    expect(next).not.toBe(base);
    expect(base).toHaveLength(3);
    expect(removeStop(base, 'ghost')).toEqual(base);
    expect(removeStop(base, 'ghost')).not.toBe(base);
  });
});

describe('summarizeTrip and formatting helpers', () => {
  it('totals budget, days and temperature span for a four-stop trip', () => {
    const summary = summarizeTrip(FOUR_STOPS, DESTINATIONS);
    expect(summary.count).toBe(4);
    expect(summary.totalDays).toBe(14);
    expect(summary.budgetLow).toBe(8100);
    expect(summary.budgetHigh).toBe(16200);
    expect(summary.tempLow).toBe(-32);
    expect(summary.tempHigh).toBe(27);
    expect(summary.tempSpan).toBe(59);
    expect(summary.stops.map((stop) => ({ id: stop.destination.id, days: stop.days, low: stop.budgetLow, high: stop.budgetHigh }))).toEqual([
      { id: 'hemu', days: 3, low: 1800, high: 3600 },
      { id: 'xishuangbanna', days: 2, low: 1000, high: 2000 },
      { id: 'harbin', days: 4, low: 1800, high: 3600 },
      { id: 'sanya', days: 5, low: 3500, high: 7000 },
    ]);
    expect(summary.stops[0].destination).toBe(HEMU);
  });

  it('filters invalid stops, dedupes first-wins and preserves order', () => {
    const summary = summarizeTrip(
      [
        { id: 'ghost', days: 3 },
        { id: 'sanya', days: 2 },
        { id: 'harbin', days: 99 },
        { id: 'sanya', days: 7 },
        { id: 'hemu', days: 0 },
        { id: 'xishuangbanna', days: 4 },
        { id: 'harbin', days: 1 },
      ],
      DESTINATIONS,
    );
    expect(summary.stops.map((stop) => `${stop.destination.id}:${stop.days}`)).toEqual([
      'sanya:2',
      'harbin:8',
      'hemu:1',
      'xishuangbanna:4',
    ]);
    expect(summary.count).toBe(4);
    expect(summary.totalDays).toBe(15);
    expect(summary.budgetLow).toBe(700 * 2 + 450 * 8 + 600 * 1 + 500 * 4);
    expect(summary.budgetHigh).toBe(1400 * 2 + 900 * 8 + 1200 * 1 + 1000 * 4);
    expect(summary.tempLow).toBe(-32);
    expect(summary.tempHigh).toBe(27);
  });

  it('handles a single stop and an all-zero empty trip', () => {
    const single = summarizeTrip([{ id: 'harbin', days: 2 }], DESTINATIONS);
    expect(single.count).toBe(1);
    expect(single.totalDays).toBe(2);
    expect(single.budgetLow).toBe(900);
    expect(single.budgetHigh).toBe(1800);
    expect(single.tempLow).toBe(-24);
    expect(single.tempHigh).toBe(-10);
    expect(single.tempSpan).toBe(14);

    const empty = { stops: [], count: 0, totalDays: 0, budgetLow: 0, budgetHigh: 0, tempLow: 0, tempHigh: 0, tempSpan: 0 };
    expect(summarizeTrip([], DESTINATIONS)).toEqual(empty);
    expect(summarizeTrip([{ id: 'ghost', days: 4 }], DESTINATIONS)).toEqual(empty);
  });

  it('formats budget and temperature ranges through the shared format helpers', () => {
    const summary = summarizeTrip(FOUR_STOPS, DESTINATIONS);
    expect(formatTripBudget(summary)).toBe('¥8,100–¥16,200');
    expect(formatTripTempRange(summary)).toBe('−32°~+27°');
    expect(formatTripBudget({ budgetLow: 0, budgetHigh: 0 })).toBe('¥0–¥0');
    expect(formatTripTempRange({ tempLow: 0, tempHigh: 0 })).toBe('0°~0°');
  });

  it('maps temperatures onto the 0..1 band with safe degenerate fallbacks', () => {
    expect(temperaturePosition(-32, -32, 27)).toBe(0);
    expect(temperaturePosition(27, -32, 27)).toBe(1);
    expect(temperaturePosition(-2.5, -32, 27)).toBeCloseTo(0.5, 5);
    expect(temperaturePosition(-99, -32, 27)).toBe(0);
    expect(temperaturePosition(99, -32, 27)).toBe(1);
    expect(temperaturePosition(10, 10, 10)).toBe(0.5);
    expect(temperaturePosition(Number.NaN, -32, 27)).toBe(0.5);
    expect(temperaturePosition(5, 20, 10)).toBe(0.5);
  });
});

describe('poster helpers (no canvas required)', () => {
  it('exports the fixed canvas dimensions and print copy', () => {
    expect([POSTER_WIDTH, POSTER_HEIGHT]).toEqual([1080, 1350]);
    expect(POSTER_FILENAME).toBe('isotherm-ticket.png');
    expect(POSTER_SMALL_PRINT).toBe('人均估算 · 不含出发地往返大交通 · 非报价');
    expect(POSTER_SMALL_PRINT).toContain('非报价');
  });

  it('builds font shorthands with Noto Serif SC 900 and Noto Sans SC', () => {
    const serif = posterFont(900, 148, 'serif');
    expect(serif.startsWith('900 148px')).toBe(true);
    expect(serif).toContain('"Noto Serif SC"');
    const sans = posterFont(600, 19, 'sans');
    expect(sans.startsWith('600 19px')).toBe(true);
    expect(sans).toContain('"Noto Sans SC Variable"');
    expect(sans).toContain('"Noto Sans SC"');
  });

  it('derives deterministic, time-bound serials and issue dates', () => {
    const serial = deriveTicketSerial(FIXED_TIME, FOUR_STOPS);
    expect(serial).toMatch(/^ISW-2027-[0-9A-Z]{4}$/);
    expect(deriveTicketSerial(new Date(FIXED_TIME.getTime()), FOUR_STOPS)).toBe(serial);
    expect(deriveTicketSerial(new Date(2027, 0, 15, 9, 30, 1), FOUR_STOPS)).not.toBe(serial);
    expect(deriveTicketSerial(new Date(2028, 0, 15, 9, 30, 0), FOUR_STOPS)).toMatch(/^ISW-2028-[0-9A-Z]{4}$/);
    expect(deriveTicketSerial(FIXED_TIME, FOUR_STOPS.slice(0, 3))).not.toBe(serial);
    expect(deriveTicketSerial(FIXED_TIME, [])).toMatch(/^ISW-2027-[0-9A-Z]{4}$/);
    const codes = new Set(Array.from({ length: 24 }, (_, index) => deriveTicketSerial(new Date(2027, 0, 15, 9, 30, index), FOUR_STOPS)));
    expect(codes.size).toBe(24);
    expect(formatIssueDate(FIXED_TIME)).toBe('2027.01.15');
    expect(formatIssueDate(new Date(2026, 11, 3, 23, 59))).toBe('2026.12.03');
    expect(formatIssueDate(new Date('invalid'))).toBe('—');
  });

  it('builds the printed model for a full trip', () => {
    const model = buildPosterModel({ stops: FOUR_STOPS, destinations: DESTINATIONS, generatedAt: FIXED_TIME });
    expect(model.empty).toBe(false);
    expect(model.stops.map((stop) => stop.name)).toEqual(['阿勒泰·禾木', '西双版纳', '哈尔滨', '三亚']);
    expect(model.stops.map((stop) => stop.seal)).toEqual(['雪', '雨', '冰', '暖']);
    expect(model.stops.map((stop) => stop.accent)).toEqual(['cobalt', 'jade', 'ice', 'gold']);
    expect(model.stops.map((stop) => stop.days)).toEqual([3, 2, 4, 5]);
    expect(model.serial).toBe(deriveTicketSerial(FIXED_TIME, FOUR_STOPS));
    expect(model.issueDate).toBe('2027.01.15');
    expect(model.totalDaysText).toBe('14');
    expect(model.stopCountText).toBe('4');
    expect(model.budgetText).toBe('¥8,100–¥16,200');
    expect(model.tempRangeText).toBe('−32°~+27°');
    expect(model.coldText).toBe('−32°');
    expect(model.warmText).toBe('+27°');
    expect(model.spanText).toBe('59°');
    expect(model.smallPrint).toBe(POSTER_SMALL_PRINT);
    expect(model.summary.count).toBe(4);
    expect(model.summary.totalDays).toBe(14);
  });

  it('sanitises invalid stops in the printed model and keeps empties graceful', () => {
    const model = buildPosterModel({
      stops: [
        { id: 'ghost', days: 3 },
        { id: 'harbin', days: 99 },
        { id: 'harbin', days: 2 },
        { id: 'sanya', days: 0 },
      ],
      destinations: DESTINATIONS,
      generatedAt: FIXED_TIME,
    });
    expect(model.stops.map((stop) => `${stop.name}:${stop.days}`)).toEqual(['哈尔滨:8', '三亚:1']);
    expect(model.summary.totalDays).toBe(9);
    expect(model.budgetText).toBe('¥4,300–¥8,600');
    expect(model.tempRangeText).toBe('−24°~+27°');
    expect(model.spanText).toBe('51°');

    const empty = buildPosterModel({ stops: [], destinations: DESTINATIONS, generatedAt: FIXED_TIME });
    expect(empty.empty).toBe(true);
    expect(empty.stops).toEqual([]);
    expect(empty.totalDaysText).toBe('0');
    expect(empty.stopCountText).toBe('0');
    expect(empty.budgetText).toBe('—');
    expect(empty.tempRangeText).toBe('—');
    expect(empty.coldText).toBe('—');
    expect(empty.warmText).toBe('—');
    expect(empty.spanText).toBe('—');
    expect(empty.serial).toBe(deriveTicketSerial(FIXED_TIME, []));
    expect(empty.summary).toEqual({ stops: [], count: 0, totalDays: 0, budgetLow: 0, budgetHigh: 0, tempLow: 0, tempHigh: 0, tempSpan: 0 });
  });

  it('fits destination names by shrinking first and only then ellipsising', () => {
    const measure = (text: string, size: number) => Array.from(text).length * size;
    const hemu = fitSingleLine('阿勒泰·禾木', { maxWidth: 518, maxSize: 56, minSize: 34, measure });
    expect(hemu).toEqual({ text: '阿勒泰·禾木', fontSize: 56, width: 336, truncated: false });
    const xishuangbanna = fitSingleLine('西双版纳', { maxWidth: 518, maxSize: 56, minSize: 34, measure });
    expect(xishuangbanna.truncated).toBe(false);
    expect(xishuangbanna.fontSize).toBe(56);
    expect(xishuangbanna.width).toBe(224);
    const longName = '香格里拉·梅里雪山观景台';
    const shrunk = fitSingleLine(longName, { maxWidth: 518, maxSize: 56, minSize: 34, measure });
    expect(shrunk.truncated).toBe(false);
    expect(shrunk.text).toBe(longName);
    expect(shrunk.fontSize).toBeLessThan(56);
    expect(shrunk.fontSize).toBeGreaterThanOrEqual(34);
    expect(shrunk.width).toBeLessThanOrEqual(518);
    const tooLong = '一个特别特别特别特别特别特别长的冬境目的地名字';
    const ellipsised = fitSingleLine(tooLong, { maxWidth: 518, maxSize: 56, minSize: 34, measure });
    expect(ellipsised.truncated).toBe(true);
    expect(ellipsised.text.endsWith('…')).toBe(true);
    expect(ellipsised.fontSize).toBe(34);
    expect(ellipsised.width).toBeLessThanOrEqual(518);
    expect(fitSingleLine('', { maxWidth: 518, maxSize: 56, minSize: 34, measure })).toEqual({ text: '', fontSize: 56, width: 0, truncated: false });
  });

  it('lays out one to four stop rows inside the ticket without overlap', () => {
    for (let count = 1; count <= 4; count += 1) {
      const model = buildPosterModel({ stops: FOUR_STOPS.slice(0, count), destinations: DESTINATIONS, generatedAt: FIXED_TIME });
      const before = JSON.stringify(model.stops);
      const layout = layoutPoster(model);
      expect(JSON.stringify(model.stops)).toBe(before);
      expect(layout.empty).toBe(false);
      expect(layout.rows).toHaveLength(count);
      expect(layout.rows.map((row) => row.id)).toEqual(model.stops.map((stop) => stop.id));
      const listCenter = layout.list.y + layout.list.height / 2;
      const firstCenter = layout.rows[0].centerY;
      const lastCenter = layout.rows[count - 1].centerY;
      expect((firstCenter + lastCenter) / 2).toBeCloseTo(listCenter, 6);
      layout.rows.forEach((row, index) => {
        expect(row.index).toBe(index);
        expect(row.top).toBeGreaterThanOrEqual(layout.list.y);
        expect(row.top + row.height).toBeLessThanOrEqual(layout.list.y + layout.list.height);
        expect(row.top + row.height).toBeLessThanOrEqual(layout.main.height);
        if (index > 0) {
          const previous = layout.rows[index - 1];
          expect(row.top).toBeGreaterThanOrEqual(previous.top + previous.height);
        }
        for (const box of [row.ordinalBox, row.sealBox, row.nameBox, row.daysBox]) {
          expect(box.x).toBeGreaterThanOrEqual(64);
          expect(box.x + box.width).toBeLessThanOrEqual(864);
          expect(box.y).toBeGreaterThanOrEqual(row.top);
          expect(box.y + box.height).toBeLessThanOrEqual(row.top + row.height);
        }
        expect(row.ordinalBox.x + row.ordinalBox.width).toBeLessThanOrEqual(row.sealBox.x);
        expect(row.sealBox.x + row.sealBox.width).toBeLessThan(row.nameBox.x);
        expect(row.nameBox.x + row.nameBox.width).toBeLessThan(row.daysBox.x);
        expect(row.nameFontMax).toBeGreaterThanOrEqual(row.nameFontMin);
        const nameLength = Array.from(model.stops[index].name).length;
        expect(nameLength * row.nameFontMax).toBeLessThanOrEqual(row.nameBox.width);
      });
    }
  });

  it('lays out the empty placeholder and keeps stub geometry inside the ticket', () => {
    const emptyModel = buildPosterModel({ stops: [], destinations: DESTINATIONS, generatedAt: FIXED_TIME });
    const layout = layoutPoster(emptyModel);
    expect(layout.empty).toBe(true);
    expect(layout.rows).toEqual([]);
    expect(layout.placeholder).toEqual(layout.list);
    const { ticket, main, stub } = layout;
    expect(ticket.width).toBe(928);
    expect(ticket.height).toBe(1152);
    expect(main.height).toBe(ticket.perfY);
    expect(stub.y).toBe(ticket.perfY);
    expect(stub.y + stub.height).toBe(ticket.height);
    expect(stub.y).toBeGreaterThan(main.height - 1);
    expect(layout.placeholder.x).toBe(64);
    expect(layout.placeholder.x + layout.placeholder.width).toBe(864);
    expect(layout.placeholder.y).toBeGreaterThanOrEqual(layout.list.y);
    expect(layout.placeholder.y + layout.placeholder.height).toBeLessThanOrEqual(layout.list.y + layout.list.height);
    expect(layout.smallPrintBox.y).toBeGreaterThan(layout.temperatureTrack.y + layout.temperatureTrack.height);
    for (const box of [layout.temperatureTrack, layout.smallPrintBox]) {
     expect(box.x).toBeGreaterThanOrEqual(64);
     expect(box.x + box.width).toBeLessThanOrEqual(864);
     expect(box.y).toBeGreaterThanOrEqual(ticket.perfY);
     expect(box.y + box.height).toBeLessThanOrEqual(ticket.height - 16);
   }
  });

  it('rejects with an Error instead of crashing when no DOM canvas exists', async () => {
    await expect(renderTripPoster({ stops: [], destinations: DESTINATIONS })).rejects.toBeInstanceOf(Error);
    await expect(renderTripPoster({ stops: FOUR_STOPS, destinations: DESTINATIONS, generatedAt: FIXED_TIME })).rejects.toThrow('当前环境不支持票据绘制');
  });
});
