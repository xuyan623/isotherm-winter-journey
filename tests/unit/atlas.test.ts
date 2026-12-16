import { describe, expect, it } from 'vitest';
import { DESTINATIONS } from '../../src/data/destinations';
import { MOODS, MOOD_LABEL, SITE } from '../../src/data/taxonomy';
import type { Destination, MoodId } from '../../src/types/domain';
import {
  MOOD_FIELD_TABLE,
  NEUTRAL_FIELD,
  TOKEN_RGB,
  blendMoodFields,
  resolveMoodField,
} from '../../src/features/atlas/atlasAtmosphere';
import {
  ATLAS_PARALLELS,
  ATLAS_ROTATE,
  BEACON_SIZE,
  DASH_SEGMENTS,
  MAIN_RINGS,
  REEF_POINTS,
  buildAtlasInset,
  computeAtlasLayout,
  createAtlasProjection,
  resolveAtlasDpr,
  resolveLayoutMode,
  type AtlasLayoutMode,
  type AtlasObstacles,
} from '../../src/features/atlas/atlasMap';
import {
  countDestinationsByMood,
  describeMoodView,
  filterDestinations,
  isMoodId,
  nextMoodForToggle,
  pickRandomDestination,
  resolveMoodView,
} from '../../src/features/atlas/atlasModel';

const MOOD_IDS = MOODS.map((mood) => mood.id);

/** Real destinations with one role removed — used to exercise the empty-filter fallback. */
function withoutMood(mood: MoodId): Destination[] {
  return DESTINATIONS.map((destination) => ({ ...destination, moods: destination.moods.filter((item) => item !== mood) }));
}

function seededRandom(seed = 20261215): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

describe('atlas data contract (real destination catalogue)', () => {
  it('contains the fourteen curated winter realms with unique ids and valid coordinates', () => {
    expect(SITE.totalDestinations).toBe(14);
    expect(DESTINATIONS).toHaveLength(14);
    expect(new Set(DESTINATIONS.map((item) => item.id)).size).toBe(14);
    for (const destination of DESTINATIONS) {
      const [lon, lat] = destination.coordinates;
      expect(Number.isFinite(lon) && Number.isFinite(lat)).toBe(true);
      expect(lon).toBeGreaterThanOrEqual(73);
      expect(lon).toBeLessThanOrEqual(136);
      expect(lat).toBeGreaterThanOrEqual(18);
      expect(lat).toBeLessThanOrEqual(54);
      expect(destination.name.length).toBeGreaterThan(0);
      expect(destination.seal.length).toBeGreaterThan(0);
      expect(destination.moods.length).toBeGreaterThan(0);
    }
  });

  it('matches the published role counts and keeps every mood above three destinations', () => {
    const counts = countDestinationsByMood(DESTINATIONS);
    expect(counts).toEqual({ snow: 5, warm: 7, slow: 8, food: 4, photo: 10 });
    for (const mood of MOOD_IDS) {
      expect(counts[mood]).toBeGreaterThanOrEqual(3);
      expect(counts[mood]).toBe(DESTINATIONS.filter((item) => item.moods.includes(mood)).length);
    }
  });
});

describe('mood filtering', () => {
  it('returns all destinations for null without mutating the input array', () => {
    const snapshot = DESTINATIONS.map((item) => item.id);
    const result = filterDestinations(DESTINATIONS, null);
    expect(result.map((item) => item.id)).toEqual(snapshot);
    expect(result).not.toBe(DESTINATIONS);
    expect(DESTINATIONS.map((item) => item.id)).toEqual(snapshot);
  });

  it('never omits a matching destination for any role', () => {
    for (const mood of MOOD_IDS) {
      const pool = filterDestinations(DESTINATIONS, mood);
      expect(pool.length).toBeGreaterThanOrEqual(3);
      expect(pool.every((destination) => destination.moods.includes(mood))).toBe(true);
      const expectedIds = DESTINATIONS.filter((destination) => destination.moods.includes(mood)).map((destination) => destination.id);
      expect(pool.map((destination) => destination.id)).toEqual(expectedIds);
    }
  });

  it('covers the whole catalogue across the five role pools', () => {
    const covered = new Set<MoodId>();
    for (const destination of DESTINATIONS) for (const mood of destination.moods) covered.add(mood);
    const union = new Set<string>();
    for (const mood of MOOD_IDS) for (const destination of filterDestinations(DESTINATIONS, mood)) union.add(destination.id);
    expect(union.size).toBe(14);
    expect(covered.size).toBe(5);
  });

  it('treats an unknown runtime mood value as "all"', () => {
    expect(isMoodId('snow')).toBe(true);
    expect(isMoodId('volcano')).toBe(false);
    expect(isMoodId(null)).toBe(false);
    const unknown = 'volcano' as unknown as MoodId;
    expect(filterDestinations(DESTINATIONS, unknown)).toHaveLength(14);
    const view = resolveMoodView(DESTINATIONS, unknown);
    expect(view.mood).toBeNull();
    expect(view.pool).toHaveLength(14);
    expect(view.isFallback).toBe(false);
  });

  it('resolves matched ids and counts consistently for every real mood', () => {
    for (const mood of MOOD_IDS) {
      const view = resolveMoodView(DESTINATIONS, mood);
      const expected = DESTINATIONS.filter((item) => item.moods.includes(mood));
      expect(view.mood).toBe(mood);
      expect(view.isFallback).toBe(false);
      expect(view.pool.map((item) => item.id)).toEqual(expected.map((item) => item.id));
      expect([...view.matchedIds].sort()).toEqual(expected.map((item) => item.id).sort());
      expect(view.matchedIds.size).toBe(expected.length);
      for (const destination of DESTINATIONS) {
        expect(view.matchedIds.has(destination.id)).toBe(destination.moods.includes(mood));
      }
      expect(view.counts[mood]).toBe(expected.length);
    }
    const all = resolveMoodView(DESTINATIONS, null);
    expect(all.mood).toBeNull();
    expect(all.pool).toHaveLength(14);
    expect(all.matchedIds.size).toBe(14);
  });

  it('falls back to the full atlas when a valid mood matches nothing', () => {
    const noWarm = withoutMood('warm');
    expect(filterDestinations(noWarm, 'warm')).toHaveLength(0);
    const view = resolveMoodView(noWarm, 'warm');
    expect(view.mood).toBe('warm');
    expect(view.isFallback).toBe(true);
    expect(view.pool.map((item) => item.id)).toEqual(noWarm.map((item) => item.id));
    expect(view.matchedIds.size).toBe(noWarm.length);
    expect(view.counts.warm).toBe(0);
    /* Other roles are unaffected by the fallback. */
    expect(resolveMoodView(noWarm, 'snow').isFallback).toBe(false);
  });

  it('keeps an empty catalogue empty instead of inventing fallback entries', () => {
    const view = resolveMoodView([], 'snow');
    expect(view.pool).toEqual([]);
    expect(view.matchedIds.size).toBe(0);
    expect(view.isFallback).toBe(false);
    expect(view.counts.snow).toBe(0);
    expect(pickRandomDestination(view.pool)).toBeNull();
    expect(describeMoodView(view)).toBe('追雪：0 个冬境');
  });
});

describe('random winter selection', () => {
  it('draws only from the currently filtered pool', () => {
    const rng = seededRandom(77);
    for (const mood of MOOD_IDS) {
      const view = resolveMoodView(DESTINATIONS, mood);
      const seen = new Set<string>();
      for (let index = 0; index < 600; index += 1) {
        const chosen = pickRandomDestination(view.pool, rng);
        expect(chosen).not.toBeNull();
        expect(chosen!.moods).toContain(mood);
        expect(view.matchedIds.has(chosen!.id)).toBe(true);
        seen.add(chosen!.id);
      }
      /* A long seeded run should reach every destination in the pool. */
      expect(seen.size).toBe(view.pool.length);
    }
  });

  it('covers all fourteen destinations when unfiltered', () => {
    const rng = seededRandom(1984);
    const seen = new Set<string>();
    for (let index = 0; index < 3000; index += 1) {
      const chosen = pickRandomDestination(DESTINATIONS, rng);
      expect(chosen).not.toBeNull();
      seen.add(chosen!.id);
    }
    expect(seen.size).toBe(14);
  });

  it('maps random draws to the mathematically correct bucket', () => {
    const pool = DESTINATIONS.slice(0, 4);
    expect(pickRandomDestination(pool, () => 0)).toBe(pool[0]);
    expect(pickRandomDestination(pool, () => 0.249999)).toBe(pool[0]);
    expect(pickRandomDestination(pool, () => 0.25)).toBe(pool[1]);
    expect(pickRandomDestination(pool, () => 0.5)).toBe(pool[2]);
    expect(pickRandomDestination(pool, () => 0.749999)).toBe(pool[2]);
    expect(pickRandomDestination(pool, () => 0.75)).toBe(pool[3]);
    expect(pickRandomDestination(pool, () => 0.999999999)).toBe(pool[3]);
  });

  it('clamps broken random sources and returns null for empty pools', () => {
    const pool = DESTINATIONS.slice(0, 3);
    expect(pickRandomDestination(pool, () => 1)).toBe(pool[2]);
    expect(pickRandomDestination(pool, () => 5)).toBe(pool[2]);
    expect(pickRandomDestination(pool, () => -0.4)).toBe(pool[0]);
    expect(pickRandomDestination(pool, () => Number.NaN)).toBe(pool[0]);
    expect(pickRandomDestination(pool, () => Number.POSITIVE_INFINITY)).toBe(pool[0]);
    expect(pickRandomDestination([], () => 0.5)).toBeNull();
  });

  it('keeps the fallback pool selectable', () => {
    const noWarm = withoutMood('warm');
    const view = resolveMoodView(noWarm, 'warm');
    const chosen = pickRandomDestination(view.pool, () => 0.42);
    expect(chosen).not.toBeNull();
    expect(noWarm.map((item) => item.id)).toContain(chosen!.id);
  });
});

describe('compass readout and toggling', () => {
  it('announces the current mood and result count', () => {
    expect(describeMoodView(resolveMoodView(DESTINATIONS, null))).toBe('全部：14 个冬境');
    expect(describeMoodView(resolveMoodView(DESTINATIONS, 'snow'))).toBe('追雪：5 个冬境');
    expect(describeMoodView(resolveMoodView(DESTINATIONS, 'warm'))).toBe('避寒：7 个冬境');
    expect(describeMoodView(resolveMoodView(DESTINATIONS, 'slow'))).toBe('慢住：8 个冬境');
    expect(describeMoodView(resolveMoodView(DESTINATIONS, 'food'))).toBe('逛吃：4 个冬境');
    expect(describeMoodView(resolveMoodView(DESTINATIONS, 'photo'))).toBe('出片：10 个冬境');
    for (const mood of MOODS) {
      expect(MOOD_LABEL[mood.id]).toBe(mood.label);
      expect(mood.label.length).toBe(2);
    }
  });

  it('announces a graceful fallback when a filtered subset is empty', () => {
    const view = resolveMoodView(withoutMood('food'), 'food');
    expect(describeMoodView(view)).toBe('逛吃：暂无匹配，先看全部 14 个冬境');
  });

  it('pressing a role selects it, pressing another switches, pressing the active role clears to all', () => {
    expect(nextMoodForToggle(null, 'snow')).toBe('snow');
    expect(nextMoodForToggle('snow', 'warm')).toBe('warm');
    expect(nextMoodForToggle('snow', 'snow')).toBeNull();
    expect(nextMoodForToggle(null, 'photo')).toBe('photo');
    for (const mood of MOOD_IDS) {
      expect(nextMoodForToggle(mood, mood)).toBeNull();
      for (const other of MOOD_IDS) {
        if (other !== mood) expect(nextMoodForToggle(mood, other)).toBe(other);
      }
    }
  });
});

describe('thermal mood fields (restrained token palette)', () => {
  it('mirrors design tokens as sRGB values in range', () => {
    for (const color of Object.values(TOKEN_RGB)) {
      expect(color).toHaveLength(3);
      for (const channel of color) {
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(1);
      }
    }
    expect(TOKEN_RGB.ink).toEqual([6 / 255, 21 / 255, 29 / 255]);
    expect(TOKEN_RGB.frost).toEqual([169 / 255, 216 / 255, 212 / 255]);
    expect(TOKEN_RGB.paper).toEqual([244 / 255, 241 / 255, 232 / 255]);
    expect(TOKEN_RGB.ember).toEqual([217 / 255, 111 / 255, 78 / 255]);
    expect(TOKEN_RGB.gold).toEqual([216 / 255, 184 / 255, 117 / 255]);
    expect(TOKEN_RGB.cobalt).toEqual([142 / 255, 187 / 255, 211 / 255]);
    expect(TOKEN_RGB.jade).toEqual([121 / 255, 179 / 255, 155 / 255]);
    expect(TOKEN_RGB.cinnabar).toEqual([185 / 255, 79 / 255, 60 / 255]);
  });

  it('maps null and unknown moods to neutral and has a distinct field for all five moods', () => {
    expect(resolveMoodField(null)).toBe(NEUTRAL_FIELD);
    expect(resolveMoodField(undefined)).toBe(NEUTRAL_FIELD);
    expect(resolveMoodField('meteor' as unknown as MoodId)).toBe(NEUTRAL_FIELD);
    for (const mood of MOOD_IDS) {
      const field = resolveMoodField(mood);
      expect(field).toBe(MOOD_FIELD_TABLE[mood]);
      expect(field).not.toBe(NEUTRAL_FIELD);
      expect(field).not.toEqual(NEUTRAL_FIELD);
    }
  });

  it('keeps one fixed cobalt/brass tint while encoding temperature through bias, contrast and restrained energy', () => {
    const cold = TOKEN_RGB.cobalt;
    const warm = TOKEN_RGB.gold;
    expect(NEUTRAL_FIELD.coolTint).toEqual(cold);
    expect(NEUTRAL_FIELD.warmTint).toEqual(warm);
    /* 追雪：colder bias, lower tempo and less emission; no extra gold or jade mixing. */
    expect(resolveMoodField('snow').bias).toBeLessThan(0);
    expect(resolveMoodField('snow').tempo).toBeLessThan(NEUTRAL_FIELD.tempo);
    expect(resolveMoodField('snow').energy).toBeLessThan(NEUTRAL_FIELD.energy);
    /* 避寒：strong positive bias moves the zero line north without recolouring the light. */
    expect(resolveMoodField('warm').bias).toBeGreaterThan(0);
    expect(resolveMoodField('warm').bias).toBeGreaterThan(resolveMoodField('food').bias);
    /* 慢住：lowest tempo and calmest emission. */
    const slow = resolveMoodField('slow');
    expect(slow.tempo).toBeLessThan(1);
    for (const mood of MOOD_IDS) expect(resolveMoodField(mood).tempo).toBeGreaterThanOrEqual(slow.tempo);
    expect(slow.energy).toBeLessThanOrEqual(NEUTRAL_FIELD.energy);
    /* 逛吃：slightly quicker and warmer bias than neutral. */
    expect(resolveMoodField('food').bias).toBeGreaterThan(0);
    expect(resolveMoodField('food').tempo).toBeGreaterThan(NEUTRAL_FIELD.tempo);
    /* 出片：crispest separation and highest energy, capped below the old overdrive level. */
    const photo = resolveMoodField('photo');
    for (const mood of MOOD_IDS) expect(photo.energy).toBeGreaterThanOrEqual(resolveMoodField(mood).energy);
    expect(photo.contrast).toBeGreaterThan(NEUTRAL_FIELD.contrast);
    expect(NEUTRAL_FIELD.energy).toBeLessThanOrEqual(0.98);
    for (const mood of MOOD_IDS) {
      const field = resolveMoodField(mood);
      expect(field.coolTint, mood + ' cold tint').toEqual(cold);
      expect(field.warmTint, mood + ' warm tint').toEqual(warm);
      expect(field.energy, mood + ' energy floor').toBeGreaterThanOrEqual(0.88);
      expect(field.energy, mood + ' energy ceiling').toBeLessThanOrEqual(0.98);
      for (const color of [field.coolTint, field.warmTint]) {
        for (const channel of color) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('blends profiles smoothly and clamps interpolation', () => {
    const from = resolveMoodField('snow');
    const to = resolveMoodField('warm');
    expect(blendMoodFields(from, to, 0)).toEqual(from);
    expect(blendMoodFields(from, to, 1)).toEqual(to);
    expect(blendMoodFields(from, to, -2)).toEqual(from);
    expect(blendMoodFields(from, to, 3)).toEqual(to);
    const half = blendMoodFields(from, to, 0.5);
    expect(half.bias).toBeCloseTo((from.bias + to.bias) / 2, 12);
    expect(half.energy).toBeCloseTo((from.energy + to.energy) / 2, 12);
    expect(half.tempo).toBeCloseTo((from.tempo + to.tempo) / 2, 12);
    for (let channel = 0; channel < 3; channel += 1) {
      expect(half.coolTint[channel]).toBeCloseTo((from.coolTint[channel] + to.coolTint[channel]) / 2, 12);
      expect(half.warmTint[channel]).toBeCloseTo((from.warmTint[channel] + to.warmTint[channel]) / 2, 12);
    }
  });
});

describe('shared conic projection and responsive layout', () => {
  const probes: { width: number; height: number; mode: AtlasLayoutMode }[] = [
    { width: 1440, height: 900, mode: 'wide' },
    { width: 1920, height: 1080, mode: 'wide' },
    { width: 1280, height: 720, mode: 'wide' },
    { width: 1024, height: 768, mode: 'compact' },
    { width: 820, height: 1180, mode: 'compact' },
    { width: 390, height: 844, mode: 'mobile' },
    { width: 375, height: 812, mode: 'mobile' },
    { width: 320, height: 704, mode: 'mobile' },
  ];

  it('classifies layout modes at the CSS breakpoints', () => {
    expect(resolveLayoutMode(1440, 900)).toBe('wide');
    expect(resolveLayoutMode(1024, 768)).toBe('compact');
    expect(resolveLayoutMode(820, 1180)).toBe('compact');
    expect(resolveLayoutMode(390, 844)).toBe('mobile');
    expect(ATLAS_PARALLELS).toEqual([25, 47]);
    expect(ATLAS_ROTATE).toEqual([-105, 0]);
  });

  it('caps device pixel ratio at 2 on desktop and 1.5 on phones', () => {
    expect(resolveAtlasDpr(1440, 3)).toBe(2);
    expect(resolveAtlasDpr(1440, 1.25)).toBe(1.25);
    expect(resolveAtlasDpr(1440, 0.5)).toBe(1);
    expect(resolveAtlasDpr(390, 3)).toBe(1.5);
    expect(resolveAtlasDpr(390, 1.25)).toBe(1.25);
    expect(resolveAtlasDpr(390, Number.NaN)).toBe(1);
  });

  it('projects all fourteen true coordinates with the very projection that rasterises the outline mask', () => {
    for (const probe of probes) {
      const layout = computeAtlasLayout(probe.width, probe.height, DESTINATIONS, 1);
      expect(layout.mode).toBe(probe.mode);
      expect(Object.keys(layout.anchors)).toHaveLength(14);
      const projection = createAtlasProjection(layout.frame);
      for (const destination of DESTINATIONS) {
        const expected = projection([destination.coordinates[0], destination.coordinates[1]]);
        const anchor = layout.anchors[destination.id];
        expect(expected).not.toBeNull();
        expect(anchor.x).toBeCloseTo(expected![0], 10);
        expect(anchor.y).toBeCloseTo(expected![1], 10);
        expect(anchor.x).toBeGreaterThanOrEqual(layout.mapBounds.x0 - 0.01);
        expect(anchor.x).toBeLessThanOrEqual(layout.mapBounds.x1 + 0.01);
        expect(anchor.y).toBeGreaterThanOrEqual(layout.mapBounds.y0 - 0.01);
        expect(anchor.y).toBeLessThanOrEqual(layout.mapBounds.y1 + 0.01);
        expect(anchor.x).toBeGreaterThan(0);
        expect(anchor.x).toBeLessThan(probe.width);
        expect(anchor.y).toBeGreaterThan(0);
        expect(anchor.y).toBeLessThan(probe.height);
      }
      /* Distinct projected anchors prove clustering is handled by label offsets, not by faking coordinates. */
      const unique = new Set(Object.values(layout.anchors).map((point) => point.x.toFixed(1) + ',' + point.y.toFixed(1)));
      expect(unique.size).toBe(14);
      expect(layout.mapPath.startsWith('M')).toBe(true);
      expect(layout.mapPath.length).toBeGreaterThan(5000);
      expect(layout.maskWidth).toBeGreaterThanOrEqual(128);
      expect(layout.maskHeight).toBeGreaterThanOrEqual(128);
      expect(Math.max(layout.maskWidth, layout.maskHeight)).toBe(1024);
    }
  });

  it('uses pre-simplified merged outline data only (no runtime network, no administrative boundaries)', () => {
    expect(MAIN_RINGS.length).toBe(45);
    expect(REEF_POINTS.length).toBe(129);
    expect(DASH_SEGMENTS.length).toBe(10);
    for (const ring of MAIN_RINGS) {
      const first = ring[0];
      const last = ring[ring.length - 1];
      expect(first[0]).toBe(last[0]);
      expect(first[1]).toBe(last[1]);
      expect(ring.length).toBeLessThanOrEqual(1500);
      for (const [lon, lat] of ring) {
        expect(lon).toBeGreaterThanOrEqual(73);
        expect(lon).toBeLessThanOrEqual(136);
        expect(lat).toBeGreaterThanOrEqual(17);
        expect(lat).toBeLessThanOrEqual(54);
      }
    }
    /* Mainland point count proves pre-simplification (raw country ring has 4995 vertices). */
    expect(MAIN_RINGS[0].length).toBeLessThan(1500);
  });

  it('renders the south-sea inset from the same merged source with all reefs and dashed segments inside its sheet', () => {
    const inset = buildAtlasInset();
    expect(inset.reefs).toHaveLength(129);
    expect(inset.dashes).toHaveLength(10);
    expect(inset.contextPath.length).toBeGreaterThan(500);
    for (const reef of inset.reefs) {
      expect(reef.x).toBeGreaterThan(0);
      expect(reef.x).toBeLessThan(inset.viewBoxWidth);
      expect(reef.y).toBeGreaterThan(0);
      expect(reef.y).toBeLessThan(inset.viewBoxHeight);
      expect(reef.r).toBeGreaterThan(0);
    }
    for (const dash of inset.dashes) {
      for (const [x, y] of [
        [dash.x1, dash.y1],
        [dash.x2, dash.y2],
      ]) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(inset.viewBoxWidth);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(inset.viewBoxHeight);
      }
    }
  });

  it('keeps every beacon on-screen, non-overlapping and clear of title, compass, inset and header', () => {
    const cases: { width: number; height: number; obstacles: AtlasObstacles }[] = [
      { width: 1440, height: 900, obstacles: { masthead: { x0: 49, y0: 112, x1: 710, y1: 401 }, console: { x0: 0, y0: 734, x1: 1440, y1: 900 }, headerBottom: 72 } },
      { width: 1920, height: 1080, obstacles: { masthead: { x0: 56, y0: 120, x1: 918, y1: 478 }, console: { x0: 0, y0: 909, x1: 1920, y1: 1080 }, headerBottom: 72 } },
      { width: 1280, height: 720, obstacles: { masthead: { x0: 44, y0: 104, x1: 632, y1: 364 }, console: { x0: 0, y0: 561, x1: 1280, y1: 720 }, headerBottom: 72 } },
      { width: 1024, height: 768, obstacles: { masthead: { x0: 35, y0: 106, x1: 505, y1: 331 }, console: { x0: 0, y0: 620, x1: 1024, y1: 768 }, headerBottom: 72 } },
      { width: 820, height: 1180, obstacles: { masthead: { x0: 28, y0: 122, x1: 404, y1: 331 }, console: { x0: 0, y0: 1021, x1: 820, y1: 1180 }, headerBottom: 72 } },
      { width: 390, height: 844, obstacles: { masthead: { x0: 18, y0: 82, x1: 307, y1: 232 }, console: { x0: 0, y0: 657, x1: 390, y1: 844 }, headerBottom: 64 } },
      { width: 375, height: 812, obstacles: { masthead: { x0: 18, y0: 82, x1: 307, y1: 228 }, console: { x0: 0, y0: 625, x1: 375, y1: 812 }, headerBottom: 64 } },
      { width: 320, height: 704, obstacles: { masthead: { x0: 18, y0: 81, x1: 257, y1: 216 }, console: { x0: 0, y0: 517, x1: 320, y1: 704 }, headerBottom: 64 } },
    ];
    for (const probe of cases) {
      const layout = computeAtlasLayout(probe.width, probe.height, DESTINATIONS, 1, probe.obstacles);
      expect(layout.beacon.width).toBeGreaterThanOrEqual(40);
      expect(layout.beacon.height).toBeGreaterThanOrEqual(40);
      const boxes = DESTINATIONS.map((destination) => {
        const center = layout.labels[destination.id];
        expect(center).toBeDefined();
        return {
          id: destination.id,
          x0: center.x - layout.beacon.width / 2,
          y0: center.y - layout.beacon.height / 2,
          x1: center.x + layout.beacon.width / 2,
          y1: center.y + layout.beacon.height / 2,
        };
      });
      for (const box of boxes) {
        expect(box.x0, probe.width + ' ' + box.id).toBeGreaterThanOrEqual(0);
        expect(box.x1, probe.width + ' ' + box.id).toBeLessThanOrEqual(probe.width);
        expect(box.y0, probe.width + ' ' + box.id).toBeGreaterThanOrEqual(probe.obstacles.headerBottom!);
        expect(box.y1, probe.width + ' ' + box.id).toBeLessThanOrEqual(probe.height);
        /* No plate hides the title block or console. */
        for (const zone of [probe.obstacles.masthead!, probe.obstacles.console!]) {
          const overlaps = box.x0 < zone.x1 && box.x1 > zone.x0 && box.y0 < zone.y1 && box.y1 > zone.y0;
          expect(overlaps, probe.width + ' ' + box.id).toBe(false);
        }
        if (layout.inset) {
          const inset = layout.inset;
          const overlapsInset = box.x0 < inset.x1 && box.x1 > inset.x0 && box.y0 < inset.y1 && box.y1 > inset.y0;
          expect(overlapsInset, probe.width + ' ' + box.id + ' overlaps inset').toBe(false);
        }
      }
      for (let a = 0; a < boxes.length; a += 1) {
        for (let b = a + 1; b < boxes.length; b += 1) {
          const p = boxes[a];
          const q = boxes[b];
          const overlaps = p.x0 < q.x1 && p.x1 > q.x0 && p.y0 < q.y1 && p.y1 > q.y0;
          expect(overlaps, probe.width + ' ' + p.id + ' ~ ' + q.id).toBe(false);
        }
      }
    }
  });

  it('positions the random button inset plate above the console and hides it only on the tiniest phones', () => {
    const desktop = computeAtlasLayout(1440, 900, DESTINATIONS, 1, { console: { x0: 0, y0: 734, x1: 1440, y1: 900 } });
    expect(desktop.inset).not.toBeNull();
    expect(desktop.inset!.y1).toBeLessThanOrEqual(734 - 10);
    expect(desktop.inset!.x1).toBeLessThanOrEqual(1440);
    const phone = computeAtlasLayout(390, 844, DESTINATIONS, 1, { console: { x0: 0, y0: 657, x1: 390, y1: 844 } });
    expect(phone.inset).not.toBeNull();
    expect(phone.inset!.x1).toBeLessThanOrEqual(390);
    expect(phone.inset!.y1).toBeLessThanOrEqual(657 - 10);
    expect(computeAtlasLayout(320, 704, DESTINATIONS, 1, { console: { x0: 0, y0: 517, x1: 320, y1: 704 } }).inset).toBeNull();
    expect(BEACON_SIZE.wide.height).toBeGreaterThanOrEqual(40);
  });
});
