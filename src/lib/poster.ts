import { ACCENTS, SITE } from '../data/taxonomy';
import type { AccentId, Destination, TripStop } from '../types/domain';
import { signedTemp } from './format';
import {
  encodeTrip,
  formatTripBudget,
  formatTripTempRange,
  normalizeTrip,
  summarizeTrip,
  temperaturePosition,
  type TripSummary,
} from './trip';

/** Fixed pixel size of the exported boarding-pass artwork. */
export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1350;
export const POSTER_FILENAME = 'isotherm-ticket.png';
export const POSTER_SMALL_PRINT = '人均估算 · 不含出发地往返大交通 · 非报价';

export type PosterFontFamily = 'serif' | 'sans';

const SERIF_STACK = '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';
const SANS_STACK = '"Noto Sans SC Variable", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';

/** Canonical CSS font shorthand shared by every poster measurement and draw call. */
export function posterFont(weight: number, size: number, family: PosterFontFamily = 'sans'): string {
  return `${weight} ${size}px ${family === 'serif' ? SERIF_STACK : SANS_STACK}`;
}

const PALETTE = {
  ink: '#06151D',
  inkDeep: '#071A22',
  inkMuted: '#4F6268',
  inkSoft: '#3F555C',
  paper: '#F4F1E8',
  paperLight: '#F8F4EA',
  paperShade: '#EAE2D0',
  frost: '#B8F1EC',
  gold: '#FFD27A',
  ember: '#FF6B3D',
  cinnabar: '#E5432C',
} as const;

/** One-line stop view model consumed by layout and drawing. */
export interface PosterStopModel {
  id: string;
  name: string;
  seal: string;
  accent: AccentId;
  days: number;
  winterLow: number;
  winterHigh: number;
}

/** Pure description of everything printed on the ticket; independent of Canvas. */
export interface PosterModel {
  stops: PosterStopModel[];
  summary: TripSummary;
  generatedAt: Date;
  serial: string;
  issueDate: string;
  totalDaysText: string;
  stopCountText: string;
  budgetText: string;
  tempRangeText: string;
  coldText: string;
  warmText: string;
  spanText: string;
  smallPrint: string;
  empty: boolean;
}

/** FNV-1a followed by a Murmur-style avalanche for well-spread ticket numbers. */
function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

/** Deterministic serial such as ISW-2026-7K2Q, derived from generation time and stops. */
export function deriveTicketSerial(generatedAt: Date, stops: readonly TripStop[]): string {
  const date = isValidDate(generatedAt) ? generatedAt : new Date(0);
  const payload = `${date.getTime()}|${encodeTrip(Array.isArray(stops) ? stops : [])}`;
  const code = (hashString(payload) % 1679616).toString(36).toUpperCase().padStart(4, '0');
  return `ISW-${date.getFullYear()}-${code}`;
}

/** Local issue date printed beside the serial; never a departure date. */
export function formatIssueDate(date: Date): string {
  if (!isValidDate(date)) return '—';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

function resolveAccent(accent: AccentId): AccentId {
  return accent && Object.prototype.hasOwnProperty.call(ACCENTS, accent) ? accent : 'ember';
}

/** Builds the sanitised poster view model; invalid stops are dropped, never thrown. */
export function buildPosterModel(input: {
  stops: readonly TripStop[];
  destinations: readonly Destination[];
  generatedAt?: Date;
}): PosterModel {
  const destinations = Array.isArray(input?.destinations) ? input.destinations : [];
  const rawStops = Array.isArray(input?.stops) ? input.stops : [];
  const generatedAt = isValidDate(input?.generatedAt) ? input.generatedAt : new Date();
  const normalized = normalizeTrip(rawStops, destinations);
  const summary = summarizeTrip(normalized, destinations);
  const stops: PosterStopModel[] = summary.stops.map(({ destination }) => ({
    id: destination.id,
    name: destination.name || destination.shortName || destination.id,
    seal: typeof destination.seal === 'string' && destination.seal ? destination.seal : '冬',
    accent: resolveAccent(destination.accent),
    days: normalized.find((stop) => stop.id === destination.id)?.days ?? 1,
    winterLow: destination.winter.low,
    winterHigh: destination.winter.high,
  }));
  const empty = stops.length === 0;
  const serial = deriveTicketSerial(generatedAt, normalized);
  return {
    stops,
    summary,
    generatedAt,
    serial,
    issueDate: formatIssueDate(generatedAt),
    totalDaysText: String(summary.totalDays),
    stopCountText: String(summary.count),
    budgetText: empty ? '—' : formatTripBudget(summary),
    tempRangeText: empty ? '—' : formatTripTempRange(summary),
    coldText: empty ? '—' : signedTemp(summary.tempLow),
    warmText: empty ? '—' : signedTemp(summary.tempHigh),
    spanText: empty ? '—' : `${summary.tempSpan}°`,
    smallPrint: POSTER_SMALL_PRINT,
    empty,
  };
}

export interface FitSingleLineOptions {
  maxWidth: number;
  maxSize: number;
  minSize: number;
  /** Width in pixels for the candidate text at the candidate font size. */
  measure: (text: string, fontSize: number) => number;
  ellipsis?: string;
}

export interface FitSingleLineResult {
  text: string;
  fontSize: number;
  width: number;
  truncated: boolean;
}

/**
 * Picks the largest integer font size in [minSize, maxSize] that fits maxWidth.
 * Only if even minSize overflows does it fall back to an ellipsised string.
 */
export function fitSingleLine(text: string, options: FitSingleLineOptions): FitSingleLineResult {
  const source = typeof text === 'string' ? text : '';
  const { maxWidth, measure } = options;
  const maxSize = Math.max(1, Math.floor(options.maxSize));
  const minSize = Math.max(1, Math.min(maxSize, Math.floor(options.minSize)));
  const ellipsis = options.ellipsis ?? '…';
  const limit = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : 0;
  const fits = (candidate: string, size: number) => measure(candidate, size) <= limit + 0.001;

  if (fits(source, maxSize)) {
    return { text: source, fontSize: maxSize, width: measure(source, maxSize), truncated: false };
  }
  for (let size = maxSize - 1; size >= minSize; size -= 1) {
    if (fits(source, size)) {
      return { text: source, fontSize: size, width: measure(source, size), truncated: false };
    }
  }
  const characters = Array.from(source);
  for (let cut = characters.length - 1; cut > 0; cut -= 1) {
    const candidate = `${characters.slice(0, cut).join('').trimEnd()}${ellipsis}`;
    if (fits(candidate, minSize)) {
      return { text: candidate, fontSize: minSize, width: measure(candidate, minSize), truncated: true };
    }
  }
  return { text: ellipsis, fontSize: minSize, width: measure(ellipsis, minSize), truncated: true };
}

export interface PosterRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PosterTicketLayout {
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  /** Slight counter-clockwise tilt in radians. */
  rotation: number;
  perfY: number;
  notchRadius: number;
  scallopRadius: number;
  cornerCut: number;
}

export interface PosterStopRowLayout {
  index: number;
  id: string;
  top: number;
  height: number;
  centerY: number;
  ordinalBox: PosterRect;
  sealBox: PosterRect;
  nameBox: PosterRect;
  daysBox: PosterRect;
  nameFontMax: number;
  nameFontMin: number;
}

export interface PosterLayout {
  ticket: PosterTicketLayout;
  main: PosterRect;
  stub: PosterRect;
  list: PosterRect;
  rows: PosterStopRowLayout[];
  empty: boolean;
  placeholder: PosterRect;
  temperatureTrack: PosterRect;
  smallPrintBox: PosterRect;
}

const TICKET_LAYOUT: PosterTicketLayout = {
  width: 928,
  height: 1152,
  centerX: POSTER_WIDTH / 2,
  centerY: 654,
  rotation: (-1.7 * Math.PI) / 180,
  perfY: 836,
  notchRadius: 15,
  scallopRadius: 8,
  cornerCut: 24,
};

const INNER_LEFT = 64;
const INNER_RIGHT = 864;
const LIST_TOP = 370;
const LIST_BOTTOM = 802;
const ROW_HEIGHT_MAX = 108;

/** Pure geometry for stop rows and the stub; used by both the renderer and layout tests. */
export function layoutPoster(model: Pick<PosterModel, 'stops'>): PosterLayout {
  const sources = Array.isArray(model?.stops) ? model.stops : [];
  const slotHeight = LIST_BOTTOM - LIST_TOP;
  const rowHeight = sources.length ? Math.min(ROW_HEIGHT_MAX, Math.floor(slotHeight / sources.length)) : 0;
  const usedHeight = rowHeight * sources.length;
  const start = LIST_TOP + (slotHeight - usedHeight) / 2;
  const rows: PosterStopRowLayout[] = sources.map((stop, index) => {
    const top = start + index * rowHeight;
    const centerY = top + rowHeight / 2;
    const daysBox: PosterRect = { x: 740, y: centerY - 34, width: INNER_RIGHT - 740, height: 68 };
    return {
      index,
      id: stop.id,
      top,
      height: rowHeight,
      centerY,
      ordinalBox: { x: INNER_LEFT, y: centerY - 14, width: 28, height: 28 },
      sealBox: { x: 104, y: centerY - 36, width: 72, height: 72 },
      nameBox: { x: 202, y: centerY - 36, width: daysBox.x - 20 - 202, height: 72 },
      daysBox,
      nameFontMax: 56,
      nameFontMin: 34,
    };
  });
  return {
    ticket: { ...TICKET_LAYOUT },
    main: { x: 0, y: 0, width: TICKET_LAYOUT.width, height: TICKET_LAYOUT.perfY },
    stub: { x: 0, y: TICKET_LAYOUT.perfY, width: TICKET_LAYOUT.width, height: TICKET_LAYOUT.height - TICKET_LAYOUT.perfY },
    list: { x: INNER_LEFT, y: LIST_TOP, width: INNER_RIGHT - INNER_LEFT, height: slotHeight },
    rows,
    empty: rows.length === 0,
    placeholder: { x: INNER_LEFT, y: LIST_TOP, width: INNER_RIGHT - INNER_LEFT, height: slotHeight },
    temperatureTrack: { x: 64, y: 1046, width: 800, height: 14 },
    smallPrintBox: { x: 64, y: 1098, width: 800, height: 28 },
  };
}

/** Small deterministic PRNG so paper grain and stars are reproducible for a ticket. */
function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

interface DrawTextOptions {
  font: string;
  color: string;
  align?: 'left' | 'center' | 'right';
  tracking?: number;
}

/** Draws one line of text with optional manual tracking (for uppercase labels). */
function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: DrawTextOptions,
): void {
  const align = options.align ?? 'left';
  const tracking = options.tracking ?? 0;
  ctx.save();
  ctx.font = options.font;
  ctx.fillStyle = options.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (!tracking) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    ctx.restore();
    return;
  }
  const characters = Array.from(text);
  const widths = characters.map((character) => ctx.measureText(character).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, characters.length - 1) * tracking;
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (let index = 0; index < characters.length; index += 1) {
    ctx.fillText(characters[index], cursor, y);
    cursor += widths[index] + tracking;
  }
  ctx.restore();
}

function measureTextWidth(ctx: CanvasRenderingContext2D, text: string, font: string, tracking = 0): number {
 ctx.save();
 ctx.font = font;
 const characters = Array.from(text);
  let width: number;
 if (tracking) {
   const widths = characters.map((character) => ctx.measureText(character).width);
   width = widths.reduce((sum, part) => sum + part, 0) + Math.max(0, characters.length - 1) * tracking;
 } else {
   width = ctx.measureText(text).width;
 }
 ctx.restore();
 return width;
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string | CanvasGradient,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/**
 * Ticket silhouette: cut top-left corner, two round side notches at the perforation
 * and a scalloped tear edge along the bottom. Traversal is clockwise.
 */
function traceTicketPath(ctx: CanvasRenderingContext2D, ticket: PosterTicketLayout): void {
  const { width: w, height: h, perfY, notchRadius: r, scallopRadius: s, cornerCut } = ticket;
  ctx.beginPath();
  ctx.moveTo(cornerCut, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, perfY - r);
  ctx.arc(w, perfY, r, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(w, h);
  for (let x = w - s; x >= s; x -= s * 2) {
    ctx.arc(x, h, s, 0, Math.PI, true);
  }
  ctx.lineTo(0, perfY + r);
  ctx.arc(0, perfY, r, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(0, cornerCut);
  ctx.closePath();
}

function paintRadialGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  stops: readonly [number, string][],
): void {
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawBackdrop(ctx: CanvasRenderingContext2D, rng: () => number): void {
  const { width: w, height: h } = { width: POSTER_WIDTH, height: POSTER_HEIGHT };
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#081B26');
  base.addColorStop(0.44, PALETTE.ink);
  base.addColorStop(1, '#030D13');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  paintRadialGlow(ctx, 902, 96, 660, [
    [0, 'rgba(255,210,122,0.22)'],
    [0.42, 'rgba(255,139,76,0.10)'],
    [1, 'rgba(6,21,29,0)'],
  ]);
  paintRadialGlow(ctx, 74, 1246, 610, [
    [0, 'rgba(255,107,61,0.22)'],
    [0.5, 'rgba(229,67,44,0.08)'],
    [1, 'rgba(6,21,29,0)'],
  ]);
  paintRadialGlow(ctx, 80, 140, 520, [
    [0, 'rgba(184,241,236,0.12)'],
    [0.55, 'rgba(184,241,236,0.035)'],
    [1, 'rgba(6,21,29,0)'],
  ]);

  /* Faint isotherm contour lines drifting behind the ticket. */
  ctx.save();
  ctx.lineWidth = 1.15;
  for (let line = 0; line < 13; line += 1) {
    ctx.beginPath();
    for (let x = -24; x <= w + 24; x += 24) {
      const y =
        208 +
        line * 34 +
        Math.sin(x * 0.0086 + line * 0.44) * 32 +
        Math.sin(x * 0.0031 + line * 0.73) * 20;
      if (x === -24) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = line % 3 === 0 ? 'rgba(255,210,122,0.105)' : 'rgba(184,241,236,0.07)';
    ctx.stroke();
  }
  ctx.restore();

  /* Stars: mostly small dust, with a few four-ray glints and cross sparkles. */
  const starColors = ['#F4F1E8', '#B8F1EC', '#FFD27A'];
  for (let index = 0; index < 170; index += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const depth = rng();
    const radius = 0.45 + depth * depth * 1.85;
    const alpha = 0.22 + rng() * 0.58;
    const color = starColors[Math.floor(rng() * starColors.length) % starColors.length];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (index % 13 === 0) {
      const reach = 5 + rng() * 7;
      ctx.globalAlpha = alpha * 0.7;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - reach, y);
      ctx.lineTo(x + reach, y);
      ctx.moveTo(x, y - reach);
      ctx.lineTo(x, y + reach);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* Luminous ribbons: gold to ember sweeping under the lower edge, frost to gold above. */
  const warmRibbon = ctx.createLinearGradient(-40, 1240, 1120, 1100);
  warmRibbon.addColorStop(0, '#FFD27A');
  warmRibbon.addColorStop(0.34, '#FFB45C');
  warmRibbon.addColorStop(0.68, '#FF7A47');
  warmRibbon.addColorStop(0.9, '#E5432C');
  warmRibbon.addColorStop(1, '#FF6B3D');
  const coolRibbon = ctx.createLinearGradient(0, 40, 1120, 220);
  coolRibbon.addColorStop(0, '#B8F1EC');
  coolRibbon.addColorStop(0.55, '#FFD27A');
  coolRibbon.addColorStop(1, '#FF6B3D');

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const pass of [
    { width: 66 * 3.4, alpha: 0.09 },
    { width: 66 * 1.8, alpha: 0.2 },
    { width: 66 * 0.62, alpha: 0.78 },
  ]) {
    ctx.globalAlpha = pass.alpha;
    ctx.strokeStyle = warmRibbon;
    ctx.lineWidth = pass.width;
    ctx.beginPath();
    ctx.moveTo(-90, 1184);
    ctx.bezierCurveTo(150, 1016, 336, 1336, 628, 1262);
    ctx.bezierCurveTo(832, 1212, 982, 1124, 1190, 1082);
    ctx.stroke();
  }
  for (const pass of [
    { width: 26 * 3.2, alpha: 0.07 },
    { width: 26 * 1.7, alpha: 0.17 },
    { width: 26 * 0.6, alpha: 0.55 },
  ]) {
    ctx.globalAlpha = pass.alpha;
    ctx.strokeStyle = coolRibbon;
    ctx.lineWidth = pass.width;
    ctx.beginPath();
    ctx.moveTo(-90, 306);
    ctx.bezierCurveTo(112, 38, 396, -42, 702, 18);
    ctx.bezierCurveTo(902, 58, 1054, 146, 1170, 268);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCinnabarSeal(ctx: CanvasRenderingContext2D, rng: () => number): void {
  ctx.save();
  ctx.translate(808, 111);
  ctx.rotate((7 * Math.PI) / 180);
  ctx.fillStyle = PALETTE.cinnabar;
  ctx.fillRect(-50, -50, 100, 100);
  ctx.strokeStyle = 'rgba(251,247,238,0.92)';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(-41, -41, 82, 82);
  ctx.fillStyle = '#FBF7EE';
  ctx.font = posterFont(900, 60, 'serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('冬', 0, 2);
  /* Sparse gaps imitate a hand-pressed chop rather than a flat vector badge. */
  for (let index = 0; index < 18; index += 1) {
    ctx.fillStyle = `rgba(244,241,232,${(0.22 + rng() * 0.32).toFixed(3)})`;
    const size = 1 + rng() * 1.4;
    ctx.fillRect((rng() - 0.5) * 86, (rng() - 0.5) * 86, size, size);
  }
  ctx.restore();
}

function drawTicketHeader(ctx: CanvasRenderingContext2D, rng: () => number): void {
  drawText(ctx, 'ISOTHERM · WINTER SERIES 01', 64, 84, {
    font: posterFont(600, 19, 'sans'),
    color: PALETTE.inkMuted,
    tracking: 3,
  });
  ctx.fillStyle = 'rgba(6,21,29,0.22)';
  ctx.fillRect(64, 108, 800, 1);

  drawText(ctx, '等温线', 64, 194, {
    font: posterFont(900, 148, 'serif'),
    color: PALETTE.inkDeep,
    tracking: 2,
  });
  drawText(ctx, SITE.tagline, 66, 288, {
    font: posterFont(500, 20, 'sans'),
    color: PALETTE.inkSoft,
    tracking: 2.2,
  });

  drawText(ctx, 'ISOTHERM', 544, 158, {
    font: posterFont(700, 26, 'sans'),
    color: PALETTE.inkDeep,
    tracking: 7,
  });
  const bar = ctx.createLinearGradient(544, 0, 618, 0);
  bar.addColorStop(0, PALETTE.gold);
  bar.addColorStop(1, PALETTE.ember);
  ctx.fillStyle = bar;
  ctx.fillRect(544, 181, 72, 3);
  drawText(ctx, '寒假登机牌', 544, 222, {
    font: posterFont(900, 43, 'serif'),
    color: PALETTE.inkDeep,
    tracking: 1,
  });

  drawCinnabarSeal(ctx, rng);

  ctx.fillStyle = PALETTE.inkDeep;
  ctx.fillRect(64, 316, 800, 2);
  ctx.fillStyle = 'rgba(6,21,29,0.28)';
  ctx.fillRect(64, 321, 800, 1);
}

function drawListHeading(ctx: CanvasRenderingContext2D, empty: boolean): void {
  const titleFont = posterFont(700, 22, 'sans');
  const titleWidth = measureTextWidth(ctx, '冬境印存', titleFont, 3);
  drawText(ctx, '冬境印存', 64, 348, { font: titleFont, color: PALETTE.inkDeep, tracking: 3 });
  drawText(ctx, 'WINTER STOPS', 64 + titleWidth + 16, 348, {
    font: posterFont(600, 15, 'sans'),
    color: PALETTE.inkMuted,
    tracking: 3,
  });
  drawText(ctx, empty ? '待启封' : '按抵达顺序', 864, 348, {
    font: posterFont(500, 18, 'sans'),
    color: PALETTE.inkMuted,
    align: 'right',
    tracking: 1.4,
  });
}

function drawDottedLeader(ctx: CanvasRenderingContext2D, startX: number, endX: number, y: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(6,21,29,0.30)';
  for (let x = startX; x <= endX; x += 7.5) {
    ctx.beginPath();
    ctx.arc(x, y, 1.05, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawStopRows(
  ctx: CanvasRenderingContext2D,
  model: PosterModel,
  layout: PosterLayout,
  rng: () => number,
): void {
  const { rows } = layout;
  for (const row of rows) {
    const stop = model.stops[row.index];
    if (!stop) continue;
    if (row.index > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(6,21,29,0.20)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.moveTo(64, row.top);
      ctx.lineTo(864, row.top);
      ctx.stroke();
      ctx.restore();
    }

    drawText(ctx, String(row.index + 1).padStart(2, '0'), 64, row.centerY, {
      font: posterFont(700, 18, 'sans'),
      color: '#5A6B70',
      tracking: 1.5,
    });

    /* Destination seal: rounded-off square with accent face, ink glyph and worn specks. */
    const theme = ACCENTS[stop.accent] ?? ACCENTS.ember;
    const sealCenterX = row.sealBox.x + row.sealBox.width / 2;
    const sealCenterY = row.sealBox.y + row.sealBox.height / 2;
    const half = row.sealBox.width / 2;
    ctx.save();
    ctx.translate(sealCenterX, sealCenterY);
    ctx.rotate(row.index % 2 === 0 ? -0.055 : 0.04);
    ctx.fillStyle = theme.color;
    ctx.fillRect(-half, -half, half * 2, half * 2);
    ctx.strokeStyle = 'rgba(6,21,29,0.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-half + 0.5, -half + 0.5, half * 2 - 1, half * 2 - 1);
    ctx.strokeStyle = 'rgba(255,255,255,0.36)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-half + 5.5, -half + 5.5, half * 2 - 11, half * 2 - 11);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-half + 7, -half + 7, half * 2 - 14, half * 2 - 14);
    ctx.clip();
    for (let speck = 0; speck < 12; speck += 1) {
      ctx.globalAlpha = 0.07 + rng() * 0.09;
      ctx.fillStyle = theme.ink;
      const size = 2 + rng() * 3;
      ctx.fillRect((rng() - 0.5) * 58, (rng() - 0.5) * 58, size, size);
    }
    ctx.restore();
    ctx.fillStyle = theme.ink;
    ctx.font = posterFont(900, 44, 'serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stop.seal, 0, 2);
    ctx.restore();

    /* Destination name shrinks to fit its column instead of clipping into the stamp or days. */
    const fitted = fitSingleLine(stop.name, {
      maxWidth: row.nameBox.width,
      maxSize: row.nameFontMax,
      minSize: row.nameFontMin,
      measure: (value, size) => measureTextWidth(ctx, value, posterFont(900, size, 'serif')),
    });
    drawText(ctx, fitted.text, row.nameBox.x, row.centerY + 1, {
      font: posterFont(900, fitted.fontSize, 'serif'),
      color: PALETTE.ink,
    });

    const unitFont = posterFont(600, 21, 'sans');
    const unitWidth = measureTextWidth(ctx, '天', unitFont);
    const daysFont = posterFont(900, 52, 'serif');
    const daysText = String(stop.days);
    const daysWidth = measureTextWidth(ctx, daysText, daysFont);
    const daysRight = row.daysBox.x + row.daysBox.width;
    const unitX = daysRight - unitWidth;
    const numberX = unitX - 8 - daysWidth;
    const leaderStart = row.nameBox.x + fitted.width + 18;
    const leaderEnd = numberX - 20;
    if (leaderEnd - leaderStart > 14) drawDottedLeader(ctx, leaderStart, leaderEnd, row.centerY + 8);
    drawText(ctx, daysText, numberX, row.centerY, { font: daysFont, color: PALETTE.ink });
    drawText(ctx, '天', unitX, row.centerY + 9, { font: unitFont, color: PALETTE.inkMuted });
  }
}

function drawEmptyState(ctx: CanvasRenderingContext2D, layout: PosterLayout): void {
  const centerX = layout.ticket.width / 2;
  const centerY = layout.placeholder.y + layout.placeholder.height / 2;
  ctx.save();
  ctx.translate(centerX, centerY - 60);
  ctx.rotate(-0.075);
  ctx.strokeStyle = 'rgba(229,67,44,0.55)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 6]);
  ctx.strokeRect(-52, -52, 104, 104);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(229,67,44,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-43, -43, 86, 86);
  ctx.fillStyle = 'rgba(229,67,44,0.42)';
  ctx.font = posterFont(900, 58, 'serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('冬', 0, 3);
  ctx.restore();
  drawText(ctx, '还没盖下第一枚冬境印', centerX, centerY + 46, {
    font: posterFont(900, 46, 'serif'),
    color: PALETTE.ink,
    align: 'center',
  });
  drawText(ctx, '去寻一个冬天，把第一站盖在这里。', centerX, centerY + 92, {
    font: posterFont(500, 24, 'sans'),
    color: PALETTE.inkSoft,
    align: 'center',
    tracking: 1,
  });
}

function drawStub(ctx: CanvasRenderingContext2D, model: PosterModel, layout: PosterLayout): void {
  const { width: w } = layout.ticket;
  const left = 64;
  const right = 864;
  const headerY = 878;
  const labelY = 925;
  const valueY = 971;
  const labelFont = posterFont(600, 19, 'sans');
  const labelColor = PALETTE.inkMuted;

  /* Stub heading, ticket serial and issue date. */
  const summaryFont = posterFont(700, 21, 'sans');
  const summaryWidth = measureTextWidth(ctx, '行程汇总', summaryFont, 3);
  drawText(ctx, '行程汇总', left, headerY, { font: summaryFont, color: PALETTE.inkDeep, tracking: 3 });
  drawText(ctx, 'SUMMARY', left + summaryWidth + 16, headerY, {
    font: posterFont(600, 15, 'sans'),
    color: labelColor,
    tracking: 3,
  });
  const serialFont = posterFont(700, 20, 'sans');
  const serialText = `NO. ${model.serial}`;
  const serialWidth = measureTextWidth(ctx, serialText, serialFont, 1.4);
  const serialX = right - serialWidth;
  drawText(ctx, serialText, serialX, headerY, { font: serialFont, color: PALETTE.inkDeep, tracking: 1.4 });
  drawText(ctx, `签发于 ${model.issueDate}`, serialX - 28, headerY, {
    font: posterFont(500, 18, 'sans'),
    color: PALETTE.inkMuted,
    align: 'right',
    tracking: 0.5,
  });

  /* Three figure columns: total days, stop count, per-person budget. */
  const numFont = posterFont(900, 58, 'serif');
  const unitFont = posterFont(600, 22, 'sans');
  const unitColor = '#40545B';
  const mutedValue = '#6B7778';

  drawText(ctx, '总天数', left, labelY, { font: labelFont, color: labelColor, tracking: 2 });
  drawText(ctx, model.totalDaysText, left, valueY, { font: numFont, color: PALETTE.ink });
  const totalDaysWidth = measureTextWidth(ctx, model.totalDaysText, numFont);
  drawText(ctx, '天', left + totalDaysWidth + 9, valueY + 6, { font: unitFont, color: unitColor });

  const countX = 214;
  drawText(ctx, '站点数', countX, labelY, { font: labelFont, color: labelColor, tracking: 2 });
  drawText(ctx, model.stopCountText, countX, valueY, { font: numFont, color: PALETTE.ink });
  const countWidth = measureTextWidth(ctx, model.stopCountText, numFont);
  drawText(ctx, '站', countX + countWidth + 9, valueY + 6, { font: unitFont, color: unitColor });

  const budgetX = 346;
  drawText(ctx, '人均预算 · 估算', budgetX, labelY, { font: labelFont, color: labelColor, tracking: 1.6 });
  const fittedBudget = fitSingleLine(model.budgetText, {
    maxWidth: right - budgetX,
    maxSize: 44,
    minSize: 30,
    measure: (value, size) => measureTextWidth(ctx, value, posterFont(900, size, 'serif')),
  });
  drawText(ctx, fittedBudget.text, budgetX, valueY, {
    font: posterFont(900, fittedBudget.fontSize, 'serif'),
    color: model.empty ? mutedValue : PALETTE.ink,
  });

  ctx.save();
  ctx.strokeStyle = 'rgba(6,21,29,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(190, 912);
  ctx.lineTo(190, 996);
  ctx.moveTo(322, 912);
  ctx.lineTo(322, 996);
  ctx.stroke();
  ctx.restore();

  /* Temperature band: frost to ember inside an ink instrument rail with stop markers. */
  const tempLabelY = 1020;
  drawText(ctx, '温区带', left, tempLabelY, { font: labelFont, color: labelColor, tracking: 2 });
  drawText(ctx, model.tempRangeText, right, tempLabelY, {
    font: posterFont(900, 27, 'serif'),
    color: model.empty ? mutedValue : PALETTE.ink,
    align: 'right',
  });

  const track = layout.temperatureTrack;
  fillRoundedRect(ctx, track.x - 4, track.y - 5, track.width + 8, track.height + 10, 12, '#071820');
  const band = ctx.createLinearGradient(track.x, 0, track.x + track.width, 0);
  band.addColorStop(0, '#B8F1EC');
  band.addColorStop(0.3, '#D8EDD5');
  band.addColorStop(0.56, '#FFD27A');
  band.addColorStop(0.8, '#FF9B5C');
  band.addColorStop(1, '#FF6B3D');
  fillRoundedRect(ctx, track.x, track.y, track.width, track.height, 7, band);

  const centerTrackY = track.y + track.height / 2;
  for (const stop of model.stops) {
    const midpoint = (stop.winterLow + stop.winterHigh) / 2;
    const position = temperaturePosition(midpoint, model.summary.tempLow, model.summary.tempHigh);
    const markerX = track.x + track.width * position;
    const theme = ACCENTS[stop.accent] ?? ACCENTS.ember;
    ctx.beginPath();
    ctx.arc(markerX, centerTrackY, 6.4, 0, Math.PI * 2);
    ctx.fillStyle = '#071820';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(markerX, centerTrackY, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = theme.color;
    ctx.fill();
  }

  const extremesY = 1084;
  const extremeLabelFont = posterFont(600, 19, 'sans');
  const extremeValueFont = posterFont(700, 21, 'sans');
  const coldLabelWidth = measureTextWidth(ctx, '最冷', extremeLabelFont, 1.2);
  drawText(ctx, '最冷', left, extremesY, { font: extremeLabelFont, color: labelColor, tracking: 1.2 });
  drawText(ctx, model.coldText, left + coldLabelWidth + 10, extremesY, {
    font: extremeValueFont,
    color: model.empty ? mutedValue : PALETTE.inkDeep,
  });
  const warmWidth = measureTextWidth(ctx, model.warmText, extremeValueFont);
  drawText(ctx, model.warmText, right, extremesY, {
    font: extremeValueFont,
    color: model.empty ? mutedValue : PALETTE.inkDeep,
    align: 'right',
  });
  drawText(ctx, '最热', right - warmWidth - 10, extremesY, {
    font: extremeLabelFont,
    color: labelColor,
    align: 'right',
    tracking: 1.2,
  });

  drawText(ctx, model.smallPrint, w / 2, 1112, {
    font: posterFont(500, 18.5, 'sans'),
    color: PALETTE.inkSoft,
    align: 'center',
    tracking: 1,
  });

  /* Punched perforation holes along the tear line between pass and stub. */
  for (let x = 22; x <= w - 22; x += 20) {
    ctx.beginPath();
    ctx.arc(x, layout.ticket.perfY + 0.8, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, layout.ticket.perfY, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = '#081B24';
    ctx.fill();
  }
}

function drawTicket(ctx: CanvasRenderingContext2D, model: PosterModel, layout: PosterLayout, rng: () => number): void {
  const ticket = layout.ticket;
  const { width: w, height: h } = ticket;

  /* Soft cast shadow under the paper silhouette. */
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = 64;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 30;
  traceTicketPath(ctx, ticket);
  ctx.fillStyle = PALETTE.paper;
  ctx.fill();
  ctx.restore();

  ctx.save();
  traceTicketPath(ctx, ticket);
  ctx.clip();

  /* Warm paper base with a sunlit upper-right wash and a cool lower-left mist. */
  const paper = ctx.createLinearGradient(0, 0, w * 0.35, h);
  paper.addColorStop(0, PALETTE.paperLight);
  paper.addColorStop(0.52, PALETTE.paper);
  paper.addColorStop(1, PALETTE.paperShade);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  paintRadialGlow(ctx, w * 0.9, 0, w * 0.82, [
    [0, 'rgba(255,210,122,0.34)'],
    [0.46, 'rgba(255,210,122,0.10)'],
    [1, 'rgba(255,210,122,0)'],
  ]);
  paintRadialGlow(ctx, w * 0.06, h * 0.64, 400, [
    [0, 'rgba(150,220,222,0.12)'],
    [0.6, 'rgba(150,220,222,0.035)'],
    [1, 'rgba(150,220,222,0)'],
  ]);

  /* Hairline security pattern across the detachable stub. */
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, ticket.perfY + 4, w, h - ticket.perfY);
  ctx.clip();
  ctx.strokeStyle = 'rgba(6,21,29,0.035)';
  ctx.lineWidth = 1;
  for (let x = -h; x < w + h; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + h, 0);
    ctx.stroke();
  }
  ctx.restore();

  /* Paper fibres and flecks, seeded per ticket. */
  for (let index = 0; index < 950; index += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const length = 3 + rng() * 16;
    const angle = (rng() - 0.5) * 1.1;
    const dark = rng() < 0.55;
    ctx.strokeStyle = dark
      ? `rgba(72,54,30,${(0.025 + rng() * 0.045).toFixed(3)})`
      : `rgba(255,252,240,${(0.05 + rng() * 0.09).toFixed(3)})`;
    ctx.lineWidth = 0.5 + rng() * 0.55;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  for (let index = 0; index < 1400; index += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const light = rng() < 0.42;
    ctx.fillStyle = light
      ? `rgba(255,253,244,${(0.06 + rng() * 0.12).toFixed(3)})`
      : `rgba(70,52,28,${(0.022 + rng() * 0.045).toFixed(3)})`;
    const size = 0.6 + rng() * 1.1;
    ctx.fillRect(x, y, size, size);
  }

  drawTicketHeader(ctx, rng);
  drawListHeading(ctx, model.empty);
  if (model.empty) drawEmptyState(ctx, layout);
  else drawStopRows(ctx, model, layout, rng);
  drawStub(ctx, model, layout);

  ctx.restore();
}

function drawFooter(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(244,241,232,0.20)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(88, 1286.5);
  ctx.lineTo(992, 1286.5);
  ctx.stroke();
  let tick = 0;
  for (let x = 88; x <= 992; x += 16, tick += 1) {
    const major = tick % 5 === 0;
    ctx.strokeStyle = major ? 'rgba(244,241,232,0.42)' : 'rgba(244,241,232,0.22)';
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 1286);
    ctx.lineTo(x + 0.5, 1286 + (major ? 8 : 4));
    ctx.stroke();
  }
  ctx.restore();
  drawText(ctx, '等温线 ISOTHERM · 寒假登机牌', 540, 1318, {
    font: posterFont(600, 18, 'sans'),
    color: 'rgba(244,241,232,0.74)',
    align: 'center',
    tracking: 4,
  });
}

function drawPoster(ctx: CanvasRenderingContext2D, model: PosterModel): void {
  const layout = layoutPoster(model);
  const rng = createRng(hashString(`${model.serial}|${model.issueDate}|isotherm`));
  ctx.save();
  ctx.clearRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
  drawBackdrop(ctx, rng);
  ctx.save();
  ctx.translate(layout.ticket.centerX, layout.ticket.centerY);
  ctx.rotate(layout.ticket.rotation);
  ctx.translate(-layout.ticket.width / 2, -layout.ticket.height / 2);
  drawTicket(ctx, model, layout, rng);
  ctx.restore();
  drawFooter(ctx);
  ctx.restore();
}

async function waitForPosterFonts(): Promise<void> {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts) return;
  try {
    await fonts.ready;
  } catch {
    /* Fall back to the remaining font stack if the font set cannot settle. */
  }
  try {
    const serifSample = '等温线寒假登机牌冬境印存0123456789';
    const sansSample = '寒假登机牌人均估算不含出发地往返大交通非报价0123456789·—';
    await Promise.allSettled([
      fonts.load(posterFont(900, 100, 'serif'), serifSample),
      fonts.load(posterFont(700, 20, 'sans'), sansSample),
      fonts.load(posterFont(600, 20, 'sans'), sansSample),
      fonts.load(posterFont(500, 20, 'sans'), sansSample),
    ]);
    await fonts.ready;
  } catch {
    /* Missing optional faces simply use the next family in the stack. */
  }
}

export interface RenderTripPosterInput {
  stops: TripStop[];
  destinations: Destination[];
  generatedAt?: Date;
}

/**
 * Renders the 1080 × 1350 collectible ticket with Canvas 2D only. Rejects with an Error
 * when no DOM canvas is available or drawing fails; callers surface a retry state.
 */
export async function renderTripPoster(input: RenderTripPosterInput): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    throw new Error('当前环境不支持票据绘制');
  }
  if (!input || typeof input !== 'object') {
    throw new Error('缺少登机牌数据');
  }
  const model = buildPosterModel({
    stops: Array.isArray(input.stops) ? input.stops : [],
    destinations: Array.isArray(input.destinations) ? input.destinations : [],
    generatedAt: input.generatedAt,
  });
  await waitForPosterFonts();
  const canvas = document.createElement('canvas');
  canvas.width = POSTER_WIDTH;
  canvas.height = POSTER_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前浏览器无法创建票据画布');
  try {
    drawPoster(ctx, model);
  } catch (error) {
    throw error instanceof Error ? error : new Error('登机牌绘制失败');
  }
  return canvas;
}
