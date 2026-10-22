import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import { Worker } from 'node:worker_threads'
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

import {
  bundledBibleImportPlan,
  closeDb,
  compareVerses,
  createBackup,
  createSafetyBackup,
  createSong,
  discardStagedBackup,
  getDerouleDocument,
  getSettingsView,
  importBible,
  initDb,
  installStagedBackup,
  listBooks,
  listSongs,
  saveDeroule,
  saveSettings,
  saveSong,
  searchReference,
  searchVerses,
  stageBackup,
  validateBackup
} from '../src/main/db'
import { requestedBundledBibleCodes, runBibleImportWorker, type BibleImportWorkerMessage } from '../src/main/bibleImport'
import { BUNDLED_BIBLE_CODES } from '../src/shared/bibleCatalog'
const { DatabaseSync: NativeDatabase } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

describe('database startup', () => {
  let root = ''
  let database: DatabaseSync | undefined
  const verses = Array.from({ length: 1000 }, (_, index) => ({
    osis: 'JHN', chapter: Math.floor(index / 25) + 1, verse: index % 25 + 1,
    text: `Texte de test amour et foi numéro ${index + 1}`
  }))

  /** Corps du worker d'import, sur sa propre connexion à la base ouverte par initDb (comme l'application). */
  const runImport = (stop = new Int32Array(new SharedArrayBuffer(4))): BibleImportWorkerMessage[] => {
    const posted: BibleImportWorkerMessage[] = []
    runBibleImportWorker({ ...bundledBibleImportPlan(), stop }, (message) => posted.push(message))
    return posted
  }
  const reopen = (): DatabaseSync => {
    // A restore closes the connection itself.
    if (database?.isOpen) database.close()
    database = initDb()
    runImport()
    return database
  }
  const livePath = (): string => join(paths.profile, 'impactparolelive.db')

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
    if (database?.isOpen) database.close()
    database = undefined
    closeDb()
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
    // Plus rien à importer : le worker n'est même pas nécessaire au lancement suivant.
    expect(bundledBibleImportPlan().codes).toEqual([])
    expect(second.prepare('SELECT * FROM image_tags ORDER BY id').all()).toEqual(firstTags)
    expect(second.prepare("SELECT COUNT(*) AS count FROM image_assets WHERE updated_at = '2020-01-01'").get()).toEqual({ count: DEFAULT_BACKGROUND_ASSETS.length })
    expect(second.prepare("SELECT title FROM songs WHERE title = 'Chant personnel conservé'").get()).toEqual({ title: 'Chant personnel conservé' })
    expect(searchReference('Jean 3:16')).toHaveLength(1)
    expect(searchVerses('amour')).toHaveLength(24)
  })

  it('keeps a single index on bible_verses, drops the former duplicate, and still reads references through it', () => {
    const first = reopen()
    // Profil antérieur : idx_bible_verses_ref doublait l'index unique (mêmes colonnes, même ordre).
    first.exec('CREATE INDEX idx_bible_verses_ref ON bible_verses(version_id, book_id, chapter, verse)')
    const db = reopen()
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'bible_verses' ORDER BY name").all())
      .toEqual([{ name: 'sqlite_autoindex_bible_verses_1' }])
    const plan = (sql: string, ...params: number[]): string =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as { detail: string }[]).map((row) => row.detail).join(' | ')
    // isBibleVersionLoaded et verseRowidBounds : index unique couvrant, sans lecture de la table.
    expect(plan('SELECT 1 FROM bible_verses WHERE version_id = ? LIMIT 1 OFFSET 999', 1))
      .toMatch(/COVERING INDEX sqlite_autoindex_bible_verses_1/)
    expect(plan('SELECT MIN(id) AS minId, MAX(id) AS maxId FROM bible_verses WHERE version_id = ?', 1))
      .toMatch(/COVERING INDEX sqlite_autoindex_bible_verses_1/)
    // listChapterVerses lit aussi le texte : même index, sans être couvrant.
    expect(plan(`SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code
       FROM bible_verses v JOIN bible_books b ON b.id = v.book_id
       JOIN bible_versions ver ON ver.id = v.version_id
       WHERE v.version_id = ? AND v.book_id = ? AND v.chapter = ?
       ORDER BY v.verse`, 1, 1, 1)).toMatch(/SEARCH v USING (COVERING )?INDEX sqlite_autoindex_bible_verses_1 \(version_id=\? AND book_id=\? AND chapter=\?\)/)
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    expectHealthyIndex(db)
    expect(searchReference('Jean 3:16')).toHaveLength(1)
    // Rien à supprimer au lancement suivant.
    expect(reopen().prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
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

  it('indexes each version from its final rows, including a repeated reference, without rebuilding the whole index', () => {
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
    // Une reconstruction relirait toutes les Bibles déjà importées à chaque version.
    expect(exec.mock.calls.filter(([sql]) => sql.includes("VALUES ('rebuild')"))).toHaveLength(0)
    const second = reopen()
    expect(matching(second, 'derniermotconserve')).toBe(1)
    expectHealthyIndex(second)
  })

  it('keeps the index exact when a user import repeats a reference or replaces a version', () => {
    const db = reopen()
    // INSERT OR REPLACE ne déclenche pas la suppression FTS de la ligne remplacée : l'ancienne
    // indexation ligne à ligne laissait une entrée orpheline (index « malformed »).
    importBible('KJV', [
      { osis: 'JHN', chapter: 3, verse: 16, text: 'premiereversion' },
      { osis: 'JHN', chapter: 3, verse: 17, text: 'versetvoisin' },
      { osis: 'JHN', chapter: 3, verse: 16, text: 'secondeversion' }
    ])
    expect(matching(db, 'premiereversion')).toBe(0)
    expect(matching(db, 'secondeversion')).toBe(1)
    expectHealthyIndex(db)
    importBible('KJV', [{ osis: 'JHN', chapter: 3, verse: 16, text: 'troisiemeversion' }])
    expect(matching(db, 'secondeversion')).toBe(0)
    expect(matching(db, 'versetvoisin')).toBe(0)
    expect(matching(db, 'troisiemeversion')).toBe(1)
    expect(matching(db, 'amour')).toBe(1000)
    expectHealthyIndex(db)
  })

  it('rolls back a malformed version while committing and indexing the other bundled versions', () => {
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,S21,KJV,WEB,DRB,ASV')
    writeFileSync(join(paths.resources, 'bibles', 'S21.json'), JSON.stringify({ verses: [
      { osis: 'GEN', chapter: 1, verse: 1, text: 'insertionannulee' },
      { osis: 'GEN', chapter: 1, verse: 2, text: null }
    ] }))
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses }))
    writeFileSync(join(paths.resources, 'bibles', 'WEB.json'), '{ JSON invalide')
    writeFileSync(join(paths.resources, 'bibles', 'DRB.json'), JSON.stringify({ versets: verses }))
    // ASV deliberately absent: missing resources keep their previous tolerance.
    const db = initDb()
    database = db
    // Chaque échec est signalé au processus principal (bandeau en erreur), sans arrêter les versions suivantes.
    expect(runImport().filter((message) => message.type !== 'version-start')).toEqual([
      { type: 'version-done', code: 'LSG', count: 1000 }, { type: 'version-failed', code: 'S21' },
      { type: 'version-done', code: 'KJV', count: 1000 }, { type: 'version-failed', code: 'WEB' },
      { type: 'version-failed', code: 'DRB' }, { type: 'done' }
    ])
    const counts = db.prepare(`SELECT ver.code, COUNT(v.id) AS count FROM bible_versions ver
      LEFT JOIN bible_verses v ON v.version_id = ver.id
      WHERE ver.code IN ('LSG', 'S21', 'KJV', 'WEB', 'DRB', 'ASV') GROUP BY ver.code ORDER BY ver.code`).all()
    expect(counts).toEqual([
      { code: 'ASV', count: 0 }, { code: 'DRB', count: 0 }, { code: 'KJV', count: 1000 }, { code: 'LSG', count: 1000 },
      { code: 'S21', count: 0 }, { code: 'WEB', count: 0 }
    ])
    expect(db.prepare("SELECT COUNT(*) AS count FROM bible_books WHERE version_id = (SELECT id FROM bible_versions WHERE code = 'S21')").get()).toEqual({ count: 0 })
    expect(matching(db, 'insertionannulee')).toBe(0)
    expect(matching(db, 'amour')).toBe(2000)
    expectHealthyIndex(db)
    expect(console.error).toHaveBeenCalledTimes(3)
  })

  it.each(['trigger restoration', 'version indexing'])('restores the version rows and all FTS triggers after failure during %s, and keeps the other versions', (stage) => {
    copyFileSync(resolve('db', 'seed_dev_verses.sql'), join(paths.resources, 'db', 'seed_dev_verses.sql'))
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,KJV')
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses }))
    let injected = false
    const inject = (target: boolean): void => {
      if (!injected && target) { injected = true; throw new Error('Simulated import failure') }
    }
    if (stage === 'trigger restoration') {
      const originalExec = NativeDatabase.prototype.exec
      vi.spyOn(NativeDatabase.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
        inject(sql.startsWith('CREATE TRIGGER bible_verses_ad '))
        return originalExec.call(this, sql)
      })
    } else {
      const originalPrepare = NativeDatabase.prototype.prepare
      vi.spyOn(NativeDatabase.prototype, 'prepare').mockImplementation(function (this: DatabaseSync, sql: string) {
        inject(sql.includes('INSERT INTO bible_verses_fts(rowid'))
        return originalPrepare.call(this, sql)
      })
    }
    const db = reopen()
    expect(injected).toBe(true)
    // LSG (première version) est annulée en entier, seed de développement compris ; KJV est importée.
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(db.prepare(`SELECT ver.code, COUNT(v.id) AS count FROM bible_versions ver JOIN bible_verses v ON v.version_id = ver.id
      GROUP BY ver.code ORDER BY ver.code`).all()).toEqual([{ code: 'KJV', count: 1000 }, { code: 'LSG', count: 8 }])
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

    // The next launch retries the interrupted version only.
    expect(bundledBibleImportPlan().codes).toEqual(['LSG'])
    const next = reopen()
    expect(next.prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({ count: 2000 })
    expect(matching(next, 'amour')).toBe(2000)
    expectHealthyIndex(next)
  })

  it('reports each version to the main process, whose open connection sees the imported verses', () => {
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,KJV')
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses }))
    const db = initDb()
    database = db
    expect(bundledBibleImportPlan()).toEqual({ dbFile: livePath(), biblesDir: join(paths.resources, 'bibles'), codes: ['LSG', 'KJV'] })
    // La console est déjà utilisable : la base répond, simplement sans versets.
    expect(searchReference('Jean 3:16')).toEqual([])
    expect(runImport()).toEqual([
      { type: 'version-start', code: 'LSG' }, { type: 'version-done', code: 'LSG', count: 1000 },
      { type: 'version-start', code: 'KJV' }, { type: 'version-done', code: 'KJV', count: 1000 },
      { type: 'done' }
    ])
    // Les écritures du worker sont visibles de la connexion principale, sans la rouvrir.
    expect(searchReference('Jean 3:16')).toHaveLength(1)
    expect(bundledBibleImportPlan().codes).toEqual([])

    // Idempotent : relancé sur des versions déjà chargées, le worker ne réécrit rien.
    const lastId = db.prepare('SELECT MAX(id) AS id FROM bible_verses').get()
    const posted: BibleImportWorkerMessage[] = []
    runBibleImportWorker({ dbFile: livePath(), biblesDir: join(paths.resources, 'bibles'), codes: ['LSG', 'KJV'], stop: new Int32Array(new SharedArrayBuffer(4)) }, (message) => posted.push(message))
    expect(posted.filter((message) => message.type === 'version-done')).toEqual([
      { type: 'version-done', code: 'LSG', count: null }, { type: 'version-done', code: 'KJV', count: null }
    ])
    expect(db.prepare('SELECT MAX(id) AS id FROM bible_verses').get()).toEqual(lastId)
    expect(db.prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({ count: 2000 })
  })

  it('leaves alone a version that the user imported while the worker was reading its file', () => {
    const db = initDb()
    database = db
    const own = verses.map((verse, index) => ({ ...verse, text: `versionpersonnelle ${index + 1}` }))
    const originalExec = NativeDatabase.prototype.exec
    let userImported = false
    vi.spyOn(NativeDatabase.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      // Le worker a vu LSG manquante et lu son fichier ; juste avant qu'il prenne le verrou,
      // l'utilisateur importe sa propre LSG depuis la console.
      if (!userImported && this !== db && sql === 'BEGIN IMMEDIATE') {
        userImported = true
        importBible('LSG', own)
      }
      return originalExec.call(this, sql)
    })
    const posted = runImport()
    expect(userImported).toBe(true)
    expect(posted).toContainEqual({ type: 'version-done', code: 'LSG', count: null })
    expect(matching(db, 'versionpersonnelle')).toBe(1000)
    expect(matching(db, 'amour')).toBe(0)
    expectHealthyIndex(db)
  })

  it('stops between two versions when asked, and the next launch resumes the missing one', () => {
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,KJV')
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses }))
    database = initDb()
    const stop = new Int32Array(new SharedArrayBuffer(4))
    const posted: BibleImportWorkerMessage[] = []
    runBibleImportWorker({ ...bundledBibleImportPlan(), stop }, (message) => {
      posted.push(message)
      if (message.type === 'version-done') Atomics.store(stop, 0, 1)
    })
    expect(posted).toEqual([
      { type: 'version-start', code: 'LSG' }, { type: 'version-done', code: 'LSG', count: 1000 }, { type: 'stopped' }
    ])
    expect(bundledBibleImportPlan().codes).toEqual(['KJV'])
    expect(runImport()).toContainEqual({ type: 'version-done', code: 'KJV', count: 1000 })
    expect(bundledBibleImportPlan().codes).toEqual([])
  })

  it('closes its own connection when the worker fails, so the file is not left locked', () => {
    const foreign = join(root, 'sans-schema.db')
    new NativeDatabase(foreign).close()
    expect(() => runBibleImportWorker(
      { dbFile: foreign, biblesDir: join(paths.resources, 'bibles'), codes: ['LSG'], stop: new Int32Array(new SharedArrayBuffer(4)) },
      () => undefined
    )).toThrow(/no such table/)
    // Sous Windows, un fichier encore ouvert ne pourrait pas être supprimé.
    rmSync(foreign)
    expect(existsSync(foreign)).toBe(false)
  })

  it('makes main-thread transactions wait for the write lock of the import worker instead of failing at once', async () => {
    database = initDb()
    const song = createSong('Chant du culte')
    // Autre thread, autre connexion : tient le verrou d'écriture 400 ms, comme une version en cours d'import.
    const holder = new Worker(`
      const { parentPort, workerData } = require('node:worker_threads')
      const { DatabaseSync } = require('node:sqlite')
      const db = new DatabaseSync(workerData.file)
      db.exec('BEGIN IMMEDIATE')
      db.exec("INSERT INTO songs (title) VALUES ('Écrit par le worker')")
      parentPort.postMessage('verrou pris')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400)
      db.exec('COMMIT')
      db.close()
    `, { eval: true, workerData: { file: livePath() } })
    const exited = new Promise((resolveExit) => holder.once('exit', resolveExit))
    try {
      await new Promise((resolveLock, reject) => { holder.once('message', resolveLock); holder.once('error', reject) })
      // Une lecture ne fait pas la queue derrière l'écrivain : son insertion n'est pas encore visible.
      // Le culte courant existe déjà : initDb l'a créé avant toute écriture concurrente.
      const current = getDerouleDocument()
      expect(current.title).toBe('Culte du dimanche')
      expect(listSongs('ecrit par le worker')).toEqual([])
      // Lecture puis écriture du déroulé : une transaction différée échouait aussitôt en
      // « database is locked », même avec busy_timeout. Elle attend désormais le verrou.
      saveDeroule([{ id: 1, order: 1, type: 'announcement', label: 'Accueil', payload: { kind: 'text', text: 'Bienvenue' } }], current.id)
      expect(getDerouleDocument().items.map((item) => item.label)).toEqual(['Accueil'])
      expect(saveSong({ ...song, title: 'Chant enregistré pendant l’import' }).title).toBe('Chant enregistré pendant l’import')
      expect(listSongs('ecrit par le worker').map((item) => item.title)).toEqual(['Écrit par le worker'])
    } finally {
      await exited
    }
  })

  it('keeps a user import atomic after the first installation', () => {
    const db = reopen()
    const before = db.prepare('SELECT * FROM bible_verses ORDER BY id').all()
    expect(() => importBible('LSG', [
      { osis: 'GEN', chapter: 1, verse: 1, text: 'motutilisateurannule' },
      { osis: 'GEN', chapter: 1, verse: 2, text: null as unknown as string }
    ])).toThrow('Verset 2 : texte manquant.')
    expect(db.prepare('SELECT * FROM bible_verses ORDER BY id').all()).toEqual(before)
    expect(matching(db, 'motutilisateurannule')).toBe(0)
    expect(matching(db, 'amour')).toBe(1000)
    expectHealthyIndex(db)
  })

  it('reports the original error when SQLite already rolled the transaction back by itself', () => {
    const db = reopen()
    const originalExec = NativeDatabase.prototype.exec
    vi.spyOn(NativeDatabase.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      // SQLITE_FULL / IOERR / BUSY: SQLite aborts the transaction before COMMIT reports it.
      if (sql === 'COMMIT') { originalExec.call(this, 'ROLLBACK'); throw new Error('Disque plein simulé') }
      return originalExec.call(this, sql)
    })
    expect(() => importBible('LSG', verses.slice(0, 3))).toThrow('Disque plein simulé')
    vi.restoreAllMocks()
    expect(db.prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({ count: 1000 })
  })

  it('installs schema and seed atomically, then repairs a missing settings row', () => {
    const seed = readFileSync(resolve('db', 'seed_v1.sql'), 'utf8')
    const originalExec = NativeDatabase.prototype.exec
    vi.spyOn(NativeDatabase.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      if (sql === seed) throw new Error('Premier lancement interrompu')
      return originalExec.call(this, sql)
    })
    expect(() => reopen()).toThrow('Premier lancement interrompu')
    closeDb()
    vi.restoreAllMocks()

    // The interrupted launch left no half-installed schema: the next one installs everything.
    const db = reopen()
    expect(db.prepare('SELECT COUNT(*) AS count FROM canonical_books').get()).toEqual({ count: 66 })
    expect(db.prepare('SELECT COUNT(*) AS count FROM app_settings').get()).toEqual({ count: 1 })
    expect(searchReference('Jean 3:16')).toHaveLength(1)

    db.prepare('DELETE FROM app_settings').run()
    reopen()
    expect(saveSettings({ verseLineBreak: true }).verseLineBreak).toBe(true)
    expect(getSettingsView().verseLineBreak).toBe(true)
  })

  it('finds songs whatever accents, case or punctuation the query and the lyrics contain', () => {
    const db = reopen()
    const insertSong = db.prepare('INSERT INTO songs (title) VALUES (?)')
    const insertSection = db.prepare("INSERT INTO song_sections (song_id, section_type, section_order, lyrics) VALUES (?, 'couplet', ?, ?)")
    const songs: [string, string[]][] = [
      ['À toi la gloire', ['Ô Ressuscité, à toi la victoire']],
      ['Éternel, tu es bon', ['Ta fidélité\nest grande']],
      ['Dieu, tu es saint', ['Saint, saint, saint', 'Saint est le Seigneur']]
    ]
    for (const [title, sections] of songs) {
      const id = Number(insertSong.run(title).lastInsertRowid)
      sections.forEach((lyrics, order) => insertSection.run(id, order, lyrics))
    }
    const titles = (query: string): string[] => listSongs(query).map((song) => song.title)
    expect(titles('à toi')).toEqual(['À toi la gloire'])
    expect(titles('A TOI')).toEqual(['À toi la gloire'])
    expect(titles('éternel')).toEqual(['Éternel, tu es bon'])
    expect(titles('eternel')).toEqual(['Éternel, tu es bon'])
    expect(titles('Dieu, tu')).toEqual(['Dieu, tu es saint'])
    expect(titles('ressuscite')).toEqual(['À toi la gloire'])
    // Lyrics are matched across line breaks, and a song matching twice is listed once.
    expect(titles('fidelite est')).toEqual(['Éternel, tu es bon'])
    expect(titles('saint')).toEqual(['Dieu, tu es saint'])
    expect(titles('introuvable')).toEqual([])
    expect(titles('  ')).toHaveLength(3)
  })

  it('compares a verse with the same reference grammar as the search, including "3v16"', () => {
    reopen()
    for (const query of ['Jean 3:16', 'Jean 3v16', 'Jean 3 v 16', 'jean 3V16']) {
      expect(compareVerses(query).map((comparison) => comparison.reference), query).toEqual(['Jean 3:16'])
      expect(searchReference(query).map((verse) => verse.reference), query).toEqual(['Jean 3:16'])
    }
    expect(compareVerses('Jean 3v16-17').map((comparison) => comparison.reference)).toEqual(['Jean 3:16', 'Jean 3:17'])
    expect(compareVerses('Jean 3')[0]?.reference).toBe('Jean 3:1')
    expect(compareVerses('Jean 3v16')[0]?.rows).toEqual([{ versionCode: 'LSG', language: 'fr', text: verses[65].text }])
  })

  it('backs up then restores through a closed connection, so no page of the old WAL reaches the restored base', () => {
    const db = reopen()
    db.prepare("INSERT INTO songs (title) VALUES ('Chant sauvegardé')").run()
    const backup = join(root, 'sauvegarde.db')
    writeFileSync(backup, 'ancien fichier confirmé pour écrasement')
    createBackup(backup)
    validateBackup(backup)
    expect(() => createBackup(livePath())).toThrow('en cours d’utilisation')

    // Writes after the backup live in the WAL of the open connection.
    db.prepare("INSERT INTO songs (title) VALUES ('Chant postérieur')").run()
    const chosen = readFileSync(backup)
    const staged = stageBackup(backup)
    expect(readFileSync(backup).equals(chosen)).toBe(true)
    expect(readdirSync(root).filter((name) => name.startsWith('sauvegarde.db'))).toEqual(['sauvegarde.db'])
    const safety = createSafetyBackup(new Date('2026-10-20T09:30:00.000Z'))
    expect(safety).toBe(join(paths.profile, 'impactparolelive.avant-restauration-2026-10-20T09-30-00-000Z.db'))

    installStagedBackup(staged)
    expect(db.isOpen).toBe(false)
    expect(existsSync(staged)).toBe(false)
    const restored = reopen()
    expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    expect(listSongs('chant').map((song) => song.title)).toEqual(['Chant sauvegardé'])
    expectHealthyIndex(restored)
    expect(searchVerses('amour')).toHaveLength(24)

    // The safety copy keeps everything written before the restore.
    const previous = new NativeDatabase(safety, { readOnly: true })
    try {
      expect(previous.prepare("SELECT title FROM songs WHERE title LIKE 'Chant%' ORDER BY title").all())
        .toEqual([{ title: 'Chant postérieur' }, { title: 'Chant sauvegardé' }])
    } finally {
      previous.close()
    }
  })

  it('accepts an older WAL-format backup and rejects other files without touching the live base', () => {
    const db = reopen()
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    const legacy = join(root, 'ancienne.db')
    copyFileSync(livePath(), legacy)
    discardStagedBackup(stageBackup(legacy))
    expect(readdirSync(root).filter((name) => name.startsWith('ancienne.db'))).toEqual(['ancienne.db'])

    const text = join(root, 'texte.db')
    writeFileSync(text, 'ceci n’est pas une base de données SQLite')
    expect(() => stageBackup(text)).toThrow('pas une base SQLite')
    const foreign = join(root, 'etrangere.db')
    const other = new NativeDatabase(foreign)
    other.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY)')
    other.close()
    expect(() => stageBackup(foreign)).toThrow('pas une sauvegarde ImpactParoleLive')
    const damaged = join(root, 'endommagee.db')
    createBackup(damaged)
    const bytes = readFileSync(damaged)
    bytes.fill(0xa5, 4096 * 2, 4096 * 4)
    writeFileSync(damaged, bytes)
    expect(() => stageBackup(damaged)).toThrow()
    expect(() => stageBackup(livePath())).toThrow('en cours d’utilisation')

    expect(readdirSync(paths.profile).filter((name) => name.includes('restauration'))).toEqual([])
    expect(db.isOpen).toBe(true)
    expect(searchReference('Jean 3:16')).toHaveLength(1)
  })
})

describe('bundled Bible selection', () => {
  it('limits the import to the known codes listed in IMPACTPAROLELIVE_BUNDLED_BIBLES, otherwise all bundled versions', () => {
    expect(requestedBundledBibleCodes('LSG, KJV,INCONNUE')).toEqual(['LSG', 'KJV'])
    expect(requestedBundledBibleCodes('')).toEqual(BUNDLED_BIBLE_CODES)
    expect(requestedBundledBibleCodes('INCONNUE')).toEqual(BUNDLED_BIBLE_CODES)
    expect(requestedBundledBibleCodes(undefined)).toEqual(BUNDLED_BIBLE_CODES)
  })
})
