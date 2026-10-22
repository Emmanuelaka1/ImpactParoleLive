import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { DEFAULT_BACKGROUND_ASSETS, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR, defaultBackgroundSource } from '../src/shared/defaultBackgrounds'

const paths = vi.hoisted(() => ({ resources: '', profile: '' }))
vi.mock('electron', () => ({ app: {
  isPackaged: false,
  getAppPath: () => paths.resources,
  getPath: () => paths.profile
} }))
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})

import { closeDb, getMediaPath, initDb, insertMedia, removeMedia } from '../src/main/db'

describe('identifiants des médias', () => {
  let root = ''
  let database: DatabaseSync | undefined
  const reopen = (): DatabaseSync => {
    if (database?.isOpen) database.close()
    closeDb()
    database = initDb()
    return database
  }
  const importImage = (name: string): number => {
    const file = join(root, name)
    writeFileSync(file, '')
    const [media] = insertMedia([{ path: file, title: name }])
    return media.id
  }
  const highWater = (): unknown => database!.prepare("SELECT value FROM id_high_water WHERE name = 'media_files'").get()

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'impact-media-ids-'))
    paths.profile = join(root, 'profile')
    paths.resources = join(root, 'resources')
    mkdirSync(join(paths.resources, 'db'), { recursive: true })
    for (const file of ['schema_v1.sql', 'seed_v1.sql']) copyFileSync(resolve('db', file), join(paths.resources, 'db', file))
    const backgrounds = join(paths.resources, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR)
    mkdirSync(backgrounds, { recursive: true })
    for (const background of DEFAULT_BACKGROUND_ASSETS) writeFileSync(join(backgrounds, background.fileName), '')
  })

  afterEach(() => {
    if (database?.isOpen) database.close()
    database = undefined
    closeDb()
    if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-media-ids-`)) rmSync(root, { recursive: true, force: true })
  })

  it("ne réattribue jamais l'id du dernier média supprimé, même après réouverture de la base", () => {
    reopen()
    // Les fonds intégrés gardent les ids 1..20 ; le plafond suit.
    expect(highWater()).toEqual({ value: DEFAULT_BACKGROUND_ASSETS.length })
    importImage('bon.png')
    const wrong = importImage('erreur.png')
    expect(removeMedia(wrong)).toBe(true)
    const right = importImage('bonne.png')
    expect(right).toBe(wrong + 1)
    // Une ancienne référence media://m/<id> ne désigne plus aucun fichier.
    expect(getMediaPath(wrong)).toBeNull()

    expect(removeMedia(right)).toBe(true)
    reopen()
    expect(highWater()).toEqual({ value: right })
    const next = importImage('suivante.png')
    expect(next).toBe(right + 1)
    expect(getMediaPath(right)).toBeNull()
  })

  it('réinsère un fond intégré supprimé sous un nouvel id', () => {
    const last = DEFAULT_BACKGROUND_ASSETS[DEFAULT_BACKGROUND_ASSETS.length - 1]
    const backgroundId = (db: DatabaseSync): number =>
      (db.prepare('SELECT media_file_id AS id FROM image_assets WHERE source = ?').get(defaultBackgroundSource(last.fileName)) as { id: number }).id
    const before = backgroundId(reopen())
    expect(before).toBe(DEFAULT_BACKGROUND_ASSETS.length)
    expect(removeMedia(before)).toBe(true)
    // Le lancement suivant le réinsère (seedDefaultBackgrounds) au-delà du plafond.
    expect(backgroundId(reopen())).toBe(before + 1)
    expect(getMediaPath(before)).toBeNull()
  })

  it("initialise le plafond d'un ancien profil au plus grand id existant", () => {
    const db = reopen()
    const kept = importImage('conservee.png')
    const removed = importImage('supprimee.png')
    // Profil antérieur au plafond : la table n'existe pas encore.
    db.exec('DROP TABLE id_high_water')
    db.prepare('DELETE FROM media_files WHERE id = ?').run(removed)
    reopen()
    expect(highWater()).toEqual({ value: kept })
    expect(importImage('nouvelle.png')).toBe(kept + 1)
    // Le lancement suivant ne réécrit rien.
    expect(reopen().prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
  })
})
