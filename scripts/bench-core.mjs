#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { gunzipSync } from 'node:zlib'

const root = process.cwd()
const iterations = clamp(Number(process.env.IPL_BENCH_ITERATIONS ?? 120), 20, 1000)
const warmup = Math.min(20, Math.floor(iterations / 4))
const bibleCode = process.env.IPL_BENCH_BIBLE ?? 'LSG'
const fullCorpus = process.env.IPL_BENCH_FULL === '1'
const sampleLimit = clamp(Number(process.env.IPL_BENCH_SAMPLE ?? 3000), 500, 20000)

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.floor(value)))
}

function normalize(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function ftsQuery(text) {
  const tokens = normalize(text).split(' ').filter((token) => token.length > 1)
  if (!tokens.length) return ''
  return tokens.map((token, index) => (index === tokens.length - 1 ? `${token}*` : token)).join(' ')
}

function searchTokens(text) {
  return normalize(text).split(' ').filter((token) => token.length > 1)
}

function readText(rel) {
  const abs = join(root, rel)
  if (!existsSync(abs)) throw new Error(`${rel} manquant`)
  return readFileSync(abs, 'utf8')
}

function readBible(code) {
  const gz = join(root, 'bibles', `${code}.json.gz`)
  if (!existsSync(gz)) throw new Error(`bibles/${code}.json.gz manquant`)
  const verses = JSON.parse(gunzipSync(readFileSync(gz)).toString('utf8')).verses
  return fullCorpus ? verses : selectBenchVerses(verses)
}

function selectBenchVerses(verses) {
  const selected = new Map()
  const key = (verse) => `${verse.osis}.${verse.chapter}.${verse.verse}`
  const add = (verse) => selected.set(key(verse), verse)
  const priority = (verse) =>
    verse.osis === 'JHN' ||
    (verse.osis === 'PSA' && verse.chapter === 23) ||
    (verse.osis === 'ROM' && verse.chapter === 8) ||
    (verse.osis === '1CO' && verse.chapter === 13) ||
    (verse.osis === 'MAT' && verse.chapter >= 5 && verse.chapter <= 7) ||
    (verse.osis === 'GEN' && verse.chapter <= 3)

  for (const verse of verses) {
    if (priority(verse)) add(verse)
  }

  const stride = Math.max(1, Math.floor(verses.length / sampleLimit))
  for (let i = 0; i < verses.length && selected.size < sampleLimit; i += stride) {
    add(verses[i])
  }
  return [...selected.values()]
}

function percentile(values, pct) {
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.ceil((pct / 100) * sorted.length) - 1)
  return sorted[index] ?? 0
}

function stats(values) {
  return {
    min: Math.min(...values),
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    max: Math.max(...values)
  }
}

async function createDb() {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA synchronous = OFF')
  db.exec('PRAGMA journal_mode = MEMORY')
  const t0 = performance.now()
  db.exec(readText('db/schema_v1.sql'))
  db.exec(readText('db/seed_v1.sql'))
  const verses = readBible(bibleCode)
  importBible(db, bibleCode, verses)
  const setupMs = performance.now() - t0
  return { db, setupMs, verseCount: verses.length }
}

function importBible(db, code, verses) {
  const version = db.prepare('SELECT id FROM bible_versions WHERE code = ?').get(code)
  if (!version) throw new Error(`Version inconnue: ${code}`)
  const vid = version.id
  const lang = db.prepare('SELECT language FROM bible_versions WHERE id = ?').get(vid)
  const findCanon = db.prepare('SELECT id, default_name_fr, default_name_en, testament, canonical_order FROM canonical_books WHERE osis_code = ?')
  const findBook = db.prepare('SELECT id FROM bible_books WHERE version_id = ? AND canonical_book_id = ?')
  const insBook = db.prepare('INSERT INTO bible_books (version_id, canonical_book_id, book_number, name, testament) VALUES (?,?,?,?,?)')
  const insVerse = db.prepare('INSERT OR REPLACE INTO bible_verses (version_id, book_id, chapter, verse, text, normalized_text) VALUES (?,?,?,?,?,?)')
  const bookCache = new Map()

  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM bible_verses WHERE version_id = ?').run(vid)
    for (const verse of verses) {
      let bookId = bookCache.get(verse.osis)
      if (bookId == null) {
        const canon = findCanon.get(verse.osis)
        if (!canon) continue
        const existing = findBook.get(vid, canon.id)
        bookId = existing
          ? existing.id
          : Number(insBook.run(vid, canon.id, canon.canonical_order, lang.language === 'en' ? canon.default_name_en : canon.default_name_fr, canon.testament).lastInsertRowid)
        bookCache.set(verse.osis, bookId)
      }
      insVerse.run(vid, bookId, verse.chapter, verse.verse, verse.text, normalize(verse.text))
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function measure(name, fn) {
  const values = []
  let last
  for (let i = 0; i < warmup + iterations; i += 1) {
    const t0 = performance.now()
    last = fn(i)
    const dt = performance.now() - t0
    if (i >= warmup) values.push(dt)
  }
  return { name, ...stats(values), samples: values.length, last }
}

function printRow(result) {
  const f = (n) => `${n.toFixed(3)} ms`.padStart(10)
  console.log(`${result.name.padEnd(28)} min ${f(result.min)}  p50 ${f(result.p50)}  p95 ${f(result.p95)}  max ${f(result.max)}`)
}

console.log('ImpactParoleLive core benchmark')
console.log(`Iterations: ${iterations}, warmup: ${warmup}, Bible: ${bibleCode}, Corpus: ${fullCorpus ? 'full' : `sample ${sampleLimit}`}`)

let handle
try {
  handle = await createDb()
  const { db, setupMs, verseCount } = handle
  console.log(`Setup/import: ${setupMs.toFixed(1)} ms (${verseCount} versets)`)

  const refStmt = db.prepare(
    `SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code
     FROM bible_verses v
     JOIN bible_books b ON b.id = v.book_id
     JOIN canonical_books cb ON cb.id = b.canonical_book_id
     JOIN bible_versions ver ON ver.id = v.version_id
     WHERE ver.code = ? AND cb.osis_code = 'JHN' AND v.chapter = 3 AND v.verse = 16`
  )
  const ftsStmt = db.prepare(
    `SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code, bm25(bible_verses_fts) AS rank
     FROM bible_verses_fts f
     JOIN bible_verses v ON v.id = f.rowid
     JOIN bible_books b ON b.id = v.book_id
     JOIN bible_versions ver ON ver.id = v.version_id
     WHERE bible_verses_fts MATCH ? AND ver.code = ?
     ORDER BY rank
     LIMIT 30`
  )
  const passageStmt = db.prepare(
    `SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code
     FROM bible_verses v
     JOIN bible_books b ON b.id = v.book_id
     JOIN canonical_books cb ON cb.id = b.canonical_book_id
     JOIN bible_versions ver ON ver.id = v.version_id
     WHERE ver.code = ? AND cb.osis_code = 'JHN' AND v.chapter = 3 AND v.verse BETWEEN 16 AND 21
     ORDER BY v.verse`
  )

  const simpleQueries = ['amour', 'foi', 'grace'].map(ftsQuery)
  const phraseQueries = ['dieu a tant aime', 'chemin verite vie', 'eternel mon berger']
  const fragmentSearch = (text) => {
    const tokens = searchTokens(text)
    const clauses = tokens.map(() => 'v.normalized_text LIKE ?').join(' AND ')
    return db.prepare(
      `SELECT v.chapter, v.verse, v.text, b.name AS book, ver.code AS code
       FROM bible_verses v
       JOIN bible_books b ON b.id = v.book_id
       JOIN bible_versions ver ON ver.id = v.version_id
       WHERE ver.code = ? AND ${clauses}
       ORDER BY length(v.normalized_text), v.chapter, v.verse
       LIMIT 30`
    ).all(bibleCode, ...tokens.map((token) => `%${token}%`))
  }
  const results = [
    measure('reference_john_3_16', () => refStmt.get(bibleCode)),
    measure('keyword_fts_simple', (i) => ftsStmt.all(simpleQueries[i % simpleQueries.length], bibleCode)),
    measure('keyword_fragment_phrase', (i) => fragmentSearch(phraseQueries[i % phraseQueries.length])),
    measure('projection_payload', () => {
      const rows = passageStmt.all(bibleCode)
      return JSON.stringify({
        kind: 'verse',
        reference: `${rows[0]?.book ?? 'Jean'} 3:16-21`,
        versionCode: bibleCode,
        verses: rows.map((row) => ({ n: row.verse, text: row.text }))
      })
    })
  ]

  for (const result of results) printRow(result)

  const summary = Object.fromEntries(results.map((r) => [r.name, { p50: r.p50, p95: r.p95, max: r.max }]))
  console.log('')
  console.log(JSON.stringify({ bibleCode, corpus: fullCorpus ? 'full' : 'sample', iterations, warmup, setupMs, verseCount, summary }, null, 2))
} finally {
  try {
    handle?.db?.close()
  } catch {}
}
