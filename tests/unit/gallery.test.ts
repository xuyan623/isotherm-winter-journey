import { describe, expect, it } from 'vitest';
import { DESTINATIONS } from '../../src/data/destinations';
import { MOODS } from '../../src/data/taxonomy';
import type { MoodId } from '../../src/types/domain';
import {
  PANEL_FORMATS,
  filterDestinations,
  galleryEmptyCopy,
  galleryStatusLabel,
  getGalleryNavState,
  panelFormat,
} from '../../src/features/gallery/galleryModel';

const EXPECTED_COUNTS: Record<MoodId, number> = {
  snow: 5,
  warm: 7,
  slow: 8,
  food: 4,
  photo: 10,
};

describe('filterDestinations', () => {
  it('returns all 14 destinations when no mood is active', () => {
    const result = filterDestinations(DESTINATIONS, null);
    expect(result).toHaveLength(14);
    expect(result.map((destination) => destination.id)).toEqual(DESTINATIONS.map((destination) => destination.id));
    expect(result).not.toBe(DESTINATIONS);
  });

  it('keeps at least three destinations for every mood and only those carrying that mood', () => {
    for (const mood of MOODS) {
      const result = filterDestinations(DESTINATIONS, mood.id);
      expect(result.length).toBeGreaterThanOrEqual(3);
      expect(result.length).toBe(EXPECTED_COUNTS[mood.id]);
      expect(result.every((destination) => destination.moods.includes(mood.id))).toBe(true);
      expect(result.map((destination) => destination.id)).toEqual(
        DESTINATIONS.filter((destination) => destination.moods.includes(mood.id)).map((destination) => destination.id),
      );
    }
  });

  it('keeps the combined mood coverage complete across the five moods', () => {
    const totalForMoods = MOODS.reduce((sum, mood) => sum + filterDestinations(DESTINATIONS, mood.id).length, 0);
    const expectedTotal = DESTINATIONS.reduce((sum, destination) => sum + destination.moods.length, 0);
    expect(totalForMoods).toBe(expectedTotal);
  });

  it('does not mutate the supplied destination list', () => {
    const snapshot = DESTINATIONS.map((destination) => destination.id);
    filterDestinations(DESTINATIONS, 'photo');
    filterDestinations(DESTINATIONS, null);
    expect(DESTINATIONS.map((destination) => destination.id)).toEqual(snapshot);
  });
});

describe('galleryStatusLabel', () => {
  it('shows the active mood and count, or the whole wall when unfiltered', () => {
    expect(galleryStatusLabel(null, 14)).toBe('全部 · 14 幅');
    expect(galleryStatusLabel('snow', filterDestinations(DESTINATIONS, 'snow').length)).toBe('追雪 · 5 幅');
    expect(galleryStatusLabel('warm', filterDestinations(DESTINATIONS, 'warm').length)).toBe('避寒 · 7 幅');
    expect(galleryStatusLabel('slow', filterDestinations(DESTINATIONS, 'slow').length)).toBe('慢住 · 8 幅');
    expect(galleryStatusLabel('food', filterDestinations(DESTINATIONS, 'food').length)).toBe('逛吃 · 4 幅');
    expect(galleryStatusLabel('photo', filterDestinations(DESTINATIONS, 'photo').length)).toBe('出片 · 10 幅');
  });
});

describe('empty gallery state', () => {
  it('returns no panels when no destination carries the active mood', () => {
    const snowOnly = DESTINATIONS.filter((destination) => destination.moods.includes('snow') && !destination.moods.includes('food'));
    expect(snowOnly.length).toBeGreaterThan(0);
    const result = filterDestinations(snowOnly, 'food');
    expect(result).toEqual([]);
    expect(galleryStatusLabel('food', result.length)).toBe('逛吃 · 0 幅');
  });

  it('provides short copy for a filtered empty wall and for an unfurnished wall', () => {
    const filteredCopy = galleryEmptyCopy('food');
    expect(filteredCopy.title).toContain('逛吃');
    expect(filteredCopy.title.length).toBeLessThanOrEqual(16);
    expect(filteredCopy.hint.length).toBeGreaterThan(0);
    expect(filteredCopy.hint.length).toBeLessThanOrEqual(20);

    const plainCopy = galleryEmptyCopy(null);
    expect(plainCopy.title).toBe('长卷暂未上墙');
    expect(plainCopy.hint.length).toBeGreaterThan(0);
    expect(plainCopy.title).not.toBe(filteredCopy.title);
  });
});

describe('gallery film rhythm', () => {
  it('assigns varied formats by index and never repeats a neighbour in the 14-frame roll', () => {
    const formats = Array.from({ length: DESTINATIONS.length }, (_, index) => panelFormat(index));
    expect(formats).toHaveLength(14);
    expect(new Set(formats).size).toBeGreaterThanOrEqual(4);
    for (let index = 1; index < formats.length; index += 1) {
      expect(formats[index]).not.toBe(formats[index - 1]);
    }
    expect(PANEL_FORMATS).toHaveLength(14);
  });

  it('reuses the rhythm from the first frame for filtered or longer rolls', () => {
    expect(panelFormat(0)).toBe(PANEL_FORMATS[0]);
    expect(panelFormat(PANEL_FORMATS.length)).toBe(panelFormat(0));
    expect(panelFormat(PANEL_FORMATS.length + 2)).toBe(panelFormat(2));
    expect(panelFormat(-1)).toBe(PANEL_FORMATS[PANEL_FORMATS.length - 1]);
  });
});

describe('getGalleryNavState', () => {
  it('enables the forward arrow at the start and the back arrow at the end', () => {
    expect(getGalleryNavState(0, 1440, 6000)).toEqual({ canGoBack: false, canGoForward: true });
    expect(getGalleryNavState(4560, 1440, 6000)).toEqual({ canGoBack: true, canGoForward: false });
    expect(getGalleryNavState(1800, 1440, 6000)).toEqual({ canGoBack: true, canGoForward: true });
  });

  it('disables both arrows when the roll fits inside the viewport', () => {
    expect(getGalleryNavState(0, 1440, 1440)).toEqual({ canGoBack: false, canGoForward: false });
    expect(getGalleryNavState(0, 1440, 1200)).toEqual({ canGoBack: false, canGoForward: false });
  });

  it('tolerates sub-pixel scroll offsets and clamps out-of-range values', () => {
    expect(getGalleryNavState(0.4, 100, 500).canGoBack).toBe(false);
    expect(getGalleryNavState(399.6, 100, 500).canGoForward).toBe(false);
    expect(getGalleryNavState(-12, 100, 500)).toEqual({ canGoBack: false, canGoForward: true });
    expect(getGalleryNavState(510, 100, 500)).toEqual({ canGoBack: true, canGoForward: false });
  });
});
