#!/usr/bin/env node
/**
 * ISOTHERM media pipeline.
 *
 * Reads assets-src/photo-plan-{region}.json, downloads original photographs into
 * .cache/sources, validates open licences, emits responsive AVIF/WebP derivatives
 * into public/media, writes src/data/media-{region}.json and a human-readable
 * credits document under docs/.
 *
 * Usage: node scripts/assets/process-media.mjs --region north|south [--force]
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REGIONS = {
  north: ['mohe', 'harbin', 'changbaishan', 'hemu', 'beijing', 'lhasa', 'lijiang'],
  south: ['dali', 'tengchong', 'quanzhou', 'chaoshan', 'xiamen', 'sanya', 'xishuangbanna'],
};
const MOMENTS = ['morning', 'afternoon', 'night'];
const MOMENT_LABELS = { morning: '清晨', afternoon: '午后', night: '入夜' };
const TARGET_WIDTHS = [640, 1280, 1920];
const USER_AGENT = 'IsothermTravelAtlas/1.0 (local non-commercial travel feature; image credits recorded in-app)';

function parseArgs(argv) {
  const args = { region: null, force: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--region') args.region = argv[++index];
    else if (arg === '--force') args.force = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.region || !REGIONS[args.region]) throw new Error('Usage: node scripts/assets/process-media.mjs --region north|south [--force]');
  return args;
}

function escapeTable(value) {
  return String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ').trim();
}

function assertAllowedLicense(license) {
  const value = String(license ?? '').trim();
  if (!value) throw new Error('Missing licence');
  if (/\b(nc|nd)\b/i.test(value)) throw new Error(`Licence must not be NC or ND: ${value}`);
  if (!/^(cc0|public domain|pd\b|cc[- ]by(?:[- ]sa)?\b|unsplash)/i.test(value)) {
    throw new Error(`Unsupported licence: ${value}. Allowed: CC0, public domain, CC BY, CC BY-SA, Unsplash License.`);
  }
}

function validatePlan(plan, region, expectedIds) {
  if (!plan || plan.region !== region) throw new Error(`Plan region must be ${region}`);
  if (!Array.isArray(plan.images)) throw new Error('Plan.images must be an array');
  const expectedKeys = new Set(expectedIds.flatMap((id) => MOMENTS.map((moment) => `${id}-${moment}`)));
  const seen = new Set();
  for (const image of plan.images) {
    for (const field of ['key', 'destinationId', 'moment', 'originalUrl', 'sourceUrl', 'author', 'license', 'title', 'alt']) {
      if (!image[field] || typeof image[field] !== 'string' || image[field].trim().length < 2) {
        throw new Error(`Image ${image.key ?? '(unknown)'} is missing field: ${field}`);
      }
    }
    if (!expectedIds.includes(image.destinationId)) throw new Error(`Image ${image.key} uses unknown destinationId ${image.destinationId}`);
    if (!MOMENTS.includes(image.moment)) throw new Error(`Image ${image.key} uses invalid moment ${image.moment}`);
    if (image.key !== `${image.destinationId}-${image.moment}`) throw new Error(`Image key ${image.key} must equal ${image.destinationId}-${image.moment}`);
    if (!/^https:\/\//.test(image.originalUrl)) throw new Error(`Image ${image.key} originalUrl must be https`);
    if (!/^https:\/\//.test(image.sourceUrl)) throw new Error(`Image ${image.key} sourceUrl must be https`);
    if (image.licenseUrl && !/^https:\/\//.test(image.licenseUrl)) throw new Error(`Image ${image.key} licenseUrl must be https`);
    if (image.alt.trim().length < 8) throw new Error(`Image ${image.key} alt text is too short to be descriptive`);
    try { assertAllowedLicense(image.license); } catch (error) { throw new Error(`${image.key}: ${error.message}`, { cause: error }); }
    if (seen.has(image.key)) throw new Error(`Duplicate image key: ${image.key}`);
    if (!expectedKeys.has(image.key)) throw new Error(`Unexpected image key: ${image.key}`);
    seen.add(image.key);
  }
  const missing = [...expectedKeys].filter((key) => !seen.has(key));
  if (missing.length) throw new Error(`Plan is incomplete for ${region}; missing ${missing.length} image(s): ${missing.join(', ')}`);
}

/**
 * Wikimedia originals can be rate-limited independently of their thumbnail
 * derivatives. Build the standard Commons thumb URL as a polite fallback so a
 * 429 on the full-size original does not stall the whole media pipeline.
 */
function commonsThumbUrl(originalUrl, width) {
  const url = new URL(originalUrl);
  const match = url.pathname.match(/^\/wikipedia\/(commons|en)\/([0-9a-f])\/([0-9a-f]{2})\/(.+)$/);
  if (!match || /\.svg$/i.test(match[4])) return null;
  return `${url.origin}/wikipedia/${match[1]}/thumb/${match[2]}/${match[3]}/${match[4]}/${width}px-${match[4]}`;
}

async function fetchCandidate(url) {
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(35000),
    headers: { 'User-Agent': USER_AGENT, Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' },
  });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('retry-after') ?? 0);
    throw error;
  }
  const type = response.headers.get('content-type') ?? '';
  if (/text\/|application\/json|application\/xml/i.test(type)) throw new Error(`Unexpected content-type ${type}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 20000) throw new Error(`Downloaded file is suspiciously small (${buffer.length} bytes)`);
  return buffer;
}

async function downloadOriginal(image, cacheDir, force) {
  const ext = path.extname(new URL(image.originalUrl).pathname).toLowerCase();
  const cached = path.join(cacheDir, `${image.key}${ext && ext.length <= 6 ? ext : '.img'}`);
  if (!force) {
    try {
      const existing = await readFile(cached);
      if (existing.length > 20000) return { buffer: existing, cached: true, file: cached };
    } catch { /* cache miss */ }
  }
  // Keep the attribution URLs unchanged; only the delivery path falls back to a
  // 1920/1280/1024px Commons derivative when the full original is throttled.
  const candidates = [{ label: 'original', url: image.originalUrl }];
  for (const width of [1920, 1600, 1280, 1024, 960]) {
    const url = commonsThumbUrl(image.originalUrl, width);
    if (url) candidates.push({ label: `thumb-${width}`, url });
  }
  let lastError;
  for (let pass = 0; pass < 2; pass += 1) {
    if (pass === 1) await new Promise((resolve) => setTimeout(resolve, 3000));
    for (const candidate of candidates) {
      for (let attempt = 1; attempt <= (pass === 0 ? 1 : 2); attempt += 1) {
        try {
          const buffer = await fetchCandidate(candidate.url);
          await writeFile(cached, buffer);
          return { buffer, cached: false, file: cached, source: candidate.label };
        } catch (error) {
          lastError = error;
          if (pass === 1 && attempt === 1) await new Promise((resolve) => setTimeout(resolve, 2500));
        }
      }
    }
  }
  throw new Error(`Download failed for ${image.key} (${image.originalUrl}): ${lastError?.message}`);
}

async function processOne(image, region, force) {
  const cacheDir = path.join(ROOT, '.cache', 'sources');
  const outDir = path.join(ROOT, 'public', 'media', image.destinationId);
  await mkdir(cacheDir, { recursive: true });
  await mkdir(outDir, { recursive: true });

  const { buffer, cached, file: originalFile } = await downloadOriginal(image, cacheDir, force);
  let normalized;
  try {
    normalized = await sharp(buffer, { failOn: 'none', limitInputPixels: 180_000_000 }).rotate().toBuffer({ resolveWithObject: true });
  } catch (error) {
    throw new Error(`${image.key}: file is not a decodable image (${error.message})`, { cause: error });
  }
  const { width, height, format } = normalized.info;
  if (width < 900 || height < 600) throw new Error(`${image.key}: source too small (${width}×${height}); need a sharper original`);
  if (width < 1400) console.warn(`  ! ${image.key} is ${width}px wide (<1400px recommended)`);

  const widths = TARGET_WIDTHS.filter((candidate) => candidate <= width);
  if (!widths.length) widths.push(width);
  // Remove stale derivatives for this moment before generating the current set.
  for (const name of await readdir(outDir)) {
    if (name.startsWith(`${image.moment}-`) && /\.(avif|webp)$/.test(name)) {
      await rm(path.join(outDir, name), { force: true });
    }
  }

  const avif = [];
  const webp = [];
  for (const targetWidth of widths) {
    const base = `${image.moment}-${targetWidth}`;
    await sharp(normalized.data).resize({ width: targetWidth, withoutEnlargement: true }).avif({ quality: 58, effort: 5, chromaSubsampling: '4:2:0' }).toFile(path.join(outDir, `${base}.avif`));
    await sharp(normalized.data).resize({ width: targetWidth, withoutEnlargement: true }).webp({ quality: 78, effort: 4 }).toFile(path.join(outDir, `${base}.webp`));
    avif.push({ src: `media/${image.destinationId}/${base}.avif`, width: targetWidth });
    webp.push({ src: `media/${image.destinationId}/${base}.webp`, width: targetWidth });
  }

  const rgb = await sharp(normalized.data).resize(1, 1, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const color = `#${[rgb[0], rgb[1], rgb[2]].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  const lqipBuffer = await sharp(normalized.data).resize({ width: 32, height: 32, fit: 'inside' }).webp({ quality: 38, effort: 4 }).toBuffer();
  const lqip = `data:image/webp;base64,${lqipBuffer.toString('base64')}`;
  const sha256 = createHash('sha256').update(buffer).digest('hex').slice(0, 16);

  return {
    entry: {
      key: image.key,
      destinationId: image.destinationId,
      moment: image.moment,
      alt: image.alt.trim(),
      credit: {
        author: image.author.trim(),
        license: image.license.trim(),
        ...(image.licenseUrl ? { licenseUrl: image.licenseUrl } : {}),
        sourceUrl: image.sourceUrl,
        title: image.title.trim(),
        modifications: '缩放并转换为 AVIF/WebP；页面展示时叠加调色与构图裁切',
      },
      avif,
      webp,
      width,
      height,
      color,
      lqip,
    },
    meta: { cached, format, originalFile, sha256, notes: image.notes ?? '' },
  };
}

function buildCredits(region, entries, planImages) {
  const header = [
    `# 影像来源 · ${region === 'north' ? '北方与高原' : '南方'}（${region}）`,
    '',
    '> 本文件由 `scripts/assets/process-media.mjs` 从 `assets-src/photo-plan-' + region + '.json` 自动生成，请勿手工修改表格。',
    '> 所有照片均为真实摄影作品，按原始许可使用；本站对原图做了等比缩放、AVIF/WebP 压缩，并在页面上叠加调色、裁切与文字。原始许可全文见各来源页或许可链接。',
    '',
    `共 ${entries.length} 张，生成时间：${new Date().toISOString()}`,
    '',
    '| 目的地 | 时刻 | 画面说明（alt） | 作者 | 许可 | 原始来源 | 修改 |',
    '|---|---|---|---|---|---|---|',
  ];
  const planByKey = new Map(planImages.map((item) => [item.key, item]));
  const rows = entries.map((entry) => {
    const plan = planByKey.get(entry.key);
    const license = entry.credit.licenseUrl ? `[${escapeTable(entry.credit.license)}](${entry.credit.licenseUrl})` : escapeTable(entry.credit.license);
    const note = plan?.notes ? `；选图备注：${escapeTable(plan.notes)}` : '';
    return `| ${escapeTable(entry.destinationId)} | ${MOMENT_LABELS[entry.moment]} | ${escapeTable(entry.alt)} | ${escapeTable(entry.credit.author)} | ${license} | [${escapeTable(entry.credit.title || '来源页')}](${entry.credit.sourceUrl}) | 缩放、转 AVIF/WebP；页面叠加调色/裁切${note} |`;
  });
  return [...header, ...rows, ''].join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const planPath = path.join(ROOT, 'assets-src', `photo-plan-${args.region}.json`);
  const plan = JSON.parse(await readFile(planPath, 'utf8'));
  validatePlan(plan, args.region, REGIONS[args.region]);

  const manifestPath = path.join(ROOT, 'src', 'data', `media-${args.region}.json`);
  const docsPath = path.join(ROOT, 'docs', `credits-${args.region}.md`);
  await mkdir(path.dirname(docsPath), { recursive: true });
  const ordered = REGIONS[args.region].flatMap((id) => MOMENTS.map((moment) => plan.images.find((item) => item.key === `${id}-${moment}`)));
  const images = {};
  for (let index = 0; index < ordered.length; index += 1) {
    const image = ordered[index];
    try {
      const { entry, meta } = await processOne(image, args.region, args.force);
      images[entry.key] = entry;
      console.log(`[${index + 1}/${ordered.length}] ${entry.key}  ${entry.width}×${entry.height}  ${meta.cached ? 'cache' : `downloaded(${meta.source ?? 'original'})`}  ${meta.format}  ${entry.color}`);
    } catch (error) {
      console.error(`[${index + 1}/${ordered.length}] FAILED ${image.key}: ${error.message}`);
      process.exitCode = 1;
      return;
    }
  }
  const manifest = { generatedAt: new Date().toISOString(), images };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await writeFile(docsPath, buildCredits(args.region, Object.values(images), plan.images), 'utf8');
  console.log(`\nWrote ${Object.keys(images).length} entries to ${path.relative(ROOT, manifestPath)} and ${path.relative(ROOT, docsPath)}.`);
}

main().catch((error) => {
  console.error(`Media pipeline failed: ${error.message}`);
  process.exitCode = 1;
});
