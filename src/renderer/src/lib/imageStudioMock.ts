import type { AiImageRequest, AiImageResult, AiImageSaveRequest, MediaItem } from '@shared/types'
import { validateImageRequest, validateComposition } from '@shared/imageStudio'
import { buildMockVisual } from './visuals'

export function createImageStudioMock(media: MediaItem[], storage?: Storage) {
  const key = 'ipl-visual-history-v1'
  let records: AiImageResult[] = []
  try { records = JSON.parse(storage?.getItem(key) || '[]') as AiImageResult[] } catch { /* Empty demo library. */ }
  if (!Array.isArray(records)) records = []
  const addMedia = (record: AiImageResult): void => {
    if (!media.some(item => item.id === record.mediaId)) media.push({ id: record.mediaId!, title: record.prompt, type: 'image', category: 'IA générées', color: '#1c2e4a', src: record.src })
  }
  records.forEach(addMedia)
  const persist = (record: AiImageResult): AiImageResult => {
    const result = { ...record, id: crypto.randomUUID(), createdAt: new Date().toISOString(), mediaId: Math.max(0, ...media.map(item => item.id)) + 1 }
    const next = [result, ...records]
    storage?.setItem(key, JSON.stringify(next))
    records = next
    addMedia(result)
    return structuredClone(result)
  }
  return {
    imageHistory: async (): Promise<AiImageResult[]> => structuredClone(records),
    archiveImage: async (id: string): Promise<boolean> => {
      const next = records.filter(item => item.id !== id)
      storage?.setItem(key, JSON.stringify(next))
      const removed = next.length !== records.length
      records = next
      return removed
    },
    imageData: async (id: number): Promise<string> => {
      const src = media.find(item => item.id === id)?.src
      if (!src) throw new Error('Image introuvable.')
      return src
    },
    generateImages: async (request: AiImageRequest): Promise<AiImageResult[]> => {
      const req = validateImageRequest(request)
      return Array.from({ length: req.count! }, () => persist({ ...buildMockVisual(req), model: 'mock-svg', operation: 'local' }))
    },
    saveImage: async (request: AiImageSaveRequest): Promise<AiImageResult> => {
      validateImageRequest(request)
      const parent = records.find(item => item.id === request.sourceId)
      if (request.sourceId && !parent) throw new Error('Visuel source introuvable.')
      return persist({ src: request.pngDataUrl, prompt: request.prompt, style: request.style, ratio: request.ratio, model: parent ? 'local-compositor' : 'mock-svg', parentId: parent?.id, operation: parent ? 'composition' : 'local', composition: request.composition ? validateComposition(request.composition) : undefined, rightsConfirmed: request.rightsConfirmed })
    }
  }
}
