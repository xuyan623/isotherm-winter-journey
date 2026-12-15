import { describe, expect, it } from 'vitest';
import { DESTINATIONS, DESTINATION_MAP } from '../../src/data/destinations';
import { SITE } from '../../src/data/taxonomy';
import {
  SPLIT_LIMITS,
  TEMPERATURE_BAR_AXIS,
  TENDENCY_MAX,
  getCompareRows,
  getDuelPhoto,
  normalizeDuelPair,
  selectDuelSide,
  swapDuelPair,
  temperatureStrength,
} from '../../src/features/compare/duelModel';
import { formatBudget, signedTemp } from '../../src/lib/format';
import type { MediaEntry } from '../../src/types/domain';

const DEFAULT_PAIR: [string, string] = ['harbin', 'sanya'];

describe('normalizeDuelPair', () => {
  it('keeps any valid, distinct pair verbatim, including non-default order', () => {
    expect(normalizeDuelPair(['sanya', 'harbin'], DESTINATIONS)).toEqual(['sanya', 'harbin']);
    expect(normalizeDuelPair(['mohe', 'xiamen'], DESTINATIONS)).toEqual(['mohe', 'xiamen']);
    expect(normalizeDuelPair(['harbin', 'sanya'], DESTINATIONS)).toEqual(DEFAULT_PAIR);
  });

  it('falls back to SITE.defaultVersus for identical or unknown ids', () => {
    expect(normalizeDuelPair(['harbin', 'harbin'], DESTINATIONS)).toEqual(SITE.defaultVersus);
    expect(normalizeDuelPair(['sanya', 'sanya'], DESTINATIONS)).toEqual(SITE.defaultVersus);
    expect(normalizeDuelPair(['atlantis', 'harbin'], DESTINATIONS)).toEqual(SITE.defaultVersus);
    expect(normalizeDuelPair(['harbin', 'atlantis'], DESTINATIONS)).toEqual(SITE.defaultVersus);
    expect(normalizeDuelPair(['atlantis', 'nowhere'], DESTINATIONS)).toEqual(SITE.defaultVersus);
  });

  it('falls back to the first two destinations when the default pair is unavailable', () => {
    const catalogue = DESTINATIONS.filter((destination) => destination.id !== 'harbin' && destination.id !== 'sanya');
    expect(normalizeDuelPair(['harbin', 'sanya'], catalogue)).toEqual([catalogue[0].id, catalogue[1].id]);
    expect(normalizeDuelPair(['harbin', 'sanya'], [DESTINATIONS[0], DESTINATIONS[1], DESTINATIONS[2]], ['atlantis', 'nowhere'])).toEqual([
      DESTINATIONS[0].id,
      DESTINATIONS[1].id,
    ]);
  });

  it('tolerates malformed input shapes and honours a custom valid fallback', () => {
    expect(normalizeDuelPair(null, DESTINATIONS)).toEqual(DEFAULT_PAIR);
    expect(normalizeDuelPair(undefined, DESTINATIONS)).toEqual(DEFAULT_PAIR);
    expect(normalizeDuelPair([], DESTINATIONS)).toEqual(DEFAULT_PAIR);
    expect(normalizeDuelPair(['harbin'], DESTINATIONS)).toEqual(DEFAULT_PAIR);
    expect(normalizeDuelPair([42, 'harbin'], DESTINATIONS)).toEqual(DEFAULT_PAIR);
    expect(normalizeDuelPair(['harbin', 7], DESTINATIONS)).toEqual(DEFAULT_PAIR);
    expect(normalizeDuelPair(['harbin', 'harbin'], DESTINATIONS, ['dali', 'tengchong'])).toEqual(['dali', 'tengchong']);
  });

  it('degrades safely without throwing for tiny catalogues', () => {
    expect(normalizeDuelPair(null, [])).toEqual(['', '']);
    expect(normalizeDuelPair(['harbin', 'sanya'], [DESTINATIONS[0]])).toEqual(['mohe', 'mohe']);
  });
});

describe('swapDuelPair', () => {
  it('exchanges both sides and returns a fresh tuple without mutating the input', () => {
    const original: [string, string] = ['mohe', 'dali'];
    const swapped = swapDuelPair(original);
    expect(swapped).toEqual(['dali', 'mohe']);
    expect(original).toEqual(['mohe', 'dali']);
    expect(swapped).not.toBe(original);
    expect(swapDuelPair(swapped)).toEqual(original);
  });
});

describe('selectDuelSide', () => {
  it('replaces only the chosen side when picking a third destination', () => {
    expect(selectDuelSide(DEFAULT_PAIR, 'left', 'dali')).toEqual(['dali', 'sanya']);
    expect(selectDuelSide(DEFAULT_PAIR, 'right', 'mohe')).toEqual(['harbin', 'mohe']);
  });

  it('swaps both sides when one select chooses the id already shown on the other side', () => {
    expect(selectDuelSide(DEFAULT_PAIR, 'left', 'sanya')).toEqual(['sanya', 'harbin']);
    expect(selectDuelSide(DEFAULT_PAIR, 'right', 'harbin')).toEqual(['sanya', 'harbin']);
  });

  it('is a no-op when the same destination is chosen again', () => {
    expect(selectDuelSide(DEFAULT_PAIR, 'left', 'harbin')).toEqual(DEFAULT_PAIR);
    expect(selectDuelSide(DEFAULT_PAIR, 'right', 'sanya')).toEqual(DEFAULT_PAIR);
  });

  it('never leaves duplicate sides for any catalogue choice', () => {
    const start: [string, string] = ['tengchong', 'changbaishan'];
    for (const destination of DESTINATIONS) {
      for (const side of ['left', 'right'] as const) {
        const next = selectDuelSide(start, side, destination.id);
        expect(next[0]).not.toBe(next[1]);
        expect(DESTINATION_MAP[next[0]]).toBeDefined();
        expect(DESTINATION_MAP[next[1]]).toBeDefined();
        if (destination.id !== start[0] && destination.id !== start[1]) {
          expect(next[side === 'left' ? 0 : 1]).toBe(destination.id);
        }
      }
    }
  });
});

describe('getDuelPhoto', () => {
  const stub = (key: string) => ({ key }) as MediaEntry;
  const media: Record<string, MediaEntry> = {
    'harbin-morning': stub('harbin-morning'),
    'harbin-afternoon': stub('harbin-afternoon'),
    'sanya-afternoon': stub('sanya-afternoon'),
    'sanya-morning': stub('sanya-morning'),
    'mohe-morning': stub('mohe-morning'),
    'dali-afternoon': stub('dali-afternoon'),
  };

  it('prefers morning on the left and afternoon on the right', () => {
    expect(getDuelPhoto(media, 'harbin', 'left')?.key).toBe('harbin-morning');
    expect(getDuelPhoto(media, 'sanya', 'right')?.key).toBe('sanya-afternoon');
  });

  it('falls back to the sibling moment and tolerates missing photos', () => {
    expect(getDuelPhoto(media, 'dali', 'left')?.key).toBe('dali-afternoon');
    expect(getDuelPhoto(media, 'mohe', 'right')?.key).toBe('mohe-morning');
    expect(getDuelPhoto(media, 'nowhere', 'left')).toBeUndefined();
    expect(getDuelPhoto({}, 'harbin', 'right')).toBeUndefined();
  });
});

describe('getCompareRows — real destination data', () => {
  const left = DESTINATION_MAP.harbin;
  const right = DESTINATION_MAP.sanya;
  const rows = getCompareRows(left, right);
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));

  it('returns the seven rows in display order with zone separation', () => {
    expect(rows.map((row) => row.id)).toEqual(['temperature', 'budget', 'days', 'crowd', 'calm', 'photo', 'food']);
    expect(rows.map((row) => row.label)).toEqual(['参考温区', '人均日预算', '建议停留', '人气', '松弛', '出片', '逛吃']);
    expect(rows.filter((row) => row.zone === 'reference').map((row) => row.id)).toEqual(['temperature', 'budget', 'days']);
    expect(rows.filter((row) => row.zone === 'editorial').map((row) => row.id)).toEqual(['crowd', 'calm', 'photo', 'food']);
    for (const row of rows) {
      expect(row.left.text.length).toBeGreaterThan(0);
      expect(row.right.text.length).toBeGreaterThan(0);
      expect(row.left.strength).toBeGreaterThanOrEqual(0);
      expect(row.left.strength).toBeLessThanOrEqual(1);
      expect(row.right.strength).toBeGreaterThanOrEqual(0);
      expect(row.right.strength).toBeLessThanOrEqual(1);
    }
  });

  it('formats both reference temperature bands from winter.low/high', () => {
    expect(byId.temperature.left.text).toBe('−24° ~ −12°');
    expect(byId.temperature.right.text).toBe('+20° ~ +27°');
    expect(byId.temperature.left.text).toBe(`${signedTemp(left.winter.low)} ~ ${signedTemp(left.winter.high)}`);
    expect(byId.temperature.right.text).toBe(`${signedTemp(right.winter.low)} ~ ${signedTemp(right.winter.high)}`);
    expect(byId.temperature.left.strength).toBeCloseTo(temperatureStrength(left.winter), 10);
    expect(byId.temperature.right.strength).toBeCloseTo(temperatureStrength(right.winter), 10);
  });

  it('formats daily budgets with formatBudget, marks them as estimates and scales bars by upper bound', () => {
    expect(byId.budget.left.text).toBe(formatBudget(left.dailyBudget));
    expect(byId.budget.left.text).toBe('¥800–¥1,300');
    expect(byId.budget.right.text).toBe(formatBudget(right.dailyBudget));
    expect(byId.budget.right.text).toBe('¥1,100–¥1,700');
    expect(byId.budget.left.qualifier).toBe('估算');
    expect(byId.budget.right.qualifier).toBe('估算');
    expect(byId.budget.left.strength).toBeCloseTo(1300 / 1700, 10);
    expect(byId.budget.right.strength).toBeCloseTo(1, 10);
  });

  it('shows recommended days as readable text on a relative scale', () => {
    expect(byId.days.left.text).toBe('4 天');
    expect(byId.days.right.text).toBe('5 天');
    expect(byId.days.left.strength).toBeCloseTo(4 / 5, 10);
    expect(byId.days.right.strength).toBeCloseTo(1, 10);
  });

  it('shows all four editorial tendencies as 1–5 digits with fixed five-step bars', () => {
    expect(left.scores).toEqual({ crowd: 5, calm: 2, photo: 5, food: 4 });
    expect(right.scores).toEqual({ crowd: 5, calm: 3, photo: 4, food: 3 });
    for (const row of rows.filter((item) => item.zone === 'editorial')) {
      const key = row.id as keyof typeof left.scores;
      expect(Number.isInteger(left.scores[key])).toBe(true);
      expect(left.scores[key]).toBeGreaterThanOrEqual(1);
      expect(left.scores[key]).toBeLessThanOrEqual(TENDENCY_MAX);
      expect(right.scores[key]).toBeGreaterThanOrEqual(1);
      expect(right.scores[key]).toBeLessThanOrEqual(TENDENCY_MAX);
      expect(row.left.text).toBe(String(left.scores[key]));
      expect(row.right.text).toBe(String(right.scores[key]));
      expect(row.left.strength).toBeCloseTo(left.scores[key] / TENDENCY_MAX, 10);
      expect(row.right.strength).toBeCloseTo(right.scores[key] / TENDENCY_MAX, 10);
    }
  });

  it('follows arbitrary pairs and swaps readings with the sides', () => {
    const reversed = getCompareRows(right, left);
    const reversedById = Object.fromEntries(reversed.map((row) => [row.id, row]));
    expect(reversedById.temperature.left.text).toBe('+20° ~ +27°');
    expect(reversedById.temperature.right.text).toBe('−24° ~ −12°');
    expect(reversedById.budget.left.strength).toBeCloseTo(1, 10);
    expect(reversedById.budget.right.strength).toBeCloseTo(1300 / 1700, 10);
    expect(reversedById.calm.left.text).toBe('3');
    expect(reversedById.calm.right.text).toBe('2');

    const tropical = getCompareRows(DESTINATION_MAP.sanya, DESTINATION_MAP.xishuangbanna);
    const tropicalRows = Object.fromEntries(tropical.map((row) => [row.id, row]));
    expect(tropicalRows.temperature.left.text).toBe('+20° ~ +27°');
    expect(tropicalRows.temperature.right.text).toBe('+12° ~ +26°');
    expect(tropicalRows.days.right.text).toBe('4 天');
    expect(tropicalRows.days.right.strength).toBeCloseTo(4 / 5, 10);
    expect(tropicalRows.budget.right.text).toBe(formatBudget(DESTINATION_MAP.xishuangbanna.dailyBudget));
  });
});

describe('bar-scale helpers and limits', () => {
  it('exposes the documented seam range and defaults to the midpoint', () => {
    expect(SPLIT_LIMITS).toEqual({ min: 18, max: 82, initial: 50 });
  });

  it('maps temperature band midpoints onto the shared axis and clamps extremes', () => {
    expect(TEMPERATURE_BAR_AXIS).toEqual({ min: -40, max: 30 });
    expect(temperatureStrength({ low: -24, high: -12 })).toBeCloseTo((-18 + 40) / 70, 10);
    expect(temperatureStrength({ low: 20, high: 27 })).toBeCloseTo((23.5 + 40) / 70, 10);
    expect(temperatureStrength({ low: 50, high: 70 })).toBe(1);
    expect(temperatureStrength({ low: -80, high: -60 })).toBe(0);
  });
});
