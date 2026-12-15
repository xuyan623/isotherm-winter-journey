import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESTINATIONS, DESTINATION_MAP } from '../../src/data/destinations';
import { MOMENTS, MOODS } from '../../src/data/taxonomy';
import mediaNorth from '../../src/data/media-north.json';
import mediaSouth from '../../src/data/media-south.json';

const ROOT = process.cwd();
const chars = (value: string) => [...value].length;
const EXPECTED_IDS = [
  'mohe',
  'harbin',
  'changbaishan',
  'hemu',
  'beijing',
  'lhasa',
  'lijiang',
  'dali',
  'tengchong',
  'quanzhou',
  'chaoshan',
  'xiamen',
  'sanya',
  'xishuangbanna',
];

describe('winter catalogue integrity', () => {
  it('contains the 14 curated destinations in north-to-south order', () => {
    expect(DESTINATIONS.map((destination) => destination.id)).toEqual(EXPECTED_IDS);
    expect(new Set(DESTINATIONS.map((destination) => destination.id)).size).toBe(14);
    expect(Object.keys(DESTINATION_MAP).sort()).toEqual([...EXPECTED_IDS].sort());
  });

  it('keeps every destination field complete, typed and copy short', () => {
    for (const destination of DESTINATIONS) {
      expect(destination.name.length).toBeGreaterThan(0);
      expect(destination.region.length).toBeGreaterThan(0);
      expect(chars(destination.seal)).toBe(1);
      expect(chars(destination.invite)).toBeGreaterThanOrEqual(4);
      expect(chars(destination.invite)).toBeLessThanOrEqual(16);
      expect(destination.moods.length).toBeGreaterThanOrEqual(1);
      expect(destination.moods.length).toBeLessThanOrEqual(3);
      expect(new Set(destination.moods).size).toBe(destination.moods.length);
      const [longitude, latitude] = destination.coordinates;
      expect(longitude).toBeGreaterThanOrEqual(73);
      expect(longitude).toBeLessThanOrEqual(136);
      expect(latitude).toBeGreaterThanOrEqual(3);
      expect(latitude).toBeLessThanOrEqual(54);
      expect(destination.winter.low).toBeLessThan(destination.winter.high);
      expect(destination.dailyBudget.low).toBeGreaterThan(0);
      expect(destination.dailyBudget.low).toBeLessThan(destination.dailyBudget.high);
      expect(Number.isInteger(destination.recommendedDays)).toBe(true);
      expect(destination.recommendedDays).toBeGreaterThanOrEqual(3);
      expect(destination.recommendedDays).toBeLessThanOrEqual(6);
      expect(destination.access.length).toBeGreaterThan(0);
      for (const score of Object.values(destination.scores)) {
        expect(Number.isInteger(score)).toBe(true);
        expect(score).toBeGreaterThanOrEqual(1);
        expect(score).toBeLessThanOrEqual(5);
      }
      expect(destination.climateSource.length).toBeGreaterThan(3);
      expect(destination.experiences).toHaveLength(4);
      expect(new Set(destination.experiences.map((tag) => tag.label)).size).toBe(4);
      for (const tag of destination.experiences) {
        expect(chars(tag.label)).toBeLessThanOrEqual(6);
      }
      expect(destination.packing).toHaveLength(2);
      for (const item of destination.packing) expect(chars(item)).toBeLessThanOrEqual(6);
      for (const moment of MOMENTS) {
        const copy = destination.moments[moment.key];
        expect(copy, `${destination.id}.${moment.key}`).toBeDefined();
        expect(chars(copy.caption)).toBeGreaterThanOrEqual(2);
        expect(chars(copy.caption)).toBeLessThanOrEqual(8);
        expect(copy.photoBrief.length).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('covers every winter mood at least three times', () => {
    for (const mood of MOODS) {
      const matches = DESTINATIONS.filter((destination) => destination.moods.includes(mood.id));
      expect(matches.length, mood.label).toBeGreaterThanOrEqual(3);
    }
  });

  it('uses all six accent palettes and all six atmosphere presets', () => {
    expect(new Set(DESTINATIONS.map((destination) => destination.accent)).size).toBe(6);
    expect(new Set(DESTINATIONS.map((destination) => destination.atmosphere)).size).toBe(6);
  });
});

describe('photo manifest and credits integrity', () => {
  const manifests = [mediaNorth, mediaSouth] as { generatedAt: string; images: Record<string, Record<string, unknown>> }[];
  const entries = manifests.flatMap((manifest) => Object.values(manifest.images));

  it('publishes 42 licensed, attributed photographs without duplicate sources', () => {
    expect(entries).toHaveLength(42);
    const sourceUrls = new Set<string>();
    for (const manifest of manifests) expect(Number.isNaN(Date.parse(manifest.generatedAt))).toBe(false);
    for (const destination of DESTINATIONS) {
      for (const moment of MOMENTS) {
        const key = `${destination.id}-${moment.key}`;
        const entry = manifests.map((manifest) => manifest.images[key]).find(Boolean);
        expect(entry, key).toBeDefined();
        if (!entry) continue;
        const credit = entry.credit as Record<string, string>;
        expect(entry.key).toBe(key);
        expect(entry.destinationId).toBe(destination.id);
        expect(entry.moment).toBe(moment.key);
        expect(String(entry.alt).length).toBeGreaterThanOrEqual(8);
        expect(credit.author.length).toBeGreaterThan(0);
        expect(credit.sourceUrl).toMatch(/^https:\/\//);
        expect(credit.license).toBeTruthy();
        expect(credit.license).not.toMatch(/\b(NC|ND)\b/i);
        expect(credit.license).toMatch(/^(cc0|public domain|pd\b|cc[- ]by(?:[- ]sa)?\b|unsplash)/i);
        expect(sourceUrls.has(credit.sourceUrl), `duplicate photo source for ${key}`).toBe(false);
        sourceUrls.add(credit.sourceUrl);
        expect(Number(entry.width)).toBeGreaterThanOrEqual(900);
        expect(Number(entry.height)).toBeGreaterThanOrEqual(600);
        expect(String(entry.color)).toMatch(/^#[0-9a-f]{6}$/i);
        expect(String(entry.lqip)).toMatch(/^data:image\/webp;base64,/);
        for (const format of ['avif', 'webp'] as const) {
          const variants = entry[format] as { src: string; width: number }[];
          expect(variants.length).toBeGreaterThanOrEqual(1);
          expect(variants.map((variant) => variant.width)).toEqual([...variants.map((variant) => variant.width)].sort((a, b) => a - b));
          for (const variant of variants) {
            expect(variant.src).toBe(`media/${destination.id}/${moment.key}-${variant.width}.${format}`);
            const filePath = path.join(ROOT, 'public', variant.src);
            expect(existsSync(filePath), filePath).toBe(true);
            expect(statSync(filePath).size).toBeGreaterThan(1500);
          }
        }
      }
    }
  });

  it('keeps generated source documents present and non-empty', () => {
    for (const relative of ['docs/content-sources.md', 'docs/credits-north.md', 'docs/credits-south.md']) {
      const filePath = path.join(ROOT, relative);
      expect(existsSync(filePath), relative).toBe(true);
      expect(statSync(filePath).size).toBeGreaterThan(400);
    }
  });
});
