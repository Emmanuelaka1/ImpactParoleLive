import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import type { DatabaseSync as SqliteDatabase } from 'node:sqlite'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createPosterStore, createVideoPosterService, inspectPoster, isManagedPoster, MAX_PALETTE_IMAGE_BYTES, mediaImageDataUrl, paletteImageType,
  posterDataUrl, videoSource
} from '../src/main/mediaPosters'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
const directories: string[] = []
const databases = new Set<SqliteDatabase>()
const setup = () => {
  const root = mkdtempSync(join(tmpdir(), 'ipl-poster-test-'))
  directories.push(root)
  const dbPath = join(root, 'media.db')
  const db = new DatabaseSync(dbPath)
  databases.add(db)
  db.exec('CREATE TABLE media_files (id INTEGER PRIMARY KEY, type TEXT, file_path TEXT)')
  const source = join(root, 'video.webm')
  writeFileSync(source, 'fixture-video')
  db.prepare('INSERT INTO media_files VALUES (1, ?, ?)').run('video', source)
  const store = createPosterStore(db)
  const directory = join(root, 'video-posters')
  const capture = vi.fn().mockResolvedValue(PNG)
  const service = createVideoPosterService({ directory, store, capture })
  return { root, dbPath, db, source, store, directory, capture, service }
}
afterEach(() => {
  vi.useRealTimers()
  for (const db of databases) db.close()
  databases.clear()
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('vignettes vidéo persistantes', () => {
  it('migre une ancienne table sans perte, écrit un PNG local et réutilise le cache après réouverture', async () => {
    const fixture = setup()
    createPosterStore(fixture.db)
    await fixture.service.generate(1)
    const record = fixture.store.get(1)!
    expect(record.filePath).toBe(fixture.source)
    expect(record.posterPath).toMatch(/video-posters.*\.png$/)
    expect(readFileSync(record.posterPath!)).toEqual(PNG)
    expect(record.sourceKey).toMatch(/^[a-f0-9]{64}$/)
    expect(record.posterPath).not.toContain('data:')
    fixture.db.close(); databases.delete(fixture.db)
    const reopened = new DatabaseSync(fixture.dbPath)
    databases.add(reopened)
    const reopenedStore = createPosterStore(reopened)
    const capture = vi.fn()
    await createVideoPosterService({ directory: fixture.directory, store: reopenedStore, capture }).generate(1)
    expect(capture).not.toHaveBeenCalled()
    expect(inspectPoster(reopenedStore.get(1)!, fixture.directory)).toEqual({ path: record.posterPath, status: 'ready' })
  })

  it('déduplique les demandes du même média et sérialise celles de médias différents', async () => {
    const { db, source, store, directory } = setup()
    db.prepare('INSERT INTO media_files (id,type,file_path) VALUES (2,?,?)').run('video', source)
    let release!: (png: Buffer) => void
    const capture = vi.fn().mockImplementationOnce(() => new Promise<Buffer>((resolve) => { release = resolve })).mockResolvedValue(PNG)
    const service = createVideoPosterService({ directory, store, capture })
    const first = service.generate(1)
    expect(service.generate(1)).toBe(first)
    const second = service.generate(2)
    await vi.waitFor(() => expect(capture).toHaveBeenCalledTimes(1))
    release(PNG)
    await Promise.all([first, second])
    expect(capture).toHaveBeenCalledTimes(2)
    expect(store.get(1)?.posterPath).not.toBe(store.get(2)?.posterPath)
  })

  it('régénère un fichier de vignette absent et invalide le cache quand la vidéo change', async () => {
    const { service, capture, store, source, directory } = setup()
    await service.generate(1)
    const first = store.get(1)!
    rmSync(first.posterPath!)
    await service.generate(1)
    const second = store.get(1)!
    writeFileSync(source, 'une autre vidéo, plus longue')
    expect(inspectPoster(second, directory)).toEqual({})
    await service.generate(1)
    expect(capture).toHaveBeenCalledTimes(3)
    expect(store.get(1)?.sourceKey).not.toBe(first.sourceKey)
    expect(existsSync(second.posterPath!)).toBe(false)
  })

  it('mémorise un échec de codec et autorise une relance explicite', async () => {
    const { capture, service, store } = setup()
    capture.mockRejectedValueOnce(new Error('unsupported codec'))
    await service.generate(1)
    expect(store.get(1)).toMatchObject({ posterPath: null, error: 'decode-failed' })
    await service.generate(1)
    expect(capture).toHaveBeenCalledTimes(1)
    await service.generate(1, true)
    expect(capture).toHaveBeenCalledTimes(2)
    expect(store.get(1)?.error).toBeNull()
  })

  it('interrompt une capture bloquée puis libère la queue pour le média suivant', async () => {
    vi.useFakeTimers()
    const { db, source, store, directory } = setup()
    db.prepare('INSERT INTO media_files (id,type,file_path) VALUES (2,?,?)').run('video', source)
    let signal!: AbortSignal
    const capture = vi.fn().mockImplementationOnce((_path, abort: AbortSignal) => { signal = abort; return new Promise(() => {}) }).mockResolvedValue(PNG)
    const service = createVideoPosterService({ directory, store, capture, timeoutMs: 50 })
    const first = service.generate(1)
    const second = service.generate(2)
    await vi.advanceTimersByTimeAsync(51)
    await Promise.all([first, second])
    expect(signal.aborted).toBe(true)
    expect(store.get(1)?.error).toBe('timeout')
    expect(store.get(2)?.posterPath).toBeTruthy()
  })

  it.each(['https://example.com/video.mp4', 'file:///tmp/video.webm', '\\\\serveur\\partage\\video.mp4', '//serveur/partage/video.mp4', 'relative.webm'])('refuse la source non locale %s avant décodage', async (source) => {
    const fixture = setup()
    fixture.db.prepare('UPDATE media_files SET file_path = ? WHERE id = 1').run(source)
    await fixture.service.generate(1)
    expect(fixture.capture).not.toHaveBeenCalled()
    expect(fixture.store.get(1)?.posterPath).toBeNull()
    expect(() => videoSource(source)).toThrow()
  })

  it('se replie sur un fichier absent et ne capture ni image ni identifiant invalide', async () => {
    const { db, source, capture, service, store } = setup()
    rmSync(source)
    await service.generate(1)
    db.prepare('INSERT INTO media_files (id,type,file_path) VALUES (2,?,?)').run('image', source)
    await Promise.all([service.generate(2), service.generate(-1), service.generate(NaN), service.generate(999)])
    expect(capture).not.toHaveBeenCalled()
    expect(store.get(1)?.error).toBe('missing-or-non-local-source')
  })

  it('ne rattache pas une capture à un média supprimé ou remplacé pendant le décodage', async () => {
    const { capture, db, service, directory } = setup()
    capture.mockImplementationOnce(async () => { db.prepare('DELETE FROM media_files WHERE id = 1').run(); return PNG })
    await service.generate(1)
    expect(existsSync(directory)).toBe(false)
  })

  it('rejette une image de sortie invalide et ne supprime aucun fichier hors du cache', async () => {
    const { capture, service, store, source, directory } = setup()
    capture.mockResolvedValueOnce(Buffer.from('not a png'))
    await service.generate(1)
    expect(store.get(1)?.error).toBe('decode-failed')
    expect(isManagedPoster(source, directory)).toBe(false)
    service.remove(source)
    expect(existsSync(source)).toBe(true)
    await service.generate(1, true)
    service.remove(store.get(1)!.posterPath)
    expect(readdirSync(directory)).toEqual([])
  })

  it('relit une image de fond en data: URL pour sa palette : PNG, JPEG, WebP, GIF de 20 Mo au plus', () => {
    const { root } = setup()
    const image = (name: string, content: Buffer | string = PNG): string => {
      const path = join(root, name)
      writeFileSync(path, content)
      return path
    }
    expect(mediaImageDataUrl(image('fond.png'))).toBe(`data:image/png;base64,${PNG.toString('base64')}`)
    expect(mediaImageDataUrl(image('photo.JPG'))?.startsWith('data:image/jpeg;base64,')).toBe(true)
    expect(mediaImageDataUrl(image('fond.webp'))?.startsWith('data:image/webp;base64,')).toBe(true)
    expect(paletteImageType(image('anim.gif'))).toBe('image/gif')
    // Format que le canvas ne décode pas, fichier vide, absent, ou plus lourd que 20 Mo : null.
    expect(mediaImageDataUrl(image('scan.bmp'))).toBeNull()
    expect(mediaImageDataUrl(image('vide.png', ''))).toBeNull()
    expect(mediaImageDataUrl(join(root, 'absente.png'))).toBeNull()
    expect(mediaImageDataUrl(null)).toBeNull()
    const lourde = image('lourde.png')
    truncateSync(lourde, MAX_PALETTE_IMAGE_BYTES + 1)
    expect(paletteImageType(lourde)).toBeNull()
    expect(mediaImageDataUrl(lourde)).toBeNull()
  })

  it('relit une vignette en data: URL PNG pour la palette d’un thème, et rien d’autre', async () => {
    const { root, service, store } = setup()
    await service.generate(1)
    expect(posterDataUrl(store.get(1)!.posterPath)).toBe(`data:image/png;base64,${PNG.toString('base64')}`)
    // Absente, introuvable, pas un PNG ou trop grande : null, sans lever.
    expect(posterDataUrl(null)).toBeNull()
    expect(posterDataUrl(undefined)).toBeNull()
    expect(posterDataUrl(join(root, 'absente.png'))).toBeNull()
    const text = join(root, 'texte.png')
    writeFileSync(text, 'pas une image, mais assez longue pour passer la taille minimale')
    expect(posterDataUrl(text)).toBeNull()
    const huge = join(root, 'enorme.png')
    writeFileSync(huge, Buffer.concat([PNG, Buffer.alloc(2_000_000)]))
    expect(posterDataUrl(huge)).toBeNull()
  })
})
