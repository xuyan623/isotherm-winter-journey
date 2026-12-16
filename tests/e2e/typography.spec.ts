/**
 * Typography geometry regression for the hero logotype.
 * The warm and frost characters paint with background-clip: text, so their
 * gradient box must cover the font's real ink bounds at every viewport.
 */
import { expect, test } from '@playwright/test';
import { BASE_URL, expectCleanWithReport, gotoApp, trackDiagnostics, waitForFonts } from './helpers';

const VIEWPORTS = [
  { width: 320, height: 720 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1215, height: 760 },
  { width: 1440, height: 900 },
  { width: 1707, height: 950 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

interface GradientGlyphGeometry {
  glyph: string;
  fontSize: string;
  lineHeight: number;
  inkTop: number;
  inkBottom: number;
  paintTop: number;
  paintBottom: number;
  paintRight: number;
  inkRight: number;
}

test('[A16-title-ink] 首页渐变字「温」「线」的墨迹在各视口均完整落在背景绘制盒内', async ({ browser }, testInfo) => {
  const measurements: Array<GradientGlyphGeometry & { viewport: string }> = [];
  for (const viewport of VIEWPORTS) {
    // A fresh context keeps each viewport isolated: closing it cancels any
    // lazy gallery photo started by this navigation, without cross-talk.
    const context = await browser.newContext({
      baseURL: BASE_URL,
      viewport,
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
    });
    const page = await context.newPage();
    const diag = trackDiagnostics(page);
    try {
      await gotoApp(page, '/');
      await waitForFonts(page);
      const glyphs: GradientGlyphGeometry[] = await page.evaluate(() => {
        const title = document.getElementById('hero-title');
        if (!title) return [];
        const style = getComputedStyle(title);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return [];
        ctx.font = '900 ' + style.fontSize + ' "Noto Serif SC"';
        const sample = ctx.measureText('等温线');
        const ascent = sample.fontBoundingBoxAscent;
        const descent = sample.fontBoundingBoxDescent;
        const lineHeight = Number.parseFloat(style.lineHeight);
        return [...title.querySelectorAll('span')]
          .filter((element) => getComputedStyle(element).backgroundClip === 'text')
          .map((element) => {
            const rect = element.getBoundingClientRect();
            const metrics = ctx.measureText(element.textContent ?? '');
            // CSS centers the font's ascent+descent box in the line box.
            const baseline = rect.top + (lineHeight - (ascent + descent)) / 2 + ascent;
            return {
              glyph: element.textContent ?? '',
              fontSize: style.fontSize,
              lineHeight,
              inkTop: baseline - metrics.actualBoundingBoxAscent,
              inkBottom: baseline + metrics.actualBoundingBoxDescent,
              paintTop: rect.top,
              paintBottom: rect.bottom,
              paintRight: rect.right,
              inkRight: rect.left + metrics.actualBoundingBoxRight,
            };
          });
      });
      expect(glyphs.map((glyph) => glyph.glyph).join(''), 'gradient characters should be 温 and 线').toBe('温线');
      const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      expect(noOverflow, viewport.width + ' page should not overflow horizontally').toBe(true);
      for (const glyph of glyphs) {
        const label = viewport.width + '×' + viewport.height + ' ' + glyph.glyph;
        expect(glyph.inkBottom, label + ' bottom ink ' + glyph.inkBottom.toFixed(2) + ' overflows gradient box bottom ' + glyph.paintBottom.toFixed(2)).toBeLessThanOrEqual(glyph.paintBottom + 0.5);
        expect(glyph.inkTop, label + ' top ink should stay inside gradient box').toBeGreaterThanOrEqual(glyph.paintTop - 0.5);
        expect(glyph.inkRight, label + ' right ink ' + glyph.inkRight.toFixed(2) + ' overflows gradient box right ' + glyph.paintRight.toFixed(2)).toBeLessThanOrEqual(glyph.paintRight + 0.5);
        measurements.push({ ...glyph, viewport: viewport.width + '×' + viewport.height });
      }
      await expectCleanWithReport(testInfo, diag);
    } finally {
      await context.close();
    }
  }
  testInfo.annotations.push({
    type: 'title-gradient-geometry',
    description: JSON.stringify(measurements.map((m) => ({
      viewport: m.viewport,
      glyph: m.glyph,
      fontSize: m.fontSize,
      lineHeight: m.lineHeight,
      overflowBottom: +(m.inkBottom - m.paintBottom).toFixed(2),
      overflowRight: +(m.inkRight - m.paintRight).toFixed(2),
    }))),
  });
});
