#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
let failures = 0
let warnings = 0

function mark(kind, message) {
  const icon = kind === 'PASS' ? 'PASS' : kind === 'WARN' ? 'WARN' : 'FAIL'
  console.log(`[${icon}] ${message}`)
}

function pass(message) {
  mark('PASS', message)
}

function warn(message) {
  warnings += 1
  mark('WARN', message)
}

function fail(message) {
  failures += 1
  mark('FAIL', message)
}

function file(rel, required = true) {
  const abs = join(root, rel)
  if (!existsSync(abs)) {
    if (required) fail(`${rel} manquant`)
    else warn(`${rel} absent`)
    return null
  }
  const size = statSync(abs).size
  if (size <= 0) {
    if (required) fail(`${rel} vide`)
    else warn(`${rel} vide`)
    return null
  }
  pass(`${rel} present (${size} octets)`)
  return abs
}

function readJson(rel) {
  const abs = file(rel)
  if (!abs) return null
  try {
    return JSON.parse(readFileSync(abs, 'utf8'))
  } catch (error) {
    fail(`${rel} invalide: ${error.message}`)
    return null
  }
}

console.log('ImpactParoleLive preflight')
console.log(`Racine: ${root}`)
console.log(`Node: ${process.version}`)

const nodeMajor = Number(process.versions.node.split('.')[0])
if (nodeMajor >= 24) pass('Node compatible avec Electron 41 / node:sqlite')
else warn('Node local < 24: le build peut fonctionner, mais Electron 41 embarque Node 24')

try {
  await import('node:sqlite')
  pass('node:sqlite disponible')
} catch (error) {
  fail(`node:sqlite indisponible: ${error.message}`)
}

const pkg = readJson('package.json')
if (pkg) {
  const requiredScripts = ['dev', 'build', 'typecheck', 'test', 'test:coverage', 'dist', 'dist:unsigned', 'preflight', 'bench:core']
  for (const script of requiredScripts) {
    if (pkg.scripts?.[script]) pass(`script npm ${script}: ${pkg.scripts[script]}`)
    else fail(`script npm ${script} manquant`)
  }
  if (pkg.main === './out/main/index.js') pass('main Electron pointe vers out/main/index.js')
  else warn(`main Electron inattendu: ${pkg.main ?? 'absent'}`)
}

for (const rel of [
  'electron-builder.yml',
  'electron.vite.config.ts',
  'tsconfig.node.json',
  'tsconfig.web.json',
  'vitest.config.ts',
  'db/schema_v1.sql',
  'db/seed_v1.sql',
  'src/main/index.ts',
  'src/main/db.ts',
  'src/main/openai.ts',
  'src/preload/index.ts',
  'src/renderer/src/operator/App.tsx',
  'src/renderer/src/projection/Projection.tsx',
  'src/renderer/src/return/ReturnView.tsx',
  'docs/livrables/02-recette-objectifs-principaux.md',
  'docs/livrables/04-runbook-live-p0.md',
  'docs/livrables/05-recette-pilote-multi-ecran.md',
  'docs/livrables/06-packaging-distribution.md',
  'docs/livrables/07-performance-preflight.md',
  'docs/livrables/08-procedure-incident-repli.md'
]) {
  file(rel)
}

const bibleCodes = ['LSG', 'DRB', 'OST', 'FMAR', 'KJV', 'WEB', 'ASV']
for (const code of bibleCodes) {
  file(`bibles/${code}.json.gz`)
}

for (const rel of ['out/main/index.js', 'out/preload/index.js', 'out/renderer/index.html']) {
  file(rel, false)
}

if (process.env.OPENAI_API_KEY) {
  const key = process.env.OPENAI_API_KEY
  pass(`OPENAI_API_KEY presente (${key.slice(0, 3)}...${key.slice(-4)}, ${key.length} caracteres)`)
} else {
  warn('OPENAI_API_KEY absente: IA images/transcription desactivees sur ce poste')
}

if (existsSync(join(root, 'dist'))) pass('dist/ present')
else warn('dist/ absent: lancer npm run dist pour produire un installateur')

console.log('')
console.log(`Resume: ${failures} FAIL, ${warnings} WARN`)
process.exitCode = failures > 0 ? 1 : 0
