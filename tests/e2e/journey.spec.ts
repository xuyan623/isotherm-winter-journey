/**
 * ISOTHERM E2E — desktop main journey.
 * Covers opening health, compass filtering, random selection, destination slices
 * (click / deep link / keyboard) and the paper gallery roll.
 */
import { expect, test, type TestInfo } from '@playwright/test';
import {
  ALL_DESTINATION_IDS,
  SNOW_IDS,
  WARM_IDS,
  activeTestId,
  beacons,
  captureFailure,
  describeActiveElement,
  expectCleanWithReport,
  expectFocusInside,
  galleryTrackMetrics,
  gotoApp,
  settle,
  trackDiagnostics,
  waitForAtlas,
} from './helpers';

const NAME_BY_ID: Record<string, string> = {
  mohe: '漠河',
  harbin: '哈尔滨',
  changbaishan: '长白山',
  hemu: '阿勒泰·禾木',
  beijing: '北京',
  lhasa: '拉萨',
  lijiang: '丽江',
  dali: '大理',
  tengchong: '腾冲',
  quanzhou: '泉州',
  chaoshan: '潮汕',
  xiamen: '厦门',
  sanya: '三亚',
  xishuangbanna: '西双版纳',
};

/** Beacons use the compact place name (e.g. 禾木) rather than the full editorial name. */
const BEACON_NAME_BY_ID: Record<string, string> = Object.fromEntries(
  Object.entries(NAME_BY_ID).map(([id, name]) => [id, name.split('·').pop() as string]),
);
// The atlas uses the editorial compact pin label for Xishuangbanna.
BEACON_NAME_BY_ID.xishuangbanna = '版纳';

const NON_SNOW_IDS = ALL_DESTINATION_IDS.filter((id) => !(SNOW_IDS as readonly string[]).includes(id));

function tripBadge(page: import('@playwright/test').Page) {
  return page.locator('[data-testid="nav-trip"] span[aria-label]');
}

function parseRgb(color: string): [number, number, number] {
  const match = color.match(/rgba?\(([^)]+)\)/);
  if (!match) throw new Error('Unsupported colour format: ' + color);
  const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return [parts[0], parts[1], parts[2]];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

async function reportDiagnostics(testInfo: TestInfo, diag: ReturnType<typeof trackDiagnostics>): Promise<void> {
  await expectCleanWithReport(testInfo, diag);
}

test.afterEach(async ({ page }, testInfo) => {
  await captureFailure(page, testInfo);
});

test.describe('开场、罗盘筛冬与随机选城', () => {
  test('[A01] 开场：h1、14 个可用坐标、WebGL canvas 或静态 fallback，无报错', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveAccessibleName('等温线');
    await expect(heading).toContainText('等温线');

    await expect(beacons(page)).toHaveCount(14);
    for (const id of ALL_DESTINATION_IDS) {
      const beacon = page.getByTestId('atlas-beacon-' + id);
      await expect(beacon, 'beacon for ' + id).toBeVisible();
      await expect(beacon).toBeEnabled();
      await expect(beacon).toHaveAttribute('aria-disabled', 'false');
      await expect(beacon).toHaveAttribute('data-mood-match', 'true');
      // Content-derived accessible name: compact place name, temperature range and the hidden action suffix.
      await expect(beacon).toHaveAccessibleName(new RegExp(BEACON_NAME_BY_ID[id] + '.*打开冬境切片'));
    }

    const atlas = page.getByTestId('atlas');
    const atlasState = await atlas.getAttribute('data-atlas-state');
    expect(['webgl', 'fallback']).toContain(atlasState);
    if (atlasState === 'webgl') {
      const canvas = page.getByTestId('atlas-canvas');
      await expect(canvas).toBeVisible();
      const metrics = await canvas.evaluate((element) => {
        const canvasElement = element as HTMLCanvasElement;
        return {
          width: canvasElement.width,
          height: canvasElement.height,
          renderer: canvasElement.dataset.renderer ?? null,
        };
      });
      expect(metrics.width).toBeGreaterThan(0);
      expect(metrics.height).toBeGreaterThan(0);
      expect(metrics.renderer).toBe('webgl2');
      testInfo.annotations.push({ type: 'renderer', description: 'WebGL2 canvas ' + metrics.width + 'x' + metrics.height });
    } else {
      await expect(page.getByTestId('atlas-fallback')).toBeVisible();
      testInfo.annotations.push({ type: 'renderer', description: 'static SVG fallback' });
    }

    await expect(page.getByTestId('atlas-readout')).toHaveText('全部：14 个冬境');
    await expect(page.getByTestId('mood-all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('random-winter')).toHaveAccessibleName('让冬天替我选');
    await expect(page.getByTestId('gallery-status')).toHaveText('全部 · 14 幅');
    await expect(page.locator('#gallery [data-gallery-panel]')).toHaveCount(14);
    await expect(page.getByTestId('trip-empty')).toBeVisible();

    await settle(page, 500);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A02] 追雪筛选：aria-pressed、live region、5 幅长卷、未命中坐标不可用、复位 14', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const snowButton = page.getByTestId('mood-snow');
    const allButton = page.getByTestId('mood-all');
    const readout = page.getByTestId('atlas-readout');
    const status = page.getByTestId('gallery-status');

    await expect(snowButton).toHaveAttribute('aria-pressed', 'false');
    await expect(snowButton).toContainText('追雪');
    await snowButton.click();

    await expect(snowButton).toHaveAttribute('aria-pressed', 'true');
    await expect(allButton).toHaveAttribute('aria-pressed', 'false');
    await expect(readout).toHaveText('追雪：5 个冬境');
    await expect(readout).toHaveAttribute('aria-live', 'polite');
    await expect(status).toHaveText('追雪 · 5 幅');
    await expect(page.getByTestId('atlas')).toHaveAttribute('data-mood', 'snow');

    const panels = page.locator('#gallery [data-gallery-panel]');
    await expect(panels).toHaveCount(5);
    for (const id of SNOW_IDS) {
      await expect(page.getByTestId('gallery-panel-' + id), 'matched gallery panel ' + id).toHaveCount(1);
      const beacon = page.getByTestId('atlas-beacon-' + id);
      await expect(beacon).toHaveAttribute('data-mood-match', 'true');
      await expect(beacon).toHaveAttribute('aria-disabled', 'false');
      await expect(beacon).toBeEnabled();
    }
    for (const id of NON_SNOW_IDS) {
      await expect(page.getByTestId('gallery-panel-' + id), 'unmatched gallery panel ' + id).toHaveCount(0);
      const beacon = page.getByTestId('atlas-beacon-' + id);
      await expect(beacon, 'unmatched beacon ' + id).toHaveAttribute('data-mood-match', 'false');
      await expect(beacon).toHaveAttribute('aria-disabled', 'true');
      await expect(beacon).toBeDisabled();
    }

    // A disabled coordinate must not open anything, even when activated programmatically.
    await page.getByTestId('atlas-beacon-sanya').evaluate((element) => (element as HTMLButtonElement).click());
    await settle(page, 200);
    await expect(page.getByTestId('destination-dialog')).toHaveCount(0);

    // Reset through the gallery's own "看全部" control.
    const clearButton = page.locator('#gallery').getByRole('button', { name: '看全部', exact: true });
    await expect(clearButton).toBeVisible();
    await clearButton.click();
    await expect(readout).toHaveText('全部：14 个冬境');
    await expect(status).toHaveText('全部 · 14 幅');
    await expect(snowButton).toHaveAttribute('aria-pressed', 'false');
    await expect(allButton).toHaveAttribute('aria-pressed', 'true');
    await expect(panels).toHaveCount(14);
    await expect(beacons(page)).toHaveCount(14);
    for (const id of ALL_DESTINATION_IDS) {
      await expect(page.getByTestId('atlas-beacon-' + id)).toBeEnabled();
    }
    await expect(clearButton).toHaveCount(0);

    // Reset through "全部" after another filter, then verify pressing the active mood toggles it off.
    await snowButton.click();
    await expect(panels).toHaveCount(5);
    await allButton.click();
    await expect(panels).toHaveCount(14);
    await expect(readout).toHaveText('全部：14 个冬境');
    await snowButton.click();
    await expect(panels).toHaveCount(5);
    await snowButton.click();
    await expect(snowButton).toHaveAttribute('aria-pressed', 'false');
    await expect(allButton).toHaveAttribute('aria-pressed', 'true');
    await expect(panels).toHaveCount(14);
    await expect(readout).toHaveText('全部：14 个冬境');

    await reportDiagnostics(testInfo, diag);
  });

  test('[A03] 让冬天替我选：忙碌禁用、约 2 秒内打开唯一 dialog、三幕与关闭按钮齐全', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const random = page.getByTestId('random-winter');
    await expect(random).toBeEnabled();
    await expect(random).toHaveAttribute('aria-busy', 'false');
    await expect(random).toBeInViewport();

    const startedAt = Date.now();
    await random.click();
    await expect(random).toBeDisabled();
    await expect(random).toHaveAttribute('aria-busy', 'true');

    // Hammer the dial while it is seeking: native disabled blocks every extra activation.
    const box = await random.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      for (let i = 0; i < 4; i += 1) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      }
    }
    await random.evaluate((element) => {
      const button = element as HTMLButtonElement;
      button.click();
      button.click();
      button.click();
    });

    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible({ timeout: 3000 });
    const elapsed = Date.now() - startedAt;

    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(dialog).toBeVisible();
    const dialogCount = await page.locator('dialog[open]').count();
    expect(dialogCount, 'exactly one open native dialog after rapid activation').toBe(1);

    const title = page.getByTestId('destination-title');
    await expect(title).toBeVisible();
    const openedId = await dialog.getAttribute('data-destination-id');
    expect(ALL_DESTINATION_IDS).toContain(openedId);
    await expect(title).toHaveText(NAME_BY_ID[openedId as string]);
    expect(new URL(page.url()).searchParams.get('place')).toBe(openedId);

    const roleDialog = page.getByRole('dialog');
    await expect(roleDialog.getByRole('heading', { level: 2 })).toHaveText(NAME_BY_ID[openedId as string]);
    await expect(roleDialog.getByRole('button', { name: '清晨', exact: true })).toBeVisible();
    await expect(roleDialog.getByRole('button', { name: '午后', exact: true })).toBeVisible();
    await expect(roleDialog.getByRole('button', { name: '入夜', exact: true })).toBeVisible();
    await expect(roleDialog.getByRole('button', { name: '关闭冬境切片' })).toBeVisible();

    // Once the choice lands the dial returns to a usable idle state.
    await expect(random).toBeEnabled();
    await expect(random).toHaveAttribute('aria-busy', 'false');

    testInfo.annotations.push({ type: 'random-timing', description: 'dialog visible after ' + elapsed + 'ms; picked ' + openedId });
    expect(elapsed, 'random selection should open the dialog within ~2s (actual ' + elapsed + 'ms)').toBeLessThan(2500);
    await reportDiagnostics(testInfo, diag);
  });
});

test.describe('冬境切片', () => {
  test('[A04-deeplink] 深链 /?place=harbin：三幕 active、caption、图片与 ESC 关闭', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?place=harbin');

    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'harbin');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.getByRole('dialog')).toHaveAccessibleName('哈尔滨');
    await expect(page.getByTestId('destination-title')).toHaveText('哈尔滨');
    await expectFocusInside(page, '[data-testid="destination-dialog"]');

    const caption = page.getByTestId('destination-caption');
    const backdrop = page.getByTestId('destination-backdrop');
    const morning = dialog.getByRole('button', { name: '清晨', exact: true });
    const afternoon = dialog.getByRole('button', { name: '午后', exact: true });
    const night = dialog.getByRole('button', { name: '入夜', exact: true });

    // Default frame: morning.
    await expect(morning).toHaveAttribute('aria-pressed', 'true');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'false');
    await expect(night).toHaveAttribute('aria-pressed', 'false');
    await expect(caption).toHaveAttribute('data-moment', 'morning');
    await expect(caption).toContainText('清晨');
    await expect(caption).toContainText('晨雪街角');
    await expect(backdrop).toHaveAttribute('data-moment', 'morning');

    const slide = (key: string) => page.getByTestId('destination-slide-' + key);
    await expect(slide('morning')).toHaveAttribute('data-active', 'true');
    await expect(slide('afternoon')).toHaveAttribute('data-active', 'false');
    await expect(slide('night')).toHaveAttribute('data-active', 'false');
    await expect(slide('morning')).not.toHaveAttribute('aria-hidden', 'true');
    await expect(slide('afternoon')).toHaveAttribute('aria-hidden', 'true');

    const morningImage = slide('morning').locator('img');
    await expect(morningImage).toBeVisible();
    const morningSrc = await morningImage.getAttribute('src');
    expect(morningSrc, 'morning image src').toBeTruthy();
    expect(morningSrc).toContain('morning');
    await expect(morningImage).toHaveAttribute('alt', /.+/);
    await expect.poll(async () => slide('morning').evaluate((element) => getComputedStyle(element).opacity), { timeout: 4000 }).toBe('1');

    // Afternoon.
    await afternoon.click();
    await expect(morning).toHaveAttribute('aria-pressed', 'false');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(night).toHaveAttribute('aria-pressed', 'false');
    await expect(caption).toHaveAttribute('data-moment', 'afternoon');
    await expect(caption).toContainText('午后');
    await expect(caption).toContainText('冰雪城堡');
    await expect(backdrop).toHaveAttribute('data-moment', 'afternoon');
    await expect(slide('afternoon')).toHaveAttribute('data-active', 'true');
    await expect(slide('morning')).toHaveAttribute('data-active', 'false');
    await expect(slide('afternoon')).not.toHaveAttribute('aria-hidden', 'true');
    const afternoonImage = slide('afternoon').locator('img');
    const afternoonSrc = await afternoonImage.getAttribute('src');
    expect(afternoonSrc, 'afternoon image src').toBeTruthy();
    expect(afternoonSrc).toContain('afternoon');
    expect(afternoonSrc).not.toBe(morningSrc);
    await expect(afternoonImage).toHaveAttribute('alt', /.+/);
    await expect.poll(async () => slide('afternoon').evaluate((element) => getComputedStyle(element).opacity), { timeout: 4000 }).toBe('1');
    await expect.poll(async () => slide('morning').evaluate((element) => getComputedStyle(element).opacity), { timeout: 4000 }).toBe('0');

    // Night.
    await night.click();
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'false');
    await expect(morning).toHaveAttribute('aria-pressed', 'false');
    await expect(caption).toHaveAttribute('data-moment', 'night');
    await expect(caption).toContainText('入夜');
    await expect(caption).toContainText('蓝调冰灯');
    await expect(backdrop).toHaveAttribute('data-moment', 'night');
    await expect(slide('night')).toHaveAttribute('data-active', 'true');
    await expect(slide('night')).not.toHaveAttribute('aria-hidden', 'true');
    const nightSrc = await slide('night').locator('img').getAttribute('src');
    expect(nightSrc).toContain('night');
    expect(new Set([morningSrc, afternoonSrc, nightSrc]).size, 'three distinct photographs').toBe(3);
    await expect.poll(async () => slide('night').evaluate((element) => getComputedStyle(element).opacity), { timeout: 4000 }).toBe('1');

    // ESC dismisses the native dialog and clears the place parameter.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const afterClose = new URL(page.url());
    expect(afterClose.searchParams.has('place')).toBe(false);
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('is-locked'))).toBe(false);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A04-click] 点坐标打开切片：方向键切幕、加入行程/已盖印与计数、ESC 关闭后焦点归还触发按钮', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const trigger = page.getByTestId('atlas-beacon-harbin');
    await trigger.click();
    await expect.poll(() => activeTestId(page)).toBe('atlas-beacon-harbin');

    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'harbin');
    await expect(page.getByTestId('destination-title')).toHaveText('哈尔滨');
    await expectFocusInside(page, '[data-testid="destination-dialog"]');
    const focusedOnOpen = await describeActiveElement(page);
    expect(focusedOnOpen.testId).toBe('destination-close');
    expect(new URL(page.url()).searchParams.get('place')).toBe('harbin');

    const caption = page.getByTestId('destination-caption');
    const morning = dialog.getByRole('button', { name: '清晨', exact: true });
    const afternoon = dialog.getByRole('button', { name: '午后', exact: true });
    const night = dialog.getByRole('button', { name: '入夜', exact: true });
    const slide = (key: string) => page.getByTestId('destination-slide-' + key);

    await expect(morning).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(morning).toHaveAttribute('aria-pressed', 'false');
    await expect(caption).toContainText('冰雪城堡');
    await expect(slide('afternoon')).toHaveAttribute('data-active', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toContainText('蓝调冰灯');
    await expect(slide('night')).toHaveAttribute('data-active', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(night).toHaveAttribute('aria-pressed', 'false');
    await expect(caption).toContainText('冰雪城堡');
    await expect(slide('afternoon')).toHaveAttribute('data-active', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(morning).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toContainText('晨雪街角');
    // Wrap-around: ArrowLeft from morning lands on night.
    await page.keyboard.press('ArrowLeft');
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    await expect(caption).toContainText('蓝调冰灯');

    const badge = tripBadge(page);
    await expect(badge).toHaveAttribute('aria-label', '0 站');
    await expect(badge).toHaveText('0');

    const toggle = dialog.getByTestId('destination-toggle-trip');
    await expect(toggle).toHaveText('加入行程');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();

    await expect(toggle).toContainText('已盖印');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(badge).toHaveAttribute('aria-label', '1 站');
    await expect(badge).toHaveText('1');
    await expect.poll(() => new URL(page.url()).searchParams.get('trip')).toBe('harbin:4');
    const stored = await page.evaluate(() => window.localStorage.getItem('isotherm:trip:v1'));
    expect(stored).toBeTruthy();
    expect(JSON.parse(stored as string)).toEqual([{ id: 'harbin', days: 4 }]);
    await expect(page.getByTestId('toast')).toContainText('哈尔滨');

    // Dismiss with ESC: focus must return to the exact triggering coordinate button.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => activeTestId(page), { timeout: 3000 }).toBe('atlas-beacon-harbin');
    const focusedAfter = await describeActiveElement(page);
    expect(focusedAfter.dataDestination).toBe('harbin');
    const afterClose = new URL(page.url());
    expect(afterClose.searchParams.has('place')).toBe(false);
    expect(afterClose.searchParams.get('trip')).toBe('harbin:4');
    await expect(badge).toHaveAttribute('aria-label', '1 站');
    await expect(page.getByTestId('trip-stop-harbin')).toBeAttached();
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('is-locked'))).toBe(false);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A04-unknown] 不存在的目的地不打开 dialog', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?place=atlantis');
    await waitForAtlas(page);
    await expect(page.getByTestId('destination-dialog')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.getByTestId('destination-title')).toHaveCount(0);
    // The app remains usable: a real beacon still opens its own slice.
    await page.getByTestId('atlas-beacon-dali').click();
    await expect(page.getByTestId('destination-dialog')).toBeVisible();
    await expect(page.getByTestId('destination-title')).toHaveText('大理');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('destination-dialog')).toHaveCount(0);
    await reportDiagnostics(testInfo, diag);
  });

  test('[A05] 满态登机牌：深链合并参数 ?place=xiamen 点击加入，dialog 内出现满态提示且仍为 4 站', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?place=xiamen&trip=harbin:4,sanya:5,dali:4,lijiang:3');

    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'xiamen');
    await expect(page.getByTestId('destination-title')).toHaveText('厦门');

    const badge = tripBadge(page);
    await expect(badge).toHaveAttribute('aria-label', '4 站');
    const toggle = dialog.getByTestId('destination-toggle-trip');
    await expect(toggle).toHaveText('加入行程');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    const hint = dialog.getByTestId('destination-trip-hint');
    await expect(hint).toHaveText('');

    await toggle.click();

    await expect(hint).toBeVisible();
    await expect(hint).toContainText('最多 4 站');
    await expect(hint).toContainText('登机牌最多 4 站，先取下一枚印章再添');
    await expect(hint).toHaveAttribute('role', 'status');
    await expect(toggle).toHaveText('加入行程');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(badge).toHaveAttribute('aria-label', '4 站');

    const tripParam = new URL(page.url()).searchParams.get('trip');
    expect(tripParam).toBe('harbin:4,sanya:5,dali:4,lijiang:3');
    const stored = JSON.parse((await page.evaluate(() => window.localStorage.getItem('isotherm:trip:v1'))) ?? '[]');
    expect(stored).toEqual([
      { id: 'harbin', days: 4 },
      { id: 'sanya', days: 5 },
      { id: 'dali', days: 4 },
      { id: 'lijiang', days: 3 },
    ]);
    await expect(page.getByTestId('toast')).toContainText('最多 4 站');
    await expect(page.getByTestId('trip-stop-xiamen')).toHaveCount(0);

    // Removing one stop from the open slice still works, then the freed slot accepts Xiamen.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByTestId('remove-lijiang').click();
    await expect(badge).toHaveAttribute('aria-label', '3 站');
    await page.getByTestId('atlas-beacon-xiamen').click();
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('destination-toggle-trip').click();
    await expect(dialog.getByTestId('destination-toggle-trip')).toContainText('已盖印');
    await expect(badge).toHaveAttribute('aria-label', '4 站');
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:4,sanya:5,dali:4,xiamen:3');
    await reportDiagnostics(testInfo, diag);
  });
});

test.describe('冬境长卷', () => {
  test('[A06] 纸雪白长卷：浅底可读、面板随 mood 变化、左右按钮改变 scrollLeft、点面板开对应切片', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const gallery = page.locator('#gallery');
    await gallery.scrollIntoViewIfNeeded();
    await expect(gallery.getByRole('heading', { level: 2, name: '冬境长卷' })).toBeVisible();

    // Paper surface must be light and the ink text must carry real contrast.
    const palette = await gallery.evaluate((element) => {
      const sectionStyle = getComputedStyle(element);
      const title = element.querySelector('#gallery-title');
      const titleStyle = title ? getComputedStyle(title) : null;
      return {
        background: sectionStyle.backgroundColor,
        color: sectionStyle.color,
        titleColor: titleStyle?.color ?? null,
        className: element.className,
      };
    });
    expect(palette.titleColor).toBeTruthy();
    const backgroundRgb = parseRgb(palette.background);
    const titleRgb = parseRgb(palette.titleColor as string);
    const backgroundLuminance = relativeLuminance(backgroundRgb);
    const contrast = contrastRatio(backgroundRgb, titleRgb);
    expect(backgroundLuminance, 'gallery background should be light paper, got ' + palette.background).toBeGreaterThan(0.55);
    expect(contrast, 'title/paper contrast ratio').toBeGreaterThanOrEqual(7);
    expect(palette.className).toContain('theme-paper');

    const panels = page.locator('#gallery [data-gallery-panel]');
    const status = page.getByTestId('gallery-status');
    const readout = page.getByTestId('atlas-readout');
    await expect(panels).toHaveCount(14);
    await expect(gallery).toHaveAttribute('data-active-mood', 'all');
    await expect(status).toHaveText('全部 · 14 幅');

    // Every mood narrows the roll to its tagged destinations; the live labels follow.
    const moodExpectations: { id: string; label: string; count: number }[] = [
      { id: 'snow', label: '追雪', count: 5 },
      { id: 'warm', label: '避寒', count: 7 },
      { id: 'slow', label: '慢住', count: 8 },
      { id: 'food', label: '逛吃', count: 4 },
      { id: 'photo', label: '出片', count: 10 },
    ];
    for (const mood of moodExpectations) {
      await page.getByTestId('mood-' + mood.id).click();
      await expect(gallery).toHaveAttribute('data-active-mood', mood.id);
      await expect(panels, 'panels for ' + mood.label).toHaveCount(mood.count);
      await expect(status).toHaveText(mood.label + ' · ' + mood.count + ' 幅');
      await expect(readout).toHaveText(mood.label + '：' + mood.count + ' 个冬境');
      if (mood.id === 'warm') {
        // The warm-only roll keeps exactly the WARM ids while "避寒" is active.
        for (const id of WARM_IDS) {
          await expect(page.getByTestId('gallery-panel-' + id), 'warm panel ' + id).toHaveCount(1);
        }
        await expect(page.getByTestId('gallery-panel-harbin')).toHaveCount(0);
      }
    }

    await page.getByTestId('mood-all').click();
    await expect(gallery).toHaveAttribute('data-active-mood', 'all');
    await expect(panels).toHaveCount(14);
    await expect(panels.first()).toBeAttached();
    await gallery.scrollIntoViewIfNeeded();
    await settle(page, 400);

    const right = page.locator('#gallery').getByRole('button', { name: '向右浏览冬境长卷' });
    const left = page.locator('#gallery').getByRole('button', { name: '向左浏览冬境长卷' });
    await expect(left).toBeDisabled();
    await expect(right).toBeEnabled();

    const before = await galleryTrackMetrics(page);
    expect(before.found, 'gallery track scroller exists').toBe(true);
    expect(before.scrollWidth).toBeGreaterThan(before.clientWidth);
    expect(before.scrollLeft).toBe(0);

    await right.click();
    await expect.poll(async () => (await galleryTrackMetrics(page)).scrollLeft, { timeout: 4000 }).toBeGreaterThan(100);
    const afterRight = await galleryTrackMetrics(page);
    await expect(left).toBeEnabled();

    await left.click();
    await expect.poll(async () => (await galleryTrackMetrics(page)).scrollLeft, { timeout: 4000 }).toBeLessThan(2);
    const afterLeft = await galleryTrackMetrics(page);
    testInfo.annotations.push({
      type: 'gallery-scroll',
      description: 'scrollLeft ' + before.scrollLeft + ' -> ' + afterRight.scrollLeft + ' -> ' + afterLeft.scrollLeft,
    });

    // Clicking a concrete panel opens that exact destination slice.
    const firstPanel = page.getByTestId('gallery-panel-mohe');
    await expect(firstPanel).toBeVisible();
    await expect(firstPanel).toHaveAccessibleName(/打开漠河冬境切片/);
    await firstPanel.click();
    let dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'mohe');
    await expect(page.getByTestId('destination-title')).toHaveText('漠河');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    const otherPanel = page.getByTestId('gallery-panel-sanya');
    await expect(otherPanel).toHaveCount(1);
    await otherPanel.click();
    dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'sanya');
    await expect(page.getByTestId('destination-title')).toHaveText('三亚');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await reportDiagnostics(testInfo, diag);
  });
});
