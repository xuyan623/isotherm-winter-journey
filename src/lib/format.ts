import type { BudgetRange, TempRange } from '../types/domain';

const MINUS = '\u2212';

/** Signed Celsius value without the unit, using a typographic minus. */
export function signedTemp(value: number): string {
  if (value === 0) return '0°';
  return `${value > 0 ? '+' : MINUS}${Math.abs(value)}°`;
}

/** Compact range for pins and chips. */
export function formatTempRange(range: TempRange): string {
  return `${signedTemp(range.low)}~${signedTemp(range.high)}`;
}

export function formatCny(value: number): string {
  return `¥${Math.round(value).toLocaleString('zh-CN')}`;
}

/** Per-person daily budget range. */
export function formatBudget(range: BudgetRange): string {
  return `${formatCny(range.low)}–${formatCny(range.high)}`;
}

/** A readable latitude such as 45.8°N. */
export function formatLatitude(latitude: number): string {
  return `${Math.abs(latitude).toFixed(1)}°${latitude >= 0 ? 'N' : 'S'}`;
}

export function joinClassNames(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
