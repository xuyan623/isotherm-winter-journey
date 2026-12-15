/**
 * ISOTHERM visual evidence collector (desktop 1440×900 and phone 390×844).
 * Drives real UI states and stores canonical PNGs under artifacts/screenshots:
 * opening, gallery, duel, three moments of the Harbin slice, empty/full boarding
 * passes, the exported poster preview dialog and the Sources dialog.
 */
import path from 'node:path';
import { expect, test, type Browser, type Locator, type Page, type TestInfo } from '@playwright/test';
import {
  ARTIFACTS_DIR,
  BASE_URL,
  capture,
  ensureArtifactsDir,
  expectCleanWithReport,
  gotoApp,
  settle,
  tapOrClick,
  trackDiagnostics,
  waitForAtlas,
  waitForFonts,
} from './helpers';

interface VisualProfile {
  prefix: string;
  width: number;
  height: number;
  isMobile: boolean;
  hasTouch: boolean;
  deviceScaleFactor: number;
}

const VISUAL_PROFILES: VisualProfile[] = [
  { prefix: 'desktop-1440', width: 1440, height: 900, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
  { prefix: 'mobile-390', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
];

/** Use the site's own chapter navigation like a visitor would, so the active chapter underline is truthful. */
async function navigateViaHeader(page: Page, target: 'gallery' | 'duel' | 'trip', touch: boolean): Promise<void> {
  const button = page.getByTestId('nav-' + target);
  await expect(button).toBeVisible();
  await tapOrClick(button, touch);
  await settle(page, 1800);
  // The header's IntersectionObserver can settle on the previous chapter after a long jump.
  // Re-activating the now-current chapter tab is idempotent and makes the captured underline truthful.
  if ((await button.getAttribute('aria-current')) !== 'location') {
    await tapOrClick(button, touch);
    await settle(page, 500);
  }
  await expect(button).toHaveAttribute('aria-current', 'location');
}

async function waitForImageReady(locator: Locator, timeout = 10_000): Promise<void> {
  await expect.poll(async () => locator.evaluate((element) => {
    const image = element as HTMLImageElement;
    return image.tagName === 'IMG' && image.complete && image.naturalWidth > 0;
  }).catch(() => false), { timeout }).toBe(true);
}

async function captureElement(locator: Locator, testInfo: TestInfo, fileName: string): Promise<void> {
  ensureArtifactsDir();
  const file = path.join(ARTIFACTS_DIR, fileName);
  await locator.screenshot({ path: file, animations: 'disabled', timeout: 20_000 });
  try {
    await testInfo.attach(fileName.replace(/\.png$/, ''), { path: file, contentType: 'image/png' });
  } catch {
    /* Best effort attachment. */
  }
}

async function runVisual(browser: Browser, profile: VisualProfile, testInfo: TestInfo): Promise<void> {
  const { prefix, width, height } = profile;
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width, height },
    isMobile: profile.isMobile,
    hasTouch: profile.hasTouch,
    deviceScaleFactor: profile.deviceScaleFactor,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const diag = trackDiagnostics(page);
  const files: string[] = [];
  const snap = async (name: string, animations: 'allow' | 'disabled' = 'allow'): Promise<void> => {
    files.push(await capture(page, testInfo, prefix + '-' + name + '.png', { animations }));
  };
  try {
    // 1. Opening.
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await settle(page, 1300);
    await snap('opening');
    await expectCleanWithReport(testInfo, diag);

    // 2. Gallery roll, reached through the chapter navigation.
    diag.reset();
    await expect(page.getByTestId('gallery-status')).toHaveText('全部 · 14 幅');
    await waitForFonts(page);
    await settle(page, 400);
    await navigateViaHeader(page, 'gallery', profile.hasTouch);
    await expect(page.getByRole('heading', { level: 2, name: '冬境长卷' })).toBeInViewport();
    const firstPanelImage = page.locator('#gallery [data-gallery-panel] img').first();
    if (await firstPanelImage.count()) await waitForImageReady(firstPanelImage);
    await settle(page, 500);
    await snap('gallery');

    // 3. Duel.
    await expect(page.getByTestId('duel-spectrum')).toBeAttached();
    await expect(page.getByTestId('duel-temperature-left')).toHaveText('−24° ~ −12°');
    await navigateViaHeader(page, 'duel', profile.hasTouch);
    await expect(page.getByTestId('duel-swap')).toBeInViewport();
    const duelImages = page.locator('#duel [data-testid^="duel-layer-"] img');
    if ((await duelImages.count()) >= 2) {
      await waitForImageReady(duelImages.nth(0));
      await waitForImageReady(duelImages.nth(1));
    }
    await settle(page, 600);
    await snap('duel');
    await expectCleanWithReport(testInfo, diag);

    // 4. Three moments of the Harbin slice.
    diag.reset();
    await gotoApp(page, '/?place=harbin');
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('destination-title')).toHaveText('哈尔滨');
    const moments: { key: string; label: string; file: string; caption: string }[] = [
      { key: 'morning', label: '清晨', file: 'slice-harbin-morning', caption: '晨雪街角' },
      { key: 'afternoon', label: '午后', file: 'slice-harbin-afternoon', caption: '冰雪城堡' },
      { key: 'night', label: '入夜', file: 'slice-harbin-night', caption: '蓝调冰灯' },
    ];
    for (const moment of moments) {
      if (moment.key !== 'morning') {
        await tapOrClick(dialog.getByRole('button', { name: moment.label, exact: true }), profile.hasTouch);
      }
      await expect(page.getByRole('button', { name: moment.label, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('destination-caption')).toContainText(moment.caption);
      await expect(page.getByTestId('destination-slide-' + moment.key)).toHaveAttribute('data-active', 'true');
      const image = page.getByTestId('destination-slide-' + moment.key).locator('img');
      if (await image.count()) {
        await waitForImageReady(image);
      }
      await settle(page, moment.key === 'morning' ? 1200 : 1100);
      await snap(moment.file);
      await expectCleanWithReport(testInfo, diag);
    }

    // 5. Empty boarding pass.
    diag.reset();
    await gotoApp(page, '/?trip=');
    await waitForAtlas(page);
    await expect(page.getByTestId('trip-headline')).toHaveText('0 站 · 共 0 天');
    await expect(page.getByTestId('trip-empty')).toBeVisible();
    await waitForFonts(page);
    await settle(page, 400);
    await navigateViaHeader(page, 'trip', profile.hasTouch);
    await expect(page.getByTestId('trip-empty')).toBeInViewport();
    await expect(page.getByTestId('go-explore')).toBeInViewport();
    await settle(page, 500);
    await snap('boarding-pass-empty');
    await captureElement(page.getByTestId('boarding-pass'), testInfo, prefix + '-boarding-pass-empty-ticket.png');
    files.push(prefix + '-boarding-pass-empty-ticket.png');
    await expectCleanWithReport(testInfo, diag);

    // 6. Full boarding pass (4 stops).
    diag.reset();
    await gotoApp(page, '/?trip=harbin:4,sanya:5,dali:4,lijiang:3');
    await waitForAtlas(page);
    await expect(page.getByTestId('trip-headline')).toHaveText('4 站 · 共 16 天');
    await expect(page.getByTestId('trip-stop-harbin')).toBeVisible();
    await waitForFonts(page);
    await settle(page, 400);
    await navigateViaHeader(page, 'trip', profile.hasTouch);
    await expect(page.getByTestId('boarding-pass')).toBeInViewport();
    await expect(page.getByTestId('trip-stop-harbin')).toBeInViewport();
    await settle(page, 500);
    await snap('boarding-pass-full');
    await captureElement(page.getByTestId('boarding-pass'), testInfo, prefix + '-boarding-pass-full-ticket.png');
    files.push(prefix + '-boarding-pass-full-ticket.png');
    await expectCleanWithReport(testInfo, diag);

    // 7. Exported poster preview (same 2-stop trip as the downloaded PNG evidence).
    diag.reset();
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);
    await waitForFonts(page);
    const exportButton = page.getByTestId('download-ticket');
    await exportButton.scrollIntoViewIfNeeded();
    await tapOrClick(exportButton, profile.hasTouch);
    const posterDialog = page.getByTestId('poster-dialog');
    await expect(posterDialog).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('dialog')).toHaveAccessibleName('登机牌预览');
    const preview = page.getByTestId('poster-image');
    await expect(preview).toBeVisible();
    await waitForImageReady(preview, 12_000);
    await expect(posterDialog.locator('a[download="isotherm-ticket.png"]')).toBeVisible();
    await settle(page, 450);
    await snap('poster-preview');
    await expectCleanWithReport(testInfo, diag);

    // 8. Sources dialog.
    diag.reset();
    await gotoApp(page, '/');
    await waitForAtlas(page);
    const sourcesOpener = page.getByTestId('open-sources');
    await sourcesOpener.scrollIntoViewIfNeeded();
    await tapOrClick(sourcesOpener, profile.hasTouch);
    const sources = page.getByTestId('sources-dialog');
    await expect(sources).toBeVisible();
    await settle(page, 600);
    await snap('sources-dialog');
    await expectCleanWithReport(testInfo, diag);

    testInfo.annotations.push({ type: 'visual-' + prefix, description: files.length + ' files: ' + files.map((file) => path.basename(file)).join(', ') });
  } catch (error) {
    try {
      await capture(page, testInfo, 'failure-VIS-' + prefix + '.png', { animations: 'allow' });
    } catch {
      /* Best effort failure evidence. */
    }
    throw error;
  } finally {
    await context.close();
  }
}

for (const profile of VISUAL_PROFILES) {
  test('[VIS-' + profile.prefix + '] ' + profile.width + '×' + profile.height + ' 视觉证据采集', async ({ browser }, testInfo) => {
    testInfo.setTimeout(180_000);
    await runVisual(browser, profile, testInfo);
  });
}
