import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, unlinkSync } from 'node:fs'
import { join, extname } from 'node:path'
import type { AiImageInputSnapshot, AiImageRequest, AiImageResult, AiImageSaveRequest, MediaItem, VisualRatio } from '../shared/types'
import { validateComposition, validateImageRequest } from '../shared/imageStudio'
import type { OpenAIImageInput, OpenAIImageData } from './openai'

interface Dependencies {
  directory: string
  listMedia(): MediaItem[]
  mediaPath(id: number): string | null
  insertMedia(files: { path: string; title: string }[]): MediaItem[]
  removeMedia(id: number): boolean
  labelMedia(id: number, rights: string): void
  /** Vérifie qu'une image se décode (sans recadrage ni encodage) ; lève sinon. */
  validate(bytes: Buffer): void
  normalize(bytes: Buffer, ratio: VisualRatio): Buffer
  generate(request: AiImageRequest, inputs: OpenAIImageInput[]): Promise<OpenAIImageData[]>
}

/** Metadata is stored separately from the library: hiding a variant never breaks a service using it. */
export function createImageStudio(db: DatabaseSync, deps: Dependencies) {
  db.exec(`CREATE TABLE IF NOT EXISTS visual_history (id TEXT PRIMARY KEY, media_id INTEGER NOT NULL, created_at TEXT NOT NULL, metadata_json TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0)`)
  const list = (): AiImageResult[] => (db.prepare('SELECT * FROM visual_history WHERE archived = 0 ORDER BY created_at DESC, rowid DESC').all() as { id: string; media_id: number; metadata_json: string }[]).map(row => {
    const path = deps.mediaPath(row.media_id)
    const missing = !path || !existsSync(path)
    return { ...JSON.parse(row.metadata_json), id: row.id, mediaId: row.media_id, src: missing ? '' : `media://m/${row.media_id}`, missing }
  })
  const input = (mediaId: number, role: OpenAIImageInput['role']): { snapshot: AiImageInputSnapshot; file: OpenAIImageInput } => {
    const media = deps.listMedia().find(item => item.id === mediaId)
    const path = deps.mediaPath(mediaId)
    if (!media || !['image', 'logo'].includes(media.type) || !path || !existsSync(path)) throw new Error('Une image source est introuvable. Réimporte-la dans Médias.')
    const ext = extname(path).toLowerCase()
    const mimeType = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' } as Record<string, string>)[ext]
    if (!mimeType || statSync(path).size > 20 * 1024 * 1024) throw new Error('Utilise une image PNG, JPEG ou WebP de moins de 20 Mo.')
    const bytes = readFileSync(path)
    // Decode before transmission: a renamed non-image file is never uploaded.
    deps.validate(bytes)
    return { snapshot: { mediaId, role, title: media.title, usageRights: media.usageRights || '' }, file: { bytes, mimeType, name: `reference-${mediaId}${ext}`, role } }
  }
  // Écrit un PNG déjà normalisé : generate() normalise tout le lot une seule fois, avant toute écriture.
  const persistNormalized = (normalized: Buffer, metadata: Omit<AiImageResult, 'src'>): AiImageResult => {
    if (!normalized.length) throw new Error('Image générée illisible.')
    const id = randomUUID(), createdAt = new Date().toISOString()
    mkdirSync(deps.directory, { recursive: true })
    const path = join(deps.directory, `${id}.png`)
    let mediaId: number | undefined
    try {
      writeFileSync(path, normalized, { flag: 'wx' })
      const media = deps.insertMedia([{ path, title: metadata.prompt }])[0]
      mediaId = media.id
      deps.labelMedia(media.id, metadata.model === 'local-compositor' || metadata.model === 'mock-svg' ? 'Composition locale ; droits des éléments source à vérifier' : `Généré par IA OpenAI (${metadata.model}) ; droits à vérifier`)
      const record = { ...metadata, id, createdAt, mediaId: media.id }
      db.prepare('INSERT INTO visual_history (id, media_id, created_at, metadata_json) VALUES (?, ?, ?, ?)').run(id, media.id, createdAt, JSON.stringify(record))
      return { ...record, src: media.src || `media://m/${media.id}` }
    } catch (error) {
      if (mediaId != null) deps.removeMedia(mediaId)
      if (existsSync(path)) unlinkSync(path)
      throw error
    }
  }
  const persist = (bytes: Buffer, metadata: Omit<AiImageResult, 'src'>): AiImageResult =>
    persistNormalized(deps.normalize(bytes, metadata.ratio), metadata)
  return {
    list,
    imageData(mediaId: number): string {
      const source = input(mediaId, 'style')
      return `data:${source.file.mimeType};base64,${Buffer.from(source.file.bytes).toString('base64')}`
    },
    archive(id: string): boolean { return db.prepare('UPDATE visual_history SET archived = 1 WHERE id = ?').run(id).changes > 0 },
    async generate(request: AiImageRequest): Promise<AiImageResult[]> {
      const req = validateImageRequest(request)
      const sources = (req.inputs ?? []).map(item => input(item.mediaId, item.role))
      const base = req.inputs?.find(item => item.role === 'base')
      const parent = base ? list().find(item => item.mediaId === base.mediaId) : undefined
      const generated = await deps.generate(req, sources.map(item => item.file))
      // Decode the whole batch before writing any variant.
      const validated = generated.map(img => ({ ...img, bytes: deps.normalize(img.bytes, img.ratio) }))
      const saved: AiImageResult[] = []
      try {
        for (const img of validated) saved.push(persistNormalized(img.bytes, { prompt: req.prompt, style: req.style, ratio: req.ratio, model: img.model, inputs: sources.map(item => item.snapshot), operation: base ? 'edit' : 'generate', parentId: parent?.id, rightsConfirmed: req.rightsConfirmed === true }))
        return saved
      } catch (error) {
        for (const record of saved) {
          db.prepare('DELETE FROM visual_history WHERE id = ?').run(record.id!)
          deps.removeMedia(record.mediaId!)
          const path = join(deps.directory, `${record.id}.png`)
          if (existsSync(path)) unlinkSync(path)
        }
        throw error
      }
    },
    save(request: AiImageSaveRequest): AiImageResult {
      validateImageRequest({ prompt: request.prompt, style: request.style, ratio: request.ratio })
      if (typeof request.pngDataUrl !== 'string' || request.pngDataUrl.length > 40 * 1024 * 1024 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(request.pngDataUrl)) throw new Error('La composition doit être une image PNG de moins de 30 Mo.')
      const parent = request.sourceId ? list().find(item => item.id === request.sourceId) : undefined
      if (request.sourceId && (!parent || parent.missing)) throw new Error('Le visuel source est introuvable.')
      const composition = request.composition ? validateComposition(request.composition) : undefined
      const inputs = [...(parent?.inputs ?? [])]
      if (composition?.logoMediaId) {
        if (!request.rightsConfirmed) throw new Error('Confirme les droits du logo avant de l’utiliser.')
        inputs.push({ ...input(composition.logoMediaId, 'style').snapshot, role: 'logo' })
      }
      return persist(Buffer.from(request.pngDataUrl.split(',')[1], 'base64'), {
        prompt: request.prompt.trim(), style: request.style, ratio: request.ratio, model: parent ? 'local-compositor' : 'mock-svg',
        parentId: parent?.id, inputs, composition, operation: parent ? 'composition' : 'local', rightsConfirmed: request.rightsConfirmed === true
      })
    }
  }
}
