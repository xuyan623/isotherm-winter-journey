/**
 * ISOTHERM E2E — 冰火对决 (duel).
 * Covers default pair, select changes, same-id swaps, explicit swap, keyboard/drag
 * temperature seam updates and real spectrum values with URL versus sync.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  captureFailure,
  expectCleanWithReport,
  gotoApp,
  settle,
  trackDiagnostics,
  waitForAtlas,
} from './helpers';

async function duelState(page: Page) {
  const stage = page.getByTestId('duel-stage');
  const leftLayer = page.getByTestId('duel-layer-left');
  return {
    left: await stage.getAttribute('data-left'),
    right: await stage.getAttribute('data-right'),
    splitAttr: await stage.getAttribute('data-split'),
    leftSelect: await page.getByTestId('duel-select-left').inputValue(),
    rightSelect: await page.getByTestId('duel-select-right').inputValue(),
    leftLayerDest: await leftLayer.getAttribute('data-destination-id'),
    rightLayerDest: await page.getByTestId('duel-layer-right').getAttribute('data-destination-id'),
    splitVar: (await stage.evaluate((element) => getComputedStyle(element).getPropertyValue('--split'))).trim(),
    leftClip: await leftLayer.evaluate((element) => getComputedStyle(element).clipPath),
    vsParam: new URL(page.url()).searchParams.get('vs'),
  };
}

async function expectRoleValues(page: Page, expected: Record<string, string>) {
  for (const [testId, text] of Object.entries(expected)) {
    await expect(page.getByTestId(testId), testId).toHaveText(text);
  }
}

const HARBIN_LEFT = {
  'duel-temperature-left': '−24° ~ −12°',
  'duel-budget-left': '¥800–¥1,300',
  'duel-days-left': '4 天',
  'duel-crowd-left': '5',
  'duel-calm-left': '2',
  'duel-photo-left': '5',
  'duel-food-left': '4',
};
const SANYA_RIGHT = {
  'duel-temperature-right': '+20° ~ +27°',
  'duel-budget-right': '¥1,100–¥1,700',
  'duel-days-right': '5 天',
  'duel-crowd-right': '5',
  'duel-calm-right': '3',
  'duel-photo-right': '4',
  'duel-food-right': '3',
};
const MOHE_LEFT = {
  'duel-temperature-left': '−35° ~ −18°',
  'duel-budget-left': '¥700–¥1,100',
  'duel-days-left': '3 天',
  'duel-crowd-left': '3',
  'duel-calm-left': '4',
  'duel-photo-left': '5',
  'duel-food-left': '2',
};

/** Mirror a set of left-side expectations onto the right column of the spectrum. */
function mirrorToRight(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).map(([key, text]) => [key.replace('-left', '-right'), text]));
}

test.afterEach(async ({ page }, testInfo) => {
  await captureFailure(page, testInfo);
});

test.describe('冰火对决', () => {
  test('[A07-default] 默认哈尔滨 vs 三亚：真实数值光谱、7 行分组、可读标签', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);

    const section = page.getByTestId('duel-section');
    await section.scrollIntoViewIfNeeded();
    await expect(section.getByRole('heading', { level: 2, name: '冰火对决' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: '双极光谱' })).toBeVisible();

    const leftSelect = page.getByLabel('更换左侧冬境');
    const rightSelect = page.getByLabel('更换右侧冬境');
    await expect(leftSelect).toBeVisible();
    await expect(rightSelect).toBeVisible();
    await expect(leftSelect).toHaveValue('harbin');
    await expect(rightSelect).toHaveValue('sanya');
    await expect(page.getByTestId('duel-select-left')).toHaveAttribute('aria-label', '更换左侧冬境');
    await expect(page.getByTestId('duel-select-right')).toHaveAttribute('aria-label', '更换右侧冬境');
    await expect(page.getByTestId('duel-swap')).toHaveAccessibleName('交换对决双方');

    const state = await duelState(page);
    expect(state.left).toBe('harbin');
    expect(state.right).toBe('sanya');
    expect(state.leftLayerDest).toBe('harbin');
    expect(state.rightLayerDest).toBe('sanya');
    expect(state.vsParam).toBeNull();

    const spectrum = page.getByTestId('duel-spectrum');
    await spectrum.scrollIntoViewIfNeeded();
    await expect(spectrum).toBeVisible();
    await expect(spectrum.getByRole('heading', { level: 3, name: '双极光谱' })).toBeVisible();
    const rowIds = ['temperature', 'budget', 'days', 'crowd', 'calm', 'photo', 'food'];
    for (const rowId of rowIds) {
      await expect(page.getByTestId('duel-row-' + rowId), 'row ' + rowId).toBeVisible();
    }
    await expect(page.getByTestId('duel-row-temperature').locator('[data-side="left"]')).toContainText('哈尔滨');
    await expect(page.getByTestId('duel-row-temperature').locator('[data-side="right"]')).toContainText('三亚');
    await expect(page.getByTestId('duel-badge-left')).toContainText('哈尔滨');
    await expect(page.getByTestId('duel-badge-right')).toContainText('三亚');
    await expect(page.getByTestId('duel-temp-left')).toContainText('哈尔滨');
    await expect(page.getByTestId('duel-temp-left')).toContainText('−24°');
    await expect(page.getByTestId('duel-temp-right')).toContainText('三亚');
    await expect(page.getByTestId('duel-temp-right')).toContainText('+27°');
    await expectRoleValues(page, { ...HARBIN_LEFT, ...SANYA_RIGHT });
    // Reference zone rows carry an explicit estimate qualifier for budget.
    await expect(page.getByTestId('duel-row-budget')).toContainText('估算');
    await expect(page.getByTestId('duel-row-budget')).toContainText('人均日预算');
    await expect(page.getByTestId('duel-row-temperature')).toContainText('参考温区');
    await expect(page.getByTestId('duel-row-days')).toContainText('建议停留');
    await settle(page, 300);
    await expectCleanWithReport(testInfo, diag);
  });

  test('[A07-select-swap] 重选双方、同 id 互换、交换按钮、光谱与 URL 同步', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await page.getByTestId('duel-section').scrollIntoViewIfNeeded();

    const leftSelect = page.getByTestId('duel-select-left');
    const rightSelect = page.getByTestId('duel-select-right');
    await expect(leftSelect).toHaveValue('harbin');
    await expect(rightSelect).toHaveValue('sanya');

    // Change the left side to Mohe. All left readings must switch, right stays Sanya.
    await leftSelect.selectOption('mohe');
    await expect(leftSelect).toHaveValue('mohe');
    await expect(rightSelect).toHaveValue('sanya');
    let state = await duelState(page);
    expect(state.left).toBe('mohe');
    expect(state.right).toBe('sanya');
    expect(state.leftLayerDest).toBe('mohe');
    expect(state.vsParam).toBe('mohe,sanya');
    await expect(page.getByTestId('duel-badge-left')).toContainText('漠河');
    await expect(page.getByTestId('duel-badge-right')).toContainText('三亚');
    await expect(page.getByTestId('duel-layer-left')).toHaveAttribute('data-destination-id', 'mohe');
    await expectRoleValues(page, { ...MOHE_LEFT, ...SANYA_RIGHT });
    await expect(page.getByTestId('duel-temperature-left')).not.toHaveText(HARBIN_LEFT['duel-temperature-left']);

    // Change the right side to Harbin -> Mohe vs Harbin.
    await rightSelect.selectOption('harbin');
    await expect(leftSelect).toHaveValue('mohe');
    await expect(rightSelect).toHaveValue('harbin');
    state = await duelState(page);
    expect(state.left).toBe('mohe');
    expect(state.right).toBe('harbin');
    expect(state.vsParam).toBe('mohe,harbin');
    await expect(page.getByTestId('duel-badge-left')).toContainText('漠河');
    await expect(page.getByTestId('duel-badge-right')).toContainText('哈尔滨');
    await expectRoleValues(page, {
      'duel-temperature-left': '−35° ~ −18°',
      'duel-budget-left': '¥700–¥1,100',
      'duel-days-left': '3 天',
      'duel-crowd-left': '3',
      'duel-calm-left': '4',
      'duel-photo-left': '5',
      'duel-food-left': '2',
      'duel-temperature-right': '−24° ~ −12°',
      'duel-budget-right': '¥800–¥1,300',
      'duel-days-right': '4 天',
      'duel-crowd-right': '5',
      'duel-calm-right': '2',
      'duel-photo-right': '5',
      'duel-food-right': '4',
    });
    await expect(page.getByTestId('duel-temp-left')).toContainText('漠河');
    await expect(page.getByTestId('duel-temp-right')).toContainText('哈尔滨');

    // Choosing the id already on the right inside the left select swaps the two sides.
    await leftSelect.selectOption('harbin');
    await expect(leftSelect).toHaveValue('harbin');
    await expect(rightSelect).toHaveValue('mohe');
    state = await duelState(page);
    expect(state.left).toBe('harbin');
    expect(state.right).toBe('mohe');
    expect(state.leftLayerDest).toBe('harbin');
    expect(state.rightLayerDest).toBe('mohe');
    expect(state.vsParam).toBe('harbin,mohe');
    await expect(page.getByTestId('duel-badge-left')).toContainText('哈尔滨');
    await expect(page.getByTestId('duel-badge-right')).toContainText('漠河');
    await expectRoleValues(page, {
      'duel-temperature-left': '−24° ~ −12°',
      'duel-budget-left': '¥800–¥1,300',
      'duel-days-left': '4 天',
      'duel-temperature-right': '−35° ~ −18°',
      'duel-budget-right': '¥700–¥1,100',
      'duel-days-right': '3 天',
    });

    // Choosing the id already on the left inside the right select swaps back.
    await rightSelect.selectOption('harbin');
    await expect(leftSelect).toHaveValue('mohe');
    await expect(rightSelect).toHaveValue('harbin');
    state = await duelState(page);
    expect(state.left).toBe('mohe');
    expect(state.right).toBe('harbin');
    expect(state.left).not.toBe(state.right);
    expect(state.vsParam).toBe('mohe,harbin');
    await expectRoleValues(page, { 'duel-temperature-left': '−35° ~ −18°', 'duel-temperature-right': '−24° ~ −12°' });

    // Explicit swap button exchanges the two sides in state, spectrum and URL.
    const swap = page.getByRole('button', { name: '交换对决双方' });
    await expect(swap).toBeVisible();
    await swap.click();
    await expect(leftSelect).toHaveValue('harbin');
    await expect(rightSelect).toHaveValue('mohe');
    state = await duelState(page);
    expect(state.left).toBe('harbin');
    expect(state.right).toBe('mohe');
    expect(state.leftLayerDest).toBe('harbin');
    expect(state.rightLayerDest).toBe('mohe');
    expect(state.vsParam).toBe('harbin,mohe');
    await expectRoleValues(page, { ...HARBIN_LEFT, ...mirrorToRight(MOHE_LEFT) });
    await expect(page.getByTestId('duel-badge-left')).toContainText('哈尔滨');
    await expect(page.getByTestId('duel-badge-right')).toContainText('漠河');

    await swap.click();
    await expect(leftSelect).toHaveValue('mohe');
    await expect(rightSelect).toHaveValue('harbin');
    expect((await duelState(page)).vsParam).toBe('mohe,harbin');
    await expectRoleValues(page, { 'duel-temperature-left': '−35° ~ −18°', 'duel-temperature-right': '−24° ~ −12°' });
    await expectCleanWithReport(testInfo, diag);
  });

  test('[A07-seam] 温度缝 range：键盘与拖动改变数值以及 --split/clip-path，边界钳制', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await page.getByTestId('duel-section').scrollIntoViewIfNeeded();

    const range = page.getByRole('slider', { name: '拖动冰火温度缝' });
    const rangeByTestId = page.getByTestId('duel-range');
    await expect(range).toBeVisible();
    await expect(range).toHaveAttribute('type', 'range');
    await expect(rangeByTestId).toHaveAttribute('min', '18');
    await expect(rangeByTestId).toHaveAttribute('max', '82');
    await expect(range).toHaveValue('50');

    const initial = await duelState(page);
    expect(initial.splitAttr).toBe('50');
    expect(initial.splitVar).toBe('50');

    // Keyboard: arrow keys move the native range and the stage seam follows.
    await range.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(range).toHaveValue('53');
    const afterKeys = await duelState(page);
    expect(afterKeys.splitAttr).toBe('53');
    expect(afterKeys.splitVar).toBe('53');
    await page.keyboard.press('ArrowLeft');
    await expect(range).toHaveValue('52');
    expect((await duelState(page)).splitVar).toBe('52');

    // Real pointer drag along the range track.
    const box = await range.boundingBox();
    expect(box, 'range bounding box').not.toBeNull();
    if (box) {
      const min = 18;
      const max = 82;
      const y = box.y + box.height / 2;
      const thumbX = box.x + ((52 - min) / (max - min)) * box.width;
      await page.mouse.move(thumbX, y);
      await page.mouse.down();
      await page.mouse.move(thumbX + Math.min(140, box.width * 0.22), y, { steps: 12 });
      await page.mouse.up();
    }
    await expect.poll(async () => Number(await range.inputValue()), { timeout: 3000 }).toBeGreaterThan(52);
    const afterDrag = await duelState(page);
    expect(Number(afterDrag.splitAttr)).toBe(Number(await range.inputValue()));
    expect(afterDrag.splitVar).toBe(afterDrag.splitAttr);
    expect(Number(afterDrag.splitVar)).toBeGreaterThan(52);

    // clip-path on the clipped layer must also react if the stylesheet resolves it.
    const clipChanged = initial.leftClip !== afterKeys.leftClip || afterKeys.leftClip !== afterDrag.leftClip;
    if (initial.leftClip && initial.leftClip !== 'none') {
      expect(clipChanged, 'computed clip-path or --split changed: ' + initial.leftClip + ' -> ' + afterDrag.leftClip).toBe(true);
    }

    // End clamps to max; Home clamps to min; both keep --split in sync.
    await range.focus();
    await page.keyboard.press('End');
    await expect(range).toHaveValue('82');
    let state = await duelState(page);
    expect(state.splitAttr).toBe('82');
    expect(state.splitVar).toBe('82');
    await page.keyboard.press('Home');
    await expect(range).toHaveValue('18');
    state = await duelState(page);
    expect(state.splitAttr).toBe('18');
    expect(state.splitVar).toBe('18');
    await page.keyboard.press('ArrowLeft');
    await expect(range).toHaveValue('18');
    await page.keyboard.press('ArrowRight');
    await expect(range).toHaveValue('19');
    expect((await duelState(page)).splitVar).toBe('19');

    // OS-level range change event through the native setter is still honoured.
    await rangeByTestId.evaluate((element) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '68');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(range).toHaveValue('68');
    expect((await duelState(page)).splitVar).toBe('68');

    testInfo.annotations.push({
      type: 'duel-split',
      description: 'initial=' + initial.splitVar + ',keys=' + afterKeys.splitVar + ',drag=' + afterDrag.splitVar + ',home=18,end=82,programmatic=68; clip ' + initial.leftClip + ' -> ' + afterDrag.leftClip,
    });
    await expectCleanWithReport(testInfo, diag);
  });
});
