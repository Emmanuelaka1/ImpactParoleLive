import type { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export interface PosterRecord {
  id: number
  type: string
  filePath: string
  posterPath: string | null
  sourceKey: string | null
  error: string | null
}
export interface PosterResult { posterPath: string | null; sourceKey: string | null; error: string | null }
export interface PosterStore {
  get: (id: number) => PosterRecord | null
  save: (id: number, filePath: string, result: PosterResult) => boolean
}

/** Migration et accès isolés pour vérifier la persistance sans lancer Electron. */
export function createPosterStore(db: DatabaseSync): PosterStore {
  const columns = new Set((db.prepare('PRAGMA table_info(media_files)').all() as { name: string }[]).map((column) => column.name))
  for (const name of ['thumbnail_path', 'thumbnail_source_key', 'thumbnail_error']) {
    if (!columns.has(name)) db.exec(`ALTER TABLE media_files ADD COLUMN ${name} TEXT`)
  }
  return {
    get(id) {
      return db.prepare(`SELECT id, type, file_path AS filePath, thumbnail_path AS posterPath,
        thumbnail_source_key AS sourceKey, thumbnail_error AS error FROM media_files WHERE id = ?`).get(id) as unknown as PosterRecord | undefined ?? null
    },
    save(id, filePath, result) {
      return db.prepare(`UPDATE media_files SET thumbnail_path = ?, thumbnail_source_key = ?, thumbnail_error = ?
        WHERE id = ? AND type = 'video' AND file_path = ?`).run(result.posterPath, result.sourceKey, result.error, id, filePath).changes > 0
    }
  }
}

export const isLocalMediaPath = (path: string): boolean => isAbsolute(path) && !/^(?:\\\\|\/\/|[a-z][a-z\d+.-]*:\/\/)/i.test(path)
export function videoSource(path: string): { path: string; key: string } {
  if (!isLocalMediaPath(path)) throw new Error('non-local-source')
  const canonical = realpathSync(path)
  if (!isLocalMediaPath(canonical)) throw new Error('non-local-source')
  const stat = statSync(canonical)
  if (!stat.isFile() || !stat.size) throw new Error('missing-source')
  return { path: canonical, key: createHash('sha256').update(JSON.stringify([canonical, stat.size, stat.mtimeMs])).digest('hex') }
}

export function isManagedPoster(path: string | null, directory: string): path is string {
  if (!path || !isAbsolute(path)) return false
  const child = relative(resolve(directory), resolve(path))
  return !!child && !child.startsWith(`..${sep}`) && child !== '..' && !isAbsolute(child) && /^[\w-]+\.png$/.test(child)
}

export function inspectPoster(record: PosterRecord, directory: string): { path?: string; status?: 'ready' | 'unavailable' } {
  if (record.type !== 'video') return {}
  try {
    const source = videoSource(record.filePath)
    if (record.sourceKey !== source.key) return {}
    if (isManagedPoster(record.posterPath, directory) && existsSync(record.posterPath)) return { path: record.posterPath, status: 'ready' }
    if (record.error) return { status: 'unavailable' }
    return {}
  } catch { return { status: 'unavailable' } }
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
/** Taille maximale d'une vignette acceptée à l'écriture (cf. createVideoPosterService). */
const MAX_POSTER_BYTES = 2_000_000

/**
 * Vignette PNG en data: URL (palette d'un thème tirée d'une vidéo), ou null : chemin absent,
 * fichier illisible, trop grand ou qui n'est pas un PNG. Le chemin vient de `inspectPoster`
 * (dossier des vignettes géré par l'application), jamais du renderer.
 */
export function posterDataUrl(path: string | null | undefined): string | null {
  if (!path) return null
  try {
    // Taille contrôlée avant la lecture : un fichier démesuré n'est jamais chargé en mémoire.
    const { size } = statSync(path)
    if (size < 24 || size > MAX_POSTER_BYTES) return null
    const png = readFileSync(path)
    if (png.length > MAX_POSTER_BYTES || !png.subarray(0, 8).equals(PNG_SIGNATURE)) return null
    return `data:image/png;base64,${png.toString('base64')}`
  } catch {
    return null
  }
}

/** Images de la médiathèque dont la régie lit la palette : le canvas décode ces formats depuis une data: URL. */
const PALETTE_IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif'
}
export const MAX_PALETTE_IMAGE_BYTES = 20 * 1024 * 1024

/** Type MIME d'une image dont la palette est lisible (format connu, 20 Mo au plus), ou null. */
export function paletteImageType(path: string | null | undefined): string | null {
  if (!path) return null
  const mime = PALETTE_IMAGE_TYPES[extname(path).toLowerCase()]
  if (!mime) return null
  try {
    const { size } = statSync(path)
    return size > 0 && size <= MAX_PALETTE_IMAGE_BYTES ? mime : null
  } catch {
    return null
  }
}

/**
 * Image de la médiathèque en data: URL : une image `media://` « teinterait » le canvas de la régie,
 * pas une data: URL. Taille contrôlée avant lecture ; null si absente, trop lourde ou d'un autre format.
 */
export function mediaImageDataUrl(path: string | null | undefined): string | null {
  const mime = paletteImageType(path)
  if (!mime || !path) return null
  try {
    const bytes = readFileSync(path)
    if (bytes.length === 0 || bytes.length > MAX_PALETTE_IMAGE_BYTES) return null
    return `data:${mime};base64,${bytes.toString('base64')}`
  } catch {
    return null
  }
}

function removeManagedPoster(path: string | null, directory: string): void {
  if (isManagedPoster(path, directory)) {
    try { unlinkSync(path) } catch { /* fichier déjà absent ou momentanément ouvert */ }
  }
}

/** Une seule capture active ; les demandes du même média partagent leur promesse. */
export function createVideoPosterService(options: {
  directory: string
  store: PosterStore
  capture: (path: string, signal: AbortSignal) => Promise<Buffer>
  timeoutMs?: number
}) {
  const { directory, store, capture, timeoutMs = 12_000 } = options
  let tail: Promise<unknown> = Promise.resolve()
  const pending = new Map<number, Promise<void>>()
  const controllers = new Set<AbortController>()
  let stopped = false

  const generate = (id: number, retry = false): Promise<void> => {
    if (!Number.isSafeInteger(id) || id <= 0 || stopped) return Promise.resolve()
    const existing = pending.get(id)
    if (existing) return existing
    const work = tail.then(async () => {
      if (stopped) return
      const record = store.get(id)
      if (!record || record.type !== 'video') return
      const cached = inspectPoster(record, directory)
      if (!retry && (cached.status === 'ready' || (cached.status === 'unavailable' && record.sourceKey))) return
      let source: ReturnType<typeof videoSource>
      try { source = videoSource(record.filePath) }
      catch {
        store.save(id, record.filePath, { posterPath: null, sourceKey: null, error: 'missing-or-non-local-source' })
        return
      }
      const controller = new AbortController()
      controllers.add(controller)
      let timer: ReturnType<typeof setTimeout> | undefined
      let output: string | null = null
      try {
        const png = await Promise.race([
          capture(source.path, controller.signal),
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => { reject(new Error('poster-timeout')); controller.abort() }, timeoutMs)
          })
        ])
        if (stopped || controller.signal.aborted) return
        if (png.length < 24 || png.length > 2_000_000 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
          png.readUInt32BE(16) < 1 || png.readUInt32BE(16) > 640 || png.readUInt32BE(20) < 1 || png.readUInt32BE(20) > 360) throw new Error('invalid-poster')
        // Une vidéo remplacée/supprimée pendant le décodage ne reçoit pas une image périmée.
        if (videoSource(record.filePath).key !== source.key || store.get(id)?.filePath !== record.filePath) return
        mkdirSync(directory, { recursive: true })
        output = join(directory, `${id}-${source.key.slice(0, 16)}-${randomUUID()}.png`)
        // Le nom est inédit ; le fichier n'est exposé qu'après l'écriture complète et la mise à jour SQLite.
        writeFileSync(output, png, { flag: 'wx' })
        if (!store.save(id, record.filePath, { posterPath: output, sourceKey: source.key, error: null })) {
          removeManagedPoster(output, directory)
          return
        }
        removeManagedPoster(record.posterPath, directory)
      } catch (error) {
        if (output) removeManagedPoster(output, directory)
        if (!stopped) store.save(id, record.filePath, {
          posterPath: null, sourceKey: source.key,
          error: error instanceof Error && error.message === 'poster-timeout' ? 'timeout' : 'decode-failed'
        })
      } finally {
        if (timer) clearTimeout(timer)
        controllers.delete(controller)
        controller.abort()
      }
    })
    pending.set(id, work)
    tail = work.catch(() => undefined)
    void work.finally(() => { pending.delete(id) }).catch(() => undefined)
    return work
  }
  return {
    generate,
    remove(path: string | null): void { removeManagedPoster(path, directory) },
    stop(): void { stopped = true; controllers.forEach((controller) => controller.abort()) }
  }
}
