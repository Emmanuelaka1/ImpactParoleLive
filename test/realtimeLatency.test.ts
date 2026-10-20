import { describe, expect, it } from 'vitest'
import { summarizeRealtimeLatencies } from '../src/renderer/src/lib/realtimeLatency'

describe('métriques de transcription Realtime', () => {
  it('calcule les percentiles avec la méthode nearest-rank', () => {
    expect(summarizeRealtimeLatencies([500, 800, 900, 1200, 1800])).toEqual({
      count: 5,
      p50: 900,
      p95: 1800,
      max: 1800,
      targetMet: true
    })
  })

  it('écarte les mesures invalides et signale une cible non mesurée ou dépassée', () => {
    expect(summarizeRealtimeLatencies([]).targetMet).toBe(false)
    expect(summarizeRealtimeLatencies([Number.NaN, -1, 900, 2400])).toEqual({
      count: 2,
      p50: 900,
      p95: 2400,
      max: 2400,
      targetMet: false
    })
  })
})
