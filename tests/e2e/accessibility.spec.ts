/**
 * ISOTHERM accessibility & motion E2E.
 * Axe scans (opening, destination slice, full boarding pass, sources dialog),
 * keyboard-only journey, native dialog focus containment/restoration, Sources
 * dialog contract and prefers-reduced-motion behaviour.
 */
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { scanAxe } from '../a11y/axe';
import {
  activeTestId,
  capture,
  captureFailure,
  describeActiveElement,
  expectCleanWithReport,
  expectFocusInside,
  gotoApp,
  settle,
  trackDiagnostics,
  waitForAtlas,
} from './helpers';

async function reportDiagnostics(testInfo: TestInfo, diag: ReturnType<typeof trackDiagnostics>): Promise<void> {
  await expectCleanWithReport(testInfo, diag);
}

async function rafCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __qaRafCount?: number }).__qaRafCount ?? 0);
}

async function ambientStats(page: Page): Promise<{ width: number; height: number; nonZeroPixels: number }> {
  return page.getByTestId('destination-ambient').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { width: canvas.width, height: canvas.height, nonZeroPixels: -1 };
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonZeroPixels = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 0) nonZeroPixels += 1;
    }
    return { width: canvas.width, height: canvas.height, nonZeroPixels };
  });
}

/** Keyboard-only: press Tab until the focused element exposes the given data-testid. */
async function tabUntil(page: Page, targetTestId: string, maxTabs = 180): Promise<number> {
  let last = '';
  for (let i = 1; i <= maxTabs; i += 1) {
    await page.keyboard.press('Tab');
    const id = await activeTestId(page);
    last = id ?? '';
    if (id === targetTestId) return i;
  }
  throw new Error('Could not reach ' + targetTestId + ' within ' + maxTabs + ' Tab presses; last focus was ' + last);
}

test.afterEach(async ({ page }, testInfo) => {
  await captureFailure(page, testInfo);
});

test.describe('axe-core 自动扫描', () => {
  test('[A11-axe-opening] 开场 /：无 serious/critical', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await settle(page, 700);
    const summary = await scanAxe(page, testInfo, 'opening');
    testInfo.annotations.push({ type: 'moderate-minor-opening', description: summary.violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical').map((v) => v.id + ':' + v.impact).join(',') || 'none' });
    await reportDiagnostics(testInfo, diag);
  });

  test('[A11-axe-slice] 打开切片 /?place=harbin：无 serious/critical', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?place=harbin');
    await expect(page.getByTestId('destination-dialog')).toBeVisible();
    await expect(page.getByTestId('destination-title')).toHaveText('哈尔滨');
    await settle(page, 900);
    const summary = await scanAxe(page, testInfo, 'slice-harbin');
    testInfo.annotations.push({ type: 'moderate-minor-slice', description: summary.violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical').map((v) => v.id + ':' + v.impact).join(',') || 'none' });
    await reportDiagnostics(testInfo, diag);
  });

  test('[A11-axe-full] 满登机牌（4 站）：无 serious/critical', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4,sanya:5,dali:4,lijiang:3');
    await waitForAtlas(page);
    await expect(page.getByTestId('trip-headline')).toHaveText('4 站 · 共 16 天');
    await page.locator('#trip').scrollIntoViewIfNeeded();
    await settle(page, 500);
    const summary = await scanAxe(page, testInfo, 'boarding-pass-full');
    testInfo.annotations.push({ type: 'moderate-minor-full', description: summary.violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical').map((v) => v.id + ':' + v.impact).join(',') || 'none' });
    await reportDiagnostics(testInfo, diag);
  });

  test('[A11-axe-sources] Sources 弹层：无 serious/critical', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);
    const opener = page.getByTestId('open-sources');
    await opener.scrollIntoViewIfNeeded();
    await opener.click();
    const dialog = page.getByTestId('sources-dialog');
    await expect(dialog).toBeVisible();
    await settle(page, 500);
    const summary = await scanAxe(page, testInfo, 'sources-dialog');
    testInfo.annotations.push({ type: 'moderate-minor-sources', description: summary.violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical').map((v) => v.id + ':' + v.impact).join(',') || 'none' });
    await reportDiagnostics(testInfo, diag);
  });
});

test.describe('键盘、焦点与弹层', () => {
  test('[A11-keyboard] 仅 Tab/Enter/Escape/方向键：选追雪 → 随机选城 → 切幕 → 关闭；再键盘开坐标切片', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    // Tab to the "追雪" mood button and press Enter.
    const tabsToSnow = await tabUntil(page, 'mood-snow');
    await expect(page.getByTestId('mood-snow')).toBeFocused();
    await page.keyboard.press('Enter');
    const snow = page.getByTestId('mood-snow');
    await expect(snow).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('atlas-readout')).toHaveText('追雪：5 个冬境');
    await expect(page.locator('#gallery [data-gallery-panel]')).toHaveCount(5);

    // Tab on to the random dial and activate it with Enter.
    const tabsToRandom = await tabUntil(page, 'random-winter');
    const random = page.getByTestId('random-winter');
    await expect(random).toBeFocused();
    const startedAt = Date.now();
    await page.keyboard.press('Enter');
    await expect(random).toBeDisabled();
    await expect(random).toHaveAttribute('aria-busy', 'true');
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible({ timeout: 3500 });
    const elapsed = Date.now() - startedAt;
    expect(elapsed).toBeLessThan(2500);
    const openedId = await dialog.getAttribute('data-destination-id');
    expect(['mohe', 'harbin', 'changbaishan', 'hemu', 'beijing']).toContain(openedId);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expectFocusInside(page, '[data-testid="destination-dialog"]');
    const focusedInDialog = await describeActiveElement(page);
    expect(focusedInDialog.testId).toBe('destination-close');

    // Switch moments with arrow keys while focus lives on the close button.
    const caption = page.getByTestId('destination-caption');
    const morning = dialog.getByRole('button', { name: '清晨', exact: true });
    const afternoon = dialog.getByRole('button', { name: '午后', exact: true });
    const night = dialog.getByRole('button', { name: '入夜', exact: true });
    await expect(morning).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toHaveAttribute('data-moment', 'afternoon');
    await page.keyboard.press('ArrowRight');
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toHaveAttribute('data-moment', 'night');
    await page.keyboard.press('ArrowLeft');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toHaveAttribute('data-moment', 'afternoon');

    // ESC closes and focus returns to the trigger that started the random pick.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => activeTestId(page), { timeout: 3000 }).toBe('random-winter');

    // Continue with Tab only until a matched coordinate is focused; Enter opens it.
    const tabsToBeacon = await tabUntil(page, 'atlas-beacon-mohe');
    const beacon = page.getByTestId('atlas-beacon-mohe');
    await expect(beacon).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'mohe');
    await expect(page.getByTestId('destination-title')).toHaveText('漠河');
    await expectFocusInside(page, '[data-testid="destination-dialog"]');
    await expect(morning).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toContainText('神州北极');
    await page.keyboard.press('ArrowLeft');
    await expect(morning).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toContainText('雪屋炊烟');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => activeTestId(page), { timeout: 3000 }).toBe('atlas-beacon-mohe');

    testInfo.annotations.push({
      type: 'keyboard-journey',
      description: 'tabs to mood-snow=' + tabsToSnow + ', to random-winter=' + tabsToRandom + ', random opened ' + openedId + ' in ' + elapsed + 'ms, tabs to beacon-mohe=' + tabsToBeacon,
    });
    await reportDiagnostics(testInfo, diag);
  });

  test('[A11-focus-trap] 切片 dialog：焦点在内部并循环 Tab 不逃逸；关闭后归还触发按钮', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const trigger = page.getByTestId('atlas-beacon-harbin');
    await trigger.click();
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expectFocusInside(page, '[data-testid="destination-dialog"]');
    await expect(page.getByTestId('destination-close')).toBeFocused();

    const visited: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="destination-dialog"]');
        return Boolean(root && document.activeElement && root.contains(document.activeElement));
      });
      expect(inside, 'focus escaped the modal dialog on Tab #' + (i + 1)).toBe(true);
      visited.push((await activeTestId(page)) ?? 'untagged');
    }
    // All three moment buttons and trip toggle are reachable by Tab alone.
    for (const expectedId of ['destination-moment-morning', 'destination-moment-afternoon', 'destination-moment-night', 'destination-toggle-trip']) {
      expect(visited, 'focus order should reach ' + expectedId + '; observed ' + visited.join(',')).toContain(expectedId);
    }
    await expect(dialog).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => activeTestId(page), { timeout: 3000 }).toBe('atlas-beacon-harbin');
    await expect(trigger).toBeFocused();
    testInfo.annotations.push({ type: 'focus-cycle', description: visited.join(' → ') });
    await reportDiagnostics(testInfo, diag);
  });

  test('[A12-sources] Sources 弹层：可打开、含署名/许可/数据口径/关闭，按钮与 Esc 均可关闭并归还焦点', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const opener = page.getByTestId('open-sources');
    await opener.scrollIntoViewIfNeeded();
    await expect(opener).toContainText('影像与数据来源');
    await opener.click();
    let dialog = page.getByTestId('sources-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('影像与数据来源');
    await expectFocusInside(page, '[data-testid="sources-dialog"]');
    await expect(dialog.getByRole('heading', { level: 2, name: '影像与数据来源' })).toBeVisible();

    // Method / data-caliber notes.
    for (const heading of ['数字怎样得来', '温区参考依据', '影像来源', '字体与制作']) {
      await expect(dialog.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
    await expect(dialog).toContainText('温区为 1–2 月气候参考范围，不是实时天气预报。');
    await expect(dialog).toContainText('不是报价');
    await expect(dialog).toContainText('编辑倾向分值（1–5），不是统计数据');
    await expect(dialog).toContainText('非标准地图');
    await expect(dialog).toContainText('不提供预订、支付或实时价格服务');
    await expect(dialog).toContainText('Noto Serif SC');
    await expect(dialog).toContainText('SIL Open Font License 1.1');
    const climateItems = dialog.locator('section[aria-labelledby="sources-climate"] li');
    await expect(climateItems).toHaveCount(14);
    await expect(dialog).toContainText('CMA 1991–2020（哈尔滨）');

    // Attribution: 14 destination groups, expandable credits with real authors, licences and source links.
    const groups = dialog.locator('details');
    await expect(groups).toHaveCount(14);
    await expect(dialog).toContainText('42 张');
    const firstGroup = groups.first();
    await firstGroup.locator('summary').click();
    await expect(firstGroup).toHaveAttribute('open', '');
    const creditRows = firstGroup.locator('li');
    await expect(creditRows).toHaveCount(3);
    const creditText = await dialog.locator('details').allInnerTexts();
    const joined = creditText.join('\n');
    expect(joined, 'credit archive should list named authors and a licence').toMatch(/CC BY|CC BY-SA|CC0|公有领域|Unsplash|Public domain/i);
    const creditLinks = firstGroup.locator('a[href^="http"]');
    expect(await creditLinks.count()).toBeGreaterThanOrEqual(3);
    for (const href of await creditLinks.evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute('href') ?? ''))) {
      expect(href).toMatch(/^https?:\/\//);
    }
    await expect(firstGroup).toContainText('清晨');
    await expect(firstGroup.locator('a[href^="http"]').first()).not.toHaveText('');
    await capture(page, testInfo, 'sources-dialog-desktop-1440.png', { animations: 'allow' });

    // Close button.
    const closeButton = dialog.getByRole('button', { name: '关闭来源说明' });
    await expect(closeButton).toBeVisible();
    await closeButton.click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('is-locked'))).toBe(false);

    // Reopen and dismiss with Escape.
    await opener.click();
    dialog = page.getByTestId('sources-dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('is-locked'))).toBe(false);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A12-sources-focus] Sources 弹层关闭后焦点应回到触发按钮（关闭按钮与 Esc 两条路径）', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);
    const opener = page.getByTestId('open-sources');
    await opener.scrollIntoViewIfNeeded();

    // Path 1: close button.
    await opener.click();
    let dialog = page.getByTestId('sources-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '关闭来源说明' }).click();
    await expect(dialog).toHaveCount(0);
    await settle(page, 300);
    const afterCloseButton = await describeActiveElement(page);

    // Path 2: Escape.
    await opener.click();
    dialog = page.getByTestId('sources-dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await settle(page, 300);
    const afterEscape = await describeActiveElement(page);

    testInfo.annotations.push({ type: 'sources-focus-after-close', description: JSON.stringify({ afterCloseButton, afterEscape }) });
    await reportDiagnostics(testInfo, diag);
    expect.soft(afterCloseButton.testId, 'focus after close button: ' + JSON.stringify(afterCloseButton)).toBe('open-sources');
    expect.soft(afterEscape.testId, 'focus after Escape: ' + JSON.stringify(afterEscape)).toBe('open-sources');
  });
});

test.describe('减弱动态', () => {
  test('[A11-reduced-motion] prefers-reduced-motion: reduce：无持续 rAF 粒子/罗盘转动，切片切换即时且可用', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      const holder = window as unknown as { __qaRafCount?: number };
      holder.__qaRafCount = 0;
      const original = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
        holder.__qaRafCount = (holder.__qaRafCount ?? 0) + 1;
        return original(callback);
      };
    });
    const diag = trackDiagnostics(page);

    // Control: normal motion really runs the animation loops and paints particles.
    await gotoApp(page, '/?place=harbin');
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await settle(page, 1100);
    const normalStart = await rafCount(page);
    await settle(page, 700);
    const normalEnd = await rafCount(page);
    const normalDelta = normalEnd - normalStart;
    const normalAmbient = await ambientStats(page);
    expect(normalDelta, 'normal motion should keep scheduling rAF').toBeGreaterThan(5);
    expect(normalAmbient.nonZeroPixels, 'normal ambient canvas should contain painted particles').toBeGreaterThan(0);

    // Reduced motion: fresh document with the OS-level preference emulated.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoApp(page, '/?place=harbin');
    await expect(dialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await settle(page, 800);
    const reducedStart = await rafCount(page);
    await settle(page, 1000);
    const reducedEnd = await rafCount(page);
    const reducedDelta = reducedEnd - reducedStart;
    const reducedAmbient = await ambientStats(page);
    expect(reducedDelta, 'reduced motion must not keep a running rAF loop while the slice is open').toBeLessThanOrEqual(1);
    expect(reducedAmbient.width).toBeGreaterThan(0);
    expect(reducedAmbient.nonZeroPixels, 'reduced-motion ambient canvas must stay cleared (no particles)').toBe(0);
    await capture(page, testInfo, 'reduced-motion-slice-harbin.png', { animations: 'allow' });

    // Moment switching still works and still schedules no loop.
    const afternoon = dialog.getByRole('button', { name: '午后', exact: true });
    await page.keyboard.press('ArrowRight');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('destination-caption')).toContainText('冰雪城堡');
    await settle(page, 350);
    const afterSwitch = await rafCount(page);
    expect(afterSwitch - reducedEnd, 'switching moment under reduced motion should not start an animation loop').toBeLessThanOrEqual(1);
    expect((await ambientStats(page)).nonZeroPixels, 'ambient stays static after a moment change').toBe(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // Atlas with reduced motion: static opening frame, no continuous rAF.
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await settle(page, 800);
    const atlasStart = await rafCount(page);
    await settle(page, 1000);
    const atlasEnd = await rafCount(page);
    const atlasDelta = atlasEnd - atlasStart;
    expect(atlasDelta, 'reduced-motion atlas must render statically without a rAF loop').toBeLessThanOrEqual(1);
    const dialAnimation = await page.evaluate(() => {
      const random = document.querySelector('[data-testid="random-winter"]');
      const node = random?.querySelector('svg') ?? random;
      if (!node) return null;
      const style = getComputedStyle(node);
      return { animationName: style.animationName, animationDuration: style.animationDuration, animationIterationCount: style.animationIterationCount };
    });
    await capture(page, testInfo, 'reduced-motion-opening.png', { animations: 'allow' });

    // Random choice under reduced motion opens immediately without the 1.1s dial spin.
    const random = page.getByTestId('random-winter');
    const startedAt = Date.now();
    await random.click();
    await expect(dialog).toBeVisible({ timeout: 1800 });
    const elapsed = Date.now() - startedAt;
    expect(elapsed, 'reduced-motion random selection should skip the spin (actual ' + elapsed + 'ms)').toBeLessThan(800);
    await expect(random).toBeEnabled();
    await expect(random).toHaveAttribute('aria-busy', 'false');
    expect((await ambientStats(page)).nonZeroPixels, 'random-opened slice also stays particle-free under reduced motion').toBe(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    testInfo.annotations.push({
      type: 'reduced-motion',
      description: JSON.stringify({
        normalRafPer700ms: normalDelta,
        normalAmbientPixels: normalAmbient.nonZeroPixels,
        reducedRafPer1000msWithDialog: reducedDelta,
        reducedRafAfterSwitch: afterSwitch - reducedEnd,
        reducedAmbientPixels: reducedAmbient.nonZeroPixels,
        reducedRafPer1000msAtlas: atlasDelta,
        reducedRandomOpenMs: elapsed,
        dialAnimation,
      }),
    });
    await reportDiagnostics(testInfo, diag);
  });
});
