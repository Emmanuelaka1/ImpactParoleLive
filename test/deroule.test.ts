import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { DerouleItem } from '@shared/types'

// Mock de l'API (BroadcastChannel/window indisponibles en environnement Node).
vi.mock('@/lib/api', () => ({
  api: { deroule: { current: vi.fn(), save: vi.fn() } }
}))

import { api } from '@/lib/api'
import { addToDeroule, updateDerouleItem } from '@/lib/deroule'

const current = api.deroule.current as ReturnType<typeof vi.fn>
const save = api.deroule.save as ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.clearAllMocks()
})

describe('addToDeroule', () => {
  it('ajoute un premier élément avec id 1 et order 1', async () => {
    current.mockResolvedValue([])
    await addToDeroule('Jean 3:16', 'verse')
    expect(save).toHaveBeenCalledTimes(1)
    const saved = save.mock.calls[0][0] as DerouleItem[]
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ id: 1, order: 1, type: 'verse', label: 'Jean 3:16' })
  })

  it('calcule le prochain id (max + 1) et place l’élément en fin', async () => {
    current.mockResolvedValue([
      { id: 3, order: 1, type: 'verse', label: 'a' },
      { id: 5, order: 2, type: 'song', label: 'b' }
    ])
    const payload = { kind: 'verse', text: 'Car Dieu…', reference: 'Jean 3:16' } as const
    await addToDeroule('Jean 3:16', 'verse', payload)
    const saved = save.mock.calls[0][0] as DerouleItem[]
    expect(saved).toHaveLength(3)
    expect(saved[2]).toMatchObject({ id: 6, order: 3, label: 'Jean 3:16', payload })
  })

  it('utilise le type "verse" par défaut', async () => {
    current.mockResolvedValue([])
    await addToDeroule('Texte libre')
    const saved = save.mock.calls[0][0] as DerouleItem[]
    expect(saved[0].type).toBe('verse')
  })
})

describe('updateDerouleItem', () => {
  it('met à jour uniquement l’élément ciblé par id', async () => {
    current.mockResolvedValue([
      { id: 1, order: 1, type: 'verse', label: 'a' },
      { id: 2, order: 2, type: 'song', label: 'b' }
    ])
    await updateDerouleItem(2, { label: 'B' })
    const saved = save.mock.calls[0][0] as DerouleItem[]
    expect(saved[0].label).toBe('a')
    expect(saved[1].label).toBe('B')
  })

  it('laisse la liste inchangée si l’id est absent', async () => {
    const items = [{ id: 1, order: 1, type: 'verse', label: 'a' }]
    current.mockResolvedValue(items)
    await updateDerouleItem(99, { label: 'X' })
    const saved = save.mock.calls[0][0] as DerouleItem[]
    expect(saved).toEqual(items)
  })
})
