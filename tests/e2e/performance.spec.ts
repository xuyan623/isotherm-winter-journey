/**
 * ISOTHERM resource budget evidence.
 * Measures the production build referenced by dist/index.html (gzip level 9) and
 * cross-checks the browser's own PerformanceResourceTiming entries after first load.
 * Gate: first-screen JS + CSS gzip <= 300KB. Fonts and images are reported separately.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import {
  ARTIFACTS_DIR,
  ensureArtifactsDir,
  expectCleanWithReport,
  gotoApp,
  settle,
  trackDiagnostics,
  waitForAtlas,
  waitForFonts,
} from './helpers';

interface BuildAssetMeasurement {
  urlPath: string;
  file: string;
  kind: 'js' | 'css';
  rawBytes: number;
  gzipBytes: number;
}

interface ResourceEntry {
  name: string;
  category: string;
  initiatorType: string;
  transferSize: number;
  encodedBodySize: number;
  decodedBodySize: number;
  duration: number;
}

test('[A13-budget] 首屏资源预算：JS+CSS gzip ≤300KB，字体/图片分开记录实际传输量', async ({ page }, testInfo) => {
  const projectRoot = process.cwd();
  const distDir = path.join(projectRoot, 'dist');
  const indexFile = path.join(distDir, 'index.html');
  expect(fs.existsSync(indexFile), 'production build must exist (run npm run build first): ' + indexFile).toBe(true);
  const html = fs.readFileSync(indexFile, 'utf8');

  // Collect every local JS/CSS asset referenced by the built document (entry + modulepreload + stylesheet links).
  const references = new Set<string>();
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const value = match[1].split('?')[0].split('#')[0];
    if (/\.(?:js|mjs|css)$/i.test(value) && !/^[a-z]+:/i.test(value)) references.add(value);
  }
  const buildAssets: BuildAssetMeasurement[] = [];
  for (const reference of Array.from(references).sort()) {
    const relative = reference.replace(/^\.?\//, '');
    const file = path.join(distDir, relative);
    expect(fs.existsSync(file), 'referenced build asset exists: ' + reference).toBe(true);
    const buffer = fs.readFileSync(file);
    if (!buffer.length) continue;
    buildAssets.push({
      urlPath: '/' + relative.replace(/\\/g, '/'),
      file: relative.replace(/\\/g, '/'),
      kind: /\.css$/i.test(relative) ? 'css' : 'js',
      rawBytes: buffer.length,
      gzipBytes: gzipSync(buffer, { level: 9 }).length,
    });
  }
  const jsAssets = buildAssets.filter((asset) => asset.kind === 'js');
  const cssAssets = buildAssets.filter((asset) => asset.kind === 'css');
  expect(jsAssets.length, 'index.html should reference at least one JS bundle').toBeGreaterThan(0);
  expect(cssAssets.length, 'index.html should reference at least one CSS bundle').toBeGreaterThan(0);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const jsRaw = sum(jsAssets.map((asset) => asset.rawBytes));
  const jsGzip = sum(jsAssets.map((asset) => asset.gzipBytes));
  const cssRaw = sum(cssAssets.map((asset) => asset.rawBytes));
  const cssGzip = sum(cssAssets.map((asset) => asset.gzipBytes));
  const jsCssRawBytes = jsRaw + cssRaw;
  const jsCssGzipBytes = jsGzip + cssGzip;
  const budgetBytes = 300 * 1024;

  // Browser-side measurement of the real first load from the preview server.
  const diag = trackDiagnostics(page);
  await gotoApp(page, '/');
  await waitForAtlas(page);
  await waitForFonts(page);
  try {
    await page.waitForLoadState('networkidle', { timeout: 15_000 });
  } catch {
    /* Network idle is best-effort; the resource list still reflects everything requested so far. */
  }
  await settle(page, 1500);

  const resources: ResourceEntry[] = await page.evaluate(() => {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    return entries.map((entry) => {
      const pathname = new URL(entry.name).pathname.toLowerCase();
      let category = entry.initiatorType || 'other';
      if (/\.(?:js|mjs)$/.test(pathname)) category = 'script';
      else if (/\.css$/.test(pathname)) category = 'stylesheet';
      else if (/\.(?:woff2?|ttf|otf|eot)$/.test(pathname)) category = 'font';
      else if (/\.(?:avif|webp|png|jpe?g|gif|svg|ico)$/.test(pathname)) category = 'image';
      return {
        name: entry.name.replace(location.origin, ''),
        category,
        initiatorType: entry.initiatorType || 'other',
        transferSize: Math.round(entry.transferSize),
        encodedBodySize: Math.round(entry.encodedBodySize),
        decodedBodySize: Math.round(entry.decodedBodySize),
        duration: Math.round(entry.duration * 10) / 10,
      };
    });
  });
  const navigation = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (!entry) return null;
    return {
      domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd),
      loadEventMs: Math.round(entry.loadEventEnd),
      transferSize: entry.transferSize,
      encodedBodySize: entry.encodedBodySize,
      decodedBodySize: entry.decodedBodySize,
    };
  });

  const group = (category: string) => {
    const list = resources.filter((entry) => entry.category === category);
    return {
      count: list.length,
      transferBytes: sum(list.map((entry) => entry.transferSize)),
      encodedBytes: sum(list.map((entry) => entry.encodedBodySize)),
      decodedBytes: sum(list.map((entry) => entry.decodedBodySize)),
      files: list.map((entry) => ({ name: entry.name, transferSize: entry.transferSize, encodedBodySize: entry.encodedBodySize })),
    };
  };
  const browserScripts = group('script');
  const browserStyles = group('stylesheet');
  const browserFonts = group('font');
  const browserImages = group('image');
  const browserOther = resources.filter((entry) => !['script', 'stylesheet', 'font', 'image'].includes(entry.category));

  const report = {
    measuredAt: new Date().toISOString(),
    gate: { rule: 'first-screen JS + CSS gzip <= 300KB', budgetBytes, budgetKiB: 300, passed: jsCssGzipBytes <= budgetBytes },
    build: {
      distIndex: 'dist/index.html',
      compression: 'node:zlib gzipSync level 9',
      assets: buildAssets,
      js: { files: jsAssets.length, rawBytes: jsRaw, gzipBytes: jsGzip },
      css: { files: cssAssets.length, rawBytes: cssRaw, gzipBytes: cssGzip },
      jsCssRawBytes,
      jsCssGzipBytes,
      jsCssGzipKiB: Math.round((jsCssGzipBytes / 1024) * 10) / 10,
      headroomBytes: budgetBytes - jsCssGzipBytes,
      percentOfBudget: Math.round((jsCssGzipBytes / budgetBytes) * 1000) / 10,
    },
    browser: {
      resources,
      navigation,
      scripts: browserScripts,
      stylesheets: browserStyles,
      fonts: browserFonts,
      images: browserImages,
      other: browserOther,
    },
  };
  ensureArtifactsDir();
  const reportFile = path.join(ARTIFACTS_DIR, 'performance-budget.json');
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
  try {
    await testInfo.attach('performance-budget', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  } catch {
    /* File on disk remains. */
  }
  testInfo.annotations.push({
    type: 'resource-budget',
    description: JSON.stringify({
      jsRawKiB: Math.round(jsRaw / 1024),
      cssRawKiB: Math.round(cssRaw / 1024),
      jsGzipKiB: Math.round((jsGzip / 1024) * 10) / 10,
      cssGzipKiB: Math.round((cssGzip / 1024) * 10) / 10,
      jsCssGzipKiB: report.build.jsCssGzipKiB,
      budgetKiB: 300,
      browserFonts: browserFonts.count + ' files / ' + Math.round(browserFonts.transferBytes / 1024) + ' KiB transfer',
      browserImages: browserImages.count + ' files / ' + Math.round(browserImages.transferBytes / 1024) + ' KiB transfer',
      browserScriptsEncodedKiB: Math.round(browserScripts.encodedBytes / 1024),
      browserStylesEncodedKiB: Math.round(browserStyles.encodedBytes / 1024),
    }),
  });

  await expectCleanWithReport(testInfo, diag);
  expect(jsCssGzipBytes, 'JS+CSS gzip ' + jsCssGzipBytes + ' bytes (' + report.build.jsCssGzipKiB + ' KiB) exceeds 300KB budget').toBeLessThanOrEqual(budgetBytes);
  expect(browserFonts.count, 'first load should fetch self-hosted font subsets').toBeGreaterThan(0);
});
