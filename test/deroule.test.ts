import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { DerouleItem } from '@shared/types'

// Mock de l'API (BroadcastChannel/window indisponibles en environnement Node).
vi.mock('@/lib/api', () => ({
  api: { deroule: { document: vi.fn(), save: vi.fn() } }
}))

import { api } from '@/lib/api'
import { addToDeroule, derouleErrorKey, derouleIcon, updateDerouleItem } from '@/lib/deroule'

const document = api.deroule.document as ReturnType<typeof vi.fn>
const save = api.deroule.save as ReturnType<typeof vi.fn>
const current = { mockResolvedValue: (items: DerouleItem[]) => document.mockResolvedValue({ id: 7, title: 'Culte', date: '2026-10-19', items }) }

beforeEach(() => {
  vi.resetAllMocks()
  save.mockResolvedValue(undefined)
})

describe('addToDeroule', () => {
  it('ajoute un premier élément avec id 1 et order 1', async () => {
    current.mockResolvedValue([])
    await addToDeroule('Jean 3:16', 'verse')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][1]).toBe(7)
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
    const items: DerouleItem[] = [{ id: 1, order: 1, type: 'verse', label: 'a' }]
    current.mockResolvedValue(items)
    await updateDerouleItem(99, { label: 'X' })
    const saved = save.mock.calls[0][0] as DerouleItem[]
    expect(saved).toEqual(items)
  })

  it('transmet le service capturé et signale le rejet si le service a changé', async () => {
    current.mockResolvedValue([{ id: 1, order: 1, type: 'verse', label: 'a' }])
    save.mockRejectedValueOnce(new Error('Le déroulé courant a changé.'))
    await expect(updateDerouleItem(1, { label: 'B' })).rejects.toThrow('Le déroulé courant a changé.')
    expect(save).toHaveBeenCalledWith([expect.objectContaining({ label: 'B' })], 7)
  })
})

describe('derouleIcon', () => {
  it('donne l’icône des types déclarés et un repli pour les types hérités ou inconnus', () => {
    expect(derouleIcon('verse')).toBe('ti-book')
    expect(derouleIcon('black')).toBe('ti-square-x')
    expect(derouleIcon('text')).toBe('ti-file-text')
    expect(derouleIcon('passage')).toBe('ti-file-text')
    expect(derouleIcon('toString')).toBe('ti-file-text')
  })
})

describe('derouleErrorKey', () => {
  it('traduit le changement de déroulé et garde la clé générique pour toute autre erreur', () => {
    expect(derouleErrorKey(new Error('service-changed'), 'core.addPlanError')).toBe('deroule.serviceChanged')
    expect(derouleErrorKey(new Error('IPC failure'), 'core.addPlanError')).toBe('core.addPlanError')
    expect(derouleErrorKey('service-changed', 'app.updatePlanError')).toBe('app.updatePlanError')
  })
})

describe('déroulé — mutations concurrentes', () => {
  const deferred = <T,>() => {
    let resolve!: (value: T) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
    return { promise, resolve, reject }
  }

  it('conserve deux ajouts rapprochés puis une édition avec des identifiants distincts', async () => {
    let items: DerouleItem[] = []
    document.mockImplementation(async () => ({ id: 7, items: structuredClone(items) }))
    const started = deferred<void>()
    const release = deferred<void>()
    save.mockImplementation(async (next: DerouleItem[]) => {
      if (save.mock.calls.length === 1) { started.resolve(); await release.promise }
      items = structuredClone(next)
    })
    const first = addToDeroule('Strophe 1', 'song')
    const second = addToDeroule('Strophe 2', 'song')
    const edit = updateDerouleItem(1, { label: 'Strophe corrigée' })
    await started.promise
    expect(save).toHaveBeenCalledTimes(1)
    release.resolve()
    await Promise.all([first, second, edit])
    expect(items).toEqual([
      { id: 1, order: 1, type: 'song', label: 'Strophe corrigée', payload: undefined },
      { id: 2, order: 2, type: 'song', label: 'Strophe 2', payload: undefined }
    ])
  })

  it('rejette une action en attente si le service a changé depuis son clic', async () => {
    let serviceId = 7
    const release = deferred<void>()
    const started = deferred<void>()
    document.mockImplementation(async () => ({ id: serviceId, items: [] }))
    save.mockImplementationOnce(async () => { started.resolve(); await release.promise })
    const first = addToDeroule('Premier')
    const second = addToDeroule('En attente')
    // Erreur codée : l'appelant l'affiche via derouleErrorKey, jamais en français brut.
    const rejected = expect(second).rejects.toThrow('service-changed')
    await started.promise
    serviceId = 8
    release.resolve()
    await first
    await rejected
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][1]).toBe(7)
  })

  it('reprend la file après un échec de sauvegarde sans perdre la prochaine action', async () => {
    current.mockResolvedValue([])
    save.mockRejectedValueOnce(new Error('disk full'))
    const first = addToDeroule('Échec')
    const second = addToDeroule('Conservé')
    await expect(first).rejects.toThrow('disk full')
    await second
    expect(save).toHaveBeenLastCalledWith([expect.objectContaining({ id: 1, label: 'Conservé' })], 7)
  })

  it('capture immédiatement un échec de lecture même si une sauvegarde bloque la file', async () => {
    const started = deferred<void>()
    const release = deferred<void>()
    current.mockResolvedValue([])
    save.mockImplementationOnce(async () => { started.resolve(); await release.promise })
    const first = addToDeroule('Premier')
    await started.promise
    document.mockRejectedValueOnce(new Error('read failed'))
    const second = addToDeroule('Illisible')
    const rejected = expect(second).rejects.toThrow('read failed')
    release.resolve()
    await first
    await rejected
    await addToDeroule('Reprise')
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith([expect.objectContaining({ label: 'Reprise' })], 7)
  })
})
