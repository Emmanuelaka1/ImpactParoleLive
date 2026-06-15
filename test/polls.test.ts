import { describe, it, expect } from 'vitest'
import { tallyPoll } from '@/lib/polls'

describe('tallyPoll', () => {
  it('calcule pourcentages, total et meneur', () => {
    const r = tallyPoll([{ label: 'Oui', votes: 3 }, { label: 'Non', votes: 1 }])
    expect(r.total).toBe(4)
    expect(r.options[0].pct).toBe(75)
    expect(r.options[1].pct).toBe(25)
    expect(r.leaderIndex).toBe(0)
  })
  it('aucun vote → 0 % et pas de meneur', () => {
    const r = tallyPoll([{ label: 'A', votes: 0 }, { label: 'B', votes: 0 }])
    expect(r.total).toBe(0)
    expect(r.options.every((o) => o.pct === 0)).toBe(true)
    expect(r.leaderIndex).toBe(-1)
  })
  it('ignore les votes négatifs', () => {
    const r = tallyPoll([{ label: 'A', votes: -5 }, { label: 'B', votes: 2 }])
    expect(r.total).toBe(2)
    expect(r.options[0].votes).toBe(0)
    expect(r.leaderIndex).toBe(1)
  })
})
