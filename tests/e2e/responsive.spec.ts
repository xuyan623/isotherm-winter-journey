/**
 * ISOTHERM responsive E2E — touch phone 390×844 and tablet 768×1024.
 * Real context-level viewport/touch emulation drives the key journey actions
 * with taps, asserts no horizontal page overflow, checks the opening title does
 * not cover compass/random controls, and verifies trip controls stay reachable
 * when any sticky/fixed trip surfaces are present.
 */
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import {
  BASE_URL,
  activeTestId,
  beacons,
  capture,
  describeActiveElement,
  expectCleanWithReport,
  gotoApp,
  hitTestCenter,
  settle,
  trackDiagnostics,
  waitForAtlas,
  type CleanAllowances,
  type Diagnostics,
} from './helpers';

interface ViewportProfile {
  name: string;
  prefix: string;
  width: number;
  height: number;
  isMobile: boolean;
  hasTouch: boolean;
  deviceScaleFactor: number;
}

const PROFILES: ViewportProfile[] = [
  { name: 'mobile-390', prefix: 'mobile-390', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'tablet-768', prefix: 'tablet-768', width: 768, height: 1024, isMobile: false, hasTouch: true, deviceScaleFactor: 2 },
];

async function reportDiagnostics(testInfo: TestInfo, diag: Diagnostics, allowances: CleanAllowances = {}): Promise<void> {
  await expectCleanWithReport(testInfo, diag, allowances);
}

interface StickySurface {
  tag: string;
  testId: string | null;
  position: string;
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
  text: string;
  inViewport: boolean;
}

async function stickyTripSurfaces(page: Page): Promise<StickySurface[]> {
  return page.evaluate(() => {
    const trip = document.querySelector('#trip');
    if (!trip) return [];
    const viewportHeight = window.innerHeight;
    const found: StickySurface[] = [];
    for (const node of Array.from(trip.querySelectorAll('*'))) {
      const element = node as HTMLElement;
      const style = getComputedStyle(element);
      if (style.position !== 'fixed' && style.position !== 'sticky') continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || style.display === 'none' || style.visibility === 'hidden') continue;
      found.push({
        tag: element.tagName.toLowerCase(),
        testId: element.dataset.testid ?? null,
        position: style.position,
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        text: (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90),
        inViewport: rect.bottom > 0 && rect.top < viewportHeight,
      });
    }
    return found;
  });
}

async function assertNoOverflow(page: Page, label: string, annotations: string[]): Promise<void> {
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  annotations.push(label + ': scrollWidth=' + metrics.docScrollWidth + ' innerWidth=' + metrics.innerWidth);
  expect(metrics.docScrollWidth, label + ' horizontal overflow ' + JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function runViewportFlow(browser: Browser, profile: ViewportProfile, testInfo: TestInfo): Promise<void> {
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
  const overflowLog: string[] = [];
  try {
    // ── Opening ────────────────────────────────────────────────────────────────
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await settle(page, 900);
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('等温线');
    await expect(page.getByTestId('atlas')).toBeVisible();
    await assertNoOverflow(page, 'opening', overflowLog);
    await capture(page, testInfo, prefix + '-opening.png', { animations: 'allow' });

    // The title must not overlap the compass buttons or the random dial; both must be hit-testable.
    const overlapReport = await page.evaluate(() => {
      const title = document.querySelector('#hero-title');
      if (!title) return [];
      const titleRect = title.getBoundingClientRect();
      const targets = Array.from(document.querySelectorAll('[data-testid="random-winter"], [data-testid^="mood-"]'));
      return targets.map((node) => {
        const rect = node.getBoundingClientRect();
        const overlapWidth = Math.max(0, Math.min(rect.right, titleRect.right) - Math.max(rect.left, titleRect.left));
        const overlapHeight = Math.max(0, Math.min(rect.bottom, titleRect.bottom) - Math.max(rect.top, titleRect.top));
        return {
          testId: (node as HTMLElement).dataset.testid ?? '',
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          overlapArea: Math.round(overlapWidth * overlapHeight),
        };
      });
    });
    expect(overlapReport.length).toBe(7);
    for (const entry of overlapReport) {
      expect(entry.width, entry.testId + ' width').toBeGreaterThan(0);
      expect(entry.height, entry.testId + ' height').toBeGreaterThan(0);
      expect(entry.overlapArea, entry.testId + ' overlap with title h1').toBe(0);
    }
    const random = page.getByTestId('random-winter');
    await random.scrollIntoViewIfNeeded();
    await settle(page, 120);
    expect((await hitTestCenter(random)).hit, 'random dial centre must be hit-testable').toBe(true);
    for (const id of ['mood-snow', 'mood-all']) {
      const control = page.getByTestId(id);
      await control.scrollIntoViewIfNeeded();
      await settle(page, 100);
      const hit = await hitTestCenter(control);
      expect(hit.hit, id + ' centre must not be covered by the title: ' + JSON.stringify(hit)).toBe(true);
    }

    // ── Compass → coordinate slice → moments → add to trip → close ─────────────
    const snow = page.getByTestId('mood-snow');
    await snow.tap();
    await expect(snow).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('atlas-readout')).toHaveText('追雪：5 个冬境');
    await expect(page.locator('#gallery [data-gallery-panel]')).toHaveCount(5);
    await assertNoOverflow(page, 'after-snow-filter', overflowLog);

    const beacon = page.getByTestId('atlas-beacon-harbin');
    await beacon.tap();
    const dialog = page.getByTestId('destination-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-destination-id', 'harbin');
    await expect(page.getByTestId('destination-title')).toHaveText('哈尔滨');
    await assertNoOverflow(page, 'slice-open', overflowLog);
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox).not.toBeNull();
    if (dialogBox) {
      expect(dialogBox.x, 'dialog left edge inside viewport').toBeGreaterThanOrEqual(-1);
      expect(dialogBox.x + dialogBox.width, 'dialog right edge inside viewport').toBeLessThanOrEqual(width + 1);
    }
    await settle(page, 800);
    await capture(page, testInfo, prefix + '-slice-harbin-morning.png', { animations: 'allow' });

    const afternoon = dialog.getByRole('button', { name: '午后', exact: true });
    const night = dialog.getByRole('button', { name: '入夜', exact: true });
    await afternoon.tap();
    await expect(afternoon).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('destination-caption')).toContainText('冰雪城堡');
    await night.tap();
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('destination-caption')).toContainText('蓝调冰灯');
    await settle(page, 500);

    const closeButton = dialog.getByTestId('destination-close');
    await expect(closeButton).toBeInViewport();
    const toggle = dialog.getByTestId('destination-toggle-trip');
    await toggle.scrollIntoViewIfNeeded();
    const toggleHit = await hitTestCenter(toggle);
    expect(toggleHit.hit, 'join-trip button must be tappable: ' + JSON.stringify(toggleHit)).toBe(true);
    await toggle.tap();
    await expect(toggle).toContainText('已盖印');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid="nav-trip"] span[aria-label]')).toHaveAttribute('aria-label', '1 站');
    await capture(page, testInfo, prefix + '-slice-harbin-night-sealed.png', { animations: 'allow' });
    await closeButton.tap();
    await expect(dialog).toHaveCount(0);
    await assertNoOverflow(page, 'after-slice-close', overflowLog);

    // ── Gallery roll ───────────────────────────────────────────────────────────
    const gallery = page.locator('#gallery');
    await gallery.scrollIntoViewIfNeeded();
    await settle(page, 300);
    await page.locator('#gallery').getByRole('button', { name: '看全部', exact: true }).tap();
    await expect(page.locator('#gallery [data-gallery-panel]')).toHaveCount(14);
    await settle(page, 700);
    await assertNoOverflow(page, 'gallery', overflowLog);
    await capture(page, testInfo, prefix + '-gallery.png', { animations: 'allow' });
    const firstPanel = page.getByTestId('gallery-panel-mohe');
    await expect(firstPanel).toBeInViewport();
    const panelHit = await hitTestCenter(firstPanel);
    expect(panelHit.hit, 'gallery panel centre hit-testable: ' + JSON.stringify(panelHit)).toBe(true);

    // ── Duel: swap with a real tap, verify readings and screenshot ─────────────
    const duel = page.getByTestId('duel-section');
    await duel.scrollIntoViewIfNeeded();
    await settle(page, 500);
    await assertNoOverflow(page, 'duel', overflowLog);
    await capture(page, testInfo, prefix + '-duel.png', { animations: 'allow' });
    const swap = page.getByTestId('duel-swap');
    await swap.scrollIntoViewIfNeeded();
    expect((await hitTestCenter(swap)).hit, 'duel swap button hit-testable').toBe(true);
    await swap.tap();
    await expect(page.getByTestId('duel-select-left')).toHaveValue('sanya');
    await expect(page.getByTestId('duel-select-right')).toHaveValue('harbin');
    expect(new URL(page.url()).searchParams.get('vs')).toBe('sanya,harbin');
    await expect(page.getByTestId('duel-temperature-left')).toHaveText('+20° ~ +27°');
    await expect(page.getByTestId('duel-temperature-right')).toHaveText('−24° ~ −12°');

    // ── Full boarding pass: controls reachable, sticky surfaces do not obscure, +1 day ──
    diag.reset();
    await gotoApp(page, '/?trip=harbin:4,sanya:5,dali:4,lijiang:3');
    await waitForAtlas(page);
    await page.locator('#trip').scrollIntoViewIfNeeded();
    await settle(page, 400);
    await assertNoOverflow(page, 'trip-full', overflowLog);
    await expect(page.getByTestId('trip-headline')).toHaveText('4 站 · 共 16 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥12,700–¥20,150');
    await capture(page, testInfo, prefix + '-trip-full.png', { animations: 'allow' });

    const controlsToCheck = ['days-minus-harbin', 'days-plus-harbin', 'move-down-harbin', 'move-up-harbin', 'remove-harbin', 'days-plus-sanya', 'remove-sanya', 'days-plus-dali', 'remove-dali', 'days-plus-lijiang', 'remove-lijiang', 'download-ticket', 'copy-trip-link'];
    for (const id of controlsToCheck) {
      const control = page.getByTestId(id);
      await control.evaluate((element) => (element as HTMLElement).scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
      await settle(page, 120);
      const box = await control.boundingBox();
      expect(box, id + ' has a layout box').not.toBeNull();
      if (box) {
        expect(box.x, id + ' left inside viewport').toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width, id + ' right inside viewport').toBeLessThanOrEqual(width + 1);
        expect(box.y, id + ' top inside viewport').toBeGreaterThanOrEqual(-1);
        expect(box.y + box.height, id + ' bottom inside viewport').toBeLessThanOrEqual(height + 1);
      }
      const hit = await hitTestCenter(control);
      expect(hit.hit, id + ' must be reachable and not covered by sticky actions: ' + JSON.stringify(hit)).toBe(true);
      const overlays = (await stickyTripSurfaces(page)).filter((surface) => surface.inViewport);
      for (const overlay of overlays) {
        const own = await control.evaluate((element, surfaceText) => {
          let node: HTMLElement | null = element as HTMLElement;
          while (node) {
            const style = getComputedStyle(node);
            if (style.position === 'fixed' || style.position === 'sticky') {
              return (node.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90) === surfaceText;
            }
            node = node.parentElement;
          }
          return false;
        }, overlay.text);
        if (own) continue;
        const controlBox = await control.boundingBox();
        if (!controlBox) continue;
        const overlapX = Math.max(0, Math.min(controlBox.x + controlBox.width, overlay.right) - Math.max(controlBox.x, overlay.left));
        const overlapY = Math.max(0, Math.min(controlBox.y + controlBox.height, overlay.bottom) - Math.max(controlBox.y, overlay.top));
        expect(Math.round(overlapX * overlapY), id + ' must not be covered by sticky surface ' + JSON.stringify(overlay)).toBe(0);
      }
    }
    const midTripOverlays = await stickyTripSurfaces(page);
    testInfo.annotations.push({ type: prefix + '-sticky-surfaces', description: JSON.stringify(midTripOverlays) });

    // Real taps on trip controls change the summary and URL.
    const plusHarbin = page.getByTestId('days-plus-harbin');
    await plusHarbin.scrollIntoViewIfNeeded();
    await plusHarbin.tap();
    await expect(page.getByTestId('trip-stop-harbin').locator('output')).toHaveAttribute('aria-label', '哈尔滨停留 5 天');
    await expect(page.getByTestId('trip-headline')).toHaveText('4 站 · 共 17 天');
    await expect(page.getByTestId('trip-budget')).toHaveText('¥13,500–¥21,450');
    expect(new URL(page.url()).searchParams.get('trip')).toBe('harbin:5,sanya:5,dali:4,lijiang:3');

    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, left: 0, behavior: 'instant' }));
    await settle(page, 350);
    const bottomOverlays = (await stickyTripSurfaces(page)).filter((surface) => surface.inViewport);
    if (bottomOverlays.length > 0) {
      // Final footer text must remain unobscured by any sticky trip action bar at the bottom.
      const footer = page.locator('footer').last();
      const footerBox = await footer.boundingBox();
      if (footerBox) {
        for (const overlay of bottomOverlays) {
          const overlapX = Math.max(0, Math.min(footerBox.x + footerBox.width, overlay.right) - Math.max(footerBox.x, overlay.left));
          const overlapY = Math.max(0, Math.min(footerBox.y + footerBox.height, overlay.bottom) - Math.max(footerBox.y, overlay.top));
          expect(Math.round(overlapX * overlapY), 'footer should not be hidden behind sticky trip bar at page bottom').toBe(0);
        }
      }
    }

    // ── Poster preview reachable on this viewport ──────────────────────────────
    const download = page.getByTestId('download-ticket');
    await download.scrollIntoViewIfNeeded();
    await download.tap();
    const posterDialog = page.getByTestId('poster-dialog');
    await expect(posterDialog).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('dialog')).toHaveAccessibleName('登机牌预览');
    const preview = page.getByTestId('poster-image');
    await expect(preview).toBeVisible();
    await expect.poll(async () => preview.evaluate((element) => (element as HTMLImageElement).naturalWidth), { timeout: 12_000 }).toBe(1080);
    await expect(posterDialog.locator('a[download="isotherm-ticket.png"]')).toBeVisible();
    const posterBox = await posterDialog.boundingBox();
    expect(posterBox).not.toBeNull();
    if (posterBox) {
      expect(posterBox.x).toBeGreaterThanOrEqual(-1);
      expect(posterBox.x + posterBox.width).toBeLessThanOrEqual(width + 1);
      expect(posterBox.y + posterBox.height).toBeLessThanOrEqual(height + 1);
    }
    await assertNoOverflow(page, 'poster-preview', overflowLog);
    await settle(page, 300);
    await capture(page, testInfo, prefix + '-poster-preview.png', { animations: 'allow' });
    const closePoster = posterDialog.getByTestId('close-poster');
    await closePoster.scrollIntoViewIfNeeded();
    expect((await hitTestCenter(closePoster)).hit, 'close poster button hit-testable').toBe(true);
    await closePoster.tap();
    await expect(posterDialog).not.toBeVisible();
    await expect.poll(() => activeTestId(page)).toBe('download-ticket');

    // ── Empty boarding pass still reachable and usable on this viewport ────────
    diag.reset();
    await gotoApp(page, '/?trip=');
    await waitForAtlas(page);
    await expect(page.getByTestId('trip-empty')).toBeAttached();
    await page.locator('#trip').scrollIntoViewIfNeeded();
    await settle(page, 350);
    await expect(page.getByTestId('trip-empty')).toBeVisible();
    await assertNoOverflow(page, 'trip-empty', overflowLog);
    const explore = page.getByTestId('go-explore');
    await explore.scrollIntoViewIfNeeded();
    const exploreHit = await hitTestCenter(explore);
    expect(exploreHit.hit, 'empty-state explore button hit-testable: ' + JSON.stringify(exploreHit)).toBe(true);
    await capture(page, testInfo, prefix + '-trip-empty.png', { animations: 'allow' });
    await explore.tap();
    await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeLessThan(60);
    await expect(page.getByTestId('atlas')).toBeInViewport();

    testInfo.annotations.push({ type: prefix + '-overflow-log', description: overflowLog.join(' | ') });
    await reportDiagnostics(testInfo, diag);
  } catch (error) {
    try {
      await capture(page, testInfo, 'failure-A10-' + profile.name + '.png', { animations: 'allow' });
      await testInfo.attach('failure-state-' + profile.name, {
        body: JSON.stringify({ url: page.url(), active: await describeActiveElement(page).catch(() => null), beacons: await beacons(page).count().catch(() => -1), console: diag.consoleMessages.slice(-15) }, null, 2),
        contentType: 'application/json',
      });
    } catch {
      /* Best-effort failure evidence. */
    }
    throw error;
  } finally {
    await context.close();
  }
}

for (const profile of PROFILES) {
  test('[A10-' + profile.name + '] ' + profile.width + '×' + profile.height + '：关键主流程可达、无横向溢出、标题不遮控件、trip 操作不被遮挡', async ({ browser }, testInfo) => {
    testInfo.setTimeout(180_000);
    await runViewportFlow(browser, profile, testInfo);
  });
}
