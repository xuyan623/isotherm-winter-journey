/**
 * ISOTHERM E2E — winter boarding pass (trip) and PNG poster export.
 * Covers empty/summary states, day steppers and boundaries, ordering, removal,
 * persistence, clipboard sharing, real PNG download and export-failure retry.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  ARTIFACTS_DIR,
  BASE_URL,
  activeTestId,
  capture,
  captureFailure,
  ensureArtifactsDir,
  expectCleanWithReport,
  gotoApp,
  readPngInfo,
  settle,
  trackDiagnostics,
  waitForAtlas,
} from './helpers';

function tripBadge(page: Page) {
  return page.locator('[data-testid="nav-trip"] span[aria-label]');
}

function dayOutput(page: Page, id: string) {
  return page.getByTestId('trip-stop-' + id).locator('output');
}

async function stopOrder(page: Page): Promise<string[]> {
  return page.locator('ol[aria-label="已选冬境"] > li').evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.testid ?? ''));
}

async function storedTrip(page: Page): Promise<unknown> {
  const raw = await page.evaluate(() => window.localStorage.getItem('isotherm:trip:v1'));
  return raw === null ? null : JSON.parse(raw);
}

async function reportDiagnostics(testInfo: import('@playwright/test').TestInfo, diag: ReturnType<typeof trackDiagnostics>): Promise<void> {
  await expectCleanWithReport(testInfo, diag);
}

test.afterEach(async ({ page }, testInfo) => {
  await captureFailure(page, testInfo);
});

test.describe('寒假登机牌', () => {
  test('[A08-empty] 空登机牌：去寻一个冬天、空汇总、导出禁用、回到开场', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const trip = page.locator('#trip');
    await trip.scrollIntoViewIfNeeded();
    await expect(page.getByTestId('trip-empty')).toBeVisible();
    const explore = page.getByTestId('go-explore');
    await expect(explore).toBeVisible();
    await expect(explore).toContainText('去寻一个冬天');
    await expect(page.getByTestId('trip-headline')).toHaveText('0 站 · 共 0 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('—');
    await expect(page.getByTestId('trip-temp-range')).toHaveText('—');
    await expect(page.getByTestId('trip-seal-count')).toContainText('0');
    const download = page.getByTestId('download-ticket');
    await expect(download).toBeDisabled();
    await expect(download).toContainText('下载我的寒假登机牌');
    await expect(tripBadge(page)).toHaveAttribute('aria-label', '0 站');

    // The empty-state call to action scrolls back to the atlas.
    await explore.click();
    await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeLessThan(50);
    await expect(page.getByTestId('atlas')).toBeInViewport();
    await reportDiagnostics(testInfo, diag);
  });

  test('[A08-summary] ?trip=harbin:4,sanya:5：2 站、合计 9 天、预算与温区汇总', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);

    await expect(tripBadge(page)).toHaveAttribute('aria-label', '2 站');
    await expect(page.getByTestId('trip-stop-harbin')).toBeVisible();
    await expect(page.getByTestId('trip-stop-sanya')).toBeVisible();
    expect(await stopOrder(page)).toEqual(['trip-stop-harbin', 'trip-stop-sanya']);
    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 4 天');
    await expect(dayOutput(page, 'harbin')).toContainText('4');
    await expect(dayOutput(page, 'sanya')).toHaveAttribute('aria-label', '三亚停留 5 天');
    await expect(dayOutput(page, 'sanya')).toContainText('5');

    // harbin 4d: 3200–5200; sanya 5d: 5500–8500 -> 8700–13700 per person.
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥8,700–¥13,700');
    await expect(page.getByTestId('trip-temp-range')).toHaveText('−24°~+27°');
    await expect(page.getByTestId('trip-seal-count')).toContainText('2');
    await expect(page.getByTestId('temp-tick-harbin')).toBeAttached();
    await expect(page.getByTestId('temp-tick-sanya')).toBeAttached();
    await expect(page.locator('#trip')).toContainText('不含出发地往返大交通');
    await expect(page.locator('#trip')).toContainText('估算');
    expect(await storedTrip(page)).toEqual([
      { id: 'harbin', days: 4 },
      { id: 'sanya', days: 5 },
    ]);
    await expect(page.getByTestId('download-ticket')).toBeEnabled();
    await reportDiagnostics(testInfo, diag);
  });

  test('[A08-steppers] 增减天数：汇总、URL 与 localStorage 实时变化', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);

    const minusHarbin = page.getByTestId('days-minus-harbin');
    const plusHarbin = page.getByTestId('days-plus-harbin');
    const minusSanya = page.getByTestId('days-minus-sanya');
    const plusSanya = page.getByTestId('days-plus-sanya');
    await expect(minusHarbin).toHaveAccessibleName('减少哈尔滨停留天数');
    await expect(plusHarbin).toHaveAccessibleName('增加哈尔滨停留天数');
    await expect(minusHarbin).toBeEnabled();
    await expect(plusHarbin).toBeEnabled();
    await expect(minusSanya).toBeEnabled();
    await expect(plusSanya).toBeEnabled();

    await minusHarbin.click();
    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 3 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 8 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥7,900–¥12,400');
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:3,sanya:5');
    expect(await storedTrip(page)).toEqual([
      { id: 'harbin', days: 3 },
      { id: 'sanya', days: 5 },
    ]);

    await plusHarbin.click();
    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 4 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥8,700–¥13,700');
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:4,sanya:5');

    await minusSanya.click();
    await expect(dayOutput(page, 'sanya')).toHaveAttribute('aria-label', '三亚停留 4 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 8 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥7,600–¥12,000');
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:4,sanya:4');
    expect(await storedTrip(page)).toEqual([
      { id: 'harbin', days: 4 },
      { id: 'sanya', days: 4 },
    ]);

    await plusSanya.click();
    await expect(dayOutput(page, 'sanya')).toHaveAttribute('aria-label', '三亚停留 5 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥8,700–¥13,700');
    await reportDiagnostics(testInfo, diag);
  });

  test('[A08-boundaries] 天数边界：1 天不可减、8 天不可加；离开边界后按钮恢复可用', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:1,sanya:8');
    await waitForAtlas(page);

    const minusHarbin = page.getByTestId('days-minus-harbin');
    const plusHarbin = page.getByTestId('days-plus-harbin');
    const minusSanya = page.getByTestId('days-minus-sanya');
    const plusSanya = page.getByTestId('days-plus-sanya');

    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 1 天');
    await expect(dayOutput(page, 'sanya')).toHaveAttribute('aria-label', '三亚停留 8 天');
    await expect(minusHarbin).toBeDisabled();
    await expect(plusHarbin).toBeEnabled();
    await expect(minusSanya).toBeEnabled();
    await expect(plusSanya).toBeDisabled();
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥9,600–¥14,900');

    // Leave the lower boundary: 1 -> 2 days.
    await plusHarbin.click();
    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 2 天');
    await expect(minusHarbin).toBeEnabled();
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 10 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥10,400–¥16,200');

    // Leave the upper boundary: 8 -> 7 days.
    await minusSanya.click();
    await expect(dayOutput(page, 'sanya')).toHaveAttribute('aria-label', '三亚停留 7 天');
    await expect(plusSanya).toBeEnabled();
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥9,300–¥14,500');
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:2,sanya:7');

    // Step back into the lower boundary: 2 -> 1 disables minus again.
    await minusHarbin.click();
    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 1 天');
    await expect(minusHarbin).toBeDisabled();
    await reportDiagnostics(testInfo, diag);
  });

  test('[A08-order-clear] 上移/下移/移除：顺序、汇总与 URL 变化；清空后空态并移除 trip 参数', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);

    const moveUpHarbin = page.getByTestId('move-up-harbin');
    const moveDownHarbin = page.getByTestId('move-down-harbin');
    const moveUpSanya = page.getByTestId('move-up-sanya');
    const moveDownSanya = page.getByTestId('move-down-sanya');
    await expect(moveUpHarbin).toHaveAccessibleName('上移哈尔滨');
    await expect(moveDownHarbin).toHaveAccessibleName('下移哈尔滨');
    await expect(moveDownSanya).toBeDisabled();
    await expect(moveUpHarbin).toBeDisabled();
    await expect(moveDownHarbin).toBeEnabled();
    await expect(moveUpSanya).toBeEnabled();

    // Move Harbin down -> Sanya, Harbin.
    await moveDownHarbin.click();
    expect(await stopOrder(page)).toEqual(['trip-stop-sanya', 'trip-stop-harbin']);
    await expect(moveUpHarbin).toBeEnabled();
    await expect(moveDownHarbin).toBeDisabled();
    await expect(moveUpSanya).toBeDisabled();
    await expect(moveDownSanya).toBeEnabled();
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('sanya:5,harbin:4');
    expect(await storedTrip(page)).toEqual([
      { id: 'sanya', days: 5 },
      { id: 'harbin', days: 4 },
    ]);
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥8,700–¥13,700');

    // Move Harbin back up -> Harbin, Sanya.
    await moveUpHarbin.click();
    expect(await stopOrder(page)).toEqual(['trip-stop-harbin', 'trip-stop-sanya']);
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:4,sanya:5');

    // Remove Sanya -> single-stop summary.
    await page.getByTestId('remove-sanya').click();
    await expect(page.getByTestId('trip-stop-sanya')).toHaveCount(0);
    await expect(page.getByTestId('trip-stop-harbin')).toBeVisible();
    await expect(page.getByTestId('trip-headline')).toHaveText('1 站 · 共 4 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥3,200–¥5,200');
    await expect(page.getByTestId('trip-temp-range')).toHaveText('−24°~−12°');
    await expect(moveUpHarbin).toBeDisabled();
    await expect(moveDownHarbin).toBeDisabled();
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:4');
    expect(await storedTrip(page)).toEqual([{ id: 'harbin', days: 4 }]);

    // Remove Harbin -> empty state and the trip parameter disappears.
    await page.getByTestId('remove-harbin').click();
    await expect(page.getByTestId('trip-stop-harbin')).toHaveCount(0);
    await expect(page.getByTestId('trip-empty')).toBeVisible();
    await expect(page.getByTestId('go-explore')).toContainText('去寻一个冬天');
    await expect(page.getByTestId('trip-headline')).toHaveText('0 站 · 共 0 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('—');
    await expect(page.getByTestId('trip-temp-range')).toHaveText('—');
    await expect(page.getByTestId('download-ticket')).toBeDisabled();
    await expect.poll(() => new URL(page.url()).searchParams.has('trip')).toBe(false);
    expect(new URL(page.url()).search).toBe('');
    await expect(tripBadge(page)).toHaveAttribute('aria-label', '0 站');
    expect(await storedTrip(page)).toEqual([]);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A08-persist] 刷新后行程恢复：URL 恢复与 localStorage 恢复（含修改后的天数）', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);

    // Add Harbin from the deep-linked slice, then reload on the resulting URL.
    await gotoApp(page, '/?place=harbin');
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('destination-toggle-trip').click();
    await expect(dialog.getByTestId('destination-toggle-trip')).toContainText('已盖印');
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:4');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await expect(page.getByTestId('trip-stop-harbin')).toBeAttached();
    await expect(page.getByTestId('trip-headline')).toHaveText('1 站 · 共 4 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥3,200–¥5,200');
    await expect(tripBadge(page)).toHaveAttribute('aria-label', '1 站');

    // Extend the stay, then open "/" without any trip query: storage must restore the change.
    await page.getByTestId('days-plus-harbin').click();
    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 5 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥4,000–¥6,500');
    expect(await storedTrip(page)).toEqual([{ id: 'harbin', days: 5 }]);
    diag.reset();
    await gotoApp(page, '/');
    await waitForAtlas(page);
    expect(new URL(page.url()).search).toBe('');
    await expect(page.getByTestId('trip-stop-harbin')).toBeAttached();
    await expect(dayOutput(page, 'harbin')).toHaveAttribute('aria-label', '哈尔滨停留 5 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('1 站 · 共 5 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥4,000–¥6,500');
    await expect(tripBadge(page)).toHaveAttribute('aria-label', '1 站');

    await reportDiagnostics(testInfo, diag);
  });

  test('[A08-return-edit] 从共享行程链接出发，在切片新增一站后关闭：新增应保留在登机牌、URL 与存储中', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4');
    await waitForAtlas(page);
    const badge = tripBadge(page);
    await expect(badge).toHaveAttribute('aria-label', '1 站');

    await page.getByTestId('atlas-beacon-xiamen').click();
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'xiamen');
    const toggle = dialog.getByTestId('destination-toggle-trip');
    await toggle.click();
    await expect(toggle).toContainText('已盖印');
    await expect(badge).toHaveAttribute('aria-label', '2 站');
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:4,xiamen:3');

    // Dismissing the slice returns to the previous history entry; the freshly added stop must survive.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(badge, 'trip badge after closing a slice opened from a shared trip link').toHaveAttribute('aria-label', '2 站');
    await expect(page.getByTestId('trip-stop-harbin')).toBeAttached();
    await expect(page.getByTestId('trip-stop-xiamen')).toBeAttached();
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 7 天');
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:4,xiamen:3');
    expect(await storedTrip(page)).toEqual([
      { id: 'harbin', days: 4 },
      { id: 'xiamen', days: 3 },
    ]);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A08-copy] 复制行程链接：授权剪贴板后显示已复制，剪贴板文本与分享链接一致', async ({ page, context }, testInfo) => {
    const diag = trackDiagnostics(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE_URL });
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);

    const copyButton = page.getByTestId('copy-trip-link');
    await expect(copyButton).toContainText('复制行程链接');
    await expect(copyButton).toBeEnabled();
    await expect(page.getByTestId('copy-status')).toHaveText('');
    await copyButton.click();

    await expect(page.getByTestId('copy-status')).toContainText('已复制');
    await expect(page.getByTestId('copy-status')).toHaveAttribute('aria-live', 'polite');
    await expect(page.getByTestId('copy-fallback')).toHaveCount(0);
    await expect(copyButton).toBeEnabled();

    const shareUrl = BASE_URL + '/?' + new URLSearchParams({ trip: 'harbin:4,sanya:5' }).toString();
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toBe(shareUrl);
    testInfo.annotations.push({ type: 'clipboard', description: clipboardText });
    await reportDiagnostics(testInfo, diag);
  });
});

test.describe('海报导出', () => {
  test('[A09-export] 下载我的寒假登机牌：预览 dialog、真实 download 为 1080×1350 PNG 且 >30KB', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);

    const exportButton = page.getByTestId('download-ticket');
    await exportButton.scrollIntoViewIfNeeded();
    await expect(exportButton).toContainText('下载我的寒假登机牌');
    await expect(exportButton).toBeEnabled();
    await exportButton.click();

    const dialog = page.getByTestId('poster-dialog');
    await expect(dialog).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.getByRole('dialog')).toHaveAccessibleName('登机牌预览');
    await expect(dialog.getByRole('heading', { name: '登机牌预览' })).toBeVisible();
    await expect(exportButton).toBeEnabled();

    const saveLink = dialog.locator('a[download="isotherm-ticket.png"]');
    await expect(saveLink).toBeVisible();
    await expect(saveLink).toHaveAccessibleName(/保存 PNG/);
    expect(await saveLink.evaluate((element) => element.tagName)).toBe('A');
    const href = await saveLink.getAttribute('href');
    expect(href, 'data URL backing the download link').toMatch(/^data:image\/png;base64,/);
    expect((href ?? '').length).toBeGreaterThan(30_000);

    const preview = page.getByTestId('poster-image');
    await expect(preview).toBeVisible();
    await expect(preview).toHaveAttribute('src', /^data:image\/png;base64,/);
    await expect.poll(async () => preview.evaluate((element) => (element as HTMLImageElement).naturalWidth), { timeout: 10_000 }).toBe(1080);
    const previewMetrics = await preview.evaluate((element) => {
      const image = element as HTMLImageElement;
      return {
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        width: image.getAttribute('width'),
        height: image.getAttribute('height'),
        alt: image.getAttribute('alt'),
        complete: image.complete,
      };
    });
    expect(previewMetrics.naturalHeight).toBe(1350);
    expect(previewMetrics.width).toBe('1080');
    expect(previewMetrics.height).toBe('1350');
    expect(previewMetrics.alt).toBeTruthy();
    expect(previewMetrics.complete).toBe(true);
    await expect(dialog.getByTestId('regenerate-poster')).toBeVisible();
    await expect(dialog.getByTestId('close-poster')).toBeVisible();

    await settle(page, 250);
    await capture(page, testInfo, 'export-preview-dialog-harbin-sanya.png');

    ensureArtifactsDir();
    const target = path.join(ARTIFACTS_DIR, 'poster-download.png');
    if (fs.existsSync(target)) fs.rmSync(target);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      saveLink.click(),
    ]);
    expect(download.suggestedFilename()).toBe('isotherm-ticket.png');
    await download.saveAs(target);
    expect(await download.failure()).toBeNull();
    expect(fs.existsSync(target), 'saved download exists at ' + target).toBe(true);

    const info = readPngInfo(target);
    expect(info.signatureHex, 'PNG signature').toBe('89504e470d0a1a0a');
    expect(info.ihdrChunk).toBe('IHDR');
    expect(info.width, 'PNG IHDR width').toBe(1080);
    expect(info.height, 'PNG IHDR height').toBe(1350);
    expect(info.bytes, 'PNG byte size').toBeGreaterThan(30 * 1024);
    testInfo.annotations.push({
      type: 'poster-png',
      description: JSON.stringify({ ...info, file: 'artifacts/screenshots/poster-download.png' }),
    });
    try {
      await testInfo.attach('poster-download', { path: target, contentType: 'image/png' });
    } catch {
      /* The file itself is the deliverable evidence. */
    }

    // Closing the preview restores focus to the export button that opened it.
    await dialog.getByTestId('close-poster').click();
    await expect(dialog).not.toBeVisible();
    await expect.poll(() => activeTestId(page)).toBe('download-ticket');
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('is-locked'))).toBe(false);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A09-failure] 导出失败态：toDataURL 抛错出现错误与重试，重试后恢复并打开预览', async ({ page }, testInfo) => {
    // Temporary QA seam: fail the first poster encoding only, then delegate to the real implementation.
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.toDataURL;
      let failuresLeft = 1;
      HTMLCanvasElement.prototype.toDataURL = function patchedToDataURL(this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement['toDataURL']>) {
        if (failuresLeft > 0) {
          failuresLeft -= 1;
          throw new Error('QA injected toDataURL failure');
        }
        return original.apply(this, args);
      };
    });
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);

    const exportButton = page.getByTestId('download-ticket');
    await exportButton.scrollIntoViewIfNeeded();
    await exportButton.click();

    const alert = page.getByTestId('poster-error');
    await expect(alert).toBeVisible({ timeout: 15_000 });
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toContainText('没能盖出这张登机牌，请稍后重试。');
    const retry = alert.getByRole('button', { name: '重试' });
    await expect(retry).toBeVisible();
    await expect(page.getByTestId('poster-dialog')).not.toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(exportButton).toBeEnabled();
    await expect(exportButton).toContainText('下载我的寒假登机牌');
    await expect(exportButton).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');
    await capture(page, testInfo, 'export-failure-retry-state.png', { animations: 'allow' });

    // Retry delegates to the genuine canvas encoder and succeeds.
    await retry.click();
    const dialog = page.getByTestId('poster-dialog');
    await expect(dialog).toBeVisible({ timeout: 25_000 });
    const preview = page.getByTestId('poster-image');
    await expect(preview).toBeVisible();
    await expect.poll(async () => preview.evaluate((element) => (element as HTMLImageElement).naturalWidth), { timeout: 10_000 }).toBe(1080);
    await expect(dialog.locator('a[download="isotherm-ticket.png"]')).toBeVisible();
    await expect(page.getByTestId('poster-error')).toHaveCount(0);
    await expect(dialog.getByTestId('poster-dialog-error')).toHaveCount(0);
    await reportDiagnostics(testInfo, diag);
  });
});
