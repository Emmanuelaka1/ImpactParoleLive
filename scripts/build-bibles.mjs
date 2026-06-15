// Construit les fichiers d'import JSON des 7 Bibles du domaine public à partir
// des sources téléchargées (eBible USFX + getbible JSON).
//
//   node scripts/build-bibles.mjs
//
// Sortie : data/import/<CODE>.json  ->  { code, source, license, verses:[{osis,chapter,verse,text}] }
// Les codes de livre (osis) sont les codes Paratext/USFM 3 lettres utilisés par
// canonical_books.osis_code (db/seed_v1.sql) — identiques aux codes `bcv` de l'USFX.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = (p) => resolve(ROOT, 'data/sources', p)
const OUT = resolve(ROOT, 'data/import')

// Canon protestant : index 0 = livre n°1 (Genèse). Même ordre que canonical_books.
const OSIS = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH',
  '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK',
  'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH',
  '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
]
const SET66 = new Set(OSIS)

const SOURCES = [
  { code: 'LSG',  kind: 'usfx',     file: 'fraLSG/fraLSG_usfx.xml',   source: 'eBible.org · fraLSG',   license: 'Public Domain (Redistributable)' },
  { code: 'DRB',  kind: 'getbible', file: 'darby.json',               source: 'getbible.net · darby',  license: 'Public Domain' },
  { code: 'OST',  kind: 'usfx',     file: 'fra_fob/fra_fob_usfx.xml', source: 'eBible.org · fra_fob',  license: 'Public Domain (Redistributable)' },
  { code: 'FMAR', kind: 'getbible', file: 'martin.json',              source: 'getbible.net · martin', license: 'Public Domain' },
  { code: 'KJV',  kind: 'usfx',     file: 'ekjv/eng-kjv_usfx.xml',    source: 'eBible.org · eng-kjv',  license: 'Public Domain (Redistributable)' },
  { code: 'WEB',  kind: 'getbible', file: 'web.json',                 source: 'getbible.net · web',    license: 'Public Domain' },
  { code: 'ASV',  kind: 'getbible', file: 'asv.json',                 source: 'getbible.net · asv',    license: 'Public Domain' },
]

const decode = (s) => s
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")

// Notes/références/titres : retirés (contenu compris) et remplacés par une ESPACE —
// une note insérée en milieu de phrase ("mot,<f>..</f>suite") ne doit pas coller les
// mots. Les balises de mots/format restantes (<w>, <add>, <wj>, <p>…) sont retirées en
// chaîne VIDE : les espaces inter-mots sont déjà de vrais caractères hors balises.
const cleanText = (raw) => {
  let t = raw
    .replace(/<f\b[^>]*>[\s\S]*?<\/f>/g, ' ')
    .replace(/<fe\b[^>]*>[\s\S]*?<\/fe>/g, ' ')
    .replace(/<x\b[^>]*>[\s\S]*?<\/x>/g, ' ')
    .replace(/<s\b[^>]*>[\s\S]*?<\/s>/g, ' ')
    .replace(/<d\b[^>]*>[\s\S]*?<\/d>/g, ' ')
    .replace(/<ms\b[^>]*>[\s\S]*?<\/ms>/g, ' ')
    .replace(/<mt\b[^>]*>[\s\S]*?<\/mt>/g, ' ')
    .replace(/<r\b[^>]*>[\s\S]*?<\/r>/g, ' ')
    .replace(/<rem\b[^>]*>[\s\S]*?<\/rem>/g, ' ')
    .replace(/<toc\b[^>]*>[\s\S]*?<\/toc>/g, ' ')
    .replace(/<h\b[^>]*>[\s\S]*?<\/h>/g, ' ')
    .replace(/<fig\b[^>]*>[\s\S]*?<\/fig>/g, ' ')
    .replace(/<[^>]+>/g, '')
  t = decode(t)
  // espace avant virgule/point (jamais légitime, FR comme EN) introduit par une note retirée
  // — on laisse ; : ! ? » qui portent une espace fine en typographie française.
  t = t.replace(/¶/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').trim()
  return t
}

function parseGetbible(file) {
  const b = JSON.parse(readFileSync(SRC(file), 'utf8'))
  const verses = []
  for (const bk of b.books) {
    const osis = OSIS[bk.nr - 1]
    if (!osis) continue
    for (const ch of bk.chapters || []) {
      for (const v of ch.verses || []) {
        const text = cleanText(String(v.text ?? ''))
        if (text) verses.push({ osis, chapter: ch.chapter, verse: v.verse, text })
      }
    }
  }
  return verses
}

function parseUsfx(file) {
  const xml = readFileSync(SRC(file), 'utf8')
  const re = /<v\s+[^>]*bcv="([^"]+)"[^>]*?\/?>/g
  const marks = []
  let m
  while ((m = re.exec(xml))) marks.push({ bcv: m[1], end: re.lastIndex, start: m.index })
  const verses = []
  for (let i = 0; i < marks.length; i++) {
    const segEnd = i + 1 < marks.length ? marks[i + 1].start : xml.length
    let seg = xml.slice(marks[i].end, segEnd)
    // Le texte du verset s'arrête au 1er marqueur de fin (<ve>, <c>, </book>).
    let cut = seg.length
    for (const b of [/<ve\b/, /<c\s/, /<\/book/]) {
      const mm = b.exec(seg)
      if (mm && mm.index < cut) cut = mm.index
    }
    const [bk, ch, vs] = marks[i].bcv.split('.')
    if (!SET66.has(bk)) continue
    const text = cleanText(seg.slice(0, cut))
    if (text) verses.push({ osis: bk, chapter: +ch, verse: +vs, text })
  }
  return verses
}

const pick = (verses, osis, ch, vs) => {
  const v = verses.find((x) => x.osis === osis && x.chapter === ch && x.verse === vs)
  return v ? v.text : '(absent)'
}

mkdirSync(OUT, { recursive: true })
const summary = []
for (const s of SOURCES) {
  const verses = s.kind === 'usfx' ? parseUsfx(s.file) : parseGetbible(s.file)
  const books = new Set(verses.map((v) => v.osis)).size
  writeFileSync(
    resolve(OUT, `${s.code}.json`),
    JSON.stringify({ code: s.code, source: s.source, license: s.license, verses }),
  )
  summary.push({ code: s.code, verses: verses.length, books })
  console.log(`\n=== ${s.code}  (${s.source}) ===`)
  console.log(`  versets: ${verses.length}   livres: ${books}`)
  console.log(`  GEN 1:1  -> ${pick(verses, 'GEN', 1, 1).slice(0, 90)}`)
  console.log(`  PSA 23:1 -> ${pick(verses, 'PSA', 23, 1).slice(0, 90)}`)
  console.log(`  JHN 3:16 -> ${pick(verses, 'JHN', 3, 16).slice(0, 110)}`)
}
console.log('\n--- récapitulatif ---')
for (const r of summary) console.log(`  ${r.code.padEnd(5)} ${String(r.verses).padStart(6)} versets · ${r.books} livres`)
