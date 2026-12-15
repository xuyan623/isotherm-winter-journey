#!/usr/bin/env node
/**
 * ISOTHERM / 《等温线》写意轮廓构建脚本
 * ---------------------------------------------------------------------------
 * 作用：
 *   把 DataV.GeoAtlas 公开的全国合并轮廓（100000.json，FeatureCollection 中
 *   唯一的 country 要素）清洗为仓库内的静态 JSON：
 *     - 大陆、台湾岛、海南岛与主要沿海岛屿：按经纬度 Douglas–Peucker 预简化；
 *     - 南海诸岛：以每个岛礁多边形的几何中心生成点阵，供右下角示意角标使用；
 *     - 断续线：取 DataV 原始细多边形的长轴中线，供角标绘制断续线示意。
 *
 * 数据来源（公开端点，仅在重新生成时读取；站点运行时不请求外网）：
 *   https://geo.datav.aliyun.com/areas_v3/bound/100000.json
 *   抓取日期：2026-12-15。原始响应留档于 scripts/maps/raw/，便于离线复现。
 *
 * 重要说明：
 *   1. 该数据是已合并的国界级轮廓，不含省界，也不用于绘制任何行政边界；
 *   2. 这只是旅行专题的艺术示意，不是标准地图，不用于导航、测绘或主权主张；
 *   3. DataV 发布坐标可能与 WGS84 有微小偏移；站点 destinations 的经纬度为
 *      WGS84 真实坐标，两者共用同一 d3-geo 投影，微小偏移不影响写意辨识；
 *   4. 简化阈值是“度”，仅保留轮廓可辨识度，不应据此推算面积或距离。
 *
 * 用法：node scripts/maps/build-china-outline.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const RAW_FILE = path.join(HERE, 'raw/china-datav-100000.json');
const OUT_FILE = path.join(ROOT, 'src/assets/map/china-outline.json');
const SOURCE_URL = 'https://geo.datav.aliyun.com/areas_v3/bound/100000.json';

/* 原始要素结构：features[0].geometry.coordinates[0..266] 为陆地/岛屿多边形，
 * [267..276] 为南海断续线的细长多边形。以下常量仅针对留档原始文件校验。 */
const EXPECTED_TOTAL = 277;
const DASH_START = 267;
/* 主图丢弃面积极小的礁点（约小于 0.002 平方度，物理尺寸不足一个像素），
 * 它们仍全部保留在南海角标点阵中。 */
const MIN_MAIN_ISLAND_AREA = 0.002;
const SOUTH_LAT_SPLIT = 17.5;
const MAIN_TOLERANCE = 0.045;
const BIG_ISLAND_TOLERANCE = 0.025;
const TINY_ISLAND_TOLERANCE = 0.012;

function round(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function ringStats(ring) {
  let twiceArea = 0;
  let sumLon = 0;
  let sumLat = 0;
  const closed = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
  const n = closed ? ring.length - 1 : ring.length;
  for (let i = 0; i < n; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    twiceArea += x1 * y2 - x2 * y1;
    sumLon += x1;
    sumLat += y1;
  }
  return { area: Math.abs(twiceArea) / 2, centroid: [sumLon / n, sumLat / n], closed };
}

/** 去掉闭合重复点；返回开放环。 */
function openRing(ring) {
  const pts = ring.map(([x, y]) => [Number(x), Number(y)]);
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  return pts;
}

/** Douglas–Peucker，输入为开放折线，返回保留端点后的子集。 */
function simplifyLine(points, tolerance) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const tolSq = tolerance * tolerance;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    const [ax, ay] = points[first];
    const [bx, by] = points[last];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let maxDistSq = -1;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const [px, py] = points[i];
      let distSq;
      if (lenSq === 0) {
        distSq = (px - ax) ** 2 + (py - ay) ** 2;
      } else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
        distSq = (px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2;
      }
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        index = i;
      }
    }
    if (maxDistSq > tolSq && index !== -1) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** 闭合环简化：以距起点最远的顶点切成两条链分别简化，避免闭合边退化。 */
function simplifyClosedRing(ring, tolerance) {
  const open = openRing(ring);
  if (open.length <= 4) return open.slice();
  let farthest = 0;
  let best = -1;
  for (let i = 1; i < open.length; i += 1) {
    const d = (open[i][0] - open[0][0]) ** 2 + (open[i][1] - open[0][1]) ** 2;
    if (d > best) {
      best = d;
      farthest = i;
    }
  }
  const a = simplifyLine(open.slice(0, farthest + 1), tolerance);
  const b = simplifyLine(open.slice(farthest).concat([open[0]]), tolerance);
  return a.concat(b.slice(1, -1));
}

function closedCoords(points, digits = 3) {
  const rounded = points.map(([lon, lat]) => [round(lon, digits), round(lat, digits)]);
  const first = rounded[0];
  const last = rounded[rounded.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) rounded.push([first[0], first[1]]);
  return rounded;
}

/** 把断续线的细长多边形压缩成通过主轴端点的线段。 */
function dashCenterline(ring) {
  const pts = openRing(ring);
  const stats = ringStats(ring);
  const kx = Math.cos((stats.centroid[1] * Math.PI) / 180);
  let mx = 0;
  let my = 0;
  const local = pts.map(([lon, lat]) => {
    const x = lon * kx;
    mx += x;
    my += lat;
    return [x, lat];
  });
  mx /= local.length;
  my /= local.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of local) {
    const dx = x - mx;
    const dy = y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const vx = Math.cos(angle);
  const vy = Math.sin(angle);
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const [x, y] of local) {
    const t = (x - mx) * vx + (y - my) * vy;
    tMin = Math.min(tMin, t);
    tMax = Math.max(tMax, t);
  }
  const a = [(mx + vx * tMin) / kx, my + vy * tMin];
  const b = [(mx + vx * tMax) / kx, my + vy * tMax];
  return [
    [round(a[0]), round(a[1])],
    [round(b[0]), round(b[1])],
  ];
}

async function readSource() {
  if (fs.existsSync(RAW_FILE)) return fs.readFileSync(RAW_FILE);
  const response = await fetch(SOURCE_URL);
  if (!response.ok) throw new Error('DataV 原始轮廓不可用：HTTP ' + response.status);
  const text = await response.text();
  fs.mkdirSync(path.dirname(RAW_FILE), { recursive: true });
  fs.writeFileSync(RAW_FILE, text);
  return Buffer.from(text);
}

const rawBuffer = await readSource();
const rawText = rawBuffer.toString('utf8');
const sha256 = crypto.createHash('sha256').update(rawText).digest('hex').slice(0, 16);
const source = JSON.parse(rawText);
const feature = source?.features?.[0];
if (source?.type !== 'FeatureCollection' || feature?.geometry?.type !== 'MultiPolygon') {
  throw new Error('意外的 DataV 原始结构：需要 FeatureCollection / MultiPolygon');
}
const polygons = feature.geometry.coordinates;
if (polygons.length !== EXPECTED_TOTAL) {
  throw new Error('意外的多边形数量 ' + polygons.length + '（期望 ' + EXPECTED_TOTAL + '），请复核原始数据后再更新脚本');
}

let mainland = null;
let hainan = null;
let taiwan = null;
const islands = [];
const reefs = [];
const dashes = [];
const sourcePointCount = { solid: 0, dashes: 0 };
let keptPointCount = 0;

for (let i = 0; i < DASH_START; i += 1) {
  const polygon = polygons[i];
  if (polygon.length !== 1) throw new Error('多边形 ' + i + ' 含内环，当前脚本未处理孔洞');
  const ring = polygon[0];
  sourcePointCount.solid += ring.length;
  const stats = ringStats(ring);
  const isCore = i === 0 || i === 6 || i === 7;
  if (stats.centroid[1] >= SOUTH_LAT_SPLIT) {
    if (!isCore && stats.area < MIN_MAIN_ISLAND_AREA) continue;
    const tolerance = i === 0 ? MAIN_TOLERANCE : isCore || stats.area >= 0.01 ? BIG_ISLAND_TOLERANCE : TINY_ISLAND_TOLERANCE;
    const simplified = simplifyClosedRing(ring, tolerance);
    /* d3-geo 球面多边形约定：外环顺时针。DataV 原始环绕向相反，输出前反转。 */
    const coords = closedCoords(simplified.reverse());
    keptPointCount += coords.length;
    if (i === 0) mainland = coords;
    else if (i === 6) hainan = coords;
    else if (i === 7) taiwan = coords;
    else islands.push(coords);
  } else {
    /* 南海礁点保留两位小数；weight 以面积分级（1 小、2 中、3 较大），仅用于点阵半径。 */
    const weight = stats.area >= 0.02 ? 3 : stats.area >= 0.005 ? 2 : 1;
    reefs.push([round(stats.centroid[0], 2), round(stats.centroid[1], 2), weight]);
  }
}
for (let i = DASH_START; i < polygons.length; i += 1) {
  sourcePointCount.dashes += polygons[i][0].length;
  dashes.push(dashCenterline(polygons[i][0]));
}
if (!mainland || !hainan || !taiwan) throw new Error('轮廓缺少大陆、海南或台湾');

/* 点阵按纬度由北向南排序，保证不同环境输出字节稳定。 */
reefs.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
/* 断续线按纬度由北向南排序，便于阅读。 */
dashes.sort((a, b) => b[0][1] - a[0][1]);

const output = {
  meta: {
    title: 'ISOTHERM 写意轮廓',
    source: SOURCE_URL,
    sourceFeature: feature.properties?.name ?? '中华人民共和国',
    sourceSha256: sha256,
    retrieved: '2026-12-15',
    note: '仅作旅行专题艺术示意，非标准地图；不含行政边界，不作导航使用。',
    simplification: {
      method: 'Douglas–Peucker（经纬度平面，闭合环双向切分）',
      mainlandToleranceDeg: MAIN_TOLERANCE,
      bigIslandToleranceDeg: BIG_ISLAND_TOLERANCE,
      tinyIslandToleranceDeg: TINY_ISLAND_TOLERANCE,
      minMainIslandAreaSqDeg: MIN_MAIN_ISLAND_AREA,
      southLatSplit: SOUTH_LAT_SPLIT,
    },
    counts: {
      mainPolygons: 3 + islands.length,
      mainIslands: islands.length,
      reefs: reefs.length,
      dashes: dashes.length,
      sourcePoints: sourcePointCount,
      keptMainPoints: keptPointCount,
    },
  },
  mainland,
  hainan,
  taiwan,
  islands,
  reefs,
  dashes,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(output) + '\n', 'utf8');
const bytes = fs.statSync(OUT_FILE).size;
console.log('轮廓已生成：' + path.relative(ROOT, OUT_FILE));
console.log(JSON.stringify({ bytes, main: output.meta.counts.mainPolygons, points: keptPointCount, sourcePoints: sourcePointCount, reefs: reefs.length, dashes: dashes.length }));
