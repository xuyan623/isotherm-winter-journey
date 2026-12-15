import mediaNorth from '../data/media-north.json';
import mediaSouth from '../data/media-south.json';
import type { MediaEntry, MediaManifest } from '../types/domain';

const north = mediaNorth as MediaManifest;
const south = mediaSouth as MediaManifest;

/** Runtime media lookup, keyed by `${destinationId}-${moment}`. */
export const MEDIA: Record<string, MediaEntry> = {
  ...north.images,
  ...south.images,
};
