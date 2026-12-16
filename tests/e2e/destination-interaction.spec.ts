/**
 * Regression coverage for the full-bleed destination climate pod.
 * Pointer taps on its editorial visual pane must not dismiss the modal; only
 * explicit controls (close, Esc) and the separate moment-swipe gesture may
 * change or leave the view.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  BASE_URL,
  expectCleanWithReport,
  expectFocusInside,
  gotoApp,
  settle,
  trackDiagnostics,
  waitForFonts,
  waitForAtlas,
} from './helpers';

async function openMohe(page: Page): Promise<void> {
  await gotoApp(page, '/?place=mohe');
  await expect(page.getByTestId('destination-dialog')).toBeVisible();
  await expect(page.getByTestId('destination-title')).toHaveText('漠河');
  await settle(page, 900);
}

test.describe('冬境切片 · 主视觉点击不误关', () => {
  test('[A04-pane-desktop] 点击左侧主视觉的照片、标题、信息与标签均保持切片与路由不变', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await openMohe(page);
    const dialog = page.getByTestId('destination-dialog');
    const hero = page.getByTestId('destination-hero');
    const box = await hero.boundingBox();
    expect(box, 'hero visual pane must have a measurable box').not.toBeNull();
    const hitPoints: Array<{ label: string; x: number; y: number }> = [];
    if (!box) return;
    const fractions: Array<[string, number, number]> = [
      ['上方天空照片', 0.56, 0.1],
      ['中部林海照片', 0.38, 0.36],
      ['标题左上方留白', 0.84, 0.16],
    ];
    for (const [label, fx, fy] of fractions) {
      const x = Math.round(box.x + box.width * fx);
      const y = Math.round(box.y + box.height * fy);
      const target = await page.evaluate(({ px, py }) => {
        const element = document.elementFromPoint(px, py);
        return { tag: element?.tagName.toLowerCase() ?? 'none', inHero: Boolean(element?.closest('[data-testid="destination-hero"]')) };
      }, { px: x, py: y });
      expect(target.inHero, label + ' should resolve inside the hero visual pane, got ' + JSON.stringify(target)).toBe(true);
      hitPoints.push({ label, x, y });
    }
    const clicked: Array<{ label: string; target: string }> = [];
    for (const point of hitPoints) {
      const target = await page.evaluate(({ px, py }) => {
        const element = document.elementFromPoint(px, py);
        return element ? element.tagName.toLowerCase() + (element.getAttribute('data-testid') ? '#' + element.getAttribute('data-testid') : '') : 'none';
      }, { px: point.x, py: point.y });
      await page.mouse.click(point.x, point.y);
      await expect(dialog, 'clicking ' + point.label + ' must not dismiss the slice').toBeVisible();
      await expect(page.getByTestId('destination-title')).toHaveText('漠河');
      await expect(page.getByTestId('destination-moment-morning')).toHaveAttribute('aria-pressed', 'true');
      expect(new URL(page.url()).searchParams.get('place')).toBe('mohe');
      clicked.push({ label: point.label + ' → ' + target, target });
    }
    const editorialTargets = [
      ['清晨旁白', page.getByTestId('destination-caption')],
      ['大标题', page.getByTestId('destination-title')],
      ['经纬度与温区', page.getByTestId('destination-hero-temp')],
      ['值得做标签', dialog.locator('ul[aria-label="值得做"] li').first()],
      ['带上标签', dialog.locator('ul[aria-label="带上"] li').first()],
    ] as const;
    for (const [label, locator] of editorialTargets) {
      await locator.click();
      await expect(dialog, 'clicking the editorial element ' + label + ' must not dismiss the slice').toBeVisible();
      await expect(page.getByTestId('destination-title')).toHaveText('漠河');
      expect(new URL(page.url()).searchParams.get('place')).toBe('mohe');
    }
    await expectFocusInside(page, '[data-testid="destination-dialog"]');
    testInfo.annotations.push({ type: 'slice-editorial-clicks', description: JSON.stringify({ hitPoints: clicked, elements: editorialTargets.map(([label]) => label) }) });
    await expectCleanWithReport(testInfo, diag);
  });

  test('[A04-controls] 三时刻按钮、主视觉横向滑动、下一处、加入行程与关闭按钮仍按原契约工作', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await openMohe(page);
    const dialog = page.getByTestId('destination-dialog');
    const hero = page.getByTestId('destination-hero');
    const morning = page.getByTestId('destination-moment-morning');
    const afternoon = page.getByTestId('destination-moment-afternoon');
    const night = page.getByTestId('destination-moment-night');
    await expect(morning).toHaveAttribute('aria-pressed', 'true');
    await afternoon.click();
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('destination-caption')).toContainText('午后');
    await night.click();
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('destination-caption')).toContainText('入夜');
    // A deliberate horizontal drag on the hero is the one pointer gesture that changes the moment.
    await morning.click();
    const box = await hero.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    const y = Math.round(box.y + box.height * 0.32);
    await page.mouse.move(box.x + box.width * 0.72, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.28, y, { steps: 8 });
    await page.mouse.up();
    await expect(afternoon, 'leftward swipe advances to afternoon without dismissing').toHaveAttribute('aria-pressed', 'true');
    await expect(dialog).toBeVisible();
    expect(new URL(page.url()).searchParams.get('place')).toBe('mohe');
    await page.getByTestId('destination-next').click();
    await expect(page.getByTestId('destination-title')).toHaveText('哈尔滨');
    await expect(dialog).toHaveAttribute('data-destination-id', 'harbin');
    expect(new URL(page.url()).searchParams.get('place')).toBe('harbin');
    const toggle = page.getByTestId('destination-toggle-trip');
    await toggle.click();
    await expect(toggle).toContainText('已盖印');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('nav-trip')).toContainText('1');
    await page.getByTestId('destination-close').click();
    await expect(dialog).toHaveCount(0);
    const afterClose = new URL(page.url());
    expect(afterClose.searchParams.has('place')).toBe(false);
    expect(afterClose.searchParams.get('trip')).toContain('harbin');
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('is-locked'))).toBe(false);
    await expectCleanWithReport(testInfo, diag);
  });

  test('[A04-pane-touch] 手机触控轻点主视觉照片与标题不关闭，三幕按钮仍可点按', async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: BASE_URL, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const diag = trackDiagnostics(page);
    try {
      await openMohe(page);
      await waitForFonts(page);
      const dialog = page.getByTestId('destination-dialog');
      const hero = page.getByTestId('destination-hero');
      const box = await hero.boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      for (const [label, fx, fy] of [['手机照片上部', 0.5, 0.14], ['手机照片中部', 0.36, 0.36]] as const) {
        const x = Math.round(box.x + box.width * fx);
        const y = Math.round(box.y + box.height * fy);
        const target = await page.evaluate(({ px, py }) => {
          const element = document.elementFromPoint(px, py);
          return { tag: element?.tagName.toLowerCase() ?? 'none', inHero: Boolean(element?.closest('[data-testid="destination-hero"]')) };
        }, { px: x, py: y });
        expect(target.inHero, label + ' should resolve inside the mobile hero, got ' + JSON.stringify(target)).toBe(true);
        await page.touchscreen.tap(x, y);
        await expect(dialog, 'tapping ' + label + ' must not dismiss the slice').toBeVisible();
        await expect(page.getByTestId('destination-title')).toHaveText('漠河');
      }
      await page.getByTestId('destination-title').tap();
      await page.getByTestId('destination-caption').tap();
      await expect(dialog).toBeVisible();
      await expect(page.getByTestId('destination-moment-afternoon')).toHaveAttribute('aria-pressed', 'false');
      await page.getByTestId('destination-moment-afternoon').tap();
      await expect(page.getByTestId('destination-moment-afternoon')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('destination-caption')).toContainText('午后');
      expect(new URL(page.url()).searchParams.get('place')).toBe('mohe');
      await expectCleanWithReport(testInfo, diag);
    } finally {
      await context.close();
    }
  });

  test('[A04-map-history] 从坐标针打开后主视觉点击不回退且不改变历史，Esc 后归还焦点', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await waitForFonts(page);
    await page.getByTestId('atlas-beacon-mohe').click();
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'mohe');
    const historyAtOpen = await page.evaluate(() => window.history.length);
    await page.getByTestId('destination-title').click();
    await page.getByTestId('destination-hero').click({ position: { x: 180, y: 110 } });
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('destination-title')).toHaveText('漠河');
    await expect(page.getByTestId('destination-moment-morning')).toHaveAttribute('aria-pressed', 'true');
    expect(new URL(page.url()).searchParams.get('place')).toBe('mohe');
    expect(await page.evaluate(() => window.history.length), 'editorial clicks must not pop or push history').toBe(historyAtOpen);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('place')).toBe(false);
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('atlas-beacon-mohe');
    await expectCleanWithReport(testInfo, diag);
  });
});
