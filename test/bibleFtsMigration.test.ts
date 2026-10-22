import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import type { DatabaseSync } from 'node:sqlite'
import { DEFAULT_BACKGROUND_ASSETS, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR } from '../src/shared/defaultBackgrounds'

const paths = vi.hoisted(() => ({ resources: '', profile: '' }))
vi.mock('electron', () => ({ app: {
  isPackaged: false,
  getAppPath: () => paths.resources,
  getPath: () => paths.profile
} }))
// Vite 5 ne classe pas le module natif node:sqlite : on délègue à Node.
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})

import { bundledBibleImportPlan, closeDb, importBible, initDb, searchVerses } from '../src/main/db'
import {
  migrateBibleFts,
  openBibleImportConnection,
  runBibleImportWorker,
  type BibleImportPlan,
  type BibleImportWorkerMessage
} from '../src/main/bibleImport'

const { DatabaseSync: NativeDatabase } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

/** Index plein texte et index de référence d'un profil créé avant la migration (text + normalized_text). */
const OLD_FTS_SECTION = `CREATE INDEX idx_bible_verses_ref ON bible_verses(version_id, book_id, chapter, verse);
CREATE VIRTUAL TABLE bible_verses_fts USING fts5(
  text,
  normalized_text,
  content      = 'bible_verses',
  content_rowid= 'id',
  tokenize     = "unicode61 remove_diacritics 2"   -- recherche insensible aux accents
);
CREATE TRIGGER bible_verses_ai AFTER INSERT ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(rowid, text, normalized_text)
  VALUES (new.id, new.text, new.normalized_text);
END;
CREATE TRIGGER bible_verses_ad AFTER DELETE ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(bible_verses_fts, rowid, text, normalized_text)
  VALUES ('delete', old.id, old.text, old.normalized_text);
END;
CREATE TRIGGER bible_verses_au AFTER UPDATE ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(bible_verses_fts, rowid, text, normalized_text)
  VALUES ('delete', old.id, old.text, old.normalized_text);
  INSERT INTO bible_verses_fts(rowid, text, normalized_text)
  VALUES (new.id, new.text, new.normalized_text);
END;
`

/** db/schema_v1.sql tel qu'il était avant la migration de l'index plein texte. */
function oldSchema(): string {
  const current = readFileSync(resolve('db', 'schema_v1.sql'), 'utf8')
  const old = current.replace(/-- 5b\.[\s\S]*?(?=-- -+\r?\n-- 6\.)/, OLD_FTS_SECTION)
  expect(old).not.toBe(current)
  return old
}

describe("migration de l'index plein texte des versets", () => {
  let root = ''
  let database: DatabaseSync | undefined
  const synthetic = (word: string): { osis: string; chapter: number; verse: number; text: string }[] =>
    Array.from({ length: 1000 }, (_, index) => ({
      osis: 'JHN', chapter: Math.floor(index / 25) + 1, verse: index % 25 + 1, text: `Texte ${word} amour et foi numéro ${index + 1}`
    }))

  const livePath = (): string => join(paths.profile, 'impactparolelive.db')
  const runWorker = (plan: BibleImportPlan): BibleImportWorkerMessage[] => {
    const posted: BibleImportWorkerMessage[] = []
    runBibleImportWorker({ ...plan, stop: new Int32Array(new SharedArrayBuffer(4)) }, (message) => posted.push(message))
    return posted
  }
  /** Profil de l'ancien schéma, versions importées par le worker de l'époque (sans migration). */
  const openOldProfile = (): DatabaseSync => {
    writeFileSync(join(paths.resources, 'db', 'schema_v1.sql'), oldSchema())
    database = initDb()
    const { migrateFts, ...plan } = bundledBibleImportPlan()
    expect(migrateFts).toBe(true)
    runWorker(plan)
    return database
  }
  const ftsColumns = (db: DatabaseSync, table = 'bible_verses_fts'): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((column) => column.name)
  const matching = (db: DatabaseSync, text: string): number =>
    (db.prepare('SELECT COUNT(*) AS count FROM bible_verses_fts WHERE bible_verses_fts MATCH ?').get(text) as { count: number }).count
  /** rank = 1 : l'index est aussi comparé à bible_verses (pas le nouvel index, partiel pendant la migration). */
  const expectHealthy = (db: DatabaseSync, table = 'bible_verses_fts', rank = 1): void => {
    expect(() => db.exec(`INSERT INTO ${table}(${table}, rank) VALUES ('integrity-check', ${rank})`)).not.toThrow()
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
  }
  /** Définitions de l'index et de ses déclencheurs, espaces normalisés. */
  const ftsDefinitions = (db: DatabaseSync): string[] =>
    (db.prepare(`SELECT sql FROM sqlite_master WHERE name = 'bible_verses_fts' OR (type = 'trigger' AND tbl_name = 'bible_verses')
      ORDER BY name`).all() as { sql: string }[])
      // ALTER TABLE … RENAME écrit le nouveau nom entre guillemets.
      .map((row) => row.sql.replace(/"bible_verses_fts"/g, 'bible_verses_fts').replace(/\s+/g, ' ').trim())
  const helperTables = (db: DatabaseSync): unknown[] =>
    db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'bible_verses_fts_%' AND name NOT IN ('bible_verses_fts_data', 'bible_verses_fts_idx', 'bible_verses_fts_docsize', 'bible_verses_fts_config') ORDER BY name").all()

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'impact-fts-migration-'))
    paths.profile = join(root, 'profile')
    paths.resources = join(root, 'resources')
    mkdirSync(join(paths.resources, 'db'), { recursive: true })
    mkdirSync(join(paths.resources, 'bibles'))
    for (const file of ['schema_v1.sql', 'seed_v1.sql']) copyFileSync(resolve('db', file), join(paths.resources, 'db', file))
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
    if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-fts-migration-`)) rmSync(root, { recursive: true, force: true })
  })

  it('migre un ancien profil dans le worker et garde les mêmes 24 premiers résultats que l’ancien index', () => {
    copyFileSync(resolve('bibles', 'LSG.json.gz'), join(paths.resources, 'bibles', 'LSG.json.gz'))
    const db = openOldProfile()
    // L'ancien index à deux colonnes a été rempli par l'import en bloc, colonnes lues dans le schéma réel.
    expect(ftsColumns(db)).toEqual(['text', 'normalized_text'])
    expectHealthy(db)
    const queries = ['amour', 'dieu amour', 'lumiere monde', 'paix*']
    const top24 = (): string[][] => queries.map((query) => searchVerses(query).map((verse) => verse.reference).sort())
    const before = top24()
    // « lumiere monde » ne trouve que quelques versets ; les autres remplissent les 24 places.
    for (const results of before) expect(results.length).toBeGreaterThan(0)
    expect(before[0]).toHaveLength(24)

    // Lancement suivant : initDb ne touche pas à l'index (verrou trop long) mais le confie au worker.
    db.close()
    database = initDb()
    const plan = bundledBibleImportPlan()
    expect(plan).toMatchObject({ codes: [], migrateFts: true })
    expect(ftsColumns(database)).toEqual(['text', 'normalized_text'])
    const exec = vi.spyOn(NativeDatabase.prototype, 'exec')
    expect(runWorker(plan)).toEqual([{ type: 'done' }])
    // Aucune reconstruction globale sous un seul verrou : une transaction par version, plus la bascule.
    const sql = exec.mock.calls.map(([statement]) => statement)
    expect(sql.filter((statement) => statement.includes("'rebuild'"))).toEqual([])
    expect(sql.filter((statement) => statement === 'BEGIN IMMEDIATE')).toHaveLength(3)

    expect(ftsColumns(database)).toEqual(['normalized_text'])
    expect(helperTables(database)).toEqual([])
    expectHealthy(database)
    expect(top24()).toEqual(before)
    expect(bundledBibleImportPlan()).not.toHaveProperty('migrateFts')
  }, 60_000) // vraie LSG (31 000 versets) importée puis migrée

  it('crée les nouveaux profils avec un index sur normalized_text seule, identique à celui de la migration', () => {
    database = initDb()
    expect(bundledBibleImportPlan()).not.toHaveProperty('migrateFts')
    expect(ftsColumns(database)).toEqual(['normalized_text'])
    const fresh = ftsDefinitions(database)
    expect(fresh).toHaveLength(4)
    database.close()
    closeDb()
    rmSync(paths.profile, { recursive: true, force: true })

    writeFileSync(join(paths.resources, 'bibles', 'LSG.json'), JSON.stringify({ verses: synthetic('ancien') }))
    openOldProfile()
    runWorker(bundledBibleImportPlan())
    expect(ftsDefinitions(database!)).toEqual(fresh)
  })

  it("tient les deux index à jour quand l'utilisateur importe pendant une migration interrompue, puis la reprend", () => {
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,KJV')
    writeFileSync(join(paths.resources, 'bibles', 'LSG.json'), JSON.stringify({ verses: synthetic('premierelsg') }))
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses: synthetic('premierekjv') }))
    const db = openOldProfile()

    // Le worker recopie LSG puis s'arrête (fermeture de l'application) avant KJV.
    const worker = openBibleImportConnection(livePath())
    let copied = 0
    try {
      expect(migrateBibleFts(worker, () => copied++ > 0)).toBe('stopped')
    } finally {
      worker.close()
    }
    expect(ftsColumns(db, 'bible_verses_fts_next')).toEqual(['normalized_text'])

    // Imports de l'utilisateur : LSG (déjà recopiée), KJV (pas encore), S21 (nouvelle version).
    importBible('LSG', synthetic('secondelsg'))
    importBible('KJV', synthetic('secondekjv'))
    importBible('S21', [{ osis: 'JHN', chapter: 3, verse: 16, text: 'Car Dieu a tant aimé le monde, nouvellesemeur' }])
    expectHealthy(db)
    expectHealthy(db, 'bible_verses_fts_next', 0)
    const nextMatching = (text: string): number =>
      (db.prepare('SELECT COUNT(*) AS count FROM bible_verses_fts_next WHERE bible_verses_fts_next MATCH ?').get(text) as { count: number }).count
    expect(nextMatching('premierelsg')).toBe(0)
    expect(nextMatching('secondelsg')).toBe(1000)

    // Lancement suivant : la migration reprend avec les versions restantes, puis bascule.
    expect(runWorker(bundledBibleImportPlan())).toEqual([{ type: 'done' }])
    expect(ftsColumns(db)).toEqual(['normalized_text'])
    expect(helperTables(db)).toEqual([])
    expectHealthy(db)
    expect(matching(db, 'premierelsg')).toBe(0)
    expect(matching(db, 'premierekjv')).toBe(0)
    expect(matching(db, 'secondelsg')).toBe(1000)
    expect(matching(db, 'secondekjv')).toBe(1000)
    expect(matching(db, 'nouvellesemeur')).toBe(1)
    expect(matching(db, 'amour')).toBe(2000)

    // Les nouveaux déclencheurs tiennent l'index à jour ligne à ligne.
    db.prepare("UPDATE bible_verses SET text = 'motmodifie', normalized_text = 'motmodifie' WHERE normalized_text LIKE '%nouvellesemeur%'").run()
    expect(matching(db, 'nouvellesemeur')).toBe(0)
    expect(matching(db, 'motmodifie')).toBe(1)
    db.prepare("DELETE FROM bible_verses WHERE normalized_text = 'motmodifie'").run()
    expect(matching(db, 'motmodifie')).toBe(0)
    expectHealthy(db)
  })

  it("laisse l'ancien index en service si la migration échoue, et importe quand même les versions", () => {
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG,KJV')
    writeFileSync(join(paths.resources, 'bibles', 'LSG.json'), JSON.stringify({ verses: synthetic('lsg') }))
    writeFileSync(join(paths.resources, 'bibles', 'KJV.json'), JSON.stringify({ verses: synthetic('kjv') }))
    writeFileSync(join(paths.resources, 'db', 'schema_v1.sql'), oldSchema())
    database = initDb()
    const originalExec = NativeDatabase.prototype.exec
    vi.spyOn(NativeDatabase.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      if (sql.startsWith('ALTER TABLE bible_verses_fts_next RENAME')) throw new Error('Bascule simulée en échec')
      return originalExec.call(this, sql)
    })
    const posted = runWorker(bundledBibleImportPlan())
    expect(posted.filter((message) => message.type === 'version-done')).toEqual([
      { type: 'version-done', code: 'LSG', count: 1000 }, { type: 'version-done', code: 'KJV', count: 1000 }
    ])
    expect(console.error).toHaveBeenCalledTimes(1)
    vi.mocked(NativeDatabase.prototype.exec).mockRestore()
    expect(ftsColumns(database)).toEqual(['text', 'normalized_text'])
    expectHealthy(database)
    expect(matching(database, 'amour')).toBe(2000)

    // Le lancement suivant termine la migration.
    expect(bundledBibleImportPlan()).toMatchObject({ migrateFts: true })
    runWorker(bundledBibleImportPlan())
    expect(ftsColumns(database)).toEqual(['normalized_text'])
    expectHealthy(database)
    expect(matching(database, 'kjv')).toBe(1000)
  })
})
