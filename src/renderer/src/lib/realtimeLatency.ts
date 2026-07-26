export interface RealtimeLatencySummary {
  count: number
  p50: number
  p95: number
  max: number
  targetMet: boolean
}

function percentile(sorted: number[], value: number): number {
  if (!sorted.length) return 0
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * value) - 1)]
}

/** Résumé nearest-rank stable pour l'affichage opérateur et la recette terrain. */
export function summarizeRealtimeLatencies(samples: number[], targetMs = 2000): RealtimeLatencySummary {
  const sorted = samples
    .filter((value) => Number.isFinite(value) && value >= 0)
    .map((value) => Math.round(value))
    .sort((a, b) => a - b)
  const p95 = percentile(sorted, 0.95)
  return {
    count: sorted.length,
    p50: percentile(sorted, 0.5),
    p95,
    max: sorted.at(-1) ?? 0,
    targetMet: sorted.length > 0 && p95 <= targetMs
  }
}
