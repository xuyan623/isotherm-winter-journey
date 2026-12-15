/**
 * ISOTHERM atlas — shared d3-geo projection, responsive layout and mask raster.
 *
 * One GeoConicConformal projection fitted to the visible atlas box positions
 * BOTH the simplified China outline (uploaded to GLSL as a coverage mask and
 * reused by the SVG fallback) and the 14 destination beacons. The outline JSON
 * is a pre-simplified static asset; no network request happens at runtime.
 */
import { geoConicConformal, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, MultiPolygon } from 'geojson';
import outlineJson from '../../assets/map/china-outline.json';
import type { Destination } from '../../types/domain';

export type AtlasLayoutMode = 'wide' | 'compact' | 'mobile';

export interface AtlasPoint {
  x: number;
  y: number;
}

export interface AtlasRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface OutlineData {
  mainland: number[][];
  hainan: number[][];
  taiwan: number[][];
  islands: number[][][];
  reefs: [number, number, number][];
  dashes: [[number, number], [number, number]][];
}

const outline = outlineJson as unknown as OutlineData;

/** Clockwise exterior rings (d3-geo spherical convention) for the merged art outline. */
export const MAIN_RINGS: readonly (readonly number[][])[] = [outline.mainland, outline.hainan, outline.taiwan, ...outline.islands];
export const MAINLAND_RING = outline.mainland;
export const HAINAN_RING = outline.hainan;
export const TAIWAN_RING = outline.taiwan;
export const REEF_POINTS = outline.reefs;
export const DASH_SEGMENTS = outline.dashes;

const mainFeature: Feature<MultiPolygon> = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'MultiPolygon',
    coordinates: MAIN_RINGS.map((ring) => [[...ring.map(([lon, lat]) => [lon, lat] as [number, number])]]),
  },
} as unknown as Feature<MultiPolygon>;

const REEF_FEATURE = {
  type: 'MultiPoint',
  coordinates: outline.reefs.map(([lon, lat]) => [lon, lat]),
} as const;

/** Standard conic parameters chosen for a recognisable, gently arched map of China. */
export const ATLAS_PARALLELS: [number, number] = [25, 47];
export const ATLAS_ROTATE: [number, number] = [-105, 0];

/** Approximate physical footprint of each beacon plate; exported so CSS and leader geometry agree. */
export interface BeaconSize {
  width: number;
  height: number;
}

export const BEACON_SIZE: Record<AtlasLayoutMode, BeaconSize> = {
  wide: { width: 116, height: 46 },
  compact: { width: 106, height: 44 },
  mobile: { width: 94, height: 44 },
};

export interface AtlasLayout {
  width: number;
  height: number;
  dpr: number;
  mode: AtlasLayoutMode;
  /** Box the projection was fitted into, in CSS pixels relative to the atlas section. */
  frame: AtlasRect;
  /** Actual projected bounds of the outline, used for diagrams and tests. */
  mapBounds: { x0: number; y0: number; x1: number; y1: number };
  /** SVG path (CSS pixel coordinates) of every merged land polygon. */
  mapPath: string;
  /** True projected positions of destinations — focus/hover/random spotlight targets. */
  anchors: Record<string, AtlasPoint>;
  /** Display centres of the HTML beacon plates after decluttering. */
  labels: Record<string, AtlasPoint>;
  beacon: BeaconSize;
  maskWidth: number;
  maskHeight: number;
  /** Position and box of the south-sea inset plate, in CSS pixels; null when hidden on tiniest phones. */
  inset: AtlasRect | null;
}

/** Geometry of the decorative south-sea inset, shared by its inline box and label avoidance. */
export function resolveInsetRect(mode: AtlasLayoutMode, width: number, height: number, obstacles: AtlasObstacles = {}): AtlasRect | null {
  if (mode === 'mobile' && width < 360) return null;
  let plateWidth: number;
  let plateHeight: number;
  let pad: number;
  let defaultConsoleTop: number;
  if (mode === 'mobile') {
    plateWidth = 64;
    plateHeight = 86;
    pad = Math.min(Math.max(width * 0.05, 18), 24);
    defaultConsoleTop = height - 190;
  } else {
    plateWidth = 84;
    plateHeight = 124;
    pad = Math.min(Math.max(width * 0.034, 18), 56);
    defaultConsoleTop = height - (mode === 'wide' ? 170 : 156);
  }
  const consoleTop = obstacles.console?.y0 ?? defaultConsoleTop;
  const x1 = Math.round((width - pad) * 10) / 10;
  const y1 = Math.round((consoleTop - 10) * 10) / 10;
  return { x0: x1 - plateWidth, y0: y1 - plateHeight, x1, y1 };
}

/** Mobile caps DPR lower to keep fill-rate gentle; desktop never exceeds 2. */
export function resolveAtlasDpr(width: number, deviceDpr = 1): number {
  const cap = width < 720 ? 1.5 : 2;
  const safe = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  return Math.min(Math.max(safe, 1), cap);
}

export function resolveLayoutMode(width: number, height: number): AtlasLayoutMode {
  if (width < 720) return 'mobile';
  if (width >= 1180 && width / Math.max(height, 1) >= 1.15) return 'wide';
  return 'compact';
}

/**
 * Frame in which the outline is fitted. Kept as a pure function so projection
 * framing can be reasoned about (and regression-tested) independently of CSS.
 */
export function resolveAtlasFrame(mode: AtlasLayoutMode, width: number, height: number): AtlasRect {
  if (mode === 'mobile') {
    return { x0: width * 0.065, y0: height * 0.268, x1: width * 0.935, y1: height - 172 };
  }
  if (mode === 'compact') {
    const portrait = width / Math.max(height, 1) < 1.02;
    if (portrait) {
      return { x0: width * 0.085, y0: height * 0.275, x1: width * 0.915, y1: height - Math.max(196, height * 0.205) };
    }
    return { x0: width * 0.315, y0: Math.max(92, height * 0.112), x1: width - width * 0.028, y1: height - Math.max(168, height * 0.205) };
  }
  const pad = Math.max(28, width * 0.036);
  const top = Math.max(96, height * 0.106);
  const bottom = height - Math.max(166, height * 0.182);
  return { x0: width * 0.345, y0: top, x1: width - pad, y1: bottom };
}

/** Creates the single projection used by both outline and beacons. */
export function createAtlasProjection(frame: AtlasRect): GeoProjection {
  return geoConicConformal()
    .parallels(ATLAS_PARALLELS)
    .rotate(ATLAS_ROTATE)
    .fitExtent(
      [
        [frame.x0, frame.y0],
        [frame.x1, frame.y1],
      ],
      mainFeature,
    );
}

/** Independent conic projection for the South China Sea inset (same family, fitted to the southern sheet). */
export function createInsetProjection(extent: [[number, number], [number, number]]): GeoProjection {
  return geoConicConformal()
    .parallels(ATLAS_PARALLELS)
    .rotate(ATLAS_ROTATE)
    .fitExtent(extent, REEF_FEATURE as unknown as Feature<MultiPolygon>);
}

/** Rectangles of surrounding interface that annotation plates must never cover. */
export interface AtlasObstacles {
  /** Measured title block (eyebrow, display title, tagline, issue marks). */
  masthead?: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Measured winter-compass console. */
  console?: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Bottom edge of the fixed global header in CSS pixels. */
  headerBottom?: number;
  /** South-sea inset plate; computed by the layout and also avoided by labels. */
  inset?: { x0: number; y0: number; x1: number; y1: number } | null;
}

interface LabelRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Preferred leader headings per destination (degrees, 0 = east, 90 = south).
 * The first entry is the art-directed ideal; later entries are graceful
 * alternatives considered automatically when a viewport gets too narrow.
 */
const LABEL_PREFERENCES: Record<string, number[]> = {
  mohe: [180, 150, 120, 210],
  hemu: [0, -30, 30, 60],
  harbin: [0, -30, 30, 60],
  changbaishan: [30, 0, 60, -30],
  beijing: [0, 30, -30, 60],
  lhasa: [180, 150, 210, 120],
  lijiang: [-30, 0, -60, 30],
  dali: [30, 60, 0, 90],
  tengchong: [180, 150, 210, 120],
  quanzhou: [-30, 0, -60, 30],
  xiamen: [0, 30, -30, 60],
  chaoshan: [180, -30, 210, 150],
  xishuangbanna: [30, 60, 0, 90],
  sanya: [0, -30, 30, -60],
};

const DEFAULT_PREFERENCES = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180];
const ANGLES = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150, 180];
const EXTRA_DISTANCES = [0, 14, 30, 48, 70, 96, 126, 160, 198, 240, 288, 340, 400];
const RECT_GAP = 6;

function rectsOverlap(a: LabelRect, b: LabelRect, gap: number): boolean {
  return a.x0 < b.x1 + gap && a.x1 + gap > b.x0 && a.y0 < b.y1 + gap && a.y1 + gap > b.y0;
}

function rectAround(point: AtlasPoint, size: BeaconSize): LabelRect {
  return { x0: point.x - size.width / 2, y0: point.y - size.height / 2, x1: point.x + size.width / 2, y1: point.y + size.height / 2 };
}

function pointInsideRect(point: AtlasPoint, rect: LabelRect, pad: number): boolean {
  return point.x > rect.x0 - pad && point.x < rect.x1 + pad && point.y > rect.y0 - pad && point.y < rect.y1 + pad;
}

function angleDistance(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/**
 * Declutters annotation plates around their true coordinates.
 *
 * Each plate is a fixed-size rectangle pushed outward from its anchor along a
 * heading, so its leader always has a visible length and the true anchor dot is
 * never hidden. A deterministic greedy search scores headings by editorial
 * preference and distance while rejecting bounds, the title, the console and
 * every other plate or anchor. Clustered destinations are placed first.
 */
export function placeLabels(
  width: number,
  height: number,
  anchors: Record<string, AtlasPoint>,
  destinations: readonly Destination[],
  mode: AtlasLayoutMode,
  obstacles: AtlasObstacles = {},
): Record<string, AtlasPoint> {
  const narrowPhone = mode === 'mobile' && width < 390;
  /* Tiny phones use a slightly slimmer plate so every destination still fits without overlap. */
  const size = narrowPhone ? { width: 90, height: 42 } : BEACON_SIZE[mode];
  const headerBottom = obstacles.headerBottom ?? (mode === 'mobile' ? 64 : 72);
  const forbidden: { rect: LabelRect; gap: number }[] = [];
  if (obstacles.masthead) forbidden.push({ rect: obstacles.masthead, gap: 8 });
  if (obstacles.console) forbidden.push({ rect: obstacles.console, gap: 8 });
  if (obstacles.inset) forbidden.push({ rect: obstacles.inset, gap: 6 });

  const entries = destinations.filter((destination) => anchors[destination.id]);
  /* Density = how many other true anchors sit close enough to collide. */
  const density = new Map<string, number>();
  for (const destination of entries) {
    const a = anchors[destination.id];
    let count = 0;
    for (const other of entries) {
      if (other.id === destination.id) continue;
      const b = anchors[other.id];
      if (Math.hypot(a.x - b.x, a.y - b.y) < Math.max(size.width, 106)) count += 1;
    }
    density.set(destination.id, count);
  }
  /*
   * Anchors at the edge of the map (Sanya sits on the southern frame, above the
   * console) have the fewest valid slots. A priority boost lets them claim their
   * preferred slot before coastal labels fill it; remaining labels then fan out.
   */
  const PLACEMENT_BOOST: Record<string, number> = { sanya: 100 };
  const weight = (id: string) => (density.get(id) ?? 0) + (PLACEMENT_BOOST[id] ?? 0);
  const order = [...entries].sort((a, b) => weight(b.id) - weight(a.id) || entries.indexOf(a) - entries.indexOf(b));
  const allAnchors = Object.values(anchors);

  interface PassOptions {
    strictAnchors: boolean;
    gap: number;
    edge: number;
    topPad: number;
  }

  const attempt = (options: PassOptions): { labels: Record<string, AtlasPoint>; clean: boolean } => {
    const placed: LabelRect[] = [];
    const labels: Record<string, AtlasPoint> = {};
    let clean = true;
    for (const destination of order) {
      const anchor = anchors[destination.id];
      const prefs = LABEL_PREFERENCES[destination.id] ?? DEFAULT_PREFERENCES;
      let best: { point: AtlasPoint; cost: number } | null = null;
      let relaxed: { point: AtlasPoint; cost: number } | null = null;
      for (const angle of ANGLES) {
        const theta = (angle * Math.PI) / 180;
        const dirX = Math.cos(theta);
        const dirY = Math.sin(theta);
        /* Distance from anchor to the plate boundary along this heading. */
        const support = Math.abs(dirX) * (size.width / 2) + Math.abs(dirY) * (size.height / 2) + RECT_GAP;
        const prefIndex = prefs.findIndex((pref) => angleDistance(pref, angle) <= 1);
        const rank = prefIndex >= 0 ? prefIndex : prefs.length + angleDistance(prefs[prefs.length - 1], angle) / 30;
        const headingCost = rank * 18 + Math.min(angleDistance(prefs[0], angle), 180) * 0.16;
        for (const extra of EXTRA_DISTANCES) {
          const distance = support + extra;
          const point = { x: anchor.x + dirX * distance, y: anchor.y + dirY * distance };
          const rect = rectAround(point, size);
          const outOfBounds =
            rect.x0 < options.edge || rect.x1 > width - options.edge || rect.y0 < headerBottom + options.topPad || rect.y1 > height - options.edge;
          let hardBad = outOfBounds;
          if (!hardBad) {
            for (const zone of forbidden) {
              if (rectsOverlap(rect, zone.rect, zone.gap)) {
                hardBad = true;
                break;
              }
            }
          }
          if (!hardBad) {
            for (const other of placed) {
              if (rectsOverlap(rect, other, options.gap)) {
                hardBad = true;
                break;
              }
            }
          }
          if (!hardBad && options.strictAnchors) {
            for (const pointAnchor of allAnchors) {
              if (pointInsideRect(pointAnchor, rect, 4)) {
                hardBad = true;
                break;
              }
            }
          }
          const cost = headingCost + extra * 0.42 + distance * 0.02;
          if (!hardBad) {
            if (!best || cost < best.cost) best = { point, cost };
          } else if (!relaxed || cost < relaxed.cost) {
            relaxed = { point, cost };
          }
        }
      }
      if (!best) clean = false;
      const choice = best ?? relaxed ?? { point: { x: anchor.x, y: anchor.y }, cost: 0 };
      labels[destination.id] = { x: Math.round(choice.point.x * 10) / 10, y: Math.round(choice.point.y * 10) / 10 };
      placed.push(rectAround(labels[destination.id], size));
    }
    return { labels, clean };
  };

  /*
   * Progressive relaxation: first keep every plate clear of bounds, UI zones,
   * other plates and anchor dots. Only if a narrow viewport has no clean packing
   * do we reduce breathing gaps, then finally allow a plate to pass over an
   * anchor dot. Clean passes are always preferred; the last pass is a safety net.
   */
  const baseEdge = narrowPhone ? 6 : mode === 'mobile' ? 8 : 12;
  const passes: PassOptions[] = [
    { strictAnchors: true, gap: 4, edge: baseEdge, topPad: 8 },
    { strictAnchors: true, gap: 2, edge: 4, topPad: 5 },
    { strictAnchors: false, gap: 2, edge: 3, topPad: 3 },
  ];
  let chosen = attempt(passes[0]);
  for (let index = 1; index < passes.length && !chosen.clean; index += 1) {
    chosen = attempt(passes[index]);
  }

  /*
   * Narrow-phone safety net: when free radial slots run out, fall back to an
   * evenly spaced annotation lattice between the masthead and console. Every
   * destination is matched to its own lattice cell (nearest preferred heading,
   * never covering UI/inset); cells are disjoint by construction, so all
   * fourteen controls stay on-screen, legible and individually clickable.
   */
  if (!chosen.clean) {
    const latticeEdge = mode === 'mobile' ? 6 : 8;
    const top = Math.max(headerBottom + 6, obstacles.masthead ? obstacles.masthead.y1 + 8 : 0);
    const bottom = obstacles.console ? obstacles.console.y0 - 8 : height - latticeEdge;
    const gapX = 3;
    const gapY = 2;
    const usableW = width - latticeEdge * 2;
    const cols = Math.max(1, Math.floor((usableW + gapX) / (size.width + gapX)));
    const spareX = Math.max(0, usableW - (cols * size.width + (cols - 1) * gapX));
    const padX = spareX / (cols + 1);
    const usableH = Math.max(0, bottom - top);
    const rows = Math.max(1, Math.floor((usableH + gapY) / (size.height + gapY)));
    const spareY = Math.max(0, usableH - (rows * size.height + (rows - 1) * gapY));
    const padY = spareY / Math.max(rows + 1, 1);
    const cells: { point: AtlasPoint; rect: LabelRect }[] = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const point = {
          x: latticeEdge + padX + size.width / 2 + col * (size.width + gapX + padX),
          y: top + padY + size.height / 2 + row * (size.height + gapY + padY),
        };
        const rect = rectAround(point, size);
        if (rect.x0 < latticeEdge - 0.01 || rect.x1 > width - latticeEdge + 0.01 || rect.y1 > height - latticeEdge + 0.01) continue;
        if (forbidden.some((zone) => rectsOverlap(rect, zone.rect, 4))) continue;
        cells.push({ point, rect });
      }
    }
    const latticeLabels: Record<string, AtlasPoint> = {};
    for (const destination of order) {
      const anchor = anchors[destination.id];
      const prefs = LABEL_PREFERENCES[destination.id] ?? DEFAULT_PREFERENCES;
      let bestIndex = -1;
      let bestCost = Infinity;
      cells.forEach((cell, index) => {
        const dx = cell.point.x - anchor.x;
        const dy = cell.point.y - anchor.y;
        const dist = Math.hypot(dx, dy);
        const heading = (Math.atan2(dy, dx) * 180) / Math.PI;
        let headingMiss = 180;
        for (const pref of prefs) headingMiss = Math.min(headingMiss, angleDistance(pref, heading));
        let cost = dist + headingMiss * 0.16;
        if (allAnchors.some((dot) => pointInsideRect(dot, cell.rect, 3))) cost += 60;
        if (cost < bestCost) {
          bestCost = cost;
          bestIndex = index;
        }
      });
      if (bestIndex >= 0) {
        const [cell] = cells.splice(bestIndex, 1);
        latticeLabels[destination.id] = { x: Math.round(cell.point.x * 10) / 10, y: Math.round(cell.point.y * 10) / 10 };
      }
    }
    if (Object.keys(latticeLabels).length === entries.length) {
      const orderedLattice: Record<string, AtlasPoint> = {};
      for (const destination of entries) orderedLattice[destination.id] = latticeLabels[destination.id];
      return orderedLattice;
    }
  }

  /* Preserve input order for predictable serialisation. */
  const ordered: Record<string, AtlasPoint> = {};
  for (const destination of entries) ordered[destination.id] = chosen.labels[destination.id];
  return ordered;
}

/** Nearest point on a plate's border to its anchor, for drawing the leader hairline. */
export function leaderEnd(anchor: AtlasPoint, label: AtlasPoint, size: BeaconSize): AtlasPoint {
  const dx = anchor.x - label.x;
  const dy = anchor.y - label.y;
  const hx = size.width / 2;
  const hy = size.height / 2;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return { x: label.x, y: label.y };
  const scale = Math.min(Math.abs(dx) > 0.001 ? hx / Math.abs(dx) : Infinity, Math.abs(dy) > 0.001 ? hy / Math.abs(dy) : Infinity);
  return { x: label.x + dx * scale, y: label.y + dy * scale };
}

export function computeAtlasLayout(
  rawWidth: number,
  rawHeight: number,
  destinations: readonly Destination[],
  deviceDpr = 1,
  obstacles: AtlasObstacles = {},
): AtlasLayout {
  const width = Math.max(280, Math.round(rawWidth));
  const height = Math.max(420, Math.round(rawHeight));
  const dpr = resolveAtlasDpr(width, deviceDpr);
  const mode = resolveLayoutMode(width, height);
  const frame = resolveAtlasFrame(mode, width, height);
  const projection = createAtlasProjection(frame);
  const path = geoPath(projection);
  const bounds = path.bounds(mainFeature);
  const inset = resolveInsetRect(mode, width, height, obstacles);
  const anchors: Record<string, AtlasPoint> = {};
  for (const destination of destinations) {
    const [lon, lat] = destination.coordinates;
    const point = projection([lon, lat]);
    if (!point) continue;
    anchors[destination.id] = { x: point[0], y: point[1] };
  }
  const labels = placeLabels(width, height, anchors, destinations, mode, { ...obstacles, inset });
  const beacon = width < 390 && mode === 'mobile' ? { width: 90, height: 42 } : BEACON_SIZE[mode];
  const longest = Math.max(width, height);
  const scale = 1024 / longest;
  const maskWidth = width >= height ? 1024 : Math.max(128, Math.round(width * scale));
  const maskHeight = height > width ? 1024 : Math.max(128, Math.round(height * scale));
  return {
    width,
    height,
    dpr,
    mode,
    frame,
    mapBounds: { x0: bounds[0][0], y0: bounds[0][1], x1: bounds[1][0], y1: bounds[1][1] },
    mapPath: path(mainFeature) ?? '',
    anchors,
    labels,
    beacon,
    maskWidth,
    maskHeight,
    inset,
  };
}

/**
 * Browser-only: rasterises the shared vector path into a coverage texture.
 * White on transparent; alpha becomes the GLSL land mask. Path2D is created
 * from d3-geo's SVG path, then transformed from CSS pixels to mask texels.
 */
export function createAtlasMask(layout: AtlasLayout): HTMLCanvasElement {
  const { width, height, maskWidth, maskHeight } = layout;
  const canvas = document.createElement('canvas');
  canvas.width = maskWidth;
  canvas.height = maskHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas unavailable for atlas mask');
  context.clearRect(0, 0, maskWidth, maskHeight);
  context.setTransform(maskWidth / width, 0, 0, maskHeight / height, 0, 0);
  context.fillStyle = '#ffffff';
  const shape = new Path2D(layout.mapPath);
  context.fill(shape, 'nonzero');
  context.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

/** Static vector data for the south-sea inset (same merged outline, independently fitted). */
export interface AtlasInsetGeometry {
  viewBoxWidth: number;
  viewBoxHeight: number;
  /** Southern coastline, Hainan, Taiwan and coastal islands (clipped by the inset viewBox). */
  contextPath: string;
  reefs: { x: number; y: number; r: number; o: number }[];
  dashes: { x1: number; y1: number; x2: number; y2: number }[];
}

export const INSET_VIEW_WIDTH = 100;
export const INSET_VIEW_HEIGHT = 124;

/**
 * The corner chart uses the same conic family but is fitted to its own sheet
 * (lon 104.5–124°E, lat 2–26°N) so that Hainan, Taiwan, the reef dot-matrix and
 * the ten dashed segments of the source data are legible at instrument scale.
 */
export function buildAtlasInset(): AtlasInsetGeometry {
  const corners = [
    [104.5, 2.0],
    [124.0, 2.0],
    [124.0, 26.0],
    [104.5, 26.0],
  ];
  const projection = geoConicConformal()
    .parallels(ATLAS_PARALLELS)
    .rotate(ATLAS_ROTATE)
    .fitExtent(
      [
        [7, 7],
        [INSET_VIEW_WIDTH - 7, INSET_VIEW_HEIGHT - 7],
      ],
      { type: 'MultiPoint', coordinates: corners } as never,
    );
  const path = geoPath(projection);
  const contextPath = path(mainFeature) ?? '';
  const reefs: AtlasInsetGeometry['reefs'] = [];
  for (const [lon, lat, weight] of outline.reefs) {
    const point = projection([lon, lat]);
    if (!point) continue;
    reefs.push({
      x: Math.round(point[0] * 100) / 100,
      y: Math.round(point[1] * 100) / 100,
      r: weight === 3 ? 1.55 : weight === 2 ? 1.15 : 0.8,
      o: weight === 3 ? 0.95 : weight === 2 ? 0.82 : 0.62,
    });
  }
  const dashes: AtlasInsetGeometry['dashes'] = [];
  for (const [from, to] of outline.dashes) {
    const a = projection(from);
    const b = projection(to);
    if (!a || !b) continue;
    dashes.push({
      x1: Math.round(a[0] * 100) / 100,
      y1: Math.round(a[1] * 100) / 100,
      x2: Math.round(b[0] * 100) / 100,
      y2: Math.round(b[1] * 100) / 100,
    });
  }
  return { viewBoxWidth: INSET_VIEW_WIDTH, viewBoxHeight: INSET_VIEW_HEIGHT, contextPath, reefs, dashes };
}
