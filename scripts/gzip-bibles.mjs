// Compresse les fichiers d'import data/import/<CODE>.json vers bibles/<CODE>.json.gz
// (les fichiers embarqués et auto-importés par l'application au 1er lancement).
//
//   node scripts/gzip-bibles.mjs

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const IN = resolve(ROOT, 'data/import')
const OUT = resolve(ROOT, 'bibles')
const CODES = ['LSG', 'DRB', 'OST', 'FMAR', 'KJV', 'WEB', 'ASV']

mkdirSync(OUT, { recursive: true })
let raw = 0
let gz = 0
for (const c of CODES) {
  const buf = readFileSync(resolve(IN, `${c}.json`))
  const z = gzipSync(buf, { level: 9 })
  writeFileSync(resolve(OUT, `${c}.json.gz`), z)
  raw += buf.length
  gz += z.length
  console.log(`${c.padEnd(5)} ${(buf.length / 1048576).toFixed(2)} Mo -> ${(z.length / 1048576).toFixed(2)} Mo`)
}
console.log(`TOTAL ${(raw / 1048576).toFixed(1)} Mo -> ${(gz / 1048576).toFixed(1)} Mo gz`)
