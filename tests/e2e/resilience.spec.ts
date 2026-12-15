/**
 * ISOTHERM E2E — graceful degradation.
 * Covers missing WebGL2, aborted media (ResponsivePhoto fallback), throwing
 * localStorage, denied clipboard and malformed deep-link parameters.
 */
import { expect, test, type TestInfo } from '@playwright/test';
import {
  BASE_URL,
  SNOW_IDS,
  activeTestId,
  beacons,
  capture,
  captureFailure,
  expectCleanWithReport,
  gotoApp,
  settle,
  trackDiagnostics,
  waitForAtlas,
} from './helpers';

async function reportDiagnostics(testInfo: TestInfo, diag: ReturnType<typeof trackDiagnostics>, allowances: Parameters<typeof expectCleanWithReport>[2] = {}): Promise<void> {
  await expectCleanWithReport(testInfo, diag, allowances);
}

test.afterEach(async ({ page }, testInfo) => {
  await captureFailure(page, testInfo);
});

test.describe('降级与韧性', () => {
  test('[R01] 无 WebGL：webgl/webgl2 getContext 返回 null 时静态 fallback 可见，坐标/罗盘/随机/切片仍可用', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      const patched = function patchedGetContext(this: HTMLCanvasElement, contextId: string, ...args: unknown[]) {
        if (typeof contextId === 'string' && contextId.toLowerCase().includes('webgl')) return null;
        return (original as unknown as (this: HTMLCanvasElement, id: string, ...rest: unknown[]) => RenderingContext | null).call(this, contextId, ...args);
      };
      HTMLCanvasElement.prototype.getContext = patched as unknown as typeof HTMLCanvasElement.prototype.getContext;
    });
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const atlas = page.getByTestId('atlas');
    await expect(atlas).toHaveAttribute('data-atlas-state', 'fallback');
    await expect(page.getByTestId('atlas-canvas')).toHaveCount(0);
    const fallback = page.getByTestId('atlas-fallback');
    await expect(fallback).toBeVisible();
    await expect(fallback).toHaveAttribute('data-fallback-renderer', 'svg');
    const fallbackInfo = await fallback.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        tag: element.tagName.toLowerCase(),
        width: rect.width,
        height: rect.height,
        shapes: element.querySelectorAll('ellipse, path, rect, circle').length,
        gradients: element.querySelectorAll('linearGradient, radialGradient').length,
      };
    });
    expect(fallbackInfo.tag).toBe('svg');
    expect(fallbackInfo.width).toBeGreaterThan(300);
    expect(fallbackInfo.height).toBeGreaterThan(300);
    expect(fallbackInfo.shapes).toBeGreaterThan(20);
    expect(fallbackInfo.gradients).toBeGreaterThan(3);
    await settle(page, 350);
    await capture(page, testInfo, 'degraded-no-webgl-opening.png', { animations: 'allow' });

    // All 14 coordinates remain operable.
    await expect(beacons(page)).toHaveCount(14);
    for (const id of ['harbin', 'mohe', 'sanya', 'xishuangbanna']) {
      await expect(page.getByTestId('atlas-beacon-' + id)).toBeEnabled();
    }

    // The compass still filters and the live region still reports the count.
    const snow = page.getByTestId('mood-snow');
    await snow.click();
    await expect(snow).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('atlas-readout')).toHaveText('追雪：5 个冬境');
    await expect(page.locator('#gallery [data-gallery-panel]')).toHaveCount(5);

    // Random selection still works without WebGL and only picks from the filtered pool.
    const random = page.getByTestId('random-winter');
    await expect(random).toBeEnabled();
    const startedAt = Date.now();
    await random.click();
    await expect(random).toBeDisabled();
    await expect(random).toHaveAttribute('aria-busy', 'true');
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible({ timeout: 3500 });
    const elapsed = Date.now() - startedAt;
    expect(elapsed, 'fallback random selection timing ' + elapsed + 'ms').toBeLessThan(3000);
    const picked = await dialog.getAttribute('data-destination-id');
    expect(SNOW_IDS as readonly string[]).toContain(picked);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.getByTestId('destination-title')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => activeTestId(page)).toBe('random-winter');

    // A coordinate opens its slice, whose 2D atmospheric canvas is independent of WebGL.
    await page.getByTestId('mood-all').click();
    await expect(beacons(page)).toHaveCount(14);
    await page.getByTestId('atlas-beacon-dali').click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'dali');
    await expect(page.getByTestId('destination-title')).toHaveText('大理');
    await expect(page.getByTestId('destination-ambient')).toBeAttached();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    testInfo.annotations.push({ type: 'fallback', description: 'static SVG ' + fallbackInfo.width + 'x' + fallbackInfo.height + ', random opened ' + picked + ' in ' + elapsed + 'ms' });
    await reportDiagnostics(testInfo, diag);
  });

  test('[R02-dialog] 切片影像被 abort：ResponsivePhoto 显示“影像暂歇”占位，不出现破图，其他幕仍可用', async ({ page }, testInfo) => {
    await page.route(
      (url) => url.pathname.includes('/media/harbin/morning-'),
      (route) => route.abort('failed'),
    );
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?place=harbin');

    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('destination-title')).toHaveText('哈尔滨');
    const slide = page.getByTestId('destination-slide-morning');
    const placeholder = slide.locator('.photo-fallback');
    await expect(placeholder).toBeVisible({ timeout: 8000 });
    await expect(placeholder).toContainText('影像暂歇');
    await expect(placeholder).toHaveAttribute('role', 'img');
    await expect(placeholder).toHaveAttribute('aria-label', /影像暂不可用/);
    await expect(slide.locator('img')).toHaveCount(0);
    // The aborted request was truly attempted and intercepted.
    await expect.poll(() => diag.failedRequests.some((entry) => entry.url.includes('/media/harbin/morning-'))).toBe(true);
    await capture(page, testInfo, 'degraded-image-fallback-dialog-harbin.png', { animations: 'allow' });

    // The app is alive: another moment loads its real photograph and captions update.
    const afternoon = dialog.getByRole('button', { name: '午后', exact: true });
    await afternoon.click();
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('destination-caption')).toContainText('冰雪城堡');
    const afternoonImg = page.getByTestId('destination-slide-afternoon').locator('img');
    await expect(afternoonImg).toBeVisible();
    await expect.poll(async () => afternoonImg.evaluate((element) => (element as HTMLImageElement).naturalWidth), { timeout: 8000 }).toBeGreaterThan(0);
    await expect(page.getByTestId('destination-slide-morning').locator('.photo-fallback')).toBeVisible();
    // The only console errors allowed are Chromium's resource-load notices for the aborted photo requests.
    await reportDiagnostics(testInfo, diag, {
      requestFailure: [/\/media\/harbin\/morning-/],
      consoleError: [/^Failed to load resource: net::ERR_FAILED$/],
    });
  });

  test('[R02-gallery] 长卷面板影像被 abort：显示“影像暂歇”，其余面板正常，按钮仍可打开切片', async ({ page }, testInfo) => {
    await page.route(
      (url) => url.pathname.includes('/media/mohe/morning-'),
      (route) => route.abort('failed'),
    );
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const gallery = page.locator('#gallery');
    await gallery.scrollIntoViewIfNeeded();
    const panel = page.getByTestId('gallery-panel-mohe');
    await expect(panel).toBeVisible();
    const placeholder = panel.locator('.photo-fallback');
    await expect(placeholder).toBeVisible({ timeout: 8000 });
    await expect(placeholder).toContainText('影像暂歇');
    await expect(placeholder).toHaveAttribute('role', 'img');
    await expect(placeholder).toHaveAttribute('aria-label', /影像暂不可用/);
    await expect(panel.locator('img')).toHaveCount(0);
    await expect(panel).toHaveAccessibleName(/打开漠河冬境切片/);
    await expect.poll(() => diag.failedRequests.some((entry) => entry.url.includes('/media/mohe/morning-'))).toBe(true);

    // Other panels still render real photographs.
    const neighbour = page.getByTestId('gallery-panel-harbin');
    await expect(neighbour.locator('img')).toBeVisible();
    await expect(neighbour.locator('.photo-fallback')).toHaveCount(0);
    await capture(page, testInfo, 'degraded-image-fallback-gallery.png', { animations: 'allow' });

    // The placeholder panel remains a working button.
    await panel.click();
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'mohe');
    await expect(page.getByTestId('destination-title')).toHaveText('漠河');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await reportDiagnostics(testInfo, diag, {
      requestFailure: [/\/media\/mohe\/morning-/],
      consoleError: [/^Failed to load resource: net::ERR_FAILED$/],
    });
  });

  test('[R03] localStorage 访问抛错：应用仍运行、行程可编辑，并能复制链接', async ({ page, context }, testInfo) => {
    await page.addInitScript(() => {
      const deny = (): never => {
        throw new DOMException('Storage blocked by QA injection', 'SecurityError');
      };
      for (const method of ['getItem', 'setItem', 'removeItem', 'clear', 'key'] as const) {
        Object.defineProperty(Storage.prototype, method, { configurable: true, value: deny });
      }
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE_URL });
    const diag = trackDiagnostics(page);
    // The URL is authoritative when storage is unavailable.
    await gotoApp(page, '/?trip=harbin:4');
    await waitForAtlas(page);

    // Confirm the injection really makes storage throw inside this page.
    const storageThrows = await page.evaluate(() => {
      try {
        window.localStorage.getItem('isotherm:trip:v1');
        return false;
      } catch {
        return true;
      }
    });
    expect(storageThrows, 'localStorage injection should throw').toBe(true);

    await expect(beacons(page)).toHaveCount(14);
    await expect(page.getByTestId('atlas-readout')).toHaveText('全部：14 个冬境');
    await expect(page.locator('[data-testid="nav-trip"] span[aria-label]')).toHaveAttribute('aria-label', '1 站');
    await expect(page.getByTestId('trip-stop-harbin')).toBeAttached();

    // Sharing still works without persistent storage.
    await page.getByTestId('copy-trip-link').click();
    await expect(page.getByTestId('copy-status')).toContainText('已复制');
    await expect(page.getByTestId('copy-fallback')).toHaveCount(0);
    const expectedShare = BASE_URL + '/?' + new URLSearchParams({ trip: 'harbin:4' }).toString();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedShare);

    // Further trip edits still work in memory and stay in the URL.
    await page.getByTestId('days-plus-harbin').click();
    await expect(page.getByTestId('trip-stop-harbin').locator('output')).toHaveAttribute('aria-label', '哈尔滨停留 5 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('1 站 · 共 5 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥4,000–¥6,500');
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:5');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await reportDiagnostics(testInfo, diag);
  });

  test('[R03b] localStorage 抛错时在切片内加入行程：关闭切片后新增站点不应丢失', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      const deny = (): never => {
        throw new DOMException('Storage blocked by QA injection', 'SecurityError');
      };
      for (const method of ['getItem', 'setItem', 'removeItem', 'clear', 'key'] as const) {
        Object.defineProperty(Storage.prototype, method, { configurable: true, value: deny });
      }
    });
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const badge = page.locator('[data-testid="nav-trip"] span[aria-label]');
    await page.getByTestId('atlas-beacon-harbin').click();
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    const toggle = dialog.getByTestId('destination-toggle-trip');
    await toggle.click();
    await expect(toggle).toContainText('已盖印');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(badge).toHaveAttribute('aria-label', '1 站');
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:4');

    // Closing the slice must not discard the stop that was just stamped.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(badge, 'trip badge after closing the slice with storage unavailable').toHaveAttribute('aria-label', '1 站');
    await expect(page.getByTestId('trip-stop-harbin')).toBeAttached();
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:4');
    await reportDiagnostics(testInfo, diag);
  });

  test('[R04] 剪贴板被拒：出现手动复制输入框并自动聚焦全选，链接正确，应用不崩且后续操作可恢复', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new DOMException('Clipboard denied by QA injection', 'NotAllowedError')),
          readText: () => Promise.reject(new DOMException('Clipboard denied by QA injection', 'NotAllowedError')),
        },
      });
    });
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4,sanya:5');
    await waitForAtlas(page);

    const copyButton = page.getByTestId('copy-trip-link');
    await copyButton.click();

    const fallback = page.getByTestId('copy-fallback');
    await expect(fallback).toBeVisible();
    await expect(fallback).toContainText('请手动复制链接');
    const input = page.getByTestId('share-url-input');
    await expect(input).toBeVisible();
    const expectedShare = BASE_URL + '/?' + new URLSearchParams({ trip: 'harbin:4,sanya:5' }).toString();
    await expect(input).toHaveValue(expectedShare);
    await expect(input).toHaveAttribute('readonly', '');
    await expect(input).toHaveAccessibleName('行程分享链接');
    await expect(page.getByTestId('copy-status')).toHaveText('');
    await expect(copyButton).toBeEnabled();
    await expect(copyButton).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 9 天');

    // The fallback input is focused and its full text is selected for manual copy.
    await expect.poll(() => activeTestId(page)).toBe('share-url-input');
    const selection = await input.evaluate((element) => {
      const inputElement = element as HTMLInputElement;
      return { start: inputElement.selectionStart, end: inputElement.selectionEnd, length: inputElement.value.length };
    });
    expect(selection.start).toBe(0);
    expect(selection.end).toBe(selection.length);
    expect(selection.length).toBe(expectedShare.length);
    await capture(page, testInfo, 'clipboard-denied-manual-copy.png', { animations: 'allow' });

    // Editing the trip remounts the copy block and the app keeps working normally.
    await page.getByTestId('days-plus-harbin').click();
    await expect(page.getByTestId('trip-headline')).toHaveText('2 站 · 共 10 天');
    await expect(page.getByTestId('copy-fallback')).toHaveCount(0);
    await expect(copyButton).toBeEnabled();
    await reportDiagnostics(testInfo, diag);
  });

  test('[R05] 畸形 URL：未知目的地不打开、对决回落为不同合法双方、trip 清理并钳制天数', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    const malformed = '/?place=unknown&vs=x,x&trip=bad:99,harbin:-2,harbin:3';
    await gotoApp(page, malformed);
    await waitForAtlas(page);

    // Page loaded and the unknown place opened nothing.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(beacons(page)).toHaveCount(14);
    await expect(page.getByTestId('destination-dialog')).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // Duel falls back to two distinct valid destinations.
    const leftSelect = page.getByLabel('更换左侧冬境');
    const rightSelect = page.getByLabel('更换右侧冬境');
    await expect(leftSelect).toHaveValue('harbin');
    await expect(rightSelect).toHaveValue('sanya');
    await expect(page.getByTestId('duel-stage')).toHaveAttribute('data-left', 'harbin');
    await expect(page.getByTestId('duel-stage')).toHaveAttribute('data-right', 'sanya');
    await expect(page.getByTestId('duel-temperature-left')).toHaveText('−24° ~ −12°');
    await expect(page.getByTestId('duel-temperature-right')).toHaveText('+20° ~ +27°');

    // Trip: bad id removed, negative days clamped to 1, duplicate dropped.
    await expect(page.getByTestId('trip-stop-bad')).toHaveCount(0);
    await expect(page.locator('#trip [data-testid^="trip-stop-"]')).toHaveCount(1);
    await expect(page.getByTestId('trip-stop-harbin')).toBeAttached();
    const output = page.getByTestId('trip-stop-harbin').locator('output');
    await expect(output).toHaveAttribute('aria-label', '哈尔滨停留 1 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('1 站 · 共 1 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥800–¥1,300');
    await expect(page.getByTestId('trip-temp-range')).toHaveText('−24°~−12°');
    await expect(page.locator('[data-testid="nav-trip"] span[aria-label]')).toHaveAttribute('aria-label', '1 站');
    const stored = await page.evaluate(() => window.localStorage.getItem('isotherm:trip:v1'));
    expect(JSON.parse(stored ?? 'null')).toEqual([{ id: 'harbin', days: 1 }]);
    testInfo.annotations.push({ type: 'malformed-url', description: 'loaded; raw address after load = ' + page.url() });

    // The first user mutation rewrites trip to the sanitized value; duel rewrites vs to the resolved legal pair.
    await page.getByTestId('days-plus-harbin').click();
    await expect(output).toHaveAttribute('aria-label', '哈尔滨停留 2 天');
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:2');
    await leftSelect.selectOption('mohe');
    await expect(leftSelect).toHaveValue('mohe');
    await expect(rightSelect).toHaveValue('sanya');
    await expect.poll(() => new URL(page.url()).searchParams.get('vs')).toBe('mohe,sanya');
    await expect(page.getByTestId('trip-headline')).toHaveText('1 站 · 共 2 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥1,600–¥2,600');
    await capture(page, testInfo, 'resilience-malformed-url-sanitized.png', { animations: 'allow' });
    await expectCleanWithReport(testInfo, diag);
  });
});