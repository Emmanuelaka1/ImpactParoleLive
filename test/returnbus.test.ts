import { describe, it, expect, beforeEach } from 'vitest'
import { createLatestBus, publishReturnTimer, getReturnTimer, subscribeReturnTimer } from '@/lib/returnbus'

beforeEach(() => publishReturnTimer(null))

describe('returnbus — décompteur pasteur (renderer opérateur)', () => {
  it('publie et expose le dernier état', () => {
    publishReturnTimer({ text: '10:00', label: 'Compte à rebours' })
    expect(getReturnTimer()).toEqual({ text: '10:00', label: 'Compte à rebours' })
    publishReturnTimer(null)
    expect(getReturnTimer()).toBeNull()
  })

  it('amorce un abonné avec l’état courant puis le notifie des changements', () => {
    publishReturnTimer({ text: '05:00' })
    const seen: (unknown)[] = []
    const off = subscribeReturnTimer((t) => seen.push(t))
    expect(seen).toEqual([{ text: '05:00' }]) // amorçage immédiat
    publishReturnTimer({ text: '04:59' })
    expect(seen[1]).toEqual({ text: '04:59' })
    off()
    publishReturnTimer({ text: '04:58' })
    expect(seen).toHaveLength(2) // plus de notification après désabonnement
  })
})

describe('createLatestBus — dernière valeur partagée dans le renderer', () => {
  it('amorce chaque abonné, notifie les suivants et respecte le désabonnement', () => {
    const bus = createLatestBus<string | null>(null)
    const first: (string | null)[] = []
    const off = bus.subscribe((value) => first.push(value))
    bus.publish('fond A')
    const second: (string | null)[] = []
    bus.subscribe((value) => second.push(value))
    off()
    bus.publish('fond B')
    expect(first).toEqual([null, 'fond A'])
    expect(second).toEqual(['fond A', 'fond B'])
    expect(bus.get()).toBe('fond B')
  })
})
