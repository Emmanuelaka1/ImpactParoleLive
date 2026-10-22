import { DatabaseSync } from 'node:sqlite'
import { app } from 'electron'
import { dirname, join, resolve } from 'path'
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync } from 'fs'
import { parseVerseSpec } from './refs'
import {
  bibleFtsNeedsMigration,
  pendingBundledBibles,
  replaceBibleVersion,
  requestedBundledBibleCodes,
  type BibleImportPlan,
  type ImportVerse
} from './bibleImport'
import { createDerouleRepository } from './derouleRepository'
import { createPosterStore, inspectPoster, isLocalMediaPath, paletteImageType, type PosterStore } from './mediaPosters'
import { bibleBookMatchesReference, normalizeBibleBookLookup } from '../shared/bibleReferences'
import type {
  BibleVersion,
  BibleBook,
  VerseResult,
  VerseComparison,
  VerseVersionText,
  Song,
  SongDetail,
  SongSection,
  SongCollection,
  MediaItem,
  MediaPatch,
  DerouleItem,
  AppSettingsView,
  CustomTheme,
  CurrentService,
  CountdownPreset,
  CountdownPresetDraft,
  AudioSuggestionDraft,
  AudioSuggestionHistoryItem,
  AudioSuggestionStatus,
  TtsGeneration,
  TtsModelId,
  TtsProvider,
  TtsVoiceSample,
  TtsVoiceSettings
} from '../shared/types'
import { BIBLE_VERSION_CATALOG } from '../shared/bibleCatalog'
import { themeAfterCustomThemes } from '../shared/customThemeSettings'
import { normalizeReferenceStyle } from '../shared/referenceStyle'
import { normalizeTimerStyle } from '../shared/timerStyle'
import { normalizeChurchBrand } from '../shared/churchBrand'
import { customTheme } from './ipc/themeValidation'
import {
  DEFAULT_BACKGROUND_ASSETS,
  DEFAULT_BACKGROUND_DEV_RESOURCE_DIR,
  DEFAULT_BACKGROUND_LICENSE,
  DEFAULT_BACKGROUND_PACKAGED_RESOURCE_DIR,
  defaultBackgroundFromSource,
  defaultBackgroundSource,
  defaultBackgroundThumbFileName
} from '../shared/defaultBackgrounds'

export type { ImportVerse }

const MEDIA_COLORS: Record<string, string> = {
  image: '#1c2e4a',
  video: '#3a2a44',
  logo: '#1e1e28'
}

let db: DatabaseSync
let dbFile = ''
/** Attente du verrou d'écriture tenu par une autre connexion (worker d'import des Bibles). */
const BUSY_TIMEOUT_MS = 5000
let derouleRepository: ReturnType<typeof createDerouleRepository>
let posterStore: PosterStore

const VERSION_ORDER_SQL = BIBLE_VERSION_CATALOG
  .map((v, i) => `WHEN '${v.code.replace(/'/g, "''")}' THEN ${i}`)
  .join('\n                  ')

export function getDbPath(): string {
  return dbFile
}

/**
 * Transaction synchrone (node:sqlite n'a pas de helper `transaction`). IMMEDIATE : le verrou
 * d'écriture est pris d'emblée, en attendant au plus busy_timeout que le worker d'import des
 * Bibles libère le sien. Une transaction différée qui lit puis écrit échouerait aussitôt en
 * SQLITE_BUSY (SQLite n'attend pas pour une connexion qui tient déjà une lecture).
 */
function txn<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    // SQLite annule déjà seul la transaction sur FULL/IOERR/BUSY : un second
    // ROLLBACK lèverait « no transaction is active » et masquerait l'erreur d'origine.
    if (db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
}

/** Chemin d'une ressource (schéma/seed) en dev comme en packagé. */
function resourcePath(rel: string): string {
  return app.isPackaged ? join(process.resourcesPath, rel) : join(app.getAppPath(), rel)
}

/**
 * Ouvre la base et la met à niveau (schéma, seed, migrations, catalogue, fonds), de façon
 * synchrone mais rapide. Les Bibles embarquées manquantes ne sont PAS importées ici : voir
 * bundledBibleImportPlan, exécuté par le worker d'import pendant que la console s'ouvre.
 */
export function initDb(): DatabaseSync {
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  dbFile = join(dir, 'impactparolelive.db')
  db = new DatabaseSync(dbFile)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  // Le worker d'import des Bibles (ou un outil externe) tient le verrou d'écriture le temps
  // d'une version : attendre plutôt qu'échouer aussitôt en SQLITE_BUSY.
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
  // Recherche insensible aux accents et à la ponctuation (lower() de SQLite ne traite que l'ASCII).
  db.function('ipl_norm', { deterministic: true }, (value) => (typeof value === 'string' ? normalize(value) : ''))

  const installed = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bible_versions'")
    .get()
  if (!installed) {
    // Installation atomique : un premier lancement interrompu ne laisse pas une
    // base « installée » (table bible_versions présente) avec un seed incomplet.
    // Le WAL est déjà actif : les PRAGMA des scripts sont alors sans effet ici.
    txn(() => {
      db.exec(readFileSync(resourcePath('db/schema_v1.sql'), 'utf8'))
      db.exec(readFileSync(resourcePath('db/seed_v1.sql'), 'utf8'))
      for (const dev of ['db/seed_dev_verses.sql', 'db/seed_dev_songs.sql']) {
        const p = resourcePath(dev)
        if (existsSync(p)) db.exec(readFileSync(p, 'utf8'))
      }
    })
  }
  migrate()
  posterStore = createPosterStore(db)
  derouleRepository = createDerouleRepository(db)
  // Premier lancement : le culte courant est créé ici, avant que le worker d'import des Bibles
  // ne prenne le verrou d'écriture, plutôt qu'à la première lecture du déroulé par la console.
  derouleRepository.currentService()
  ensureBibleVersionCatalog()
  seedDefaultBackgrounds()
  return db
}

/**
 * Bibles embarquées encore à importer (premier lancement : toutes ; ensuite, seulement une
 * version manquante ou interrompue). Le catalogue est déjà synchronisé par initDb.
 * Un profil créé avec l'ancien index plein texte le fait aussi migrer par le worker, en tâche
 * de fond : jamais dans initDb, qui tiendrait le verrou d'écriture plusieurs secondes.
 */
export function bundledBibleImportPlan(): BibleImportPlan {
  const biblesDir = resourcePath('bibles')
  const codes = pendingBundledBibles(db, biblesDir, requestedBundledBibleCodes())
  return bibleFtsNeedsMigration(db) ? { dbFile, biblesDir, codes, migrateFts: true } : { dbFile, biblesDir, codes }
}

/** Migrations légères et idempotentes pour les bases créées avant une évolution de schéma. */
function migrate(): void {
  // Doublon de l'index unique de bible_verses (mêmes colonnes) : il doublait le coût de l'import.
  db.exec('DROP INDEX IF EXISTS idx_bible_verses_ref')
  // Plafond des identifiants de médias (voir insertMediaFile), initialisé au plus grand id actuel.
  db.exec('CREATE TABLE IF NOT EXISTS id_high_water (name TEXT PRIMARY KEY, value INTEGER NOT NULL)')
  db.exec("INSERT OR IGNORE INTO id_high_water (name, value) SELECT 'media_files', COALESCE(MAX(id), 0) FROM media_files")
  const cols = db.prepare('PRAGMA table_info(service_items)').all() as unknown as { name: string }[]
  if (!cols.some((c) => c.name === 'payload')) db.exec('ALTER TABLE service_items ADD COLUMN payload TEXT')
  // Thème actif (persistance par nom — §15)
  const aset = db.prepare('PRAGMA table_info(app_settings)').all() as unknown as { name: string }[]
  if (!aset.some((c) => c.name === 'active_theme')) db.exec("ALTER TABLE app_settings ADD COLUMN active_theme TEXT DEFAULT 'Studio'")
  if (!aset.some((c) => c.name === 'default_projection_background_id')) db.exec('ALTER TABLE app_settings ADD COLUMN default_projection_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL')
  if (!aset.some((c) => c.name === 'default_projection_scrim')) db.exec('ALTER TABLE app_settings ADD COLUMN default_projection_scrim REAL NOT NULL DEFAULT 0.45')
  if (!aset.some((c) => c.name === 'default_home_background_id')) db.exec('ALTER TABLE app_settings ADD COLUMN default_home_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL')
  if (!aset.some((c) => c.name === 'default_home_scrim')) db.exec('ALTER TABLE app_settings ADD COLUMN default_home_scrim REAL NOT NULL DEFAULT 0.45')
  if (!aset.some((c) => c.name === 'default_return_background_id')) db.exec('ALTER TABLE app_settings ADD COLUMN default_return_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL')
  if (!aset.some((c) => c.name === 'default_return_scrim')) db.exec('ALTER TABLE app_settings ADD COLUMN default_return_scrim REAL NOT NULL DEFAULT 0.45')
  if (!aset.some((c) => c.name === 'default_return_home_background_id')) db.exec('ALTER TABLE app_settings ADD COLUMN default_return_home_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL')
  if (!aset.some((c) => c.name === 'default_return_home_scrim')) db.exec('ALTER TABLE app_settings ADD COLUMN default_return_home_scrim REAL NOT NULL DEFAULT 0.45')
  if (!aset.some((c) => c.name === 'projection_display_id')) db.exec('ALTER TABLE app_settings ADD COLUMN projection_display_id TEXT')
  if (!aset.some((c) => c.name === 'return_display_id')) db.exec('ALTER TABLE app_settings ADD COLUMN return_display_id TEXT')
  if (!aset.some((c) => c.name === 'visible_bible_version_codes')) db.exec('ALTER TABLE app_settings ADD COLUMN visible_bible_version_codes TEXT')
  if (!aset.some((c) => c.name === 'verse_line_break')) db.exec('ALTER TABLE app_settings ADD COLUMN verse_line_break INTEGER NOT NULL DEFAULT 0')
  // Thèmes de l'utilisateur (JSON) : AppSettingsView.customThemes, désignés par « custom:<id> ».
  if (!aset.some((c) => c.name === 'custom_themes')) db.exec("ALTER TABLE app_settings ADD COLUMN custom_themes TEXT DEFAULT '[]'")
  // Style de la référence biblique (JSON) : AppSettingsView.referenceStyle ; NULL = style par défaut.
  if (!aset.some((c) => c.name === 'reference_style')) db.exec('ALTER TABLE app_settings ADD COLUMN reference_style TEXT')
  // Styles de l'horloge et des minuteurs (JSON) : AppSettingsView.timerStyle ; NULL = styles par défaut.
  if (!aset.some((c) => c.name === 'timer_style')) db.exec('ALTER TABLE app_settings ADD COLUMN timer_style TEXT')
  // Identité de l'église (JSON) : AppSettingsView.churchBrand ; NULL = rien d'affiché.
  if (!aset.some((c) => c.name === 'church_brand')) db.exec('ALTER TABLE app_settings ADD COLUMN church_brand TEXT')
  // Recueils de chants (ajoutés après coup → bases antérieures)
  db.exec(`
    CREATE TABLE IF NOT EXISTS song_collections (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    CREATE TABLE IF NOT EXISTS song_collection_items (
      id INTEGER PRIMARY KEY,
      collection_id INTEGER NOT NULL REFERENCES song_collections(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      display_order INTEGER NOT NULL DEFAULT 0, UNIQUE (collection_id, song_id));
    CREATE TABLE IF NOT EXISTS audio_suggestion_history (
      id INTEGER PRIMARY KEY,
      transcript TEXT NOT NULL,
      reference TEXT NOT NULL,
      version_code TEXT NOT NULL,
      verse_text TEXT NOT NULL,
      confidence INTEGER NOT NULL CHECK (confidence BETWEEN 0 AND 100),
      match_kind TEXT NOT NULL CHECK (match_kind IN ('explicit_reference','exact_fragment','keyword_match')),
      matched_query TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'detected'
        CHECK (status IN ('detected','previewed','queued','projected','ignored')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    CREATE INDEX IF NOT EXISTS idx_audio_suggestion_history_created
      ON audio_suggestion_history(created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS tts_voice_samples (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    CREATE TABLE IF NOT EXISTS tts_generations (
      id INTEGER PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'elevenlabs' CHECK (provider IN ('local','elevenlabs')),
      text TEXT NOT NULL,
      voice_id TEXT NOT NULL,
      voice_name TEXT NOT NULL,
      model_id TEXT NOT NULL,
      settings_json TEXT NOT NULL,
      file_path TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    CREATE INDEX IF NOT EXISTS idx_tts_generations_created
      ON tts_generations(created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS media_usage (
      media_id INTEGER PRIMARY KEY REFERENCES media_files(id) ON DELETE CASCADE,
      projection_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT);
  `)
  const ttsCols = db.prepare('PRAGMA table_info(tts_generations)').all() as unknown as { name: string }[]
  if (!ttsCols.some((c) => c.name === 'provider')) {
    db.exec("ALTER TABLE tts_generations ADD COLUMN provider TEXT NOT NULL DEFAULT 'elevenlabs' CHECK (provider IN ('local','elevenlabs'))")
  }
  // saveSettings fait un UPDATE … WHERE id=1 : sans cette ligne, aucun paramètre ne serait conservé.
  db.exec('INSERT OR IGNORE INTO app_settings (id) VALUES (1)')
}

/** Ajoute/met à jour les versions connues sans injecter de textes non fournis. */
function ensureBibleVersionCatalog(): void {
  const existing = db.prepare('SELECT id FROM bible_versions').all() as unknown as { id: number }[]
  let nextId = existing.reduce((max, row) => Math.max(max, row.id), 0) + 1
  const find = db.prepare('SELECT id FROM bible_versions WHERE code = ?')
  const insert = db.prepare(
    `INSERT INTO bible_versions
       (id, name, code, language, license_type, access_mode, copyright, is_active, is_default)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
  )
  const update = db.prepare(
    `UPDATE bible_versions
     SET name = ?, language = ?, license_type = ?, access_mode = ?, copyright = ?, is_active = 1
     WHERE code = ? AND (name IS NOT ? OR language IS NOT ? OR license_type IS NOT ?
       OR access_mode IS NOT ? OR copyright IS NOT ? OR is_active IS NOT 1)`
  )

  txn(() => {
    for (const version of BIBLE_VERSION_CATALOG) {
      const row = find.get(version.code) as { id: number } | undefined
      if (row) {
        const values = [version.name, version.language, version.licenseType, version.accessMode, version.copyright]
        update.run(...values, version.code, ...values)
      } else {
        insert.run(
          nextId++,
          version.name,
          version.code,
          version.language,
          version.licenseType,
          version.accessMode,
          version.copyright,
          version.code === 'LSG' ? 1 : 0
        )
      }
    }
  })
}

/**
 * Insère un média sous un identifiant jamais attribué : au-delà du plus grand id existant ET du
 * plafond id_high_water. Sans AUTOINCREMENT, SQLite redonnerait l'id du dernier média supprimé, et
 * les références restées sur l'ancien (media://m/<id> du déroulé, de ses modèles, de l'historique
 * des visuels) afficheraient le nouveau sans avertissement. À appeler dans une transaction (txn).
 */
function insertMediaFile(type: 'image' | 'video', title: string, filePath: string): number {
  const { id } = db.prepare(
    `SELECT MAX(COALESCE((SELECT value FROM id_high_water WHERE name = 'media_files'), 0),
                COALESCE((SELECT MAX(id) FROM media_files), 0)) + 1 AS id`
  ).get() as { id: number }
  db.prepare('INSERT INTO media_files (id, type, title, file_path) VALUES (?, ?, ?, ?)').run(id, type, title, filePath)
  db.prepare(
    `INSERT INTO id_high_water (name, value) VALUES ('media_files', ?)
       ON CONFLICT(name) DO UPDATE SET value = MAX(value, excluded.value)`
  ).run(id)
  return id
}

function defaultBackgroundDiskPath(fileName: string): string {
  const dir = app.isPackaged ? DEFAULT_BACKGROUND_PACKAGED_RESOURCE_DIR : DEFAULT_BACKGROUND_DEV_RESOURCE_DIR
  return resourcePath(`${dir}/${fileName}`)
}

function seedDefaultBackgrounds(): void {
  const findBySource = db.prepare(
    `SELECT mf.id AS mediaId, ia.id AS assetId
       FROM image_assets ia
       JOIN media_files mf ON mf.id = ia.media_file_id
      WHERE ia.source = ?
      LIMIT 1`
  )
  const findByPath = db.prepare('SELECT id AS mediaId FROM media_files WHERE file_path = ? LIMIT 1')
  const findAsset = db.prepare('SELECT id AS assetId FROM image_assets WHERE media_file_id = ? LIMIT 1')
  const updateMediaRow = db.prepare(
    `UPDATE media_files
        SET type = 'image',
            title = ?,
            file_path = ?,
            thumbnail_path = NULL,
            duration = NULL
      WHERE id = ? AND (type IS NOT 'image' OR title IS NOT ? OR file_path IS NOT ?
        OR thumbnail_path IS NOT NULL OR duration IS NOT NULL)`
  )
  const insertAssetRow = db.prepare(
    `INSERT INTO image_assets
       (media_file_id, title, description, category, theme, orientation, license_status, source, author, asset_origin)
     VALUES (?, ?, ?, 'Fonds', 'Fond d''ecran', 'landscape', ?, ?, 'ICC Brest', 'imported')`
  )
  const updateAssetRow = db.prepare(
    `UPDATE image_assets
        SET title = ?,
            description = ?,
            category = 'Fonds',
            theme = 'Fond d''ecran',
            orientation = 'landscape',
            license_status = ?,
            source = ?,
            author = 'ICC Brest',
            asset_origin = 'imported',
            is_active = 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = ? AND (title IS NOT ? OR description IS NOT ? OR category IS NOT 'Fonds'
        OR theme IS NOT 'Fond d''ecran' OR orientation IS NOT 'landscape' OR license_status IS NOT ?
        OR source IS NOT ? OR author IS NOT 'ICC Brest' OR asset_origin IS NOT 'imported' OR is_active IS NOT 1)`
  )
  const findTags = db.prepare('SELECT tag, language FROM image_tags WHERE image_asset_id = ? ORDER BY id')
  const deleteTags = db.prepare('DELETE FROM image_tags WHERE image_asset_id = ?')
  const insertTag = db.prepare("INSERT INTO image_tags (image_asset_id, tag, language) VALUES (?, ?, 'fr')")

  txn(() => {
    for (const bg of DEFAULT_BACKGROUND_ASSETS) {
      const filePath = defaultBackgroundDiskPath(bg.fileName)
      if (!existsSync(filePath)) {
        console.warn(`[backgrounds] fond introuvable : ${filePath}`)
        continue
      }

      const source = defaultBackgroundSource(bg.fileName)
      const description = `Fond d'ecran integre : ${bg.title}`
      let mediaId: number
      let assetId: number

      const seeded = findBySource.get(source) as { mediaId: number; assetId: number } | undefined
      if (seeded) {
        mediaId = seeded.mediaId
        assetId = seeded.assetId
        updateMediaRow.run(bg.title, filePath, mediaId, bg.title, filePath)
      } else {
        const existingMedia = findByPath.get(filePath) as { mediaId: number } | undefined
        if (existingMedia) {
          mediaId = existingMedia.mediaId
          updateMediaRow.run(bg.title, filePath, mediaId, bg.title, filePath)
          const asset = findAsset.get(mediaId) as { assetId: number } | undefined
          assetId = asset?.assetId ?? ensureAssetRow(mediaId, 'image')
        } else {
          mediaId = insertMediaFile('image', bg.title, filePath)
          assetId = Number(insertAssetRow.run(mediaId, bg.title, description, DEFAULT_BACKGROUND_LICENSE, source).lastInsertRowid)
        }
      }

      const values = [bg.title, description, DEFAULT_BACKGROUND_LICENSE, source]
      updateAssetRow.run(...values, assetId, ...values)
      const tags = findTags.all(assetId) as { tag: string; language: string | null }[]
      if (tags.length !== bg.tags.length || tags.some((row, index) => row.tag !== bg.tags[index] || row.language !== 'fr')) {
        deleteTags.run(assetId)
        for (const tag of bg.tags) insertTag.run(assetId, tag)
      }
    }
  })
}

export function listVersions(): BibleVersion[] {
  return db
    .prepare(
      `SELECT id, code, name, language
       FROM bible_versions
       WHERE is_active = 1
       ORDER BY CASE code
                  ${VERSION_ORDER_SQL}
                  ELSE 50
                END,
                language DESC,
                code`
    )
    .all() as unknown as BibleVersion[]
}

function defaultVersionId(): number {
  const row = db.prepare('SELECT default_bible_version_id AS id FROM app_settings WHERE id = 1').get() as
    | { id: number | null }
    | undefined
  return row?.id ?? 1
}

function parseVisibleBibleVersionCodes(value: string | null | undefined): string[] | undefined {
  if (!value) return undefined
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return undefined
    const seen = new Set<string>()
    const codes = parsed
      .filter((code): code is string => typeof code === 'string')
      .map((code) => code.trim())
      .filter((code) => {
        if (!code || seen.has(code)) return false
        seen.add(code)
        return true
      })
    return codes.length ? codes : undefined
  } catch {
    return undefined
  }
}

function encodeVisibleBibleVersionCodes(codes: string[] | undefined, defaultCode: string): string | null {
  if (!Array.isArray(codes)) return null
  const knownRows = db.prepare('SELECT code FROM bible_versions WHERE is_active = 1').all() as unknown as { code: string }[]
  const known = new Set(knownRows.map((row) => row.code))
  const selected = new Set<string>()
  for (const code of codes) {
    const value = code.trim()
    if (known.has(value)) selected.add(value)
  }
  if (defaultCode && known.has(defaultCode)) selected.add(defaultCode)
  return selected.size ? JSON.stringify([...selected]) : null
}

/** Nombre de thèmes de l'utilisateur conservés (borne aussi de la validation IPC). */
const MAX_CUSTOM_THEMES = 50

/**
 * Thèmes de l'utilisateur bien formés (mêmes règles que settings:save), sans doublon
 * d'identifiant : une entrée invalide est écartée, jamais la liste entière.
 */
function sanitizeCustomThemes(value: unknown): CustomTheme[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const themes: CustomTheme[] = []
  for (const entry of value) {
    try {
      const theme = customTheme(entry, 'Thème enregistré')
      if (seen.has(theme.id)) continue
      seen.add(theme.id)
      themes.push(theme)
    } catch {
      // Entrée endommagée ou d'un format ultérieur : ignorée.
    }
    if (themes.length >= MAX_CUSTOM_THEMES) break
  }
  return themes
}

/**
 * Colonne de style d'affichage (reference_style, timer_style, church_brand) → style complet ; JSON absent,
 * illisible ou d'un autre format : style par défaut.
 */
function parseStoredStyle<T>(value: string | null | undefined, normalize: (input: unknown) => T): T {
  if (!value) return normalize(null)
  try {
    return normalize(JSON.parse(value) as unknown)
  } catch {
    return normalize(null)
  }
}

/** Colonne custom_themes → liste ; un JSON illisible donne une liste vide, sans erreur. */
function parseCustomThemes(value: string | null | undefined): CustomTheme[] {
  if (!value) return []
  try {
    return sanitizeCustomThemes(JSON.parse(value) as unknown)
  } catch {
    return []
  }
}

function normalize(s: string): string {
  return normalizeBibleBookLookup(s)
}

function searchTokens(query: string): string[] {
  return normalize(query).split(' ').filter((t) => t.length > 1).slice(0, 6)
}

function ftsQuery(tokens: string[]): string {
  return tokens.map((t, i) => (i === tokens.length - 1 ? `${t}*` : t)).join(' ')
}

const SEARCH_RESULT_LIMIT = 24
const FRAGMENT_SCAN_LIMIT = 160
const MAX_SEARCH_QUERY_CHARS = 180

interface Row {
  chapter: number
  verse: number
  text: string
  book: string
  code: string
  score?: number
}

interface VerseRowidBounds {
  minId: number
  maxId: number
}

interface ReferenceBookRow {
  id: number
  canon: number
  name: string
  shortName: string | null
  aliases: string | null
}

const toResult = (r: Row): VerseResult => ({
  reference: `${r.book} ${r.chapter}:${r.verse}`,
  versionCode: r.code,
  text: r.text,
  book: r.book,
  chapter: r.chapter,
  verse: r.verse,
  score: r.score
})

function verseRowidBounds(versionId: number): VerseRowidBounds | null {
  const row = db
    .prepare('SELECT MIN(id) AS minId, MAX(id) AS maxId FROM bible_verses WHERE version_id = ?')
    .get(versionId) as { minId: number | null; maxId: number | null } | undefined
  return typeof row?.minId === 'number' && typeof row.maxId === 'number' ? { minId: row.minId, maxId: row.maxId } : null
}

function scoreSearchRows(rows: (Row & { rank: number })[]): VerseResult[] {
  if (!rows.length) return []
  const ranks = rows.map((r) => r.rank)
  const best = Math.min(...ranks)
  const worst = Math.max(...ranks)
  return rows.map((r, i) => {
    const score = best === worst ? 100 : Math.round(40 + ((worst - r.rank) / (worst - best)) * 60)
    return toResult({ ...r, score: Math.max(1, Math.min(100, score - Math.min(i, 5))) })
  })
}

function searchByFragment(query: string, tokens: string[], versionId: number): VerseResult[] {
  const rankedTokens = [...tokens].sort((a, b) => b.length - a.length).slice(0, 4)
  const seed = rankedTokens[0]
  if (!seed || seed.length < 3) return []
  const rows = db
    .prepare(
      `SELECT v.chapter, v.verse, v.text, v.normalized_text AS normalized, b.name AS book, ver.code AS code
       FROM bible_verses v
       JOIN bible_books b ON b.id = v.book_id
       JOIN bible_versions ver ON ver.id = v.version_id
       WHERE v.version_id = ? AND v.normalized_text LIKE ?
       ORDER BY length(v.normalized_text), v.chapter, v.verse
       LIMIT ${FRAGMENT_SCAN_LIMIT}`
    )
    .all(versionId, `%${seed}%`) as unknown as (Row & { normalized: string })[]

  const phrase = normalize(query)
  return rows
    .filter((r) => rankedTokens.every((t) => r.normalized.includes(t)))
    .slice(0, SEARCH_RESULT_LIMIT)
    .map((r, i) => {
      const positions = rankedTokens.map((t) => r.normalized.indexOf(t)).filter((p) => p >= 0)
      const span = positions.length ? Math.max(...positions) - Math.min(...positions) : 99
      const exactBonus = phrase.length > 3 && r.normalized.includes(phrase) ? 20 : 0
      const proximityBonus = Math.max(0, 20 - Math.floor(span / 8))
      const score = Math.max(1, Math.min(100, 70 + exactBonus + proximityBonus - Math.min(i, 20)))
      return toResult({ ...r, score })
    })
}

function findReferenceBook(versionId: number, normalizedBookQuery: string): ReferenceBookRow | undefined {
  const rows = db
    .prepare(
      `SELECT id, canonical_book_id AS canon, name, short_name AS shortName, aliases
       FROM bible_books
       WHERE version_id = ?
       ORDER BY length(name)`
    )
    .all(versionId) as unknown as ReferenceBookRow[]
  return rows.find((row) => bibleBookMatchesReference(row, normalizedBookQuery))
}

interface ReferenceQuery {
  /** Livre normalisé (minuscules, sans accents ni ponctuation). */
  book: string
  chapter: number
  /** null = aucun verset précisé. */
  verses: number[] | null
}

/**
 * Grammaire unique des références, partagée par la recherche et la comparaison :
 * "Jean 3:16", "Jean 3", "1 Jean 2:5", "Jean 3:17-19", "Jean 3:16;18;20", "Jean 3v16", "Psaume 23 v 1-3".
 */
function parseReferenceQuery(query: string): ReferenceQuery | null {
  const trimmed = query.trim()
  if (trimmed.length > 90) return null
  const m = trimmed.match(/^\s*((?:[1-3]\s?)?[\p{L}].*?)\s+(\d+)(?:\s*(?:[:.]|v)\s*([\d;,\s–-]+))?\s*$/iu)
  if (!m) return null
  return { book: normalize(m[1]), chapter: Number(m[2]), verses: m[3] ? parseVerseSpec(m[3]) : null }
}

/** Détecte une référence : "Jean 3:16", "Jean 3", "1 Jean 2:5", "Jean 3:17-19", "Jean 3:16;18;20". */
function parseReference(query: string, versionId: number): VerseResult[] | null {
  const ref = parseReferenceQuery(query)
  if (!ref) return null
  const { chapter, verses } = ref

  const book = findReferenceBook(versionId, ref.book)
  if (!book) return null

  let sql =
    `SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code
     FROM bible_verses v JOIN bible_books b ON b.id = v.book_id
     JOIN bible_versions ver ON ver.id = v.version_id
     WHERE v.version_id = ? AND v.book_id = ? AND v.chapter = ?`
  const args: number[] = [versionId, book.id, chapter]
  if (verses && verses.length) {
    sql += ` AND v.verse IN (${verses.map(() => '?').join(',')})`
    args.push(...verses)
  }
  sql += ' ORDER BY v.verse LIMIT 300'
  return (db.prepare(sql).all(...args) as unknown as Row[]).map((r) => toResult({ ...r, score: 100 }))
}

/** Recherche limitée aux références bibliques : "Jean 3:16", "Jean 3v16", "Psaumes 23". */
export function searchReference(query: string, versionId?: number): VerseResult[] {
  const vId = versionId ?? defaultVersionId()
  const trimmed = query.trim().slice(0, 90)
  if (!trimmed) return []
  return parseReference(trimmed, vId) ?? []
}

/** Regroupe un livre (ordre canonique 1–66) en section, pour la couleur du navigateur. */
function bookGroup(order: number): string {
  if (order <= 5) return 'pentateuque'
  if (order <= 17) return 'historiques'
  if (order <= 22) return 'poetiques'
  if (order <= 39) return 'prophetes'
  if (order <= 43) return 'evangiles'
  if (order === 44) return 'actes'
  if (order <= 65) return 'epitres'
  return 'apocalypse'
}

/** Liste des livres d'une version (avec nombre de chapitres + section), pour le navigateur. */
export function listBooks(versionId?: number): BibleBook[] {
  const vId = versionId ?? defaultVersionId()
  const rows = db
    .prepare(
      `SELECT b.id AS id, cb.osis_code AS osis, b.name AS name, cb.canonical_order AS ord,
              (SELECT MAX(chapter) FROM bible_verses WHERE version_id = b.version_id AND book_id = b.id) AS chapters
       FROM bible_books b JOIN canonical_books cb ON cb.id = b.canonical_book_id
       WHERE b.version_id = ?
       ORDER BY cb.canonical_order`
    )
    .all(vId) as unknown as { id: number; osis: string; name: string; ord: number; chapters: number | null }[]
  return rows
    .filter((r) => (r.chapters ?? 0) > 0)
    .map((r) => ({ id: r.id, osis: r.osis, name: r.name, chapters: r.chapters ?? 0, group: bookGroup(r.ord) }))
}

/** Tous les versets d'un chapitre (pour naviguer puis projeter). */
export function listChapterVerses(versionId: number, bookId: number, chapter: number): VerseResult[] {
  const rows = db
    .prepare(
      `SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code
       FROM bible_verses v JOIN bible_books b ON b.id = v.book_id
       JOIN bible_versions ver ON ver.id = v.version_id
       WHERE v.version_id = ? AND v.book_id = ? AND v.chapter = ?
       ORDER BY v.verse`
    )
    .all(versionId, bookId, chapter) as unknown as Row[]
  return rows.map(toResult)
}

/**
 * Compare un même verset à travers toutes les versions actives (§5.4, REQ-BIB-023).
 * La référence est résolue dans la version par défaut, puis les versets correspondants
 * sont récupérés dans chaque version via le livre canonique (noms FR/EN unifiés).
 */
export function compareVerses(query: string): VerseComparison[] {
  const vId = defaultVersionId()
  const ref = parseReferenceQuery(query)
  if (!ref) return []
  const { chapter } = ref
  const verses = ref.verses?.length ? ref.verses : [1] // chapitre sans verset → 1er verset par défaut

  const book = findReferenceBook(vId, ref.book)
  if (!book) return []

  const rows = db
    .prepare(
      `SELECT ver.code AS code, ver.language AS language, v.verse AS verse, v.text AS text
       FROM bible_verses v JOIN bible_books b ON b.id = v.book_id
       JOIN bible_versions ver ON ver.id = v.version_id
       WHERE b.canonical_book_id = ? AND v.chapter = ? AND v.verse IN (${verses.map(() => '?').join(',')}) AND ver.is_active = 1
       ORDER BY v.verse, ver.language DESC, ver.code`
    )
    .all(book.canon, chapter, ...verses) as unknown as { code: string; language: string; verse: number; text: string }[]

  const byVerse = new Map<number, VerseVersionText[]>()
  for (const r of rows) {
    const list = byVerse.get(r.verse) ?? []
    list.push({ versionCode: r.code, language: r.language, text: r.text })
    byVerse.set(r.verse, list)
  }
  return [...byVerse.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, rws]) => ({ reference: `${book.name} ${chapter}:${n}`, rows: rws }))
}

/** Recherche : référence d'abord, sinon plein texte FTS5 (insensible aux accents). */
export function searchVerses(query: string, versionId?: number): VerseResult[] {
  const vId = versionId ?? defaultVersionId()
  const trimmed = query.trim().slice(0, MAX_SEARCH_QUERY_CHARS)
  if (!trimmed) return []

  const byRef = searchReference(trimmed, vId)
  if (byRef && byRef.length) return byRef

  const tokens = searchTokens(trimmed)
  if (!tokens.length) return []

  const match = ftsQuery(tokens)
  // Préfixe uniquement le dernier mot : frappe progressive sans exploser le coût FTS sur les mots déjà stables.
  const bounds = verseRowidBounds(vId)

  if (bounds) {
    try {
      const rows = db
        .prepare(
          `WITH hits AS (
             SELECT rowid, bm25(bible_verses_fts) AS rank
             FROM bible_verses_fts
             WHERE bible_verses_fts MATCH ? AND rowid BETWEEN ? AND ?
             ORDER BY rank LIMIT ${SEARCH_RESULT_LIMIT}
           )
           SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code, hits.rank AS rank
           FROM hits
           JOIN bible_verses v ON v.id = hits.rowid
           JOIN bible_books b ON b.id = v.book_id
           JOIN bible_versions ver ON ver.id = v.version_id
           WHERE v.version_id = ?
           ORDER BY hits.rank LIMIT ${SEARCH_RESULT_LIMIT}`
        )
        .all(match, bounds.minId, bounds.maxId, vId) as unknown as (Row & { rank: number })[]
      const byFts = scoreSearchRows(rows)
      if (byFts.length) return byFts
    } catch (e) {
      console.warn('[bible] recherche FTS ignorée :', e)
    }
  }

  if (tokens.length >= 2 && tokens.some((t) => t.length >= 4)) {
    try {
      const byFragment = searchByFragment(trimmed, tokens, vId)
      if (byFragment.length) return byFragment
    } catch (e) {
      console.warn('[bible] recherche fragment ignorée :', e)
    }
  }

  return []
}

export function listSongs(query?: string): Song[] {
  const q = (query ?? '').trim()
  if (!q) {
    return db
      .prepare('SELECT id, title, author, language, ccli_number AS ccli FROM songs ORDER BY title')
      .all() as unknown as Song[]
  }
  // Requête et textes passent par la même normalisation (accents, casse, ponctuation).
  const like = `%${normalize(q)}%`
  return db
    .prepare(
      `SELECT s.id, s.title, s.author, s.language, s.ccli_number AS ccli
       FROM songs s
       WHERE ipl_norm(s.title) LIKE ?
          OR EXISTS (SELECT 1 FROM song_sections ss WHERE ss.song_id = s.id AND ipl_norm(ss.lyrics) LIKE ?)
       ORDER BY s.title`
    )
    .all(like, like) as unknown as Song[]
}

export function getSong(id: number): SongDetail | null {
  const song = db
    .prepare('SELECT id, title, author, language, ccli_number AS ccli FROM songs WHERE id = ?')
    .get(id) as Song | undefined
  if (!song) return null
  const sections = db
    .prepare(
      'SELECT section_type AS type, section_order AS "order", lyrics FROM song_sections WHERE song_id = ? ORDER BY section_order'
    )
    .all(id) as unknown as SongSection[]
  return { ...song, sections }
}

interface MediaRow {
  id: number
  type: 'image' | 'video'
  title: string | null
  filePath: string
  category: string | null
  rights: string | null
  tags: string | null
  source: string | null
}

/** Vignette précalculée d'un fond intégré (source `bundled-background:`) présente sur le disque. */
function bundledThumbPath(source: string | null): string | null {
  const background = defaultBackgroundFromSource(source)
  if (!background) return null
  const path = defaultBackgroundDiskPath(defaultBackgroundThumbFileName(background.fileName))
  return existsSync(path) ? path : null
}

/** Vignette d'un média pour la grille (media://thumb/<id>) : seulement les fonds intégrés. */
export function getMediaThumbPath(id: number): string | null {
  const row = db.prepare('SELECT source FROM image_assets WHERE media_file_id = ? LIMIT 1').get(id) as { source: string | null } | undefined
  return bundledThumbPath(row?.source ?? null)
}

export function listMedia(category?: string): MediaItem[] {
  const where = category && category !== 'Tous' ? 'WHERE COALESCE(ia.category, mf.type) = ?' : ''
  const rows = db
    .prepare(
      `SELECT mf.id, mf.type, COALESCE(ia.title, mf.title) AS title, mf.file_path AS filePath, ia.category,
              ia.license_status AS rights, ia.source,
              (SELECT GROUP_CONCAT(t.tag, ',') FROM image_tags t WHERE t.image_asset_id = ia.id) AS tags
       FROM media_files mf LEFT JOIN image_assets ia ON ia.media_file_id = mf.id ${where}
       ORDER BY mf.created_at DESC`
    )
    .all(...(where ? [category as string] : [])) as unknown as MediaRow[]
  return rows.map((r) => {
    const record = r.type === 'video' ? posterStore.get(r.id) : null
    const poster = record ? inspectPoster(record, join(app.getPath('userData'), 'video-posters')) : {}
    // Un fichier importé peut avoir été déplacé ou supprimé hors de l'application.
    // Dans ce cas, le renderer affiche sa couleur/icône de repli sans déclencher
    // une requête media:// vouée à échouer.
    const src = isLocalMediaPath(r.filePath) && existsSync(r.filePath) ? `media://m/${r.id}` : undefined
    return ({
    id: r.id,
    type: r.type,
    title: r.title ?? 'Sans titre',
    category: r.category ?? (r.type === 'video' ? 'Vidéos' : '—'),
    color: MEDIA_COLORS[r.type] ?? '#1c2e4a',
    src,
    // Grille : vignette réduite d'un fond intégré ; src reste l'image pleine taille (aperçu, sorties).
    thumb: src && r.type === 'image' && bundledThumbPath(r.source) ? `media://thumb/${r.id}` : undefined,
    poster: poster.path ? `media://poster/${r.id}?v=${record?.sourceKey?.slice(0, 16)}` : undefined,
    posterStatus: poster.status,
    tags: r.tags ? r.tags.split(',').filter(Boolean) : [],
    usageRights: r.rights ?? undefined
    })
  })
}

export function getMediaPosterStore(): PosterStore { return posterStore }

export function getMediaPosterPath(id: number): string | null {
  const record = posterStore.get(id)
  return record ? inspectPoster(record, join(app.getPath('userData'), 'video-posters')).path ?? null : null
}

/** Garantit une ligne image_assets pour un média (images ET vidéos) et renvoie son id. */
function ensureAssetRow(mediaId: number, type: 'image' | 'video'): number {
  const found = db.prepare('SELECT id FROM image_assets WHERE media_file_id = ?').get(mediaId) as { id: number } | undefined
  if (found) return found.id
  const title = (db.prepare('SELECT title FROM media_files WHERE id = ?').get(mediaId) as { title: string | null } | undefined)?.title ?? null
  const cat = type === 'video' ? 'Vidéos' : 'Fonds'
  return Number(db.prepare("INSERT INTO image_assets (media_file_id, title, category, asset_origin) VALUES (?, ?, ?, 'imported')").run(mediaId, title, cat).lastInsertRowid)
}

/** Met à jour les métadonnées d'un média (catégorie, droits, tags). */
export function updateMedia(id: number, patch: MediaPatch): MediaItem | null {
  const mf = db.prepare('SELECT type FROM media_files WHERE id = ?').get(id) as { type: 'image' | 'video' } | undefined
  if (!mf) return null
  txn(() => {
    const assetId = ensureAssetRow(id, mf.type)
    if (patch.category !== undefined) db.prepare('UPDATE image_assets SET category = ? WHERE id = ?').run(patch.category, assetId)
    if (patch.usageRights !== undefined) db.prepare('UPDATE image_assets SET license_status = ? WHERE id = ?').run(patch.usageRights || null, assetId)
    if (patch.tags !== undefined) {
      db.prepare('DELETE FROM image_tags WHERE image_asset_id = ?').run(assetId)
      const ins = db.prepare('INSERT INTO image_tags (image_asset_id, tag) VALUES (?, ?)')
      for (const tag of patch.tags) ins.run(assetId, tag)
    }
    db.prepare("UPDATE image_assets SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(assetId)
  })
  return listMedia().find((m) => m.id === id) ?? null
}

/** Supprime un média de la médiathèque sans effacer le fichier source du disque. */
export function removeMedia(id: number): boolean {
  const found = db.prepare('SELECT id FROM media_files WHERE id = ?').get(id) as { id: number } | undefined
  if (!found) return false
  txn(() => {
    db.prepare(
      `UPDATE app_settings
          SET default_projection_background_id = CASE WHEN default_projection_background_id = ? THEN NULL ELSE default_projection_background_id END,
              default_home_background_id = CASE WHEN default_home_background_id = ? THEN NULL ELSE default_home_background_id END,
              default_return_background_id = CASE WHEN default_return_background_id = ? THEN NULL ELSE default_return_background_id END,
              default_return_home_background_id = CASE WHEN default_return_home_background_id = ? THEN NULL ELSE default_return_home_background_id END,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = 1`
    ).run(id, id, id, id)
    // Logo de l'église et thème du mois : l'id n'est plus réattribué (insertMediaFile), mais une
    // référence vers un média supprimé n'a plus lieu d'être.
    const brandRow = db.prepare('SELECT church_brand AS json FROM app_settings WHERE id = 1').get() as { json: string | null } | undefined
    const brand = parseStoredStyle(brandRow?.json, normalizeChurchBrand)
    if (brand.logoMediaId === id || brand.monthTheme.mediaId === id) {
      const cleaned = {
        ...brand,
        logoMediaId: brand.logoMediaId === id ? null : brand.logoMediaId,
        monthTheme: brand.monthTheme.mediaId === id ? { ...brand.monthTheme, mediaId: null } : brand.monthTheme
      }
      db.prepare('UPDATE app_settings SET church_brand = ? WHERE id = 1').run(JSON.stringify(cleaned))
    }
    db.prepare('DELETE FROM media_files WHERE id = ?').run(id)
  })
  return true
}

/** Chemin disque d'un média (pour le protocole media://). */
export function getMediaPath(id: number): string | null {
  const row = db.prepare('SELECT file_path FROM media_files WHERE id = ?').get(id) as { file_path: string } | undefined
  return row?.file_path ?? null
}

/**
 * Compte une application du média comme fond de sortie (voir backgroundUsage.ts, qui écarte
 * les renvois du même fond). Renvoie false pour un média absent de la médiathèque.
 * Simple statistique écrite dans le gestionnaire IPC du fond : elle n'attend pas le verrou
 * d'écriture du worker d'import des Bibles (premier lancement, quand la régie envoie les fonds
 * par défaut) et lève aussitôt SQLITE_BUSY plutôt que de figer le processus principal.
 */
export function recordBackgroundUse(mediaId: number): boolean {
  db.exec('PRAGMA busy_timeout = 0')
  try {
    const result = db.prepare(
      `INSERT INTO media_usage (media_id, projection_count, last_used_at)
       SELECT id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM media_files WHERE id = ?
       ON CONFLICT(media_id) DO UPDATE SET projection_count = projection_count + 1, last_used_at = excluded.last_used_at`
    ).run(mediaId)
    return Number(result.changes) > 0
  } finally {
    db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
  }
}

/**
 * Fond dont on peut lire les couleurs : une image PNG, JPEG, WebP ou GIF présente sur le disque et de
 * 20 Mo au plus (relue par media:imageData), ou une vidéo qui a une vignette.
 */
const hasColorSource = (media: MediaItem): boolean => {
  if (media.type === 'video') return !!media.poster
  return media.type === 'image' && !!media.src && paletteImageType(getMediaPath(media.id)) != null
}

/**
 * Fond le plus utilisé, pour générer un thème accordé à ses couleurs : nombre d'applications
 * décroissant puis usage le plus récent ; sans historique exploitable, fond par défaut de la
 * projection, puis de l'accueil, puis première image de la médiathèque (ordre de listMedia).
 * Seulement une image ou une vidéo dotée d'une vignette ; null si la médiathèque n'en a aucune.
 */
export function mostUsedBackground(): MediaItem | null {
  const media = listMedia()
  const byId = new Map(media.map((item) => [item.id, item]))
  const usable = (id: number | null | undefined): MediaItem | undefined => {
    const item = id == null ? undefined : byId.get(id)
    return item && hasColorSource(item) ? item : undefined
  }
  const used = db.prepare(
    `SELECT media_id AS id FROM media_usage
      WHERE projection_count > 0
      ORDER BY projection_count DESC, last_used_at DESC, media_id DESC`
  ).all() as unknown as { id: number }[]
  for (const row of used) {
    const item = usable(row.id)
    if (item) return item
  }
  const defaults = db.prepare(
    'SELECT default_projection_background_id AS projection, default_home_background_id AS home FROM app_settings WHERE id = 1'
  ).get() as { projection: number | null; home: number | null } | undefined
  return usable(defaults?.projection) ?? usable(defaults?.home)
    ?? media.find((item) => item.type === 'image' && hasColorSource(item)) ?? null
}

interface AudioSuggestionRow {
  id: number
  transcript: string
  reference: string
  versionCode: string
  text: string
  confidence: number
  kind: AudioSuggestionDraft['kind']
  matchedQuery: string
  status: AudioSuggestionStatus
  createdAt: string
}

function audioSuggestionSelect(): string {
  return `SELECT id, transcript, reference, version_code AS versionCode, verse_text AS text,
                 confidence, match_kind AS kind, matched_query AS matchedQuery,
                 status, created_at AS createdAt
          FROM audio_suggestion_history`
}

export function listAudioSuggestionHistory(limit = 100): AudioSuggestionHistoryItem[] {
  const safeLimit = Math.max(1, Math.min(500, Math.round(limit)))
  return db
    .prepare(`${audioSuggestionSelect()} ORDER BY created_at DESC, id DESC LIMIT ?`)
    .all(safeLimit) as unknown as AudioSuggestionHistoryItem[]
}

export function recordAudioSuggestions(items: AudioSuggestionDraft[]): AudioSuggestionHistoryItem[] {
  const drafts = items.slice(0, 8).filter((item) => item.transcript.trim() && item.reference.trim())
  if (!drafts.length) return []
  const ids: number[] = []
  txn(() => {
    const insert = db.prepare(
      `INSERT INTO audio_suggestion_history
         (transcript, reference, version_code, verse_text, confidence, match_kind, matched_query)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    for (const item of drafts) {
      const result = insert.run(
        item.transcript.trim().slice(0, 4_000),
        item.reference.trim().slice(0, 160),
        item.versionCode.trim().slice(0, 32),
        item.text.trim().slice(0, 8_000),
        Math.max(0, Math.min(100, Math.round(item.confidence))),
        item.kind,
        item.matchedQuery.trim().slice(0, 500)
      )
      ids.push(Number(result.lastInsertRowid))
    }
    db.prepare(
      `DELETE FROM audio_suggestion_history
       WHERE id NOT IN (
         SELECT id FROM audio_suggestion_history ORDER BY created_at DESC, id DESC LIMIT 500
       )`
    ).run()
  })
  const select = db.prepare(`${audioSuggestionSelect()} WHERE id = ?`)
  return ids
    .map((id) => select.get(id) as unknown as AudioSuggestionRow | undefined)
    .filter((item): item is AudioSuggestionRow => !!item)
}

export function updateAudioSuggestionStatus(
  id: number,
  status: AudioSuggestionStatus
): AudioSuggestionHistoryItem | null {
  db.prepare('UPDATE audio_suggestion_history SET status = ? WHERE id = ?').run(status, id)
  return (db.prepare(`${audioSuggestionSelect()} WHERE id = ?`).get(id) as unknown as AudioSuggestionHistoryItem | undefined) ?? null
}

export function clearAudioSuggestionHistory(): void {
  db.prepare('DELETE FROM audio_suggestion_history').run()
}

function countdownPresetSelect(): string {
  return `SELECT id, name, duration_seconds AS durationSeconds,
                 warning_threshold_seconds AS warningThresholdSeconds,
                 created_at AS createdAt, updated_at AS updatedAt
          FROM timers
          WHERE type = 'countdown_duration'`
}

export function listCountdownPresets(): CountdownPreset[] {
  return db
    .prepare(`${countdownPresetSelect()} ORDER BY updated_at DESC, id DESC`)
    .all() as unknown as CountdownPreset[]
}

export function createCountdownPreset(draft: CountdownPresetDraft): CountdownPreset {
  const name = draft.name.trim().slice(0, 120)
  if (!name) throw new Error('Le nom du compte à rebours est obligatoire.')
  const requestedDuration = Number(draft.durationSeconds)
  const requestedThreshold = Number(draft.warningThresholdSeconds)
  if (!Number.isFinite(requestedDuration) || !Number.isFinite(requestedThreshold)) {
    throw new Error('La durée et le seuil d’alerte doivent être des nombres valides.')
  }
  const durationSeconds = Math.max(60, Math.min(36_000, Math.round(requestedDuration)))
  const warningThresholdSeconds = Math.max(0, Math.min(7_200, Math.round(requestedThreshold)))
  const result = db.prepare(
    `INSERT INTO timers (name, type, duration_seconds, warning_threshold_seconds, display_mode)
     VALUES (?, 'countdown_duration', ?, ?, 'pastor')`
  ).run(name, durationSeconds, warningThresholdSeconds)
  return db
    .prepare(`${countdownPresetSelect()} AND id = ?`)
    .get(Number(result.lastInsertRowid)) as unknown as CountdownPreset
}

export function removeCountdownPreset(id: number): boolean {
  const result = db
    .prepare("DELETE FROM timers WHERE id = ? AND type = 'countdown_duration'")
    .run(Math.round(id))
  return Number(result.changes) > 0
}

interface TtsGenerationRow {
  id: number
  provider: TtsProvider
  text: string
  voiceId: string
  voiceName: string
  modelId: TtsModelId
  settingsJson: string
  filePath: string
  createdAt: string
}

function decodeTtsSettings(value: string): TtsVoiceSettings {
  try {
    const settings = JSON.parse(value) as TtsVoiceSettings
    return {
      stability: Number(settings.stability),
      similarityBoost: Number(settings.similarityBoost),
      style: Number(settings.style),
      speed: Number(settings.speed),
      speakerBoost: settings.speakerBoost !== false
    }
  } catch {
    return { stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1, speakerBoost: true }
  }
}

function ttsGenerationSelect(): string {
  return `SELECT id, provider, text, voice_id AS voiceId, voice_name AS voiceName,
                 model_id AS modelId, settings_json AS settingsJson,
                 file_path AS filePath, created_at AS createdAt
          FROM tts_generations`
}

export function listTtsGenerations(limit = 100): TtsGeneration[] {
  const safeLimit = Math.max(1, Math.min(500, Math.round(limit)))
  const rows = db
    .prepare(`${ttsGenerationSelect()} ORDER BY created_at DESC, id DESC LIMIT ?`)
    .all(safeLimit) as unknown as TtsGenerationRow[]
  return rows
    .filter((row) => existsSync(row.filePath))
    .map((row) => ({
      id: row.id,
      provider: row.provider === 'local' ? 'local' : 'elevenlabs',
      text: row.text,
      voiceId: row.voiceId,
      voiceName: row.voiceName,
      modelId: row.modelId,
      settings: decodeTtsSettings(row.settingsJson),
      createdAt: row.createdAt,
      src: `media://tts/${row.id}`
    }))
}

export function recordTtsGeneration(input: {
  provider: TtsProvider
  text: string
  voiceId: string
  voiceName: string
  modelId: TtsModelId
  settings: TtsVoiceSettings
  filePath: string
}): TtsGeneration {
  const result = db.prepare(
    `INSERT INTO tts_generations
       (provider, text, voice_id, voice_name, model_id, settings_json, file_path)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.provider,
    input.text.trim(),
    input.voiceId,
    input.voiceName.trim() || 'Voix ElevenLabs',
    input.modelId,
    JSON.stringify(input.settings),
    input.filePath
  )
  const id = Number(result.lastInsertRowid)
  const row = db.prepare(`${ttsGenerationSelect()} WHERE id = ?`).get(id) as unknown as TtsGenerationRow
  return {
    id: row.id,
    provider: row.provider === 'local' ? 'local' : 'elevenlabs',
    text: row.text,
    voiceId: row.voiceId,
    voiceName: row.voiceName,
    modelId: row.modelId,
    settings: decodeTtsSettings(row.settingsJson),
    createdAt: row.createdAt,
    src: `media://tts/${row.id}`
  }
}

export function getTtsGenerationPath(id: number): string | null {
  const row = db.prepare('SELECT file_path FROM tts_generations WHERE id = ?').get(id) as { file_path: string } | undefined
  return row?.file_path ?? null
}

export function removeTtsGeneration(id: number): string | null {
  const path = getTtsGenerationPath(id)
  if (!path) return null
  db.prepare('DELETE FROM tts_generations WHERE id = ?').run(id)
  return path
}

interface TtsVoiceSampleRow {
  id: number
  name: string
  fileName: string
  filePath: string
  createdAt: string
}

function ttsVoiceSampleSelect(): string {
  return `SELECT id, name, file_name AS fileName, file_path AS filePath, created_at AS createdAt
          FROM tts_voice_samples`
}

export function listTtsVoiceSamples(): TtsVoiceSample[] {
  const rows = db
    .prepare(`${ttsVoiceSampleSelect()} ORDER BY created_at DESC, id DESC`)
    .all() as unknown as TtsVoiceSampleRow[]
  return rows
    .filter((row) => existsSync(row.filePath))
    .map((row) => ({
      id: row.id,
      name: row.name,
      fileName: row.fileName,
      createdAt: row.createdAt,
      src: `media://tts-sample/${row.id}`
    }))
}

export function recordTtsVoiceSample(input: { name: string; fileName: string; filePath: string }): TtsVoiceSample {
  const result = db
    .prepare('INSERT INTO tts_voice_samples (name, file_name, file_path) VALUES (?, ?, ?)')
    .run(input.name.trim() || 'Aperçu vocal', input.fileName, input.filePath)
  const id = Number(result.lastInsertRowid)
  const row = db.prepare(`${ttsVoiceSampleSelect()} WHERE id = ?`).get(id) as unknown as TtsVoiceSampleRow
  return {
    id: row.id,
    name: row.name,
    fileName: row.fileName,
    createdAt: row.createdAt,
    src: `media://tts-sample/${row.id}`
  }
}

export function getTtsVoiceSamplePath(id: number): string | null {
  const row = db.prepare('SELECT file_path FROM tts_voice_samples WHERE id = ?').get(id) as { file_path: string } | undefined
  return row?.file_path ?? null
}

export function removeTtsVoiceSample(id: number): string | null {
  const path = getTtsVoiceSamplePath(id)
  if (!path) return null
  db.prepare('DELETE FROM tts_voice_samples WHERE id = ?').run(id)
  return path
}

export function currentDeroule(): DerouleItem[] {
  return derouleRepository.current()
}

export const getDerouleDocument = (): ReturnType<typeof derouleRepository.document> => derouleRepository.document()
export const getDerouleLibrary = (): ReturnType<typeof derouleRepository.library> => derouleRepository.library()
export const selectDerouleService = (id: number): ReturnType<typeof derouleRepository.selectService> => derouleRepository.selectService(id)
export const duplicateDerouleService = (title: string): ReturnType<typeof derouleRepository.duplicateService> => derouleRepository.duplicateService(title)
export const saveDerouleTemplate = (name: string): ReturnType<typeof derouleRepository.saveTemplate> => derouleRepository.saveTemplate(name)
export const createDerouleFromTemplate = (templateId: number, title: string): ReturnType<typeof derouleRepository.createFromTemplate> => derouleRepository.createFromTemplate(templateId, title)
export const removeDerouleTemplate = (id: number): void => derouleRepository.removeTemplate(id)

export function getSettingsView(): AppSettingsView {
  const s = db
    .prepare(
       `SELECT a.app_language, a.default_bible_language, a.media_folder_path, a.active_theme,
               a.default_projection_background_id, a.default_projection_scrim,
               a.default_home_background_id, a.default_home_scrim,
               a.default_return_background_id, a.default_return_scrim,
               a.default_return_home_background_id, a.default_return_home_scrim,
               a.projection_display_id, a.return_display_id, a.visible_bible_version_codes,
               a.verse_line_break, a.custom_themes, a.reference_style, a.timer_style, a.church_brand,
               v.code AS version
       FROM app_settings a LEFT JOIN bible_versions v ON v.id = a.default_bible_version_id
       WHERE a.id = 1`
    )
    .get() as
    | {
        app_language: string
        default_bible_language: string
        media_folder_path: string | null
        active_theme: string | null
        default_projection_background_id: number | null
        default_projection_scrim: number | null
        default_home_background_id: number | null
        default_home_scrim: number | null
        default_return_background_id: number | null
        default_return_scrim: number | null
        default_return_home_background_id: number | null
        default_return_home_scrim: number | null
        projection_display_id: string | null
        return_display_id: string | null
        visible_bible_version_codes: string | null
        verse_line_break: number | null
        custom_themes: string | null
        reference_style: string | null
        timer_style: string | null
        church_brand: string | null
        version: string | null
      }
    | undefined
  const customThemes = parseCustomThemes(s?.custom_themes)
  return {
    appLanguage: s?.app_language ?? 'fr',
    bibleLanguage: s?.default_bible_language ?? 'fr',
    defaultVersion: s?.version ?? 'LSG',
    visibleBibleVersionCodes: parseVisibleBibleVersionCodes(s?.visible_bible_version_codes),
    // Thème de l'utilisateur dont l'entrée est illisible ou absente : thème par défaut.
    theme: themeAfterCustomThemes(s?.active_theme ?? 'Studio', customThemes),
    projectionScreen: s?.projection_display_id ?? '',
    returnScreen: s?.return_display_id ?? null,
    defaultProjectionBackgroundId: s?.default_projection_background_id ?? null,
    defaultProjectionScrim: s?.default_projection_scrim ?? 0.45,
    defaultHomeBackgroundId: s?.default_home_background_id ?? null,
    defaultHomeScrim: s?.default_home_scrim ?? 0.45,
    defaultReturnBackgroundId: s?.default_return_background_id ?? null,
    defaultReturnScrim: s?.default_return_scrim ?? 0.45,
    defaultReturnHomeBackgroundId: s?.default_return_home_background_id ?? null,
    defaultReturnHomeScrim: s?.default_return_home_scrim ?? 0.45,
    verseLineBreak: Boolean(s?.verse_line_break),
    mediaFolder: s?.media_folder_path ?? '…/ImpactParoleLive/medias',
    customThemes,
    referenceStyle: parseStoredStyle(s?.reference_style, normalizeReferenceStyle),
    timerStyle: parseStoredStyle(s?.timer_style, normalizeTimerStyle),
    churchBrand: parseStoredStyle(s?.church_brand, normalizeChurchBrand)
  }
}

// --- Écritures ---

export function createSong(title: string): SongDetail {
  const info = db
    .prepare("INSERT INTO songs (title, language) VALUES (?, 'fr')")
    .run(title || 'Nouveau chant')
  const id = Number(info.lastInsertRowid)
  db.prepare("INSERT INTO song_sections (song_id, section_type, section_order, lyrics) VALUES (?, 'Couplet 1', 1, '')").run(id)
  return getSong(id) as SongDetail
}

export function saveSong(song: SongDetail): SongDetail {
  txn(() => {
    db.prepare(
      "UPDATE songs SET title=?, author=?, language=?, ccli_number=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?"
    ).run(song.title, song.author, song.language, song.ccli, song.id)
    db.prepare('DELETE FROM song_sections WHERE song_id=?').run(song.id)
    const ins = db.prepare('INSERT INTO song_sections (song_id, section_type, section_order, lyrics) VALUES (?,?,?,?)')
    song.sections.forEach((sec, i) => ins.run(song.id, sec.type, i + 1, sec.lyrics))
  })
  return getSong(song.id) as SongDetail
}

export function removeSong(id: number): void {
  db.prepare('DELETE FROM songs WHERE id=?').run(id)
}

/** Crée un chant à partir de données importées (ex. OpenLyrics). */
export function importSong(data: { title: string; author?: string | null; language?: string | null; sections: { type: string; lyrics: string }[] }): SongDetail {
  return txn(() => {
    const info = db.prepare('INSERT INTO songs (title, author, language) VALUES (?,?,?)').run(data.title || 'Chant importé', data.author ?? null, data.language ?? 'fr')
    const id = Number(info.lastInsertRowid)
    const ins = db.prepare('INSERT INTO song_sections (song_id, section_type, section_order, lyrics) VALUES (?,?,?,?)')
    const secs = data.sections.length ? data.sections : [{ type: 'Couplet 1', lyrics: '' }]
    secs.forEach((s, i) => ins.run(id, s.type, i + 1, s.lyrics))
    return getSong(id) as SongDetail
  })
}

// --- Recueils de chants ---

export function listCollections(): SongCollection[] {
  return db
    .prepare(
      `SELECT c.id, c.name, (SELECT COUNT(*) FROM song_collection_items i WHERE i.collection_id = c.id) AS count
       FROM song_collections c ORDER BY c.name`
    )
    .all() as unknown as SongCollection[]
}

export function createCollection(name: string): SongCollection {
  const nm = name.trim() || 'Nouveau recueil'
  const info = db.prepare('INSERT INTO song_collections (name) VALUES (?)').run(nm)
  return { id: Number(info.lastInsertRowid), name: nm, count: 0 }
}

export function renameCollection(id: number, name: string): void {
  db.prepare("UPDATE song_collections SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(name.trim() || 'Recueil', id)
}

export function removeCollection(id: number): void {
  db.prepare('DELETE FROM song_collections WHERE id = ?').run(id)
}

export function songsInCollection(collectionId: number): Song[] {
  return db
    .prepare(
      `SELECT s.id, s.title, s.author, s.language, s.ccli_number AS ccli
       FROM song_collection_items i JOIN songs s ON s.id = i.song_id
       WHERE i.collection_id = ? ORDER BY i.display_order, s.title`
    )
    .all(collectionId) as unknown as Song[]
}

/** Ajoute un chant à un recueil (en fin de liste), sans doublon. */
export function addSongToCollection(collectionId: number, songId: number): void {
  const max = (db.prepare('SELECT COALESCE(MAX(display_order), -1) AS m FROM song_collection_items WHERE collection_id = ?').get(collectionId) as { m: number }).m
  db.prepare('INSERT OR IGNORE INTO song_collection_items (collection_id, song_id, display_order) VALUES (?, ?, ?)').run(collectionId, songId, max + 1)
}

/** Réordonne les chants d'un recueil selon l'ordre des ids fourni. */
export function reorderCollectionSongs(collectionId: number, songIds: number[]): void {
  txn(() => {
    const upd = db.prepare('UPDATE song_collection_items SET display_order = ? WHERE collection_id = ? AND song_id = ?')
    songIds.forEach((sid, i) => upd.run(i, collectionId, sid))
  })
}

export function getSongCollections(songId: number): number[] {
  return (db.prepare('SELECT collection_id AS id FROM song_collection_items WHERE song_id = ?').all(songId) as unknown as { id: number }[]).map((r) => r.id)
}

/**
 * Fixe les recueils d'un chant (éditeur) : seuls les liens retirés sont supprimés, et le chant
 * est ajouté en fin des recueils nouvellement cochés. Il garde ainsi sa place (fixée par
 * glisser-déposer) dans les recueils où il figurait déjà.
 */
export function setSongCollections(songId: number, collectionIds: number[]): void {
  txn(() => {
    const wanted = new Set(collectionIds)
    const current = new Set(getSongCollections(songId))
    const del = db.prepare('DELETE FROM song_collection_items WHERE collection_id = ? AND song_id = ?')
    for (const cid of current) if (!wanted.has(cid)) del.run(cid, songId)
    for (const cid of wanted) if (!current.has(cid)) addSongToCollection(cid, songId)
  })
}

export function saveDeroule(items: DerouleItem[], serviceId?: number): void {
  derouleRepository.save(items, serviceId)
}

export function saveSettings(patch: Partial<AppSettingsView>): AppSettingsView {
  const cur = getSettingsView()
  const next = { ...cur, ...patch }
  // app_language/default_bible_language sont contraints à 'fr'/'en' → on normalise.
  const lang = (v: string): string => (/^en|eng|angl/i.test(v) ? 'en' : 'fr')
  const versionCode = (v: string): string => v.match(/\(([A-Za-z0-9]+)\)\s*$/)?.[1] ?? v.trim()
  const bibleVersionId = (v: string): number | null => {
    const code = versionCode(v)
    const row = db
      .prepare("SELECT id FROM bible_versions WHERE code = ? OR name || ' (' || code || ')' = ? ORDER BY id LIMIT 1")
      .get(code, v) as { id: number } | undefined
    return row?.id ?? null
  }
  const clampScrim = (v: number | undefined): number => Math.max(0, Math.min(1, Number.isFinite(v) ? Number(v) : 0.45))
  const bgId = (v: number | string | null | undefined): number | null => {
    const n = typeof v === 'string' ? Number(v) : v
    return typeof n === 'number' && Number.isFinite(n) ? Math.trunc(n) : null
  }
  const displayId = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null)
  const defaultCode = versionCode(next.defaultVersion)
  // Liste des thèmes de l'utilisateur remplacée seulement si le correctif la contient ; un thème
  // de l'utilisateur absent de la liste résultante (thème actif retiré, ou thème demandé qui n'y
  // figure pas) laisse la place au thème par défaut : jamais de référence morte enregistrée.
  const customThemes = patch.customThemes !== undefined ? sanitizeCustomThemes(patch.customThemes) : null
  const theme = themeAfterCustomThemes(next.theme, customThemes ?? cur.customThemes ?? [])
  // Style de la référence remplacé seulement s'il est fourni, toujours enregistré normalisé.
  const referenceStyle = patch.referenceStyle !== undefined ? JSON.stringify(normalizeReferenceStyle(patch.referenceStyle)) : null
  // Styles de l'horloge et des minuteurs : même règle.
  const timerStyle = patch.timerStyle !== undefined ? JSON.stringify(normalizeTimerStyle(patch.timerStyle)) : null
  // Identité de l'église : même règle (le logo reste désigné par l'identifiant de son média).
  const churchBrand = patch.churchBrand !== undefined ? JSON.stringify(normalizeChurchBrand(patch.churchBrand)) : null
  db.prepare(
    "UPDATE app_settings SET app_language=?, default_bible_language=?, default_bible_version_id=COALESCE(?, default_bible_version_id), media_folder_path=?, active_theme=?, default_projection_background_id=?, default_projection_scrim=?, default_home_background_id=?, default_home_scrim=?, default_return_background_id=?, default_return_scrim=?, default_return_home_background_id=?, default_return_home_scrim=?, projection_display_id=?, return_display_id=?, visible_bible_version_codes=?, verse_line_break=?, custom_themes=COALESCE(?, custom_themes), reference_style=COALESCE(?, reference_style), timer_style=COALESCE(?, timer_style), church_brand=COALESCE(?, church_brand), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=1"
  ).run(
    lang(next.appLanguage),
    lang(next.bibleLanguage),
    bibleVersionId(defaultCode),
    next.mediaFolder,
    theme,
    bgId(next.defaultProjectionBackgroundId),
    clampScrim(next.defaultProjectionScrim),
    bgId(next.defaultHomeBackgroundId),
    clampScrim(next.defaultHomeScrim),
    bgId(next.defaultReturnBackgroundId),
    clampScrim(next.defaultReturnScrim),
    bgId(next.defaultReturnHomeBackgroundId),
    clampScrim(next.defaultReturnHomeScrim),
    displayId(next.projectionScreen),
    displayId(next.returnScreen),
    encodeVisibleBibleVersionCodes(next.visibleBibleVersionCodes, defaultCode),
    next.verseLineBreak ? 1 : 0,
    customThemes ? JSON.stringify(customThemes) : null,
    referenceStyle,
    timerStyle,
    churchBrand
  )
  return getSettingsView()
}

const SQLITE_HEADER = 'SQLite format 3\0'

/** Supprime un fichier SQLite et ses fichiers annexes du journal WAL. */
function removeDbFiles(file: string): void {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${file}${suffix}`, { force: true })
}

/** Sauvegarde cohérente et compacte de la base ouverte (VACUUM INTO : un seul fichier, sans WAL). */
export function createBackup(dest: string): void {
  if (resolve(dest).toLowerCase() === resolve(dbFile).toLowerCase()) {
    throw new Error('Choisissez un autre fichier que la base en cours d’utilisation.')
  }
  // VACUUM INTO refuse une cible non vide ; la boîte d'enregistrement a déjà confirmé l'écrasement.
  rmSync(dest, { force: true })
  db.prepare('VACUUM INTO ?').run(dest)
}

/** Copie de sécurité de la base courante, conservée dans le dossier des données avant une restauration. */
export function createSafetyBackup(now = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-')
  const file = join(dirname(dbFile), `impactparolelive.avant-restauration-${stamp}.db`)
  createBackup(file)
  return file
}

/** Vérifie, en lecture seule, qu'un fichier est une base ImpactParoleLive saine ; lève une erreur explicite sinon. */
export function validateBackup(file: string): void {
  const header = Buffer.alloc(SQLITE_HEADER.length)
  const fd = openSync(file, 'r')
  try {
    readSync(fd, header, 0, header.length, 0)
  } finally {
    closeSync(fd)
  }
  if (header.toString('latin1') !== SQLITE_HEADER) throw new Error('Ce fichier n’est pas une base SQLite.')
  const candidate = new DatabaseSync(file, { readOnly: true })
  try {
    const check = candidate.prepare('PRAGMA quick_check').all() as { quick_check: string }[]
    if (check.length !== 1 || check[0].quick_check !== 'ok') throw new Error('La sauvegarde est endommagée.')
    const tables = candidate
      .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('bible_versions', 'app_settings')")
      .get() as { n: number }
    if (tables.n !== 2) throw new Error('Ce fichier n’est pas une sauvegarde ImpactParoleLive.')
  } finally {
    candidate.close()
  }
}

/**
 * Prépare une restauration : copie la sauvegarde à côté de la base puis valide cette copie.
 * Le fichier choisi par l'utilisateur n'est ni modifié ni accompagné de fichiers -wal/-shm.
 */
export function stageBackup(source: string): string {
  if (resolve(source).toLowerCase() === resolve(dbFile).toLowerCase()) {
    throw new Error('Ce fichier est la base en cours d’utilisation.')
  }
  const staged = `${dbFile}.restauration`
  removeDbFiles(staged)
  try {
    copyFileSync(source, staged)
    validateBackup(staged)
  } catch (e) {
    removeDbFiles(staged)
    throw e
  }
  // Une sauvegarde au format WAL ouverte en lecture seule laisse des fichiers annexes vides.
  for (const suffix of ['-wal', '-shm']) rmSync(`${staged}${suffix}`, { force: true })
  return staged
}

/** Abandonne une restauration préparée (annulation par l'utilisateur). */
export function discardStagedBackup(staged: string): void {
  removeDbFiles(staged)
}

/** Ferme la connexion : la fermeture fait le checkpoint final et retire le fichier -wal. */
export function closeDb(): void {
  if (db?.isOpen) db.close()
}

/**
 * Remplace la base par une sauvegarde préparée par `stageBackup`. La connexion est fermée
 * AVANT la copie : aucune page du WAL de l'ancienne base ne peut être réinjectée dans la
 * base restaurée. L'appelant doit ensuite relancer l'application (plus aucune requête possible).
 */
export function installStagedBackup(staged: string): void {
  closeDb()
  for (const suffix of ['-wal', '-shm']) rmSync(`${dbFile}${suffix}`, { force: true })
  // Renommage sur le même volume : jamais de base à moitié copiée en cas d'échec.
  renameSync(staged, dbFile)
}

export function getCurrentService(): CurrentService {
  return derouleRepository.currentService()
}

/**
 * Importe (ou remplace) les versets d'une version identifiée par son code, en une transaction
 * (voir replaceBibleVersion). Pendant l'import des Bibles embarquées, attend au plus
 * busy_timeout que le worker libère le verrou d'écriture.
 */
export function importBible(code: string, verses: ImportVerse[]): number {
  const version = db.prepare('SELECT id FROM bible_versions WHERE code = ?').get(code) as { id: number } | undefined
  if (!version) throw new Error(`Version inconnue : ${code}`)
  return replaceBibleVersion(db, version.id, verses)
}

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv|avi|mkv)$/i

export function insertMedia(files: { path: string; title: string }[]): MediaItem[] {
  return txn(() =>
    files.map((f) => {
      const type: 'image' | 'video' = VIDEO_EXT.test(f.path) ? 'video' : 'image'
      const id = insertMediaFile(type, f.title, f.path)
      // Les catégories vivent dans image_assets (images uniquement).
      if (type === 'image') {
        db.prepare("INSERT INTO image_assets (media_file_id, title, category, asset_origin) VALUES (?, ?, 'Fonds', 'imported')").run(id, f.title)
      }
      return { id, type, title: f.title, category: type === 'video' ? 'Vidéos' : 'Fonds', color: MEDIA_COLORS[type], src: `media://m/${id}` }
    })
  )
}
