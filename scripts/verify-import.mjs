// Vérifie de bout en bout le chargement des 7 Bibles dans le VRAI schéma SQLite
// (schema_v1.sql + seed_v1.sql + logique importBible identique à src/main/db.ts),
// puis teste recherche par référence et plein texte FTS5 (insensible aux accents).
//
//   node scripts/verify-import.mjs

import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const R = (p) => resolve(ROOT, p)

const normalize = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()

const db = new DatabaseSync(':memory:')
db.exec('PRAGMA foreign_keys = ON')
db.exec(readFileSync(R('db/schema_v1.sql'), 'utf8'))
db.exec(readFileSync(R('db/seed_v1.sql'), 'utf8'))

// --- copie fidèle de importBible (src/main/db.ts) ---
function importBible(code, verses) {
  const version = db.prepare('SELECT id, language FROM bible_versions WHERE code = ?').get(code)
  if (!version) throw new Error(`Version inconnue : ${code}`)
  const vid = version.id
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM bible_verses WHERE version_id = ?').run(vid)
    const findCanon = db.prepare('SELECT id, default_name_fr, default_name_en, testament, canonical_order FROM canonical_books WHERE osis_code = ?')
    const findBook = db.prepare('SELECT id FROM bible_books WHERE version_id = ? AND canonical_book_id = ?')
    const insBook = db.prepare('INSERT INTO bible_books (version_id, canonical_book_id, book_number, name, testament) VALUES (?,?,?,?,?)')
    const insVerse = db.prepare('INSERT OR REPLACE INTO bible_verses (version_id, book_id, chapter, verse, text, normalized_text) VALUES (?,?,?,?,?,?)')
    const cache = new Map()
    for (const r of verses) {
      let bookId = cache.get(r.osis)
      if (bookId == null) {
        const canon = findCanon.get(r.osis)
        if (!canon) continue
        const ex = findBook.get(vid, canon.id)
        bookId = ex ? ex.id : Number(insBook.run(vid, canon.id, canon.canonical_order, version.language === 'en' ? canon.default_name_en : canon.default_name_fr, canon.testament).lastInsertRowid)
        cache.set(r.osis, bookId)
      }
      insVerse.run(vid, bookId, r.chapter, r.verse, r.text, normalize(r.text))
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return db.prepare('SELECT COUNT(*) n FROM bible_verses WHERE version_id = ?').get(vid).n
}

const CODES = ['LSG', 'DRB', 'OST', 'FMAR', 'KJV', 'WEB', 'ASV']
console.log('=== Import dans le schéma réel ===')
for (const c of CODES) {
  const data = JSON.parse(readFileSync(R(`data/import/${c}.json`), 'utf8'))
  const n = importBible(c, data.verses)
  console.log(`  ${c.padEnd(5)} ${String(n).padStart(6)} versets importés`)
}

const verId = (code) => db.prepare('SELECT id FROM bible_versions WHERE code=?').get(code).id

// --- recherche par référence (copie de parseReference) ---
function byRef(query, code) {
  const vid = verId(code)
  const m = query.trim().match(/^\s*((?:[1-3]\s?)?[\p{L}].*?)\s+(\d+)(?:[:.\s]\s*(\d+))?\s*$/u)
  if (!m) return []
  const bookTok = normalize(m[1])
  const chapter = +m[2]
  const verse = m[3] ? +m[3] : null
  const book = db.prepare(`SELECT id, name FROM bible_books WHERE version_id=? AND (lower(name) LIKE ? OR lower(short_name) LIKE ?) ORDER BY length(name) LIMIT 1`).get(vid, bookTok + '%', bookTok + '%')
  if (!book) return []
  const sql = `SELECT v.chapter, v.verse, v.text FROM bible_verses v WHERE v.version_id=? AND v.book_id=? AND v.chapter=?` + (verse ? ' AND v.verse=?' : '') + ' ORDER BY v.verse LIMIT 5'
  return db.prepare(sql).all(...(verse ? [vid, book.id, chapter, verse] : [vid, book.id, chapter]))
}

// --- recherche plein texte (copie de searchVerses, branche FTS) ---
function fts(query, code) {
  const vid = verId(code)
  const tokens = normalize(query).split(' ').filter(Boolean)
  const match = tokens.map((t) => `${t}*`).join(' ')
  return db.prepare(`SELECT v.chapter, v.verse, v.text, b.name AS book FROM bible_verses_fts f JOIN bible_verses v ON v.id=f.rowid JOIN bible_books b ON b.id=v.book_id WHERE bible_verses_fts MATCH ? AND v.version_id=? ORDER BY bm25(bible_verses_fts) LIMIT 5`).all(match, vid)
}

console.log('\n=== Recherche par référence ===')
for (const [q, c] of [['Jean 3:16', 'LSG'], ['1 Jean 4:8', 'LSG'], ['Psaumes 23', 'OST'], ['John 3:16', 'KJV']]) {
  const r = byRef(q, c)
  console.log(`  [${c}] "${q}" -> ${r.length} verset(s)` + (r[0] ? ` · ${r[0].chapter}:${r[0].verse} ${r[0].text.slice(0, 70)}` : ''))
}

console.log('\n=== Recherche plein texte (FTS, insensible aux accents) ===')
for (const [q, c] of [['amour', 'LSG'], ['ETERNEL berger', 'LSG'], ['grace paix', 'DRB'], ['love world', 'KJV'], ['shepherd', 'ASV']]) {
  const r = fts(q, c)
  console.log(`  [${c}] "${q}" -> ${r.length} résultat(s)` + (r[0] ? ` · ${r[0].book} ${r[0].chapter}:${r[0].verse}` : ''))
}

const total = db.prepare('SELECT COUNT(*) n FROM bible_verses').get().n
const ftsCount = db.prepare('SELECT COUNT(*) n FROM bible_verses_fts').get().n
console.log(`\n=== Total : ${total} versets · index FTS : ${ftsCount} (doivent être égaux) ===`)
console.log(total === ftsCount ? 'OK ✅ FTS synchronisée' : 'ERREUR ❌ FTS désynchronisée')
