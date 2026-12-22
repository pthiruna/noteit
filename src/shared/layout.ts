/** Editor share of a split note layout: kept between 20% and 80% (50% when unset or invalid) */
export function clampSplit(ratio: unknown): number {
  const n = typeof ratio === 'number' && Number.isFinite(ratio) ? ratio : 0.5
  return Math.round(Math.min(0.8, Math.max(0.2, n)) * 1000) / 1000
}
