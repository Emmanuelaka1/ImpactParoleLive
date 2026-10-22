#!/usr/bin/env node
import { _electron as electron, expect } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { gunzipSync } from 'node:zlib'
import { readBundledBibleCodes } from './bundled-bibles.mjs'
const require = createRequire(import.meta.url)
const asar = require('@electron/asar')
const root = process.cwd()
const executablePath = resolve(process.env.IPL_PACKAGED_EXECUTABLE || join(root, 'dist/win-unpacked/ImpactParoleLive.exe'))
const resources = join(executablePath, '..', 'resources')
const archive = join(resources, 'app.asar')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const temporary = mkdtempSync(join(tmpdir(), 'ipl-packaged-smoke-'))
const profile = join(temporary, 'profile')
mkdirSync(profile)
const report = { date: new Date().toISOString(), version: pkg.version, executablePath, packaged: false, checks: [], limitation: 'Exécutable packagé sur le poste de développement ; installation/désinstallation sur machine vierge et signature non validées.' }
let application
const check = (condition, name) => { if (!condition) throw new Error(name); report.checks.push(name); console.log(`PASS ${name}`) }
const launch = async () => {
  application = await electron.launch({ executablePath, cwd: temporary, timeout: 180_000, env: {
    ...process.env, APPDATA: profile, LOCALAPPDATA: profile, IMPACTPAROLELIVE_USER_DATA_DIR: profile,
    IMPACTPAROLELIVE_BUNDLED_BIBLES: '', ELECTRON_RENDERER_URL: '', OPENAI_API_KEY: '', ELEVENLABS_API_KEY: '',
    IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', NODE_ENV: 'test'
  } })
  await expect.poll(async () => Promise.all(application.windows().map(page => page.title())), { timeout: 180_000 }).toContain('ImpactParoleLive — Opérateur')
  for (const page of application.windows()) if (await page.title() === 'ImpactParoleLive — Opérateur') return page
  throw new Error('Operator not found')
}
const verifyFreshCorpus = (codes) => {
  // Called only after the packaged app has closed its first, newly created
  // profile. This is the smoke test's own database, never an installed profile.
  const databasePath = join(profile, 'impactparolelive.db')
  check(existsSync(databasePath), 'Base du premier profil neuf présente pour contrôle du corpus')
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(databasePath)
  report.bibleCorpus = { profile: 'fresh-packaged-first-launch', versions: [], totalVerses: 0 }
  try {
    const canonical = new Set(db.prepare('SELECT osis_code AS code FROM canonical_books').all().map(row => row.code))
    const count = db.prepare(`SELECT COUNT(*) AS count FROM bible_verses
      WHERE version_id = (SELECT id FROM bible_versions WHERE code = ?)`)
    for (const code of codes) {
      const resource = JSON.parse(gunzipSync(readFileSync(join(resources, 'bibles', `${code}.json.gz`))).toString('utf8'))
      // Match the resource's final reference set: unsupported books are skipped
      // by the importer and a repeated reference keeps its final occurrence.
      const references = new Set(resource.verses.filter(verse => canonical.has(verse.osis))
        .map(verse => JSON.stringify([verse.osis, verse.chapter, verse.verse])))
      const actualVerses = count.get(code).count
      report.bibleCorpus.versions.push({ code, resourceVerses: resource.verses.length, expectedVerses: references.size, actualVerses })
      report.bibleCorpus.totalVerses += actualVerses
      check(actualVerses === references.size && actualVerses > 1000, `Corpus ${code} complet : ${actualVerses} références importées`)
    }
    report.bibleCorpus.ftsIntegrity = { externalContentCompared: true, rank: 1, status: 'RUNNING' }
    try {
      db.exec("INSERT INTO bible_verses_fts(bible_verses_fts, rank) VALUES ('integrity-check', 1)")
      report.bibleCorpus.ftsIntegrity.status = 'PASS'
      check(true, 'Index FTS du corpus complet cohérent avec tous les textes (rank=1)')
    } catch (error) {
      report.bibleCorpus.ftsIntegrity.status = 'FAIL'
      report.bibleCorpus.ftsIntegrity.error = error.message
      throw error
    }
  } finally { db.close() }
}
try {
  check(existsSync(executablePath) && existsSync(archive), 'Exécutable et app.asar présents')
  const files = asar.listPackage(archive)
  check(!files.some(file => /(^|[\\/])\.env(?:\.|$)|\.db$|\.pem$|\.pfx$/i.test(file)), 'Archive sans .env, base utilisateur ni certificat privé')
  // Le renderer est bundlé par Vite et les fonds par défaut sont livrés hors archive (extraResources).
  check(!files.some(file => /(^|[\\/])(node_modules|default-backgrounds)([\\/]|$)/.test(file)), 'Archive sans node_modules ni fonds par défaut en double')
  check(existsSync(join(resources, 'default-backgrounds')) && existsSync(join(resources, 'icon.png')), 'Fonds par défaut et icône de fenêtre présents hors archive')
  const bytes = readFileSync(archive)
  for (const variable of ['OPENAI_API_KEY', 'ELEVENLABS_API_KEY']) {
    const value = process.env[variable]
    if (value && value.length > 8) check(!bytes.includes(Buffer.from(value)), `${variable} du poste absent de l’archive`)
  }
  const embeddedPackage = JSON.parse(asar.extractFile(archive, 'package.json').toString())
  check(embeddedPackage.version === pkg.version, 'Version du paquet cohérente avec les sources')
  const bibles = readdirSync(join(resources, 'bibles')).filter(name => name.endsWith('.json.gz')).map(name => name.replace('.json.gz', ''))
  report.bundledBibleCodes = bibles
  check(bibles.length >= 7 && existsSync(join(resources, 'db/schema_v1.sql')) && existsSync(join(resources, 'local-tts-worker.py')), 'Schéma, Bibles et worker TTS présents hors archive')
  check(readBundledBibleCodes(root).every(code => bibles.includes(code)), 'Toutes les Bibles « bundled » du catalogue sont dans le paquet')
  let operator = await launch()
  const details = await application.evaluate(({ app }) => ({ packaged: app.isPackaged, userData: app.getPath('userData'), version: app.getVersion() }))
  check(details.packaged && details.version === pkg.version && resolve(details.userData) === resolve(profile), 'Vrai exécutable packagé et profil isolé')
  report.packaged = details.packaged
  // Premier lancement : la console s'ouvre pendant l'import, fait par un worker chargé depuis app.asar.
  const importAtOpen = await operator.evaluate(() => window.api.bible.importStatus())
  report.bibleImportAtOpen = importAtOpen
  check(importAtOpen.state === 'running' && importAtOpen.total === bibles.length, 'Console ouverte pendant l’import des Bibles embarquées')
  await expect.poll(() => operator.evaluate(async () => (await window.api.bible.importStatus()).state), { timeout: 300_000 }).toBe('done')
  check(true, 'Import des Bibles terminé par le worker chargé depuis app.asar')
  const initial = await operator.evaluate(async () => {
    const versions = await window.api.bible.versions()
    const lsg = versions.find(item => item.code === 'LSG')
    const verses = await window.api.bible.searchReference('Jean 3:16', lsg.id)
    const keywords = await window.api.bible.search('amour', lsg.id)
    const source = await window.api.deroule.document()
    const model = await window.api.deroule.saveTemplate('Modèle paquet')
    const copy = await window.api.deroule.createFromTemplate(model.id, 'Service paquet')
    await window.api.settings.save({ defaultProjectionScrim: 0.61 })
    await window.api.projection.show({ kind: 'verse', reference: verses[0].reference, text: verses[0].text })
    return { versions, verses, keywords, source, model, copy }
  })
  check(initial.verses[0]?.text.includes('Car Dieu') && initial.keywords.length > 0, 'Recherche référence et mot court dans SQLite embarqué')
  // Use the real renderer/preload/IPC path for every language and translation.
  const bibleSearches = await operator.evaluate(async codes => {
    const versions = await window.api.bible.versions()
    const results = []
    for (const code of codes) {
      const version = versions.find(item => item.code === code)
      if (!version) { results.push({ code, found: false }); continue }
      const reference = version.language === 'en' ? 'John 3:16' : 'Jean 3:16'
      const references = await window.api.bible.searchReference(reference, version.id)
      const keywords = []
      for (const query of version.language === 'en' ? ['love', 'faith', 'for god'] : ['amour', 'foi', 'car dieu']) {
        const matches = await window.api.bible.search(query, version.id)
        keywords.push({ query, count: matches.length, correctVersion: matches.every(match => match.versionCode === code) })
      }
      results.push({ code, found: true, language: version.language, reference, referenceCount: references.length,
        referenceVersionCorrect: references.every(match => match.versionCode === code), keywords })
    }
    return results
  }, bibles)
  report.bibleSearches = bibleSearches
  check(bibleSearches.every(result => result.found && result.referenceCount > 0 && result.referenceVersionCorrect), `${bibles.length} Bibles du paquet consultables au premier lancement`)
  for (const result of bibleSearches) {
    check(result.keywords.length === 3 && result.keywords.every(query => query.count > 0 && query.correctVersion),
      `Recherche un et deux mots ${result.language.toUpperCase()} via API : ${result.code}`)
  }
  await expect.poll(async () => {
    for (const page of application.windows()) if (await page.title() === 'Projection') return page.locator('.pverse').innerText()
    return ''
  }).toContain('Car Dieu')
  check(true, 'Projection reçue dans une fenêtre distincte')
  check(initial.copy.id !== initial.source.id && JSON.stringify(initial.copy.items) === JSON.stringify(initial.source.items), 'Modèle et copie indépendants dans le paquet')
  await application.close(); application = null
  verifyFreshCorpus(bibles)
  operator = await launch()
  const after = await operator.evaluate(async () => ({ document: await window.api.deroule.document(), library: await window.api.deroule.library(), settings: await window.api.settings.get() }))
  check(after.document.id === initial.copy.id && after.library.templates.some(item => item.id === initial.model.id) && after.settings.defaultProjectionScrim === 0.61, 'Persistance du déroulé, modèle et réglage après redémarrage')
  const portable = join(root, 'dist', `ImpactParoleLive-${pkg.version}-win-x64-portable.zip`)
  if (existsSync(portable)) { report.portable = portable; report.portableSha256 = createHash('sha256').update(readFileSync(portable)).digest('hex') }
  report.status = 'PASS'
} catch (error) {
  report.status = 'FAIL'; report.error = error.message; process.exitCode = 1; console.error(error.message)
} finally {
  if (application) await application.close().catch(() => {})
  const output = join(root, 'artifacts/packaging'); mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'smoke-packaged.json'), JSON.stringify(report, null, 2))
  // Only this fresh, private profile is removed; the user's profile is never opened.
  if (resolve(temporary).startsWith(resolve(tmpdir()) + '\\') || resolve(temporary).startsWith(resolve(tmpdir()) + '/')) rmSync(temporary, { recursive: true, force: true })
}
