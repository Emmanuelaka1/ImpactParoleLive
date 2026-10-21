#!/usr/bin/env node
// Actual built Electron app, preload/IPC, disk SQLite and React DOM. No mock API.
import { _electron as electron } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, platform, release, arch, totalmem, tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { createVideoFixture } from './bench-electron-video.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const integer = (value, fallback, min, max) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Math.floor(Number(value)))) : fallback
const samples = integer(process.env.IPL_BENCH_ELECTRON_SAMPLES, 20, 3, 200)
const warmup = integer(process.env.IPL_BENCH_ELECTRON_WARMUP, 3, 0, 20)
const starts = integer(process.env.IPL_BENCH_ELECTRON_STARTS, 10, 2, 50)
const selectedBibles = process.env.IPL_BENCH_ELECTRON_BIBLES?.trim() ?? ''
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const output = resolve(root, 'artifacts', 'performance', stamp)
const temporary = mkdtempSync(join(tmpdir(), 'impactparolelive-bench-'))
const profile = join(temporary, 'appdata')
const localProfile = join(temporary, 'localappdata')
mkdirSync(profile)
mkdirSync(localProfile)
mkdirSync(output, { recursive: true })
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const bundle = (path) => ({ path, sha256: sha256(readFileSync(join(root, path))) })
const report = {
  schemaVersion: 1,
  startedAt: new Date().toISOString(),
  status: 'running',
  build: { version: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, commit: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain'), bundles: [] },
  environment: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpuCount: cpus().length, ramMiB: Math.round(totalmem() / 1024 ** 2), harnessNode: process.version },
  configuration: { samplesPerCondition: samples, warmupPerCondition: warmup, processStarts: starts, corpus: selectedBibles || 'All bundled files; complete verses, default active catalog', temporaryProfile: true, apiKeysCleared: true, localTtsDisabled: true },
  methodology: {
    statistics: 'Nearest-rank percentile, all retained raw samples; no trimming of slow samples. Warmups excluded. Fewer than 20 samples is exploratory.',
    search: 'Trusted Playwright key press completing a query. Start is the input event for its last character. Real UI debounce, IPC, SQLite, React and layout are included. End is matching results (or explicit empty state) followed by two requestAnimationFrame callbacks. Prelude/clearing and Playwright polling are excluded.',
    projection: 'Trusted click on the UI preview-send button or Projection black-screen button, capture-phase timestamp, actual projection window DOM match followed by two requestAnimationFrame callbacks. Timestamps use Chromium performance.timeOrigin + performance.now in each renderer.',
    paint: 'Double rAF is a rendering opportunity after layout, not proof of physical pixels/photon arrival. No cable, projector, display response or input-device latency is measured.',
    startup: 'Main Electron process creationTime to ready operator DOM, fonts ready and double rAF, timestamped by a renderer initScript MutationObserver (before Playwright reads the result). Raw samples include DOM/font/paint milestones and observer source. A late-observer fallback, if used, is an upper bound. Debugger-enabled process launch still differs from uninstrumented production. First empty-profile import is separate; repeated processes reuse database and OS caches, not a cold OS boot.',
    ftsScope: 'The product searches one selected version at a time. Each populated active version is exercised independently. This does not establish the aggregate all-active-versions requirement.',
    video: 'Silent local WebM VP8, 1920x1080, 60 explicitly timestamped frames at 30 fps, generated offline by WebCodecs. UI click to requestVideoFrameCallback in projection, first composited frame. Short playback quality diagnostic is not the 10-minute or physical multi-screen qualification.',
    isolation: 'App userData path checked before SQLite access. Profile created by this process in the OS temp directory. Cloud keys blank; no AI actions. Chromium external HTTP(S) requests blocked by context route; no remote fixture or download.',
    automationVisibility: 'Chromium occlusion/background throttling disabled by benchmark launch switches to represent visible operator/output windows even when the test desktop is covered. Production settings are not changed. Physical visible-display qualification remains separate.'
  },
  corpus: [], metrics: [], diagnostics: [], unmeasured: ['Physical output/input delay', 'True cold OS/disk-cache startup', 'Simultaneous all-version FTS UI (not implemented)', '10-minute video / hours-long multi-screen endurance', 'Cloud audio end-of-speech to suggestion', 'Vote received to projected result'], blockedRequests: []
}
let application
let operator
let projection

function summary(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const percentile = (p) => sorted[Math.ceil(p * sorted.length) - 1]
  return { count: sorted.length, min: sorted[0], p50: percentile(.5), p95: percentile(.95), max: sorted.at(-1) }
}

function metric(name, rows, targetMs, requirement, scope = 'application-rendering-opportunity') {
  const stats = summary(rows.map((row) => row.ms))
  const item = { name, requirement, scope, unit: 'ms', target: targetMs == null ? null : { p95LessThan: targetMs }, ...stats, result: targetMs == null ? 'INFO' : stats.p95 < targetMs ? 'PASS_LOCAL' : 'FAIL_LOCAL', samples: rows }
  report.metrics.push(item)
  console.log(`${name}: p50=${stats.p50.toFixed(2)} ms p95=${stats.p95.toFixed(2)} ms n=${stats.count} ${item.result}`)
  save()
  return item
}

function save() {
  writeFileSync(join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  const rows = report.metrics.map((item) => `| ${item.name} | ${item.count} | ${item.p50.toFixed(2)} | ${item.p95.toFixed(2)} | ${item.target?.p95LessThan ?? '—'} | ${item.result} |`).join('\n')
  writeFileSync(join(output, 'report.md'), `# Banc Electron réel\n\nDate UTC : ${report.startedAt}. Version ${report.build.version}. État : ${report.status}.\n\nCPU : ${report.environment.cpu}. RAM : ${report.environment.ramMiB} MiB. ${report.environment.platform} ${report.environment.release}. Electron ${report.environment.electron ?? '—'}.\n\n| Mesure | n | p50 ms | p95 ms | Cible p95 < ms | Résultat local |\n|---|---:|---:|---:|---:|---|\n${rows}\n\nPASS_LOCAL concerne uniquement le périmètre instrumenté. Il ne clôture pas la recette matérielle.\n\n${Object.entries(report.methodology).map(([key, value]) => `- **${key}** : ${value}`).join('\n')}\n\nConsulter report.json pour les échantillons bruts, corpus, hash des bundles, environnement et limitations.\n`)
}

async function namedWindow(title) {
  const end = Date.now() + 240_000
  while (Date.now() < end) {
    for (const page of application.windows()) if (await page.title().catch(() => '') === title) return page
    await new Promise((resolveWait) => setTimeout(resolveWait, 20))
  }
  const state = await Promise.all(application.windows().map(async (page) => ({ title: await page.title().catch((error) => error.message), url: page.url() })))
  throw new Error(`Window not ready: ${title}; ${JSON.stringify(state)}`)
}

function installStartupProbe(source = 'init-script') {
  if (!location.pathname.endsWith('/index.html')) return
  if (window.__iplBenchStartupProbe) return
  window.__iplBenchStartupProbe = true
  const now = () => performance.timeOrigin + performance.now()
  const installedAt = now()
  let finishing = false
  const observer = new MutationObserver(check)
  function check() {
    if (finishing || !document.querySelector('.bible-head .cp.on') || !document.querySelector('.bible-search-field input')) return
    finishing = true
    observer.disconnect()
    const domAt = now()
    document.fonts.ready.then(() => {
      const fontsAt = now()
      requestAnimationFrame(() => requestAnimationFrame(() => {
        window.__iplBenchStartup = { source, installedAt, domAt, fontsAt, paintAt: now() }
      }))
    })
  }
  observer.observe(document, { childList: true, subtree: true, attributes: true })
  check()
}

async function launch() {
  for (const built of report.build.bundles) {
    if (sha256(readFileSync(join(root, built.path))) !== built.sha256) throw new Error('Build changed during benchmark; rerun without concurrent builds')
  }
  const start = performance.now()
  application = await electron.launch({ args: ['.', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion'], cwd: root, timeout: 240_000, env: {
    ...process.env, APPDATA: profile, LOCALAPPDATA: localProfile,
    IMPACTPAROLELIVE_USER_DATA_DIR: profile, IMPACTPAROLELIVE_BUNDLED_BIBLES: selectedBibles,
    ELECTRON_RENDERER_URL: '', OPENAI_API_KEY: '', ELEVENLABS_API_KEY: '',
    OPENAI_BASE_URL: 'http://127.0.0.1:1', ELEVENLABS_BASE_URL: 'http://127.0.0.1:1',
    IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', NODE_ENV: 'test'
  } })
  console.log('Electron debugger attached; waiting for operator/projection windows…')
  await application.context().addInitScript(installStartupProbe)
  await application.context().route(/^https?:/, async (route) => {
    const url = new URL(route.request().url())
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) await route.continue()
    else { report.blockedRequests.push({ origin: url.origin }); await route.abort() }
  })
  operator = await namedWindow('ImpactParoleLive — Opérateur')
  projection = await namedWindow('Projection')
  console.log('Operator/projection windows located; checking usable DOM…')
  const identity = await application.evaluate(({ app }) => ({ path: app.getPath('userData'), creationTime: app.getAppMetrics().find((item) => item.type === 'Browser')?.creationTime, versions: process.versions }))
  if (resolve(identity.path) !== resolve(profile)) throw new Error('Profile isolation assertion failed')
  report.environment.electron = identity.versions.electron
  report.environment.chromium = identity.versions.chrome
  report.environment.sqlite = identity.versions.sqlite
  await operator.evaluate(installStartupProbe, 'late-observer')
  await operator.waitForFunction(() => !!window.api && !!window.__iplBenchStartup, null, { timeout: 90_000 })
  const ready = await operator.evaluate(() => window.__iplBenchStartup)
  if (!identity.creationTime) throw new Error('Electron process creationTime unavailable')
  return { creationTime: identity.creationTime, ms: ready.paintAt - identity.creationTime, domMs: ready.domAt - identity.creationTime, fontsMs: ready.fontsAt - identity.creationTime, observerInstalledMs: ready.installedAt - identity.creationTime, observerSource: ready.source, launcherElapsedMs: performance.now() - start }
}

async function close() {
  if (application) {
    const closing = application
    application = undefined
    let timeout
    try {
      await Promise.race([closing.close(), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Electron close timed out')), 15_000) })])
    } catch (error) {
      // This handle belongs only to the Electron child launched by this script.
      closing.process().kill()
      throw error
    } finally { clearTimeout(timeout) }
  }
}

async function search(query, kind) {
  const input = operator.locator('.bible-search-field input')
  await input.fill('')
  await operator.waitForFunction(() => !document.querySelector('.bible-search-card .spin') && !document.querySelector('.bible-search-card .res, .bible-search-card .keyword-hit'))
  await operator.evaluate(({ query, kind }) => {
    const now = () => performance.timeOrigin + performance.now()
    const input = document.querySelector('.bible-search-field input')
    const card = document.querySelector('.bible-search-card')
    let start
    let done = false
    let scheduled = false
    let sawBusy = false
    window.__iplBenchSearch = null
    const finish = () => {
      if (done || start == null || input.value !== query) return
      if (card.querySelector('.spin')) { sawBusy = true; return }
      // An old result/empty node can briefly survive the input's first commit.
      // Require this request's loading transition before accepting any result.
      if (!sawBusy) return
      const nodes = [...card.querySelectorAll(kind === 'reference' ? '.res' : '.keyword-hit')]
      const empty = card.querySelector('.empty')
      if (!nodes.length && !empty) return
      if (kind === 'reference' && nodes.length && !nodes[0].textContent.includes(query)) return
      if (scheduled) return
      scheduled = true
      const domAt = now()
      requestAnimationFrame(() => requestAnimationFrame(() => {
        scheduled = false
        if (card.querySelector('.spin') || input.value !== query) return
        done = true
        observer.disconnect()
        input.removeEventListener('input', onInput, true)
        window.__iplBenchSearch = { ms: now() - start, domMs: domAt - start, query, resultCount: nodes.length, empty: !!empty, sawBusy, visibility: document.visibilityState }
      }))
    }
    const observer = new MutationObserver(finish)
    const onInput = () => {
      if (input.value === query) { start = now(); requestAnimationFrame(finish) }
    }
    observer.observe(card, { childList: true, subtree: true, attributes: true, characterData: true })
    input.addEventListener('input', onInput, true)
  }, { query, kind })
  await input.fill(query.slice(0, -1))
  await input.press(query.at(-1))
  await operator.waitForFunction(() => window.__iplBenchSearch != null, null, { timeout: 30_000 })
  const result = await operator.evaluate(() => window.__iplBenchSearch)
  if (await operator.locator('.bible-search-card .danger').count()) throw new Error(`Search error: ${query}`)
  return result
}

async function armProjection({ text, className, video = false }) {
  await projection.evaluate(({ text, className, video }) => {
    const now = () => performance.timeOrigin + performance.now()
    window.__iplBenchProjection = null
    let scheduled = false
    const observer = new MutationObserver(check)
    function check() {
      if (scheduled) return
      const screen = document.querySelector('.pscreen')
      if (!screen) return
      if (video) {
        const element = screen.querySelector('video')
        if (!element) return
        if (!element.requestVideoFrameCallback) throw new Error('requestVideoFrameCallback unavailable')
        scheduled = true
        observer.disconnect()
        element.requestVideoFrameCallback((_now, metadata) => { window.__iplBenchProjection = { at: now(), metadata: { mediaTime: metadata.mediaTime, presentedFrames: metadata.presentedFrames, width: metadata.width, height: metadata.height } } })
        element.addEventListener('error', () => { window.__iplBenchProjection = { error: element.error?.message ?? 'Video error' } }, { once: true })
      } else {
        if (className ? !screen.classList.contains(className) : !screen.querySelector('.pverse')?.textContent.includes(text)) return
        scheduled = true
        const domAt = now()
        requestAnimationFrame(() => requestAnimationFrame(() => { observer.disconnect(); window.__iplBenchProjection = { at: now(), domAt } }))
      }
    }
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true })
  }, { text, className, video })
}

async function clickedProjection(button, condition) {
  await armProjection(condition)
  await button.evaluate((element) => {
    window.__iplBenchClick = null
    element.addEventListener('click', () => { window.__iplBenchClick = performance.timeOrigin + performance.now() }, { capture: true, once: true })
  })
  await button.click()
  await projection.waitForFunction(() => window.__iplBenchProjection != null, null, { timeout: 30_000 })
  const end = await projection.evaluate(() => window.__iplBenchProjection)
  if (end.error) throw new Error(end.error)
  const start = await operator.evaluate(() => window.__iplBenchClick)
  const ms = end.at - start
  if (!(ms >= 0)) throw new Error(`Renderer clocks invalid: ${ms}`)
  return { ms, domMs: end.domAt == null ? undefined : end.domAt - start, metadata: end.metadata }
}

async function repeat(action) {
  const rows = []
  for (let i = 0; i < warmup + samples; i++) {
    const row = await action(i)
    if (i >= warmup) rows.push(row)
  }
  return rows
}

try {
  if (!existsSync(join(root, 'out/main/index.js'))) throw new Error('Run npm run build before this benchmark')
  report.build.bundles = ['out/main/index.js', 'out/preload/index.js', ...readdirSync(join(root, 'out/renderer/assets')).filter((name) => /\.(js|css)$/.test(name)).map((name) => `out/renderer/assets/${name}`)].map(bundle)
  save()
  console.log(`Electron benchmark: ${samples} samples/condition, ${warmup} warmups, ${starts} restarts; ${selectedBibles || 'all bundled Bibles'}.`)
  // Depuis l'import en worker, la console est prête avant les Bibles : les deux instants sont mesurés,
  // et l'import doit être fini avant de lire le corpus et de mesurer les redémarrages.
  const first = await launch()
  const imported = await operator.evaluate(async () => {
    let status = await window.api.bible.importStatus()
    while (status.state === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 100))
      status = await window.api.bible.importStatus()
    }
    return { state: status.state, doneAt: performance.timeOrigin + performance.now() }
  })
  if (imported.state !== 'done') throw new Error(`Bundled Bible import ended in state ${imported.state}`)
  metric('first_profile_initialization', [first], null, 'REQ-NFR-PERF-008', 'process-start-ui-ready-import-in-background')
  metric('first_profile_bibles_ready', [{ ms: imported.doneAt - first.creationTime }], null, 'REQ-NFR-PERF-008', 'process-start-including-first-import')
  const db = new DatabaseSync(join(profile, 'impactparolelive.db'), { readOnly: true })
  try {
    report.corpus = db.prepare('SELECT ver.id, ver.code, ver.language, ver.is_active AS active, COUNT(v.id) AS verses FROM bible_versions ver LEFT JOIN bible_verses v ON v.version_id = ver.id GROUP BY ver.id ORDER BY ver.id').all()
  } finally { db.close() }
  report.environment.displays = await application.evaluate(({ screen }) => screen.getAllDisplays().map((display) => ({ width: display.size.width, height: display.size.height, scaleFactor: display.scaleFactor, refreshRate: display.displayFrequency, primary: display.id === screen.getPrimaryDisplay().id })))
  report.environment.viewports = { operator: await operator.evaluate(() => ({ width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio })), projection: await projection.evaluate(() => ({ width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio })) }
  report.environment.gpu = await application.evaluate(async ({ app }) => { const info = await app.getGPUInfo('basic'); return { gpuDevice: info.gpuDevice, auxAttributes: { glRenderer: info.auxAttributes?.glRenderer, glVendor: info.auxAttributes?.glVendor, driverVersion: info.auxAttributes?.driverVersion } } })
  await close()
  const startupRows = []
  for (let i = 0; i < starts; i++) {
    startupRows.push(await launch())
    console.log(`Process startup ${i + 1}/${starts}: ${startupRows.at(-1).ms.toFixed(1)} ms`)
    if (i < starts - 1) await close()
  }
  metric('process_start_existing_profile', startupRows, 5000, 'REQ-NFR-PERF-008', 'fresh-process-os-cache-not-flushed')
  report.diagnostics.push({ name: 'idle_memory', unit: 'MiB', value: await application.evaluate(({ app }) => app.getAppMetrics().reduce((sum, process) => sum + process.memory.workingSetSize / 1024, 0)), definition: 'Sum of Electron process working sets; shared pages may be counted repeatedly; sampled once, before video/AI.' })
  const populated = report.corpus.filter((item) => item.active && item.verses >= 1000)
  if (!populated.length) throw new Error('No complete Bible imported')
  for (const version of populated) {
    console.log(`Search corpus ${version.code} (${version.verses} verses)`)
    await operator.locator('.bible-head .chips').getByRole('button', { name: version.code, exact: true }).click()
    const refs = version.language === 'en' ? ['John 3:16', 'John 14:6'] : ['Jean 3:16', 'Jean 14:6']
    metric(`reference_${version.code}`, await repeat((i) => search(refs[i % refs.length], 'reference')), 50, 'REQ-NFR-PERF-001')
    await operator.getByRole('button', { name: /passer aux mots-clés/ }).click()
    const queries = version.language === 'en' ? ['love', 'faith', 'for god'] : ['amour', 'foi', 'car dieu']
    for (const query of queries) metric(`fts_${version.code}_${query.replaceAll(' ', '_')}`, await repeat(() => search(query, 'keywords')), 300, 'REQ-NFR-PERF-002', 'selected-version-ui-only')
    await operator.getByRole('button', { name: /revenir aux références/ }).click()
  }
  await operator.locator('.bible-head .chips').getByRole('button', { name: 'LSG', exact: true }).click()
  const projectRows = [], blackRows = []
  for (let i = 0; i < warmup + samples; i++) {
    await search(i % 2 ? 'Jean 3:16' : 'Jean 14:6', 'reference')
    const row = operator.locator('.bible-search-card .res').first()
    const text = await row.locator('.t').innerText()
    await row.getByRole('button', { name: 'Aperçu', exact: true }).click()
    const send = await clickedProjection(operator.getByTitle("Projeter l'aperçu sur l'écran de l'assemblée"), { text })
    await operator.locator('[data-tab="projection"]').click()
    const projectionControls = operator.locator('.content-projection')
    const black = await clickedProjection(projectionControls.getByRole('button', { name: 'Écran noir', exact: true }), { className: 'black' })
    await operator.locator('[data-tab="bible"]').click()
    if (i >= warmup) { projectRows.push(send); blackRows.push(black) }
  }
  metric('preview_to_projection', projectRows, 100, 'REQ-NFR-PERF-003')
  metric('black_to_projection', blackRows, 80, 'REQ-NFR-PERF-004')
  report.diagnostics.push({ name: 'blank_to_projection_not_measured', reason: 'The blank-screen UI shortcut was replaced by module navigation; no blank-screen button is available to measure.' })
  console.log('Generating local deterministic 1080p30 VP8 fixture…')
  const bytes = await createVideoFixture(operator)
  const fixturePath = join(temporary, 'fixture-1080p30.webm')
  writeFileSync(fixturePath, bytes)
  writeFileSync(join(output, 'fixture-1080p30.webm'), bytes)
  report.videoFixture = { format: 'WebM / VP8', width: 1920, height: 1080, frameRate: 30, frames: 60, durationSeconds: 2, bytes: bytes.length, sha256: sha256(bytes), audio: false }
  const fixtureDb = new DatabaseSync(join(profile, 'impactparolelive.db'))
  try { fixtureDb.prepare('INSERT INTO media_files (type, title, file_path, duration) VALUES (?, ?, ?, ?)').run('video', 'Benchmark local 1080p30', fixturePath, 2) } finally { fixtureDb.close() }
  await operator.locator('[data-tab="medias"]').click()
  await operator.getByRole('button', { name: 'Benchmark local 1080p30', exact: true }).click()
  metric('video_click_to_first_frame', await repeat(async () => {
    await operator.locator('[data-tab="projection"]').click()
    await operator.locator('.content-projection').getByRole('button', { name: 'Écran noir', exact: true }).click()
    await projection.locator('.pscreen.black').waitFor()
    await operator.locator('[data-tab="medias"]').click()
    await operator.getByRole('button', { name: 'Benchmark local 1080p30', exact: true }).click()
    return clickedProjection(operator.locator('.content-medias').getByRole('button', { name: 'Projeter', exact: true }), { video: true })
  }), null, 'REQ-NFR-PERF-005', 'first-composited-video-frame-diagnostic')
  // Preview transport can legitimately send pause/seek while repeated projections
  // replace the video. Observe it explicitly instead of treating an ended timeout
  // as an invisible success or failing the other measurements.
  await projection.waitForFunction(() => document.querySelector('video')?.ended, null, { timeout: 5_000 }).catch(() => undefined)
  report.diagnostics.push(await projection.locator('video').evaluate((video) => ({ name: 'short_video_playback', duration: video.duration, currentTime: video.currentTime, ended: video.ended, paused: video.paused, loop: video.loop, readyState: video.readyState, error: video.error?.message, width: video.videoWidth, height: video.videoHeight, totalVideoFrames: video.getVideoPlaybackQuality().totalVideoFrames, droppedVideoFrames: video.getVideoPlaybackQuality().droppedVideoFrames, limitation: 'Only a 2-second generated clip, not 10-minute physical qualification; an incomplete clip is diagnostic only.' })))
  report.status = report.metrics.some((item) => item.result === 'FAIL_LOCAL') ? 'completed_with_target_misses' : 'completed_local_targets_met_with_scope_limits'
} catch (error) {
  report.status = 'failed'
  // Avoid leaking profile, home directory or environment values into artifacts.
  report.error = String(error?.message ?? error).replaceAll(temporary, '<temporary-profile>').replaceAll(root, '<workspace>')
  console.error(report.error)
  process.exitCode = 1
} finally {
  await close().catch((error) => { report.diagnostics.push({ name: 'close_error', message: error.message }); process.exitCode = 1 })
  report.completedAt = new Date().toISOString()
  save()
  // Delete only the exact mkdtemp directory owned by this process.
  const resolvedTemporary = resolve(temporary)
  if (dirname(resolvedTemporary) !== resolve(tmpdir()) || !resolvedTemporary.split(sep).at(-1).startsWith('impactparolelive-bench-')) throw new Error('Unsafe cleanup path')
  rmSync(resolvedTemporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  console.log(`Report: ${relative(root, output)}/report.json`)
}
