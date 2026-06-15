// Convertit une Bible au format Zefania XML vers le JSON d'import d'ImpactParoleLive.
// Usage : node scripts/zefania-to-import.mjs <fichier.xml> <CODE> [sortie.json]
// Ex.   : node scripts/zefania-to-import.mjs ./LSG.xml LSG ./lsg-import.json
//
// Le numéro de livre Zefania (bnumber, 1–66) est mappé vers le code OSIS du
// canon protestant (même ordre que db/seed_v1.sql · canonical_books).

import { readFileSync, writeFileSync } from 'node:fs'

const OSIS = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH',
  '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK',
  'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH',
  '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV'
]

const decode = (s) =>
  s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))

const [, , input, code, output = 'bible-import.json'] = process.argv
if (!input || !code) {
  console.error('Usage : node scripts/zefania-to-import.mjs <fichier.xml> <CODE> [sortie.json]')
  process.exit(1)
}

const xml = readFileSync(input, 'utf8')
const verses = []

for (const book of xml.split(/<BIBLEBOOK\b/i).slice(1)) {
  const bnumber = Number((book.match(/bnumber\s*=\s*"(\d+)"/i) || [])[1])
  const osis = OSIS[bnumber - 1]
  if (!osis) continue
  for (const chap of book.split(/<CHAPTER\b/i).slice(1)) {
    const cnumber = Number((chap.match(/cnumber\s*=\s*"(\d+)"/i) || [])[1])
    const re = /<VERS\b[^>]*vnumber\s*=\s*"(\d+)"[^>]*>([\s\S]*?)<\/VERS>/gi
    let m
    while ((m = re.exec(chap)) !== null) {
      const inner = m[2]
        .replace(/<NOTE\b[\s\S]*?<\/NOTE>/gi, '') // notes de bas de page (contenu retiré)
        .replace(/<XREF\b[\s\S]*?<\/XREF>/gi, '') // renvois
        .replace(/<[^>]+>/g, '') // autres balises (STYLE…) : on garde le texte
      const text = decode(inner).replace(/\s+/g, ' ').trim()
      if (text) verses.push({ osis, chapter: cnumber, verse: Number(m[1]), text })
    }
  }
}

if (verses.length === 0) {
  console.error("Aucun verset extrait — le fichier est-il bien au format Zefania XML ?")
  process.exit(1)
}

writeFileSync(output, JSON.stringify({ code, verses }))
console.log(`${verses.length} versets écrits dans ${output} (version ${code}).`)
