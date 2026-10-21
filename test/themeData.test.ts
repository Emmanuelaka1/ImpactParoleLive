import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { CustomTheme, MediaItem } from '../src/shared/types'

// Thèmes de l'utilisateur et usage des fonds sur une vraie base SQLite, dans un profil temporaire.
const paths = vi.hoisted(() => ({ resources: '', profile: '' }))
vi.mock('electron', () => ({ app: {
  isPackaged: false,
  getAppPath: () => paths.resources,
  getPath: () => paths.profile
} }))
// Vite 5 does not classify the newer node:sqlite builtin; delegate to Node.
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})

import {
  closeDb,
  getSettingsView,
  initDb,
  insertMedia,
  listMedia,
  mostUsedBackground,
  recordBackgroundUse,
  removeMedia,
  saveSettings
} from '../src/main/db'
import { videoSource } from '../src/main/mediaPosters'

const { DatabaseSync: NativeDatabase } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const bordeaux: CustomTheme = {
  id: 'a1',
  name: 'Bordeaux',
  base: 'Studio',
  vars: { '--accent': '#c2185b', '--p-shadow': '0 2px 18px rgba(0,0,0,.6)' },
  source: { mediaId: 3, title: 'Bordeaux Lueur Sphérique' }
}
const nuit: CustomTheme = { id: 'b2', name: 'Nuit', base: 'Daylight', vars: { '--bg': '#0b1020' } }

let root = ''
let database: DatabaseSync

const columns = (db: DatabaseSync, table: string): string[] =>
  (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((column) => column.name)
const usage = (mediaId: number): { count: number; usedAt: string | null } | undefined =>
  database.prepare('SELECT projection_count AS count, last_used_at AS usedAt FROM media_usage WHERE media_id = ?')
    .get(mediaId) as { count: number; usedAt: string | null } | undefined
const reopen = (): DatabaseSync => {
  closeDb()
  database = initDb()
  return database
}

/** Image de la médiathèque (fichier réel) ; `createdAt` fixe l'ordre de listMedia. */
function addMedia(fileName: string, createdAt: string, content = 'image'): MediaItem {
  const file = join(root, 'medias', fileName)
  writeFileSync(file, content)
  const [item] = insertMedia([{ path: file, title: fileName }])
  database.prepare('UPDATE media_files SET created_at = ? WHERE id = ?').run(createdAt, item.id)
  return item
}

/** Vignette de vidéo valide pour listMedia : fichier PNG géré et clé de la source à jour. */
function givePoster(video: MediaItem): void {
  const directory = join(paths.profile, 'video-posters')
  mkdirSync(directory, { recursive: true })
  const poster = join(directory, `${video.id}-vignette.png`)
  writeFileSync(poster, 'png')
  const filePath = (database.prepare('SELECT file_path AS filePath FROM media_files WHERE id = ?').get(video.id) as { filePath: string }).filePath
  database.prepare('UPDATE media_files SET thumbnail_path = ?, thumbnail_source_key = ? WHERE id = ?')
    .run(poster, videoSource(filePath).key, video.id)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'impact-theme-data-'))
  paths.profile = join(root, 'profile')
  paths.resources = join(root, 'resources')
  mkdirSync(join(paths.resources, 'db'), { recursive: true })
  mkdirSync(join(root, 'medias'))
  for (const file of ['schema_v1.sql', 'seed_v1.sql']) copyFileSync(resolve('db', file), join(paths.resources, 'db', file))
  // Sans les fichiers des fonds intégrés, la médiathèque ne contient que les médias du test.
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  database = initDb()
})

afterEach(() => {
  closeDb()
  vi.restoreAllMocks()
  // Only the test's own mkdtemp directory is eligible for cleanup.
  if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-theme-data-`)) rmSync(root, { recursive: true, force: true })
})

describe('thèmes de l’utilisateur : persistance', () => {
  it('adds the theme column and the usage table to an older base, idempotently and without losing data', () => {
    const image = addMedia('fond.png', '2026-01-01T00:00:00.000Z')
    database.exec('DROP TABLE media_usage')
    database.exec('ALTER TABLE app_settings DROP COLUMN custom_themes')
    expect(columns(database, 'app_settings')).not.toContain('custom_themes')

    reopen()
    expect(columns(database, 'app_settings')).toContain('custom_themes')
    expect(columns(database, 'media_usage')).toEqual(['media_id', 'projection_count', 'last_used_at'])
    expect(getSettingsView().customThemes).toEqual([])
    saveSettings({ customThemes: [bordeaux] })
    expect(recordBackgroundUse(image.id)).toBe(true)

    // Relance suivante : aucune écriture, données conservées.
    reopen()
    expect(database.prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
    expect(getSettingsView().customThemes).toEqual([bordeaux])
    expect(usage(image.id)?.count).toBe(1)
  })

  it('reads an unreadable or invalid stored list as an empty one, keeping only well-formed themes', () => {
    const store = (value: string | null): void => {
      database.prepare('UPDATE app_settings SET custom_themes = ? WHERE id = 1').run(value)
    }
    for (const value of ['{pas du json', 'null', '{"id":"a1"}', '42', '', null]) {
      store(value)
      expect(getSettingsView().customThemes, String(value)).toEqual([])
    }

    store(JSON.stringify([
      bordeaux,
      { id: 'sans-nom', base: 'Studio', vars: {} },
      { ...nuit, id: 'externe', vars: { '--bg': 'url(https://exemple.test/x.png)' } },
      { ...nuit, id: 'variable', vars: { accent: '#fff' } },
      { ...bordeaux, name: 'Doublon' },
      'Studio',
      nuit
    ]))
    expect(getSettingsView().customThemes).toEqual([bordeaux, nuit])

    // Un autre réglage n'écrase pas la liste enregistrée, même endommagée.
    store('{pas du json')
    expect(saveSettings({ verseLineBreak: true })).toMatchObject({ verseLineBreak: true, customThemes: [] })
    expect(database.prepare('SELECT custom_themes AS json FROM app_settings WHERE id = 1').get()).toEqual({ json: '{pas du json' })
  })

  it('replaces the list only when the patch carries it, and keeps it across launches', () => {
    expect(saveSettings({ customThemes: [bordeaux, nuit], theme: 'custom:a1' })).toMatchObject({ theme: 'custom:a1', customThemes: [bordeaux, nuit] })
    expect(saveSettings({ verseLineBreak: true, theme: 'custom:b2' })).toMatchObject({ theme: 'custom:b2', customThemes: [bordeaux, nuit] })
    reopen()
    expect(getSettingsView()).toMatchObject({ theme: 'custom:b2', verseLineBreak: true, customThemes: [bordeaux, nuit] })

    expect(saveSettings({ customThemes: [nuit] }).customThemes).toEqual([nuit])
    expect(saveSettings({ customThemes: [] }).customThemes).toEqual([])
    // Doublons d'identifiant écartés dès l'enregistrement.
    expect(saveSettings({ customThemes: [nuit, { ...nuit, name: 'Copie' }] }).customThemes).toEqual([nuit])
  })

  it('falls back to Studio when the active custom theme leaves the list without a new theme', () => {
    saveSettings({ customThemes: [bordeaux, nuit], theme: 'custom:a1' })
    expect(saveSettings({ customThemes: [nuit] })).toMatchObject({ theme: 'Studio', customThemes: [nuit] })

    // Thème encore présent, ou thème intégré : conservé.
    saveSettings({ theme: 'custom:b2' })
    expect(saveSettings({ customThemes: [bordeaux, nuit] }).theme).toBe('custom:b2')
    saveSettings({ theme: 'Daylight' })
    expect(saveSettings({ customThemes: [] }).theme).toBe('Daylight')

    // Nouveau thème fourni avec la liste : il l'emporte, sauf s'il désigne un thème absent de cette liste.
    expect(saveSettings({ customThemes: [bordeaux], theme: 'custom:a1' }).theme).toBe('custom:a1')
    expect(saveSettings({ customThemes: [nuit], theme: 'Daylight' }).theme).toBe('Daylight')
    expect(saveSettings({ customThemes: [nuit], theme: 'custom:a1' }).theme).toBe('Studio')
    // Sans liste dans le correctif, le thème demandé est vérifié sur la liste enregistrée.
    expect(saveSettings({ theme: 'custom:b2' }).theme).toBe('custom:b2')
    expect(saveSettings({ theme: 'custom:a1' }).theme).toBe('Studio')
    expect(saveSettings({ theme: 'Daylight' }).theme).toBe('Daylight')
    const stored = (): unknown => database.prepare('SELECT active_theme AS theme FROM app_settings WHERE id = 1').get()
    expect(saveSettings({ theme: 'custom:inconnu', verseLineBreak: true })).toMatchObject({ theme: 'Studio', verseLineBreak: true })
    expect(stored()).toEqual({ theme: 'Studio' })
  })

  it('reads an active custom theme whose stored entry is missing or unreadable as Studio', () => {
    saveSettings({ customThemes: [bordeaux, nuit], theme: 'custom:a1' })
    const setColumn = database.prepare('UPDATE app_settings SET custom_themes = ? WHERE id = 1')
    // Entrée endommagée (variable hors format) : le thème qui la désignait n'est plus servi.
    setColumn.run(JSON.stringify([{ ...bordeaux, vars: { accent: '#fff' } }, nuit]))
    expect(getSettingsView()).toMatchObject({ theme: 'Studio', customThemes: [nuit] })
    setColumn.run('{pas du json')
    expect(getSettingsView()).toMatchObject({ theme: 'Studio', customThemes: [] })
    // Liste relisible : la référence enregistrée redevient valable.
    setColumn.run(JSON.stringify([bordeaux]))
    expect(getSettingsView().theme).toBe('custom:a1')
    // Un autre réglage enregistré pendant que la liste est illisible n'y garde pas de référence morte.
    setColumn.run('{pas du json')
    saveSettings({ verseLineBreak: true })
    setColumn.run(JSON.stringify([bordeaux]))
    expect(getSettingsView().theme).toBe('Studio')
  })
})

describe('usage des fonds', () => {
  it('counts each application and forgets the usage of a removed medium', () => {
    const image = addMedia('fond.png', '2026-01-01T00:00:00.000Z')
    expect(usage(image.id)).toBeUndefined()
    expect(recordBackgroundUse(image.id)).toBe(true)
    const first = usage(image.id)
    expect(first?.count).toBe(1)
    expect(first?.usedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
    expect(recordBackgroundUse(image.id)).toBe(true)
    expect(usage(image.id)?.count).toBe(2)

    // Média inconnu : rien n'est écrit, sans erreur de clé étrangère.
    expect(recordBackgroundUse(9_999)).toBe(false)
    expect(usage(9_999)).toBeUndefined()

    expect(removeMedia(image.id)).toBe(true)
    expect(usage(image.id)).toBeUndefined()
  })

  it('does not wait for the write lock of another connection, and keeps waiting for the other writes', () => {
    const image = addMedia('fond.png', '2026-01-01T00:00:00.000Z')
    // Autre connexion qui tient le verrou d'écriture, comme le worker d'import des Bibles au premier lancement.
    const importer = new NativeDatabase(join(paths.profile, 'impactparolelive.db'))
    try {
      importer.exec('BEGIN IMMEDIATE')
      const started = Date.now()
      expect(() => recordBackgroundUse(image.id)).toThrow(/locked|busy/i)
      expect(Date.now() - started).toBeLessThan(1_000)
      importer.exec('COMMIT')
    } finally {
      importer.close()
    }
    // Les autres écritures du processus principal attendent toujours le verrou.
    expect(database.prepare('PRAGMA busy_timeout').get()).toEqual({ timeout: 5_000 })
    expect(recordBackgroundUse(image.id)).toBe(true)
    expect(usage(image.id)?.count).toBe(1)
  })

  it('ranks by application count, then by the most recent use, among images and videos with a poster', () => {
    const lumiere = addMedia('lumiere.png', '2026-01-01T00:00:00.000Z')
    const vague = addMedia('vague.png', '2026-01-02T00:00:00.000Z')
    const boucle = addMedia('boucle.mp4', '2026-01-03T00:00:00.000Z', 'video')
    const perdue = addMedia('perdue.png', '2026-01-04T00:00:00.000Z')
    recordBackgroundUse(lumiere.id)
    recordBackgroundUse(vague.id)
    recordBackgroundUse(vague.id)
    expect(mostUsedBackground()?.id).toBe(vague.id)

    // Égalité : l'usage le plus récent l'emporte.
    recordBackgroundUse(lumiere.id)
    const usedAt = database.prepare('UPDATE media_usage SET last_used_at = ? WHERE media_id = ?')
    usedAt.run('2026-03-01T10:00:00.000Z', lumiere.id)
    usedAt.run('2026-02-01T10:00:00.000Z', vague.id)
    expect(mostUsedBackground()?.id).toBe(lumiere.id)

    // Plus utilisées mais sans couleurs lisibles : vidéo sans vignette, image dont le fichier a disparu.
    for (let i = 0; i < 5; i++) {
      recordBackgroundUse(boucle.id)
      recordBackgroundUse(perdue.id)
    }
    rmSync(join(root, 'medias', 'perdue.png'))
    expect(mostUsedBackground()?.id).toBe(lumiere.id)

    // Image d'un format dont on ne lit pas la palette (BMP) : écartée même si elle est la plus utilisée.
    const scan = addMedia('scan.bmp', '2026-01-05T00:00:00.000Z')
    for (let i = 0; i < 9; i++) recordBackgroundUse(scan.id)
    expect(mostUsedBackground()?.id).toBe(lumiere.id)

    givePoster(boucle)
    const video = mostUsedBackground()
    expect(video).toMatchObject({ id: boucle.id, type: 'video' })
    expect(video?.poster).toMatch(new RegExp(`^media://poster/${boucle.id}\\?v=`))
  })

  it('falls back to the projection default, then the home default, then the first image of the library', () => {
    const ancienne = addMedia('ancienne.png', '2026-01-01T00:00:00.000Z')
    const recente = addMedia('recente.png', '2026-02-01T00:00:00.000Z')
    const accueil = addMedia('accueil.png', '2026-01-15T00:00:00.000Z')
    const clip = addMedia('clip.mp4', '2026-03-01T00:00:00.000Z', 'video')
    expect(listMedia()[0].id).toBe(clip.id)

    // Première image dans l'ordre de la médiathèque (les vidéos ne sont pas candidates à ce stade).
    expect(mostUsedBackground()?.id).toBe(recente.id)

    saveSettings({ defaultHomeBackgroundId: accueil.id })
    expect(mostUsedBackground()?.id).toBe(accueil.id)
    saveSettings({ defaultProjectionBackgroundId: ancienne.id })
    expect(mostUsedBackground()?.id).toBe(ancienne.id)

    // Fond de projection sans couleurs lisibles (vidéo sans vignette) : fond de l'accueil.
    saveSettings({ defaultProjectionBackgroundId: clip.id })
    expect(mostUsedBackground()?.id).toBe(accueil.id)
    givePoster(clip)
    expect(mostUsedBackground()?.id).toBe(clip.id)

    // Historique sans fond exploitable : mêmes replis.
    rmSync(join(root, 'medias', 'recente.png'))
    recordBackgroundUse(recente.id)
    expect(mostUsedBackground()?.id).toBe(clip.id)

    // L'historique, dès qu'il désigne un fond exploitable, passe avant les réglages.
    recordBackgroundUse(ancienne.id)
    expect(mostUsedBackground()?.id).toBe(ancienne.id)
  })

  it('returns null when the library holds no image and no video with a poster', () => {
    expect(mostUsedBackground()).toBeNull()
    const clip = addMedia('clip.mp4', '2026-01-01T00:00:00.000Z', 'video')
    recordBackgroundUse(clip.id)
    saveSettings({ defaultProjectionBackgroundId: clip.id, defaultHomeBackgroundId: clip.id })
    expect(mostUsedBackground()).toBeNull()
  })
})
