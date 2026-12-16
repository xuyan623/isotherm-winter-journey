import { describe, expect, it } from 'vitest';
import { ACCENTS, ACCENT_ORDER } from '../../src/data/taxonomy';
import {
  ATMOSPHERE_MAX_COUNT,
  ATMOSPHERE_MIN_COUNT,
  MAX_CANVAS_DPR,
  buildAtmosphereProfile,
  withAlpha,
} from '../../src/features/destination/atmosphere';
import type { AtmosphereId, MomentKey } from '../../src/types/domain';

const ATMOSPHERES: AtmosphereId[] = ['snow', 'steam', 'sun', 'sea', 'ember', 'mist'];
const MOMENTS: MomentKey[] = ['morning', 'afternoon', 'night'];

describe('buildAtmosphereProfile', () => {
  it('keeps every atmosphere / moment / accent combination inside the particle budget', () => {
    for (const atmosphere of ATMOSPHERES) {
      for (const moment of MOMENTS) {
        for (const accent of ACCENT_ORDER) {
          const profile = buildAtmosphereProfile(atmosphere, moment, ACCENTS[accent].color);
          expect(profile.kind).toBe(atmosphere);
          expect(profile.count).toBeGreaterThanOrEqual(ATMOSPHERE_MIN_COUNT);
          expect(profile.count).toBeLessThanOrEqual(ATMOSPHERE_MAX_COUNT);
          expect(profile.count).toBeLessThanOrEqual(90);
          expect(profile.colors.length).toBeGreaterThanOrEqual(3);
          expect(profile.speed).toBeGreaterThan(0);
          expect(profile.opacity).toBeGreaterThan(0);
          expect(profile.sway).toBeGreaterThan(0);
          expect(profile.scale).toBeGreaterThan(0);
        }
      }
    }
  });

  it('carries the destination accent in every palette without duplicates', () => {
    for (const atmosphere of ATMOSPHERES) {
      for (const moment of MOMENTS) {
        for (const accent of ACCENT_ORDER) {
          const accentColor = ACCENTS[accent].color;
          const { colors } = buildAtmosphereProfile(atmosphere, moment, accentColor);
          const normalized = colors.map((color) => color.toLowerCase());
          expect(normalized).toContain(accentColor.toLowerCase());
          expect(new Set(normalized).size).toBe(normalized.length);
          for (const color of colors) expect(color).toMatch(/^#[0-9A-F]{6}$/);
        }
      }
    }
  });

  it('gives the six atmospheres distinct visual signatures', () => {
    const signatures = ATMOSPHERES.map((atmosphere) => {
      const profile = buildAtmosphereProfile(atmosphere, 'afternoon', ACCENTS.gold.color);
      return `${profile.kind}:${profile.count}:${profile.colors.join(',')}:${profile.speed}:${profile.sway}:${profile.scale}`;
    });
    expect(new Set(signatures).size).toBe(ATMOSPHERES.length);
  });

  it('changes density or palette between morning and night', () => {
    for (const atmosphere of ATMOSPHERES) {
      const morning = buildAtmosphereProfile(atmosphere, 'morning', ACCENTS.jade.color);
      const night = buildAtmosphereProfile(atmosphere, 'night', ACCENTS.jade.color);
      expect(morning.colors.join(',')).not.toBe(night.colors.join(','));
      expect(morning.count).not.toBe(night.count);
    }
  });

  it('prefers muted brass for sea glitter, rose for mist accents and terracotta embers', () => {
    const sea = buildAtmosphereProfile('sea', 'afternoon', ACCENTS.gold.color);
    expect(sea.colors).toContain('#D8B875');
    const mist = buildAtmosphereProfile('mist', 'morning', ACCENTS.rose.color);
    expect(mist.colors).toContain('#E6F4EA');
    expect(mist.colors).toContain('#C98D96');
    const ember = buildAtmosphereProfile('ember', 'night', ACCENTS.ember.color);
    expect(ember.colors).toEqual(expect.arrayContaining(['#D8B875', '#D96F4E', '#B94F3C']));
  });
});

describe('withAlpha', () => {
  it('formats six-digit and short hex colours as rgba strings', () => {
    expect(withAlpha('#FF6B3D', 1)).toBe('rgba(255, 107, 61, 1)');
    expect(withAlpha('#FFD27A', 0.5)).toBe('rgba(255, 210, 122, 0.5)');
    expect(withAlpha('#fff', 0.25)).toBe('rgba(255, 255, 255, 0.25)');
    expect(withAlpha('0a1f29', 0)).toBe('rgba(10, 31, 41, 0)');
  });

  it('clamps alpha and falls back to paper for malformed colours', () => {
    expect(withAlpha('#06151D', 2)).toBe('rgba(6, 21, 29, 1)');
    expect(withAlpha('#06151D', -1)).toBe('rgba(6, 21, 29, 0)');
    expect(withAlpha('#06151D', Number.NaN)).toBe('rgba(6, 21, 29, 0)');
    expect(withAlpha('not-a-colour', 0.5)).toBe('rgba(244, 241, 232, 0.5)');
  });
});

describe('canvas limits', () => {
  it('caps device pixel ratio at two and keeps the band at 40–90', () => {
    expect(MAX_CANVAS_DPR).toBe(2);
    expect(ATMOSPHERE_MIN_COUNT).toBe(40);
    expect(ATMOSPHERE_MAX_COUNT).toBe(90);
  });
});
