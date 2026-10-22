import { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { gunzipSync } from 'zlib'
import { normalizeBibleBookLookup } from '../shared/bibleReferences'
import { BUNDLED_BIBLE_CODES } from '../shared/bibleCatalog'

/**
 * Import des versets bibliques, sans dépendance à Electron : le thread principal l'utilise
 * pour les imports de l'utilisateur, le worker d'import (bibleImportWorker.ts) pour les Bibles
 * embarquées, chacun avec sa propre connexion à la même base.
 */

/** Verset au format d'import : { osis: "JHN", chapter, verse, text }. */
export interface ImportVerse {
  osis: string
  chapter: number
  verse: number
  text: string
}

/** Ce que le worker doit importer : base à ouvrir, dossier `bibles/` et versions manquantes. */
export interface BibleImportPlan {
  dbFile: string
  biblesDir: string
  codes: string[]
  /**
   * Profil créé avec l'ancien index plein texte (text + normalized_text) : le worker le reconstruit
   * sur normalized_text seule avant les imports (voir migrateBibleFts). Absent = rien à migrer.
   */
  migrateFts?: true
}

/** Données du worker : le plan, plus un drapeau partagé (≠ 0) qui demande l'arrêt entre deux versions. */
export interface BibleImportWorkerData extends BibleImportPlan {
  stop: Int32Array
}

export type BibleImportWorkerMessage =
  | { type: 'version-start'; code: string }
  /** count = null : version ignorée (déjà chargée, ressource absente). */
  | { type: 'version-done'; code: string; count: number | null }
  /** Échec journalisé (ressource illisible, base occupée…) : la version reste à importer, reprise au lancement suivant. */
  | { type: 'version-failed'; code: string }
  | { type: 'done' }
  | { type: 'stopped' }

/** Une version comptant au moins ce nombre de versets est considérée comme chargée. */
const LOADED_VERSE_COUNT = 1000
const FTS_TRIGGERS = ['bible_verses_ai', 'bible_verses_ad', 'bible_verses_au']
/** Colonnes qu'un index plein texte des versets peut indexer (ancien schéma : les deux). */
const FTS_COLUMNS = ['text', 'normalized_text']

/**
 * Index plein texte des versets, sur normalized_text seule : mêmes définitions que
 * db/schema_v1.sql (5b et 5c), d'où la migration des anciens profils les recrée.
 */
const ftsTableSql = (name: string): string => `CREATE VIRTUAL TABLE ${name} USING fts5(
  normalized_text,
  content      = 'bible_verses',
  content_rowid= 'id',
  tokenize     = "unicode61 remove_diacritics 2"
)`
const BIBLE_FTS_TRIGGERS_SQL = [
  `CREATE TRIGGER bible_verses_ai AFTER INSERT ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(rowid, normalized_text)
  VALUES (new.id, new.normalized_text);
END`,
  `CREATE TRIGGER bible_verses_ad AFTER DELETE ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(bible_verses_fts, rowid, normalized_text)
  VALUES ('delete', old.id, old.normalized_text);
END`,
  `CREATE TRIGGER bible_verses_au AFTER UPDATE ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(bible_verses_fts, rowid, normalized_text)
  VALUES ('delete', old.id, old.normalized_text);
  INSERT INTO bible_verses_fts(rowid, normalized_text)
  VALUES (new.id, new.normalized_text);
END`
]
/** Pendant la migration : nouvel index en construction, et versions qu'il contient déjà. */
const FTS_NEXT = 'bible_verses_fts_next'
const FTS_MIGRATED = 'bible_verses_fts_migrated'

/** Colonnes indexées par bible_verses_fts, lues dans le schéma réel (ancien ou nouveau profil). */
function ftsColumns(db: DatabaseSync): string[] {
  const columns = (db.prepare('PRAGMA table_info(bible_verses_fts)').all() as { name: string }[]).map((column) => column.name)
  if (!columns.length || columns.some((column) => !FTS_COLUMNS.includes(column))) throw new Error('Index plein texte des versets inattendu')
  return columns
}

const tableExists = (db: DatabaseSync, name: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)

/** Profil créé avec l'ancien index plein texte, qui indexe aussi la colonne text. */
export function bibleFtsNeedsMigration(db: DatabaseSync): boolean {
  return ftsColumns(db).includes('text')
}

interface CanonicalBook {
  id: number
  default_name_fr: string
  default_name_en: string
  testament: string
  canonical_order: number
}

/** Refus d'un fichier dont aucun verset n'appartient à un livre connu, avec les codes en cause. */
function noCanonicalVerseMessage(canonByOsis: Map<string, CanonicalBook | undefined>): string {
  if (!canonByOsis.size) return 'Le fichier ne contient aucun verset : la version installée est conservée.'
  const unknown = [...canonByOsis.keys()]
  const shown = unknown.slice(0, 8).map((code) => `« ${code} »`).join(', ')
  return `Aucun verset d'un livre connu : codes de livres non reconnus (${shown}${unknown.length > 8 ? '…' : ''}). `
    + 'Les livres sont désignés par leur code USFM (GEN, EXO, MAT, JHN…). La version installée est conservée.'
}

/** La migration a déjà recopié cette version dans le nouvel index : il faut le tenir à jour. */
function mirroredInNextFts(db: DatabaseSync, versionId: number): boolean {
  return tableExists(db, FTS_MIGRATED) && !!db.prepare(`SELECT 1 FROM ${FTS_MIGRATED} WHERE version_id = ?`).get(versionId)
}

/**
 * Versions embarquées demandées : IMPACTPAROLELIVE_BUNDLED_BIBLES (« LSG,KJV », profils de test)
 * restreint la liste ; vide ou absente, toutes les versions embarquées.
 */
export function requestedBundledBibleCodes(value = process.env['IMPACTPAROLELIVE_BUNDLED_BIBLES']): string[] {
  const requested = value
    ?.split(',')
    .map((code) => code.trim())
    .filter((code) => BUNDLED_BIBLE_CODES.includes(code))
  return requested?.length ? requested : BUNDLED_BIBLE_CODES
}

function bundledBibleFiles(biblesDir: string, code: string): { gz: string; plain: string } {
  return { gz: join(biblesDir, `${code}.json.gz`), plain: join(biblesDir, `${code}.json`) }
}

/** Lit `bibles/<code>.json.gz` (ou `.json`) ; null si la ressource est absente, erreur si elle est illisible. */
export function readBundledBible(biblesDir: string, code: string): ImportVerse[] | null {
  const { gz, plain } = bundledBibleFiles(biblesDir, code)
  let buf: Buffer
  if (existsSync(gz)) buf = gunzipSync(readFileSync(gz))
  else if (existsSync(plain)) buf = readFileSync(plain)
  else return null
  const data = JSON.parse(buf.toString('utf8')) as { verses?: unknown }
  if (!Array.isArray(data.verses)) throw new Error(`Aucune liste de versets dans ${code}`)
  return data.verses as ImportVerse[]
}

/** Sonde bornée par l'index (version_id, …) : inutile de compter tous les versets à chaque lancement. */
export function isBibleVersionLoaded(db: DatabaseSync, versionId: number): boolean {
  return !!db.prepare(`SELECT 1 FROM bible_verses WHERE version_id = ? LIMIT 1 OFFSET ${LOADED_VERSE_COUNT - 1}`).get(versionId)
}

/** Versions embarquées à importer : cataloguées, pas encore chargées et dont la ressource existe. */
export function pendingBundledBibles(db: DatabaseSync, biblesDir: string, codes: string[]): string[] {
  const findVersion = db.prepare('SELECT id FROM bible_versions WHERE code = ?')
  return codes.filter((code) => {
    const version = findVersion.get(code) as { id: number } | undefined
    if (!version || isBibleVersionLoaded(db, version.id)) return false
    const { gz, plain } = bundledBibleFiles(biblesDir, code)
    return existsSync(gz) || existsSync(plain)
  })
}

/**
 * Remplace les versets d'une version en une seule transaction : la version est importée en
 * entier ou pas du tout. Le texte est normalisé avant de prendre le verrou d'écriture, que
 * BEGIN IMMEDIATE prend d'emblée (busy_timeout) : une écriture d'une autre connexion ne peut
 * pas invalider la transaction en cours de route.
 * Les déclencheurs FTS sont suspendus pendant l'insertion, puis l'index de la version est
 * construit d'un bloc à partir des lignes finales : plus rapide que l'indexation ligne à ligne,
 * et juste même quand le fichier répète une référence (INSERT OR REPLACE ne déclenche pas la
 * suppression FTS de la ligne remplacée).
 * onlyIfMissing (worker) : la version est revérifiée sous le verrou et laissée intacte (null)
 * si une autre connexion l'a chargée entre-temps, par exemple un import de l'utilisateur.
 * Un fichier sans aucun verset d'un livre connu (liste vide, codes OSIS « John » au lieu des
 * codes USFM « JHN »…) est refusé avant toute écriture : la version installée reste intacte.
 * Les colonnes indexées suivent le schéma réel de l'index (ancien profil : text et
 * normalized_text) ; pendant la migration de l'index (migrateBibleFts), le nouvel index est
 * tenu à jour dans la même transaction pour les versions qu'il contient déjà.
 */
export function replaceBibleVersion(db: DatabaseSync, versionId: number, verses: ImportVerse[]): number
export function replaceBibleVersion(db: DatabaseSync, versionId: number, verses: ImportVerse[], options: { onlyIfMissing: boolean }): number | null
export function replaceBibleVersion(db: DatabaseSync, versionId: number, verses: ImportVerse[], options = { onlyIfMissing: false }): number | null {
  const rows = verses.map((verse, index) => {
    if (typeof verse?.text !== 'string') throw new Error(`Verset ${index + 1} : texte manquant.`)
    return { ...verse, normalized: normalizeBibleBookLookup(verse.text) }
  })
  const findCanon = db.prepare('SELECT id, default_name_fr, default_name_en, testament, canonical_order FROM canonical_books WHERE osis_code = ?')
  const canonByOsis = new Map<string, CanonicalBook | undefined>()
  for (const r of rows) {
    if (!canonByOsis.has(r.osis)) canonByOsis.set(r.osis, findCanon.get(r.osis) as CanonicalBook | undefined)
  }
  if (!rows.some((r) => canonByOsis.get(r.osis))) throw new Error(noCanonicalVerseMessage(canonByOsis))

  db.exec('BEGIN IMMEDIATE')
  try {
    if (options.onlyIfMissing && isBibleVersionLoaded(db, versionId)) {
      db.exec('COMMIT')
      return null
    }
    const triggers = db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'trigger'
      AND name IN (${FTS_TRIGGERS.map(() => '?').join(', ')})`).all(...FTS_TRIGGERS) as { name: string; sql: string | null }[]
    if (triggers.length !== FTS_TRIGGERS.length || triggers.some((trigger) => !trigger.sql)) throw new Error('Déclencheurs FTS incomplets')
    const columns = ftsColumns(db).join(', ')
    const mirrored = mirroredInNextFts(db, versionId)
    // Nouvel index en construction : il oublie les lignes remplacées avant leur suppression.
    if (mirrored) {
      db.prepare(`INSERT INTO ${FTS_NEXT}(${FTS_NEXT}, rowid, normalized_text)
        SELECT 'delete', id, normalized_text FROM bible_verses WHERE version_id = ?`).run(versionId)
    }
    // Déclencheurs encore actifs : l'index oublie les lignes remplacées (version partielle, réimport).
    db.prepare('DELETE FROM bible_verses WHERE version_id = ?').run(versionId)
    for (const trigger of triggers) db.exec(`DROP TRIGGER ${trigger.name}`)

    const findBook = db.prepare('SELECT id FROM bible_books WHERE version_id = ? AND canonical_book_id = ?')
    const insBook = db.prepare('INSERT INTO bible_books (version_id, canonical_book_id, book_number, name, testament) VALUES (?,?,?,?,?)')
    const insVerse = db.prepare('INSERT OR REPLACE INTO bible_verses (version_id, book_id, chapter, verse, text, normalized_text) VALUES (?,?,?,?,?,?)')
    const lang = db.prepare('SELECT language FROM bible_versions WHERE id = ?').get(versionId) as { language: string }
    const bookCache = new Map<string, number>()
    for (const r of rows) {
      let bookId = bookCache.get(r.osis)
      if (bookId == null) {
        const canon = canonByOsis.get(r.osis)
        if (!canon) continue // livre hors canon : ignoré
        const existing = findBook.get(versionId, canon.id) as { id: number } | undefined
        bookId = existing
          ? existing.id
          : Number(insBook.run(versionId, canon.id, canon.canonical_order, lang.language === 'en' ? canon.default_name_en : canon.default_name_fr, canon.testament).lastInsertRowid)
        bookCache.set(r.osis, bookId)
      }
      insVerse.run(versionId, bookId, r.chapter, r.verse, r.text, r.normalized)
    }

    for (const trigger of triggers) db.exec(trigger.sql as string)
    db.prepare(`INSERT INTO bible_verses_fts(rowid, ${columns})
      SELECT id, ${columns} FROM bible_verses WHERE version_id = ? ORDER BY id`).run(versionId)
    if (mirrored) {
      db.prepare(`INSERT INTO ${FTS_NEXT}(rowid, normalized_text)
        SELECT id, normalized_text FROM bible_verses WHERE version_id = ? ORDER BY id`).run(versionId)
    }
    const count = (db.prepare('SELECT COUNT(*) AS n FROM bible_verses WHERE version_id = ?').get(versionId) as { n: number }).n
    db.exec('COMMIT')
    return count
  } catch (e) {
    // SQLite annule déjà seul la transaction sur FULL/IOERR/BUSY : un second
    // ROLLBACK lèverait « no transaction is active » et masquerait l'erreur d'origine.
    if (db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
}

export interface BundledBibleImportOptions {
  biblesDir: string
  codes: string[]
  /** Consulté avant chaque version : true arrête l'import (les versions déjà importées restent). */
  shouldStop?: () => boolean
  onVersionStart?: (code: string) => void
  /** count = null : version ignorée (déjà chargée, ressource absente). */
  onVersionDone?: (code: string, count: number | null) => void
  /** Échec journalisé : la version reste à importer. */
  onVersionFailed?: (code: string) => void
}

/**
 * Importe les Bibles embarquées manquantes, une transaction par version. Idempotent : une
 * version déjà chargée est ignorée, et une version interrompue (coupure, arrêt) est reprise
 * en entier au lancement suivant. Tolérant : une ressource absente ou corrompue est journalisée
 * et n'empêche pas les autres versions ; un échec est signalé (onVersionFailed) pour l'interface.
 */
export function importBundledBibles(
  db: DatabaseSync,
  options: BundledBibleImportOptions
): { imported: { code: string; count: number }[]; failed: string[]; stopped: boolean } {
  const findVersion = db.prepare('SELECT id FROM bible_versions WHERE code = ?')
  const imported: { code: string; count: number }[] = []
  const failed: string[] = []
  for (const code of options.codes) {
    if (options.shouldStop?.()) return { imported, failed, stopped: true }
    options.onVersionStart?.(code)
    const startedAt = performance.now()
    let count: number | null = null
    try {
      const version = findVersion.get(code) as { id: number } | undefined
      const verses = version && !isBibleVersionLoaded(db, version.id) ? readBundledBible(options.biblesDir, code) : null
      // Revérifiée sous le verrou : un import de l'utilisateur a pu charger la version pendant la lecture du fichier.
      if (version && verses) count = replaceBibleVersion(db, version.id, verses, { onlyIfMissing: true })
      if (count != null) {
        imported.push({ code, count })
        console.log(`[bibles] ${code} : ${count} versets importés (${Math.round(performance.now() - startedAt)} ms)`)
      }
    } catch (error) {
      console.error(`[bibles] échec de l'import ${code} :`, error)
      failed.push(code)
      options.onVersionFailed?.(code)
      continue
    }
    options.onVersionDone?.(code, count)
  }
  return { imported, failed, stopped: false }
}

/** Transaction d'écriture du worker (BEGIN IMMEDIATE) : tout ou rien. */
function writeTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
}

/**
 * Reconstruit l'index plein texte d'un ancien profil (text + normalized_text) sur
 * normalized_text seule, dans le worker et sans tenir le verrou d'écriture plus longtemps qu'un
 * import de version : le nouvel index (bible_verses_fts_next) est rempli version par version,
 * chacune dans sa transaction et notée dans bible_verses_fts_migrated, puis remplace l'ancien
 * en une transaction (déclencheurs compris). Jamais de « rebuild » global sous verrou : il
 * bloquerait les écritures de la console au-delà de leur busy_timeout (5 s).
 * Pendant la migration, la recherche continue sur l'ancien index (aucune requête ne nomme de
 * colonne) et replaceBibleVersion tient le nouvel index à jour pour les versions déjà recopiées.
 * Reprise : un arrêt ou une coupure laisse les versions recopiées ; le lancement suivant
 * continue avec les autres. Renvoie 'stopped' si shouldStop l'a interrompue.
 */
export function migrateBibleFts(db: DatabaseSync, shouldStop: () => boolean = () => false): 'migrated' | 'stopped' | 'unchanged' {
  if (!bibleFtsNeedsMigration(db)) return 'unchanged'
  writeTransaction(db, () => {
    if (!tableExists(db, FTS_NEXT)) db.exec(ftsTableSql(FTS_NEXT))
    db.exec(`CREATE TABLE IF NOT EXISTS ${FTS_MIGRATED} (version_id INTEGER PRIMARY KEY)`)
  })
  // Versions qui ont des versets et pas encore d'entrées dans le nouvel index.
  const pendingVersions = db.prepare(`SELECT id FROM bible_versions ver
    WHERE EXISTS (SELECT 1 FROM bible_verses v WHERE v.version_id = ver.id)
      AND id NOT IN (SELECT version_id FROM ${FTS_MIGRATED}) ORDER BY id`)
  const pending = (): number[] => (pendingVersions.all() as { id: number }[]).map((row) => row.id)
  for (;;) {
    const versions = pending()
    if (!versions.length) {
      // Bascule atomique, sauf si un import de l'utilisateur vient d'ajouter une version.
      const swapped = writeTransaction(db, () => {
        if (pending().length) return false
        for (const trigger of FTS_TRIGGERS) db.exec(`DROP TRIGGER IF EXISTS ${trigger}`)
        db.exec('DROP TABLE bible_verses_fts')
        db.exec(`ALTER TABLE ${FTS_NEXT} RENAME TO bible_verses_fts`)
        for (const sql of BIBLE_FTS_TRIGGERS_SQL) db.exec(sql)
        db.exec(`DROP TABLE ${FTS_MIGRATED}`)
        return true
      })
      if (swapped) return 'migrated'
      continue
    }
    for (const versionId of versions) {
      if (shouldStop()) return 'stopped'
      writeTransaction(db, () => {
        if (db.prepare(`SELECT 1 FROM ${FTS_MIGRATED} WHERE version_id = ?`).get(versionId)) return
        db.prepare(`INSERT INTO ${FTS_NEXT}(rowid, normalized_text)
          SELECT id, normalized_text FROM bible_verses WHERE version_id = ? ORDER BY id`).run(versionId)
        db.prepare(`INSERT INTO ${FTS_MIGRATED} (version_id) VALUES (?)`).run(versionId)
      })
    }
  }
}

/**
 * Migration de l'index dans le worker, avant les imports : un échec est journalisé sans
 * empêcher les imports (l'ancien index reste juste et la migration reprend au lancement suivant).
 */
function migrateBibleFtsLogged(db: DatabaseSync, shouldStop: () => boolean): ReturnType<typeof migrateBibleFts> | 'failed' {
  const startedAt = performance.now()
  try {
    const result = migrateBibleFts(db, shouldStop)
    if (result === 'migrated') console.log(`[bibles] index plein texte reconstruit sur le texte normalisé (${Math.round(performance.now() - startedAt)} ms)`)
    return result
  } catch (error) {
    console.error("[bibles] échec de la migration de l'index plein texte, reprise au prochain lancement :", error)
    return 'failed'
  }
}

/** Connexion dédiée du worker : WAL partagé avec le thread principal, attente du verrou d'écriture. */
export function openBibleImportConnection(dbFile: string): DatabaseSync {
  const db = new DatabaseSync(dbFile)
  // Le thread principal n'écrit que de courtes transactions : on les attend plutôt qu'échouer.
  db.exec('PRAGMA busy_timeout = 30000')
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  return db
}

/** Corps du worker d'import, exécutable hors thread (tests) : connexion propre, progression, fermeture. */
export function runBibleImportWorker(data: BibleImportWorkerData, post: (message: BibleImportWorkerMessage) => void): void {
  const db = openBibleImportConnection(data.dbFile)
  const shouldStop = (): boolean => Atomics.load(data.stop, 0) !== 0
  let stopped = false
  try {
    if (data.migrateFts) stopped = migrateBibleFtsLogged(db, shouldStop) === 'stopped'
    if (!stopped) stopped = importBundledBibles(db, {
      biblesDir: data.biblesDir,
      codes: data.codes,
      shouldStop,
      onVersionStart: (code) => post({ type: 'version-start', code }),
      onVersionDone: (code, count) => post({ type: 'version-done', code, count }),
      onVersionFailed: (code) => post({ type: 'version-failed', code })
    }).stopped
  } finally {
    db.close()
  }
  post({ type: stopped ? 'stopped' : 'done' })
}
