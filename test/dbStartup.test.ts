import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import type { DatabaseSync } from 'node:sqlite'
import { DEFAULT_BACKGROUND_ASSETS, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR, defaultBackgroundSource } from '../src/shared/defaultBackgrounds'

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

import { importBible, initDb, listBooks, searchReference, searchVerses } from '../src/main/db'
import { BUNDLED_BIBLE_CODES } from '../src/shared/bibleCatalog'
const { DatabaseSync: NativeDatabase } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

describe('database startup', () => {
  let root = ''
  let database: DatabaseSync | undefined
  const verses = Array.from({ length: 1000 }, (_, index) => ({
    osis: 'JHN', chapter: Math.floor(index / 25) + 1, verse: index % 25 + 1,
    text: `Texte de test amour et foi numéro ${index + 1}`
  }))

  const reopen = (): DatabaseSync => {
    database?.close()
    database = initDb()
    return database
  }

  const matching = (db: DatabaseSync, text: string): number =>
    (db.prepare('SELECT COUNT(*) AS count FROM bible_verses_fts WHERE bible_verses_fts MATCH ?').get(text) as { count: number }).count
  const expectHealthyIndex = (db: DatabaseSync): void => {
    expect(() => db.exec("INSERT INTO bible_verses_fts(bible_verses_fts, rank) VALUES ('integrity-check', 1)")).not.toThrow()
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'impact-db-startup-'))
    paths.profile = join(root, 'profile')
    paths.resources = join(root, 'resources')
    mkdirSync(join(paths.resources, 'db'), { recursive: true })
    mkdirSync(join(paths.resources, 'bibles'))
    for (const file of ['schema_v1.sql', 'seed_v1.sql']) {
      copyFileSync(resolve('db', file), join(paths.resources, 'db', file))
    }
    writeFileSync(join(paths.resources, 'bibles', 'LSG.json'), JSON.stringify({ verses }))
    const backgrounds = join(paths.resources, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR)
    mkdirSync(backgrounds, { recursive: true })
    for (const background of DEFAULT_BACKGROUND_ASSETS) writeFileSync(join(backgrounds, background.fileName), '')
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    database?.close()
    database = undefined
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    // Only the test's own mkdtemp directory is eligible for cleanup.
    if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-db-startup-`)) rmSync(root, { recursive: true, force: true })
  })

  it('reopens an initialized profile without rewriting its catalog, backgrounds or tags', () => {
    const first = reopen()
    first.prepare("UPDATE image_assets SET updated_at = '2020-01-01' WHERE source LIKE 'bundled-background:%'").run()
    const firstTags = first.prepare('SELECT * FROM image_tags ORDER BY id').all()
    first.prepare("INSERT INTO songs (title) VALUES ('Chant personnel conservé')").run()
    const second = reopen()
    expect(second.prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
    expect(second.prepare('SELECT * FROM image_tags ORDER BY id').all()).toEqual(firstTags)
    expect(second.prepare("SELECT COUNT(*) AS count FROM image_assets WHERE updated_at = '2020-01-01'").get()).toEqual({ count: DEFAULT_BACKGROUND_ASSETS.length })
    expect(second.prepare("SELECT title FROM songs WHERE title = 'Chant personnel conservé'").get()).toEqual({ title: 'Chant personnel conservé' })
    expect(searchReference('Jean 3:16')).toHaveLength(1)
    expect(searchVerses('amour')).toHaveLength(24)
  })

  it('still updates changed catalog metadata, moved bundled paths and damaged default tags', () => {
    const first = reopen()
    const background = DEFAULT_BACKGROUND_ASSETS[0]
    const asset = first.prepare('SELECT id, media_file_id AS mediaId FROM image_assets WHERE source = ?')
      .get(defaultBackgroundSource(background.fileName)) as { id: number; mediaId: number }
    first.prepare("UPDATE bible_versions SET name = 'Ancien nom', copyright = NULL, is_active = 0 WHERE code = 'LSG'").run()
    first.prepare("UPDATE media_files SET file_path = 'ancien-chemin', thumbnail_path = 'ancienne-miniature', duration = 10 WHERE id = ?").run(asset.mediaId)
    first.prepare("UPDATE image_assets SET title = 'Ancien titre', is_active = 0 WHERE id = ?").run(asset.id)
    first.prepare('DELETE FROM image_tags WHERE image_asset_id = ?').run(asset.id)
    first.prepare("INSERT INTO image_tags (image_asset_id, tag, language) VALUES (?, 'ancien', NULL)").run(asset.id)
    const second = reopen()
    expect(second.prepare("SELECT name, is_active FROM bible_versions WHERE code = 'LSG'").get()).toEqual({ name: 'Louis Segond 1910', is_active: 1 })
    expect(second.prepare('SELECT file_path, thumbnail_path, duration FROM media_files WHERE id = ?').get(asset.mediaId)).toEqual({
      file_path: join(paths.resources, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR, background.fileName), thumbnail_path: null, duration: null
    })
    expect(second.prepare('SELECT title, is_active FROM image_assets WHERE id = ?').get(asset.id)).toEqual({ title: background.title, is_active: 1 })
    expect(second.prepare('SELECT tag, language FROM image_tags WHERE image_asset_id = ? ORDER BY id').all(asset.id))
      .toEqual(background.tags.map((tag) => ({ tag, language: 'fr' })))
    expect(reopen().prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
  })

  it('preserves an installed version at the 1,000-verse boundary, including imported content', () => {
    reopen()
    importBible('LSG', verses.map((verse) => ({ ...verse, text: `Contenu personnel ${verse.verse}` })))
    reopen()
    expect(searchReference('Jean 3:16')[0]?.text).toBe('Contenu personnel 16')
    expect(database?.prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
  })

  it('still completes an earlier partial seed below the existing 1,000-verse boundary', () => {
    reopen()
    importBible('LSG', verses.slice(0, 999))
    const second = reopen()
    expect(second.prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({ count: 1000 })
    expect(searchReference('Jean 40:25')[0]?.text).toBe(verses[999].text)
    expect(searchVerses('amour')).toHaveLength(24)
  })

  it('returns the correct chapter counts and canonical order for all 66 books in each installed version', () => {
    const db = reopen()
    const canonical = db.prepare('SELECT osis_code AS osis FROM canonical_books ORDER BY canonical_order').all() as { osis: string }[]
    expect(canonical).toHaveLength(66)
    for (const [versionIndex, code] of BUNDLED_BIBLE_CODES.entries()) {
      importBible(code, canonical.flatMap(({ osis }, bookIndex) => [
        { osis, chapter: 1, verse: 1, text: `Premier verset ${code} ${osis}` },
        { osis, chapter: 2 + bookIndex + versionIndex, verse: 1, text: `Dernier chapitre ${code} ${osis}` }
      ]))
    }
    for (const [versionIndex, code] of BUNDLED_BIBLE_CODES.entries()) {
      const version = db.prepare('SELECT id FROM bible_versions WHERE code = ?').get(code) as { id: number }
      const books = listBooks(version.id)
      expect(books.map((book) => book.osis)).toEqual(canonical.map((book) => book.osis))
      expect(books.map((book) => book.chapters)).toEqual(canonical.map((_, bookIndex) => 2 + bookIndex + versionIndex))
    }
  })

  it('builds FTS once at first install from the final rows, including a repeated reference', () => {
    const sample = [
      { ...verses[0], text: 'remplacedpremiermot' },
      ...verses.slice(1),
      { ...verses[0], text: 'derniermotconserve' }
    ]
    writeFileSync(join(paths.resources, 'bibles', 'LSG.json'), JSON.stringify({ verses: sample }))
    const exec = vi.spyOn(NativeDatabase.prototype, 'exec')
    const first = reopen()
    expect(first.prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({ count: 1000 })
    expect(matching(first, 'remplacedpremiermot')).toBe(0)
    expect(matching(first, 'derniermotconserve')).toBe(1)
    expectHealthyIndex(first)
    expect(exec.mock.calls.filter(([sql]) => sql.includes("VALUES ('rebuild')"))).toHaveLength(1)
    const second = reopen()
    expect(matching(second, 'derniermotconserve')).toBe(1)
    expectHealthyIndex(second)
    expect(exec.mock.calls.filter(([sql]) => sql.includes("VALUES ('rebuild')"))).toHaveLength(1)
  })

  it('rolls back a malformed version while committing and indexing the other bundled versions', () => {
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,S21,KJV,WEB,ASV')
    writeFileSync(join(paths.resources, 'bibles', 'S21.json'), JSON.stringify({ verses: [
      { osis: 'GEN', chapter: 1, verse: 1, text: 'insertionannulee' },
      { osis: 'GEN', chapter: 1, verse: 2, text: null }
    ] }))
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses }))
    writeFileSync(join(paths.resources, 'bibles', 'WEB.json'), '{ JSON invalide')
    // ASV deliberately absent: missing resources keep their previous tolerance.
    const db = reopen()
    const counts = db.prepare(`SELECT ver.code, COUNT(v.id) AS count FROM bible_versions ver
      LEFT JOIN bible_verses v ON v.version_id = ver.id
      WHERE ver.code IN ('LSG', 'S21', 'KJV', 'WEB', 'ASV') GROUP BY ver.code ORDER BY ver.code`).all()
    expect(counts).toEqual([
      { code: 'ASV', count: 0 }, { code: 'KJV', count: 1000 }, { code: 'LSG', count: 1000 },
      { code: 'S21', count: 0 }, { code: 'WEB', count: 0 }
    ])
    expect(db.prepare("SELECT COUNT(*) AS count FROM bible_books WHERE version_id = (SELECT id FROM bible_versions WHERE code = 'S21')").get()).toEqual({ count: 0 })
    expect(matching(db, 'insertionannulee')).toBe(0)
    expect(matching(db, 'amour')).toBe(2000)
    expectHealthyIndex(db)
    expect(console.error).toHaveBeenCalledTimes(2)
  })

  it.each(['trigger restoration', 'index rebuild'])('restores the original rows and all FTS triggers after failure during %s', (stage) => {
    copyFileSync(resolve('db', 'seed_dev_verses.sql'), join(paths.resources, 'db', 'seed_dev_verses.sql'))
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,KJV')
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses }))
    const originalExec = NativeDatabase.prototype.exec
    let injected = false
    vi.spyOn(NativeDatabase.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      const target = stage === 'trigger restoration'
        ? sql.startsWith('CREATE TRIGGER bible_verses_ad ')
        : sql.includes("VALUES ('rebuild')")
      if (!injected && target) { injected = true; throw new Error('Simulated first-import failure') }
      return originalExec.call(this, sql)
    })
    const db = reopen()
    expect(injected).toBe(true)
    expect(db.prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({ count: 8 })
    expect(searchReference('Jean 3:16')[0]?.text).toContain('Car Dieu a tant aimé le monde')
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'bible_verses_a%' ORDER BY name").all())
      .toEqual([{ name: 'bible_verses_ad' }, { name: 'bible_verses_ai' }, { name: 'bible_verses_au' }])
    expectHealthyIndex(db)

    // Prove that insert, update and delete triggers are operational, not merely present.
    importBible('S21', [{ ...verses[0], text: 'motapresinsertion' }])
    const version = db.prepare("SELECT id FROM bible_versions WHERE code = 'S21'").get() as { id: number }
    expect(matching(db, 'motapresinsertion')).toBe(1)
    db.prepare("UPDATE bible_verses SET text = 'motapresmodification', normalized_text = 'motapresmodification' WHERE version_id = ?").run(version.id)
    expect(matching(db, 'motapresinsertion')).toBe(0)
    expect(matching(db, 'motapresmodification')).toBe(1)
    db.prepare('DELETE FROM bible_verses WHERE version_id = ?').run(version.id)
    expect(matching(db, 'motapresmodification')).toBe(0)
    expectHealthyIndex(db)

    // The next launch uses the ordinary import path and completes both versions.
    const next = reopen()
    expect(next.prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({ count: 2000 })
    expect(matching(next, 'amour')).toBe(2000)
    expectHealthyIndex(next)
  })

  it('keeps a user import atomic with incremental indexing after the first installation', () => {
    const db = reopen()
    const before = db.prepare('SELECT * FROM bible_verses ORDER BY id').all()
    expect(() => importBible('LSG', [
      { osis: 'GEN', chapter: 1, verse: 1, text: 'motutilisateurannule' },
      { osis: 'GEN', chapter: 1, verse: 2, text: null as unknown as string }
    ])).toThrow()
    expect(db.prepare('SELECT * FROM bible_verses ORDER BY id').all()).toEqual(before)
    expect(matching(db, 'motutilisateurannule')).toBe(0)
    expect(matching(db, 'amour')).toBe(1000)
    expectHealthyIndex(db)
  })
})
