import { describe, expect, it, vi } from 'vitest'
import type { AiImageResult, MediaItem } from '@shared/types'
import { createImageStudioMock } from '@/lib/imageStudioMock'

const KEY = 'ipl-visual-history-v1'
const PNG = `data:image/png;base64,${'A'.repeat(1_000)}`

/** Stockage limité en taille, comme le quota localStorage d'un navigateur. */
function quotaStorage(limit: number): Storage & { values: Map<string, string> } {
  const values = new Map<string, string>()
  return {
    values,
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      if (value.length > limit) throw new DOMException('quota', 'QuotaExceededError')
      values.set(key, value)
    }),
    removeItem: (key: string) => { values.delete(key) },
    clear: () => values.clear()
  }
}

const saved = (storage: Storage): AiImageResult[] => JSON.parse(storage.getItem(KEY) ?? '[]') as AiImageResult[]

describe('atelier visuels simulé (mode navigateur)', () => {
  it('continue de générer quand le quota de stockage est dépassé', async () => {
    const storage = quotaStorage(2_500)
    const studio = createImageStudioMock([] as MediaItem[], storage)
    for (let i = 0; i < 5; i++) {
      await expect(studio.saveImage({ pngDataUrl: PNG, prompt: `Visuel ${i}`, style: 'Sobre', ratio: '16:9' })).resolves.toMatchObject({ prompt: `Visuel ${i}` })
    }
    expect(await studio.imageHistory()).toHaveLength(5)
    const persisted = saved(storage)
    expect(persisted.length).toBeGreaterThan(0)
    expect(persisted.length).toBeLessThan(3)
    expect(persisted[0].prompt).toBe('Visuel 4')
  })

  it('ne persiste que les visuels les plus récents et les retrouve au rechargement', async () => {
    const storage = quotaStorage(Number.POSITIVE_INFINITY)
    const studio = createImageStudioMock([] as MediaItem[], storage)
    for (let i = 0; i < 4; i++) await studio.saveImage({ pngDataUrl: PNG, prompt: `Visuel ${i}`, style: 'Sobre', ratio: '16:9' })
    expect(saved(storage).map((item) => item.prompt)).toEqual(['Visuel 3', 'Visuel 2', 'Visuel 1'])

    const reloaded = createImageStudioMock([] as MediaItem[], storage)
    expect((await reloaded.imageHistory()).map((item) => item.prompt)).toEqual(['Visuel 3', 'Visuel 2', 'Visuel 1'])
    const [latest] = await reloaded.imageHistory()
    expect(await reloaded.archiveImage(latest.id!)).toBe(true)
    expect(saved(storage).map((item) => item.prompt)).toEqual(['Visuel 2', 'Visuel 1'])
  })

  it('reste utilisable si le stockage refuse toute écriture', async () => {
    const storage = quotaStorage(0)
    const studio = createImageStudioMock([] as MediaItem[], storage)
    await expect(studio.generateImages({ prompt: 'Lumière', style: 'Sobre', ratio: '1:1', count: 2 })).resolves.toHaveLength(2)
    expect(await studio.imageHistory()).toHaveLength(2)
    expect(storage.getItem(KEY)).toBeNull()
  })
})
