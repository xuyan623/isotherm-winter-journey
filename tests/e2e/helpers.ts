/**
 * Shared QA helpers for the ISOTHERM Playwright suites.
 * Only test assets live here: diagnostics collection, screenshot capture,
 * PNG header parsing, focus inspection and small DOM probes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';

export const ARTIFACTS_DIR = path.resolve(process.cwd(), 'artifacts', 'screenshots');
export const BASE_URL = 'http://127.0.0.1:4173';

export function ensureArtifactsDir(): string {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  return ARTIFACTS_DIR;
}

export interface CaptureOptions {
  fullPage?: boolean;
  animations?: 'disabled' | 'allow';
}

/** Save a screenshot into artifacts/screenshots and attach it to the Playwright report. */
export async function capture(page: Page, testInfo: TestInfo | undefined, name: string, options: CaptureOptions = {}): Promise<string> {
  ensureArtifactsDir();
  const fileName = name.endsWith('.png') ? name : name + '.png';
  const filePath = path.join(ARTIFACTS_DIR, fileName);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  await page.screenshot({
    path: filePath,
    fullPage: options.fullPage ?? false,
    animations: options.animations ?? 'disabled',
    timeout: 20_000,
  });
  if (testInfo) {
    try {
      await testInfo.attach(fileName.replace(/\.png$/, ''), { path: filePath, contentType: 'image/png' });
    } catch {
      /* Attachment is best-effort evidence; the file on disk is authoritative. */
    }
  }
  return filePath;
}

export interface FailedRequest {
  url: string;
  method: string;
  resourceType: string;
  failure: string;
}

export interface BadResponse {
  url: string;
  status: number;
  resourceType: string;
}

export interface Diagnostics {
  consoleErrors: string[];
  consoleWarnings: string[];
  consoleMessages: string[];
  pageErrors: string[];
  failedRequests: FailedRequest[];
  badResponses: BadResponse[];
  reset(): void;
}

/** Start recording console errors, uncaught exceptions and failed network traffic. */
export function trackDiagnostics(page: Page): Diagnostics {
  const diag: Diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    consoleMessages: [],
    pageErrors: [],
    failedRequests: [],
    badResponses: [],
    reset() {
      diag.consoleErrors.length = 0;
      diag.consoleWarnings.length = 0;
      diag.consoleMessages.length = 0;
      diag.pageErrors.length = 0;
      diag.failedRequests.length = 0;
      diag.badResponses.length = 0;
    },
  };

  page.on('console', (message) => {
    const text = '[' + message.type() + '] ' + message.text();
    diag.consoleMessages.push(text);
    if (message.type() === 'error') diag.consoleErrors.push(message.text());
    if (message.type() === 'warning') diag.consoleWarnings.push(message.text());
  });
  page.on('pageerror', (error) => {
    diag.pageErrors.push(error.stack || error.message || String(error));
  });
  page.on('requestfailed', (request) => {
    diag.failedRequests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      failure: request.failure()?.errorText ?? 'unknown',
    });
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      diag.badResponses.push({
        url: response.url(),
        status: response.status(),
        resourceType: response.request().resourceType(),
      });
    }
  });
  return diag;
}

export interface CleanAllowances {
  /** URLs whose failed requests are deliberately injected by the test. */
  requestFailure?: RegExp[];
  /** Console errors explicitly provoked by a degradation test. */
  consoleError?: RegExp[];
  /** URLs that may legitimately answer 4xx in degradation tests. */
  badResponse?: RegExp[];
}

export function diagnose(diag: Diagnostics, allowances: CleanAllowances = {}): {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: FailedRequest[];
  badResponses: BadResponse[];
} {
  const allowFail = allowances.requestFailure ?? [];
  const allowConsole = allowances.consoleError ?? [];
  const allowStatus = allowances.badResponse ?? [];
  return {
    consoleErrors: diag.consoleErrors.filter((entry) => !allowConsole.some((pattern) => pattern.test(entry))),
    pageErrors: [...diag.pageErrors],
    failedRequests: diag.failedRequests.filter((entry) => !allowFail.some((pattern) => pattern.test(entry.url))),
    badResponses: diag.badResponses.filter((entry) => !allowStatus.some((pattern) => pattern.test(entry.url))),
  };
}

/** Assert a clean console, zero uncaught errors and no unexpected network failures. */
export function expectCleanDiagnostics(diag: Diagnostics, allowances: CleanAllowances = {}): void {
  const unexpected = diagnose(diag, allowances);
  expect(unexpected.consoleErrors, 'unexpected console.error output: ' + JSON.stringify(unexpected.consoleErrors)).toEqual([]);
  expect(unexpected.pageErrors, 'uncaught page errors: ' + JSON.stringify(unexpected.pageErrors)).toEqual([]);
  expect(unexpected.failedRequests, 'unexpected failed network requests: ' + JSON.stringify(unexpected.failedRequests)).toEqual([]);
  expect(unexpected.badResponses, 'unexpected HTTP error responses: ' + JSON.stringify(unexpected.badResponses)).toEqual([]);
}

export async function waitForFonts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if ('fonts' in document) {
      try {
        await document.fonts.ready;
      } catch {
        /* Font loading failures are reported elsewhere; the probe itself must not reject. */
      }
    }
  });
}

export async function gotoApp(page: Page, url = '/'): Promise<void> {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  expect(response, 'navigation response for ' + url).not.toBeNull();
  expect(response?.status(), 'HTTP status for ' + url).toBeLessThan(400);
  await expect(page.getByTestId('app-shell')).toBeVisible();
  await expect(page.locator('h1')).toBeVisible();
  await waitForFonts(page);
}

export const ALL_DESTINATION_IDS = [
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
] as const;

export const SNOW_IDS = ['mohe', 'harbin', 'changbaishan', 'hemu', 'beijing'] as const;
export const WARM_IDS = ['dali', 'tengchong', 'quanzhou', 'chaoshan', 'xiamen', 'sanya', 'xishuangbanna'] as const;

export function beacons(page: Page): Locator {
  return page.locator('#atlas [data-testid^="atlas-beacon-"]');
}

/** Wait until the atlas measured its layout and projected all 14 coordinates. */
export async function waitForAtlas(page: Page): Promise<void> {
  await expect(beacons(page)).toHaveCount(14);
  await expect(page.getByTestId('atlas')).toBeVisible();
  await expect(page.getByTestId('random-winter')).toBeEnabled();
}

export async function expectNoHorizontalOverflow(page: Page, label = ''): Promise<void> {
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.docScrollWidth,
    (label ? label + ': ' : '') + 'documentElement.scrollWidth exceeds innerWidth ' + JSON.stringify(metrics),
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

export async function activeTestId(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) return null;
    if (active.dataset.testid) return active.dataset.testid;
    if (active.id) return '#' + active.id;
    return active.tagName.toLowerCase();
  });
}

export async function describeActiveElement(page: Page): Promise<{ tag: string; testId: string | null; id: string | null; text: string; dataDestination: string | null }> {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    return {
      tag: active?.tagName.toLowerCase() ?? 'none',
      testId: active?.dataset.testid ?? null,
      id: active?.id ?? null,
      text: (active?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
      dataDestination: active?.getAttribute('data-destination-id') ?? null,
    };
  });
}

export async function expectFocusInside(page: Page, selector: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((target) => {
          const root = document.querySelector(target);
          return Boolean(root && document.activeElement && root.contains(document.activeElement));
        }, selector),
      'focus should be inside ' + selector,
    )
    .toBe(true);
}

export async function tapOrClick(locator: Locator, touch: boolean): Promise<void> {
  if (touch) await locator.tap();
  else await locator.click();
}

export interface GalleryTrackMetrics {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  overflowX: string;
  found: boolean;
}

/** Read the horizontal scroller metrics of the gallery roll. */
export async function galleryTrackMetrics(page: Page): Promise<GalleryTrackMetrics> {
  return page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>('#gallery [data-gallery-panel]');
    if (!panel) return { scrollLeft: 0, clientWidth: 0, scrollWidth: 0, overflowX: 'none', found: false };
    let element: HTMLElement | null = panel.parentElement;
    while (element && element.id !== 'gallery') {
      const overflowX = getComputedStyle(element).overflowX;
      if ((overflowX === 'auto' || overflowX === 'scroll') && element.scrollWidth > element.clientWidth) {
        return {
          scrollLeft: element.scrollLeft,
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          overflowX,
          found: true,
        };
      }
      element = element.parentElement;
    }
    const parent = panel.parentElement as HTMLElement;
    return {
      scrollLeft: parent.scrollLeft,
      clientWidth: parent.clientWidth,
      scrollWidth: parent.scrollWidth,
      overflowX: getComputedStyle(parent).overflowX,
      found: true,
    };
  });
}

export interface PngInfo {
  bytes: number;
  signatureHex: string;
  ihdrChunk: string;
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
}

/** Parse the PNG signature and IHDR chunk of a saved download. */
export function readPngInfo(filePath: string): PngInfo {
  const buffer = fs.readFileSync(filePath);
  const signatureHex = buffer.subarray(0, 8).toString('hex');
  const ihdrChunk = buffer.subarray(12, 16).toString('ascii');
  return {
    bytes: buffer.length,
    signatureHex,
    ihdrChunk,
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25],
  };
}

/** Resolve the share URL format used by the app (origin + pathname + query). */
export function expectedShareUrl(pathWithSearch: string): string {
  return BASE_URL + pathWithSearch;
}

/** Wait for a short settle period for animations without depending on app internals. */
export async function settle(page: Page, milliseconds = 350): Promise<void> {
  await page.waitForTimeout(milliseconds);
}

/** Check that an element's centre is hit-testable (not covered by another surface). */
export async function hitTestCenter(locator: Locator): Promise<{ hit: boolean; hitTag: string; hitTestId: string | null }> {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    const target = element as HTMLElement;
    const hitWithin = Boolean(hit && (target === hit || target.contains(hit) || hit.contains(target)));
    return {
      hit: hitWithin,
      hitTag: hit ? hit.tagName.toLowerCase() : 'none',
      hitTestId: hit instanceof HTMLElement ? hit.dataset.testid ?? null : null,
    };
  });
}
/** Attach the full diagnostics log when something unexpected happened, then assert clean. */
export async function expectCleanWithReport(testInfo: TestInfo, diag: Diagnostics, allowances: CleanAllowances = {}): Promise<void> {
  const unexpected = diagnose(diag, allowances);
  const dirty = unexpected.consoleErrors.length + unexpected.pageErrors.length + unexpected.failedRequests.length + unexpected.badResponses.length > 0;
  if (dirty) {
    try {
      await testInfo.attach('diagnostics', { body: JSON.stringify(diag, null, 2), contentType: 'application/json' });
    } catch {
      /* Attachment is best-effort; expectCleanDiagnostics below still reports the details. */
    }
  }
  expectCleanDiagnostics(diag, allowances);
}

/** Capture a failure screenshot into artifacts/screenshots with the test's [TAG] when available. */
export async function captureFailure(page: Page, testInfo: TestInfo): Promise<void> {
  if (testInfo.status === testInfo.expectedStatus) return;
  const tag = testInfo.title.match(/\[([A-Za-z0-9_-]+)\]/)?.[1] ?? 'untagged';
  const fileName = 'failure-' + tag + '-' + Date.now() + '.png';
  try {
    await capture(page, testInfo, fileName, { animations: 'allow' });
  } catch {
    /* The page might already be closed after a catastrophic failure. */
  }
}
