import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { DerouleItem } from '@shared/types'

// Mock de l'API : un déroulé en mémoire, relu à chaque écriture comme le ferait la base.
vi.mock('@/lib/api', () => ({
  api: { deroule: { document: vi.fn(), save: vi.fn() } }
}))

import { api } from '@/lib/api'
import { addToDeroule, duplicateDerouleItem, moveDerouleItem, removeDerouleItem, subscribeDeroule } from '@/lib/deroule'

const document = api.deroule.document as ReturnType<typeof vi.fn>
const save = api.deroule.save as ReturnType<typeof vi.fn>
let stored: DerouleItem[] = []
const item = (id: number, label: string): DerouleItem => ({ id, order: id, type: 'verse', label })

beforeEach(() => {
  vi.resetAllMocks()
  stored = [item(1, 'A'), item(2, 'B'), item(3, 'C')]
  document.mockImplementation(async () => ({ id: 7, title: 'Culte', date: '2026-10-19', items: structuredClone(stored) }))
  save.mockImplementation(async (next: DerouleItem[]) => { stored = structuredClone(next) })
})

const labels = (): string[] => stored.map((entry) => entry.label)

describe('déroulé — mutations par id sur la liste relue', () => {
  it('déplace un élément d’un cran et renumérote', async () => {
    await moveDerouleItem(2, -1)
    expect(labels()).toEqual(['B', 'A', 'C'])
    expect(stored.map((entry) => entry.order)).toEqual([1, 2, 3])
    await moveDerouleItem(2, 1)
    expect(labels()).toEqual(['A', 'B', 'C'])
    expect(save).toHaveBeenLastCalledWith(expect.any(Array), 7)
  })

  it('laisse la liste intacte en bout de liste ou pour un id disparu', async () => {
    await moveDerouleItem(1, -1)
    await moveDerouleItem(3, 1)
    await moveDerouleItem(99, 1)
    expect(labels()).toEqual(['A', 'B', 'C'])
  })

  it('conserve un élément ajouté ailleurs entre l’affichage et l’action', async () => {
    // Le panneau affichait A, B, C ; un autre écran ajoute D avant le clic sur « Monter ».
    stored = [...stored, item(4, 'D')]
    await moveDerouleItem(3, -1)
    expect(labels()).toEqual(['A', 'C', 'B', 'D'])
  })

  it('duplique juste après l’original avec un nouvel id', async () => {
    await duplicateDerouleItem(1)
    expect(labels()).toEqual(['A', 'A', 'B', 'C'])
    expect(stored.map((entry) => entry.id)).toEqual([1, 4, 2, 3])
    expect(stored.map((entry) => entry.order)).toEqual([1, 2, 3, 4])
    await duplicateDerouleItem(99)
    expect(stored).toHaveLength(4)
  })

  it('supprime par id et renumérote', async () => {
    await removeDerouleItem(2)
    expect(labels()).toEqual(['A', 'C'])
    expect(stored.map((entry) => entry.order)).toEqual([1, 2])
  })

  it('sérialise des actions rapprochées au lieu d’en ignorer une', async () => {
    await Promise.all([moveDerouleItem(3, -1), moveDerouleItem(3, -1), duplicateDerouleItem(1)])
    expect(labels()).toEqual(['C', 'A', 'A', 'B'])
  })
})

describe('subscribeDeroule', () => {
  it('prévient les abonnés après chaque écriture réussie, jusqu’au désabonnement', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeDeroule(listener)
    await addToDeroule('Jean 3:16')
    await removeDerouleItem(1)
    expect(listener).toHaveBeenCalledTimes(2)
    save.mockRejectedValueOnce(new Error('disk full'))
    await expect(moveDerouleItem(2, 1)).rejects.toThrow('disk full')
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    await addToDeroule('Psaume 23')
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
