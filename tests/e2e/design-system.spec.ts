/**
 * ISOTHERM 视觉系统回归：墨色/纸白主导，冷蓝与黄铜只承担温度语义。
 * 断言真实浏览器计算样式，并覆盖寻冬、冰火对决、登机牌与站点图标的
 * 关键色彩、渐变、光晕、动效时长及可读性约束。
 */
import { expect, test, type Page } from '@playwright/test';
import {
  beacons,
  expectCleanWithReport,
  gotoApp,
  settle,
  trackDiagnostics,
  waitForAtlas,
} from './helpers';

function contrastRatio(foreground: string, background: string): number {
  const luminance = (hex: string) => {
    const value = Number.parseInt(hex.replace('#', ''), 16);
    const channels = [value >> 16, (value >> 8) & 255, value & 255].map((item) => {
      const channel = item / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function durationsInSeconds(raw: string): number[] {
  return raw.split(',').map((part) => {
    const value = part.trim();
    return value.endsWith('ms') ? Number.parseFloat(value) / 1000 : Number.parseFloat(value);
  });
}

async function computed(page: Page, selector: string, pseudo?: string) {
  return page.locator(selector).first().evaluate((element, pseudoArg) => {
    const style = getComputedStyle(element, pseudoArg);
    return {
      backgroundImage: style.backgroundImage,
      backgroundColor: style.backgroundColor,
      boxShadow: style.boxShadow,
      color: style.color,
      textShadow: style.textShadow,
      opacity: style.opacity,
      filter: style.filter,
      animationDuration: style.animationDuration,
      animationName: style.animationName,
      transitionDuration: style.transitionDuration,
      borderColor: style.borderColor,
      clipPath: style.clipPath,
    };
  }, pseudo ?? null);
}

test.describe('视觉系统 · 克制色板与过渡', () => {
  test('[D01-palette-atlas] 统一令牌、寻冬暖色克制与全部坐标标签可读', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/');
    await waitForAtlas(page);
    await settle(page, 500);

    const tokens = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const paper = getComputedStyle(document.querySelector('.theme-paper') as Element);
      const names = ['--frost', '--cobalt', '--cold', '--ember', '--gold', '--warm', '--cinnabar', '--jade', '--rose', '--focus'];
      return { root: Object.fromEntries(names.map((name) => [name, root.getPropertyValue(name).trim()])), paperFocus: paper.getPropertyValue('--focus').trim() };
    });
    expect(tokens.root).toEqual({
      '--frost': '#a9d8d4', '--cobalt': '#8ebbd3', '--cold': '#8ebbd3', '--ember': '#d96f4e', '--gold': '#d8b875',
      '--warm': '#d8b875', '--cinnabar': '#b94f3c', '--jade': '#79b39b', '--rose': '#c98d96', '--focus': '#e5c98d',
    });
    expect(tokens.paperFocus).toBe('#9a3f2d');
    for (const [foreground, background] of [['#f4f1e8', '#06151d'], ['#06151d', '#d8b875'], ['#06151d', '#d96f4e'], ['#8ebbd3', '#06151d'], ['#d8b875', '#06151d']]) {
      expect(contrastRatio(foreground, background), foreground + ' on ' + background).toBeGreaterThanOrEqual(4.5);
    }

    const backdrop = await computed(page, '[data-testid="atlas"] > div:first-child');
    expect(backdrop.backgroundImage).toContain('radial-gradient(64% 70% at 68% 42%, rgba(22, 51, 61, 0.52)');
    expect((backdrop.backgroundImage.match(/radial-gradient/g) ?? []).length, 'only one quiet ink pool under the shader').toBe(1);
    expect(backdrop.backgroundImage).not.toMatch(/255, 107, 61|184, 241, 236|255, 210, 122/);

    const title = await page.locator('#hero-title span').evaluateAll((spans) => spans.map((span) => ({ glyph: span.textContent, bg: getComputedStyle(span).backgroundImage })));
    expect(title.map((item) => item.glyph).join('')).toBe('等温线');
    expect(title[1].bg).toContain('rgb(244, 241, 232) 62%');
    expect(title[1].bg).toContain('rgb(216, 184, 117) 82%');
    expect(title[1].bg).toContain('rgb(217, 111, 78) 100%');
    expect(title[2].bg).toContain('rgb(244, 241, 232) 68%');
    expect(title[2].bg).toContain('rgb(169, 216, 212) 100%');
    for (const item of title.slice(1)) expect(item.bg).not.toMatch(/255, 107, 61|255, 210, 122|184, 241, 236/);

    const dial = '[data-testid="random-winter"] [class*="dialFace"]';
    const dialFace = await computed(page, dial);
    expect(dialFace.backgroundImage).toBe('none');
    expect(dialFace.backgroundColor).toBe('rgb(217, 111, 78)');
    expect(dialFace.color).toBe('rgb(6, 21, 29)');
    expect(dialFace.boxShadow).toBe('rgba(244, 241, 232, 0.24) 0px 0px 0px 1px inset');
    expect(durationsInSeconds(dialFace.transitionDuration)).toEqual([0.16]);
    await page.getByTestId('random-winter').hover();
    await expect.poll(async () => (await computed(page, dial)).backgroundColor).toBe('rgb(225, 132, 98)');

    await page.getByTestId('mood-warm').click();
    await expect.poll(async () => page.getByTestId('atlas-readout').innerText()).toContain('避寒');
    await expect(beacons(page)).toHaveCount(14);
    const labelStates = await beacons(page).evaluateAll((elements) => elements.map((element) => ({ opacity: getComputedStyle(element).opacity, filter: getComputedStyle(element).filter, disabled: (element as HTMLButtonElement).disabled })));
    expect(labelStates.some((state) => state.disabled), 'warm mood filters out at least one coordinate').toBe(true);
    expect(labelStates.every((state) => state.opacity === '1' && state.filter === 'none'), 'every place label stays fully readable after filtering').toBe(true);
    await expect(page.getByTestId('atlas-beacon-mohe')).toBeDisabled();
    await expectCleanWithReport(testInfo, diag);
  });

  test('[D02-duel] 对决去掉彩色雾化与光弧，温度读数以纸白与双极冷/暖色呈现', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?vs=harbin%2Csanya');
    const stage = page.getByTestId('duel-stage');
    await stage.scrollIntoViewIfNeeded();
    await expect.poll(async () => stage.locator('[data-testid^="duel-layer-"] img').evaluateAll((images) => images.length >= 2 && images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)), { timeout: 15_000 }).toBe(true);
    await settle(page, 350);

    const section = await computed(page, '#duel');
    expect(section.backgroundImage).toBe('linear-gradient(rgb(3, 12, 17) 0%, rgb(6, 21, 29) 100%)');
    expect(section.backgroundImage).not.toContain('radial-gradient');
    const scrims = await page.locator('#duel [class*="_scrim_"]').evaluateAll((elements) => elements.map((element) => { const style = getComputedStyle(element); return { background: style.backgroundImage, duration: style.animationDuration }; }));
    expect(scrims).toHaveLength(2);
    for (const scrim of scrims) {
      expect((scrim.background.match(/linear-gradient/g) ?? []).length, 'two-layer scrim only').toBe(2);
      expect(scrim.background).not.toMatch(/radial-gradient|255, 107, 61|184, 241, 236|255, 210, 122|255, 116, 72/);
      expect(scrim.background).toContain('rgba(3, 12, 17, 0.98)');
      expect(scrim.background).toContain('rgba(3, 12, 17, 0.78) 34%');
      expect(durationsInSeconds(scrim.duration)).toEqual([0.26]);
    }
    expect(scrims.some((scrim) => scrim.background.includes('rgba(142, 187, 211, 0.14)'))).toBe(true);
    expect(scrims.some((scrim) => scrim.background.includes('rgba(216, 184, 117, 0.14)'))).toBe(true);
    await expect(page.locator('#duel [class*="halo"], #duel [class*="beamWide"], #duel [class*="spectrumGlow"]')).toHaveCount(0);

    const seam = await computed(page, '#duel [class*="seamCore"]');
    expect(seam.backgroundImage).toBe('linear-gradient(rgb(142, 187, 211) 0%, rgba(244, 241, 232, 0.72) 50%, rgb(216, 184, 117) 100%)');
    expect(seam.opacity).toBe('0.68');
    expect(seam.backgroundImage).not.toContain('255, 255, 255');
    const handle = await computed(page, '[data-testid="duel-handle"]');
    expect(handle.backgroundColor).toBe('rgb(10, 31, 41)');
    expect(handle.backgroundImage).toBe('none');
    expect(handle.borderColor).toBe('rgba(244, 241, 232, 0.42)');
    const handlePseudo = await page.getByTestId('duel-handle').evaluate((element) => getComputedStyle(element, '::before').content);
    expect(handlePseudo, 'no rainbow conic ring on the handle').toBe('none');

    const temps = await page.locator('#duel [data-testid^="duel-temp-"]').evaluateAll((roots) => roots.map((root) => {
      const spans = [...root.querySelectorAll('span')];
      const big = spans.find((span) => /^[+−-]?\d+°$/.test((span.textContent ?? '').trim()));
      const kicker = spans.find((span) => (span.textContent ?? '').includes('境 ·'));
      return { side: root.getAttribute('data-testid'), bigColor: big ? getComputedStyle(big).color : null, bigShadow: big ? getComputedStyle(big).textShadow : null, kickerColor: kicker ? getComputedStyle(kicker).color : null };
    }));
    expect(temps.map((item) => item.side)).toEqual(['duel-temp-left', 'duel-temp-right']);
    for (const item of temps) { expect(item.bigColor).toBe('rgb(244, 241, 232)'); expect(item.bigShadow).toBe('none'); }
    expect(temps[0].kickerColor).toBe('rgb(142, 187, 211)');
    expect(temps[1].kickerColor).toBe('rgb(216, 184, 117)');

    const spectrum = await computed(page, '[data-testid="duel-spectrum"]');
    expect(spectrum.backgroundColor).toBe('rgb(7, 25, 35)');
    expect(spectrum.backgroundImage).toBe('none');
    const bars = await page.locator('#duel [class*="barLeft"], #duel [class*="barRight"]').evaluateAll((elements) => elements.map((element) => ({ backgroundImage: getComputedStyle(element).backgroundImage, backgroundColor: getComputedStyle(element).backgroundColor, boxShadow: getComputedStyle(element).boxShadow, transition: getComputedStyle(element).transitionDuration })));
    expect(bars.length).toBeGreaterThanOrEqual(4);
    for (const bar of bars) {
      expect(bar.backgroundImage).toBe('none');
      expect(bar.boxShadow).toBe('none');
      expect(['rgb(142, 187, 211)', 'rgb(216, 184, 117)']).toContain(bar.backgroundColor);
      expect(durationsInSeconds(bar.transition)).toEqual([0.28, 0.18]);
    }
    const dots = await page.locator('#duel [class*="sideBadgeDot"]').evaluateAll((elements) => elements.map((element) => ({ color: getComputedStyle(element).backgroundColor, shadow: getComputedStyle(element).boxShadow })));
    expect(dots).toEqual([{ color: 'rgb(142, 187, 211)', shadow: 'none' }, { color: 'rgb(216, 184, 117)', shadow: 'none' }]);
    for (const [selector, maximum] of [['#duel [class*="photoSwap"]', 0.3], ['#duel [class*="scrim_"]', 0.26], ['#duel [class*="tempContent"]', 0.28], ['#duel [class*="sideBadge"]', 0.26]] as const) {
      const animation = await computed(page, selector);
      expect(Math.max(...durationsInSeconds(animation.animationDuration)), selector + ' motion cap').toBeLessThanOrEqual(maximum + 0.001);
    }
    await expectCleanWithReport(testInfo, diag);
  });

  test('[D03-trip-favicon] 登机牌净色墨底、哑光黄铜按钮、淡彩印章与无渐变图标', async ({ page }, testInfo) => {
    const diag = trackDiagnostics(page);
    await gotoApp(page, '/?trip=harbin:4%2Csanya:5%2Cdali:4%2Clijiang:3');
    await expect(page.getByTestId('boarding-pass')).toBeVisible();
    await page.locator('#trip').scrollIntoViewIfNeeded();
    await settle(page, 300);

    const trip = await computed(page, '#trip');
    expect(trip.backgroundImage).toContain('rgba(216, 184, 117, 0.055)');
    expect(trip.backgroundImage).toContain('rgb(7, 24, 32) 0%, rgb(6, 21, 29) 52%, rgb(4, 15, 22) 100%');
    expect((trip.backgroundImage.match(/radial-gradient/g) ?? []).length, 'no cold counter-glow in the background').toBe(1);
    expect(trip.backgroundImage).not.toMatch(/184, 241, 236|255, 164, 92|255, 210, 122/);
    const grain = await computed(page, '#trip', '::before');
    expect(grain.backgroundImage).toMatch(/^radial-gradient\(/);
    expect(grain.backgroundImage).not.toMatch(/repeating-linear-gradient|112deg/);
    expect(grain.opacity).toBe('0.4');
    const contours = await computed(page, '#trip [class*="contours"]');
    expect(contours.backgroundImage).toContain('rgba(216, 184, 117, 0.06)');
    expect(contours.backgroundImage).not.toMatch(/255, 210, 122|184, 241, 236/);
    expect(contours.opacity).toBe('0.55');

    const ticket = await computed(page, '[data-testid="boarding-pass"]');
    expect(ticket.backgroundImage).toBe('linear-gradient(rgb(248, 244, 234) 0%, rgb(239, 233, 220) 100%)');
    expect(ticket.boxShadow).toContain('rgba(0, 0, 0, 0.38)');
    expect(ticket.boxShadow).toContain('rgba(244, 241, 232, 0.1)');
    expect(ticket.boxShadow).not.toMatch(/255, 107, 61|255, 178, 80|255, 210, 122/);
    const download = await computed(page, '[data-testid="download-ticket"]');
    expect(download.backgroundImage).toBe('none');
    expect(download.backgroundColor).toBe('rgb(216, 184, 117)');
    expect(download.color).toBe('rgb(6, 21, 29)');
    expect(download.boxShadow).toBe('none');
    await page.getByTestId('download-ticket').hover();
    await expect.poll(async () => (await computed(page, '[data-testid="download-ticket"]')).backgroundColor).toBe('rgb(225, 197, 137)');
    const band = await computed(page, '#trip [class*="tempTrack"]');
    expect(band.backgroundImage).toBe('linear-gradient(90deg, rgb(142, 187, 211) 0%, rgb(216, 213, 199) 50%, rgb(217, 111, 78) 100%)');
    const seal = await computed(page, '#trip [class*="sealWrap"] > span');
    expect(seal.backgroundColor, 'city accent is tinted into paper stock rather than saturated fill').toContain('color(srgb');
    expect(seal.backgroundColor).not.toBe('rgb(142, 187, 211)');

    const faviconResponse = await page.request.get('/favicon.svg');
    expect(faviconResponse.status()).toBe(200);
    const favicon = await faviconResponse.text();
    expect(favicon).not.toMatch(/gradient|defs|url\(#/i);
    expect(favicon).toContain('rx="13" fill="#0A1F29" stroke="#42565E"');
    expect(favicon).toContain('d="M8 37c10-10 18 7 28-2s14-4 20 1"');
    expect(favicon).toContain('stroke="#A9D8D4" stroke-width="6"');
    expect(favicon).toContain('r="5" fill="#D96F4E" stroke="#06151D" stroke-width="1.5"');
    await expectCleanWithReport(testInfo, diag);
  });
});
