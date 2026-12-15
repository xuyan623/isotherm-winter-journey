/**
 * Axe-core scan helper shared by the ISOTHERM accessibility suite.
 * Writes a machine-readable summary next to the visual artifacts and asserts no
 * serious/critical violations. Moderate/minor findings are recorded for the QA report.
 */
import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';

export interface AxeNodeSummary {
  target: string[];
  html: string;
  failureSummary: string;
}

export interface AxeViolationSummary {
  id: string;
  impact: string | null;
  help: string;
  description: string;
  helpUrl: string;
  tags: string[];
  nodes: AxeNodeSummary[];
}

export interface AxeScanSummary {
  label: string;
  url: string;
  scannedAt: string;
  tags: string[];
  counts: { critical: number; serious: number; moderate: number; minor: number; total: number };
  violations: AxeViolationSummary[];
  incomplete: { id: string; impact: string | null; nodes: number }[];
  passes: number;
}

export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function scanAxe(page: Page, testInfo: TestInfo, label: string): Promise<AxeScanSummary> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const violations: AxeViolationSummary[] = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact ?? null,
    help: violation.help,
    description: violation.description,
    helpUrl: violation.helpUrl,
    tags: [...violation.tags],
    nodes: violation.nodes.map((node) => ({
      target: node.target.map(String),
      html: node.html,
      failureSummary: node.failureSummary ?? '',
    })),
  }));
  const counts = {
    critical: results.violations.filter((item) => item.impact === 'critical').length,
    serious: results.violations.filter((item) => item.impact === 'serious').length,
    moderate: results.violations.filter((item) => item.impact === 'moderate').length,
    minor: results.violations.filter((item) => item.impact === 'minor').length,
    total: results.violations.length,
  };
  const summary: AxeScanSummary = {
    label,
    url: page.url(),
    scannedAt: new Date().toISOString(),
    tags: AXE_TAGS,
    counts,
    violations,
    incomplete: results.incomplete.map((item) => ({ id: item.id, impact: item.impact ?? null, nodes: item.nodes.length })),
    passes: results.passes.length,
  };

  const artifactDir = path.resolve(process.cwd(), 'artifacts', 'screenshots', 'axe');
  fs.mkdirSync(artifactDir, { recursive: true });
  const artifactPath = path.join(artifactDir, label + '.json');
  fs.writeFileSync(artifactPath, JSON.stringify(summary, null, 2), 'utf8');
  try {
    await testInfo.attach('axe-' + label, { body: JSON.stringify(summary, null, 2), contentType: 'application/json' });
  } catch {
    /* The JSON file on disk is the durable evidence. */
  }
  testInfo.annotations.push({
    type: 'axe-' + label,
    description: JSON.stringify(counts),
  });

  const blocking = violations.filter((item) => item.impact === 'critical' || item.impact === 'serious');
  expect(
    blocking,
    'axe serious/critical violations on ' + label + ': ' + JSON.stringify(blocking.map((item) => ({ id: item.id, impact: item.impact, nodes: item.nodes.length }))),
  ).toEqual([]);
  return summary;
}
