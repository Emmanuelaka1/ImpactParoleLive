#!/usr/bin/env node
// Launch the real built application without Playwright, CDP or a debugger. The
// bootstrap lives only in this benchmark's private temporary directory.
import { createHash } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { backup, DatabaseSync } from 'node:sqlite'
import { arch, cpus, platform, release, tmpdir, totalmem } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = new Map(process.argv.slice(2).map(argument => {
  const separator = argument.indexOf('=')
  return separator < 0 ? [argument, true] : [argument.slice(0, separator), argument.slice(separator + 1)]
}))
if (args.has('--help')) {
  console.log('node scripts/bench-startup.mjs [--bundle-dir=out] [--baseline-bundle-dir=artifacts/startup-baseline/out] [--starts=10] [--label=after] [--fresh-profiles] [--seed-db=artifacts/startup/.../fixture.db] [--focus-candidate] [--no-background-throttling] [--timeout-ms=240000]')
  console.log('Baseline/candidate launches alternate AB/BA. Both phases use the same private temporary profile with all bundled Bibles and 13 synthetic service items. --fresh-profiles additionally measures an empty candidate profile. No existing profile is read.')
  process.exit(0)
}
const integer = (value, fallback, min, max) => value === undefined ? fallback : Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max ? Number(value) : (() => { throw new Error(`Invalid integer ${String(value)}; expected ${min}–${max}`) })()
const starts = integer(args.get('--starts'), 10, 1, 50)
const timeoutMs = integer(args.get('--timeout-ms'), 240_000, 10_000, 600_000)
const finalBundle = resolve(root, String(args.get('--bundle-dir') || 'out'))
const baselineBundle = args.has('--baseline-bundle-dir') ? resolve(root, String(args.get('--baseline-bundle-dir'))) : null
const phases = baselineBundle
  ? [{ name: 'baseline', directory: baselineBundle }, { name: String(args.get('--label') || 'after'), directory: finalBundle }]
  : [{ name: String(args.get('--label') || 'current'), directory: finalBundle }]
if (phases.length === 2 && phases[0].name === phases[1].name) throw new Error('Baseline and candidate labels must differ')
if (args.has('--fresh-profiles') && phases.length < 2) throw new Error('--fresh-profiles requires --baseline-bundle-dir to compare two fresh imports')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const expectedCodes = readdirSync(join(root, 'bibles')).filter(name => name.endsWith('.json.gz')).map(name => name.slice(0, -8)).sort()
const temporary = mkdtempSync(join(tmpdir(), 'impactparolelive-startup-'))
const profile = join(temporary, 'profile')
mkdirSync(profile)
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const output = join(root, 'artifacts', 'startup', stamp)
mkdirSync(output, { recursive: true })
const report = {
  schemaVersion: 1,
  startedAt: new Date().toISOString(), status: 'running',
  version: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version,
  harness: { path: 'scripts/bench-startup.mjs', sha256: sha256(readFileSync(fileURLToPath(import.meta.url))), arguments: process.argv.slice(2) },
  environment: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpuCount: cpus().length, ramMiB: Math.round(totalmem() / 1024 ** 2), harnessNode: process.version },
  configuration: { processStartsPerPhase: starts, timeoutMs, expectedBibleCodes: expectedCodes, serviceItemCount: 13, freshTemporaryProfile: true, seededDatabase: args.has('--seed-db'), additionalCandidateFreshProfile: args.has('--fresh-profiles'), candidateForceOperatorFocus: args.has('--focus-candidate'), candidateBackgroundThrottlingDisabled: args.has('--no-background-throttling'), noDebugger: true, noCloudActions: true, externalRendererHttpBlocked: true },
  methodology: {
    clock: 'Electron Browser process creationTime to Chromium performance.timeOrigin + performance.now. Launcher wall time is retained separately; no debugger or CDP attachment.',
    uiReady: 'At dom-ready, the wrapper installs a MutationObserver. Readiness requires active Bible version, enabled search input, current service header, and rendered service rows/count matching the real IPC document. Then fonts.ready and two requestAnimationFrame callbacks. The document IPC check is one extra read per launch, identical in both phases.',
    validation: 'After UI-ready timestamp, each bundled Bible must answer Jean/John 3:16 via real preload IPC, and the service document must remain available. These checks are excluded from the UI-ready latency. Builds that import bundled Bibles in a background worker open the console first: the probe then polls bible.importStatus until done and records biblesReadyMs separately, before the corpus check.',
    startupKinds: 'First launch on an empty profile includes schema and all bundled Bible imports and is reported separately. With --seed-db, only a previously generated synthetic fixture is copied into a new private profile; its first launch is explicitly marked seeded and is not a fresh import. Repeated process starts reuse this profile and OS caches; they are not cold OS/disk-cache measurements.',
    fixture: 'After the first launch timing/checks, the wrapper writes 13 synthetic announcement items only to its private profile. Every measured repeated launch requires those 13 rows to render.',
    comparison: 'If --baseline-bundle-dir is supplied, baseline and candidate use exactly the same profile, corpus, fixtures, Electron executable and wrapper. Each pair alternates AB then BA to reduce ordering/cache bias. No concurrent launches. --fresh-profiles additionally measures first import on a separate empty candidate profile. It is not randomized or an installed-package benchmark.',
    mainTiming: 'The wrapper records app-ready, window creation, DOM-ready and duration of actual registered IPC handlers, without recording parameters or results. Synchronous filesystem logging adds small common overhead. app-ready to first window creation includes database initialization and IPC registration.',
    previousRuns: 'Earlier exploratory reports created before the native-window visibility check used windowsHide:true; this hid the first operator window on Windows. Those absolute startup values are not a baseline for a normal visible launch and must not be compared directly with this corrected harness.',
    paint: 'Two animation frames indicate a rendering opportunity, not physical pixels or projector latency. Electron GUI child is launched without windowsHide: Windows otherwise hides its first BrowserWindow and contaminates paint timing. Background/occlusion launch switches are consistent; no GPU-disable switches are used. Actual native window visibility is recorded.',
    statistics: 'Nearest-rank p50/p95 with all raw observations retained, no outlier trimming. Fewer than 20 starts is a local diagnostic, not a cross-machine performance guarantee.',
    safety: 'The harness only opens its newly created temporary profile, empties cloud credentials and disables local TTS. The wrapper blocks external HTTP(S) renderer requests. No AI operation, installer, user profile or user service is touched.'
  },
  firstLaunch: null, phases: [], diagnostics: []
}
const stats = values => {
  const sorted = [...values].sort((a, b) => a - b)
  return { count: sorted.length, min: sorted[0], p50: sorted[Math.ceil(sorted.length * .5) - 1], p95: sorted[Math.ceil(sorted.length * .95) - 1], max: sorted.at(-1) }
}
function save() {
  writeFileSync(join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  const rows = report.phases.filter(phase => phase.summary).map(phase => `| ${phase.name} | ${phase.summary.count} | ${phase.summary.p50.toFixed(1)} | ${phase.summary.p95.toFixed(1)} | ${phase.summary.p95 < 5000 ? 'PASS_LOCAL' : 'FAIL_LOCAL'} |`).join('\n')
  const candidateInitial = report.candidateFirstLaunch ? `\nPremier lancement candidat, profil neuf distinct : ${report.candidateFirstLaunch.uiReadyMs.toFixed(1)} ms${report.candidateFirstLaunch.biblesReadyMs != null ? ` (Bibles prêtes à ${report.candidateFirstLaunch.biblesReadyMs.toFixed(1)} ms)` : ''}.\n` : ''
  writeFileSync(join(output, 'report.md'), `# Démarrage Electron sans débogueur\n\n${report.startedAt} · ${report.status}\n\n| Version | n | p50 ms | p95 ms | Cible p95 < 5000 ms |\n|---|---:|---:|---:|---|\n${rows}\n\nPremier lancement ${args.has('--seed-db') ? 'avec copie de la base synthétique (sans import initial)' : 'avec import complet'} : ${report.firstLaunch ? `${report.firstLaunch.uiReadyMs.toFixed(1)} ms${report.firstLaunch.biblesReadyMs != null ? ` (Bibles prêtes à ${report.firstLaunch.biblesReadyMs.toFixed(1)} ms)` : ''}` : 'en attente'}.\n${candidateInitial}\n${Object.entries(report.methodology).map(([key, value]) => `- **${key}** : ${value}`).join('\n')}\n\nDétails, étapes, empreintes des bundles et échantillons : report.json.\n`)
}
function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [join(directory, entry.name)])
}
function fingerprint(directory) {
  for (const required of ['main/index.js', 'preload/index.js', 'renderer/index.html']) {
    if (!existsSync(join(directory, required))) throw new Error(`Missing built file ${join(directory, required)}; build before benchmarking`)
  }
  return filesUnder(directory).sort().map(path => ({ path: relative(directory, path).replaceAll('\\', '/'), size: readFileSync(path).byteLength, sha256: sha256(readFileSync(path)) }))
}

async function preserveFixture(activeProfile, fileName) {
  if (!resolve(activeProfile).startsWith(resolve(temporary) + sep)) throw new Error('Only the private benchmark profile may be backed up')
  const source = new DatabaseSync(join(activeProfile, 'impactparolelive.db'), { readOnly: true })
  try {
    const destination = join(output, fileName)
    await backup(source, destination)
    const metadata = { synthetic: true, createdAt: new Date().toISOString(), serviceItemCount: 13, bibleCodes: expectedCodes, sha256: sha256(readFileSync(destination)) }
    writeFileSync(destination.replace(/\.db$/, '.json'), `${JSON.stringify(metadata, null, 2)}\n`)
    return { path: relative(root, destination), ...metadata }
  } finally { source.close() }
}

// This function is stringified into executeJavaScript; it has no dependencies on
// the harness scope. It observes actual rendered application state.
async function rendererProbe(expected, populateFixture) {
  const now = () => performance.timeOrigin + performance.now()
  const observerAt = now()
  const readyStateAtInstall = document.readyState
  const domAlreadyReadyAtInstall = !!(document.querySelector('.bible-head .cp.on') && document.querySelector('.bible-search-field input') && document.querySelector('.day')?.textContent !== '—')
  if (!window.api?.bible || !window.api?.deroule) throw new Error('Real preload API unavailable')
  const documentData = await window.api.deroule.document()
  const matchUi = () => {
    const input = document.querySelector('.bible-search-field input')
    const active = document.querySelector('.bible-head .cp.on')
    const count = document.querySelector('.bible-deroule-card .deroule-count')
    const rows = document.querySelectorAll('.bible-deroule-row')
    const service = document.querySelector('.day')
    return active && input && !input.disabled && count && Number(count.textContent) === documentData.items.length && rows.length === documentData.items.length && service?.textContent?.includes(documentData.title)
  }
  await new Promise((resolveReady, reject) => {
    let timeout
    const observer = new MutationObserver(check)
    function check() {
      if (!matchUi()) return
      observer.disconnect(); clearTimeout(timeout); resolveReady()
    }
    timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Bible or service DOM did not become ready')) }, 120_000)
    observer.observe(document, { childList: true, subtree: true, attributes: true, characterData: true })
    check()
  })
  const domAt = now()
  await document.fonts.ready
  const fontsAt = now()
  await new Promise(resolveReady => requestAnimationFrame(() => requestAnimationFrame(resolveReady)))
  const uiReadyAt = now()
  // Builds with a background Bible import open the console first: wait for the import
  // (outside UI-ready latency) before checking the corpus. Older builds have no such API.
  let bibleImport = null
  if (typeof window.api.bible.importStatus === 'function') {
    const initial = await window.api.bible.importStatus()
    let status = initial
    while (status.state === 'running') {
      await new Promise(resolveWait => setTimeout(resolveWait, 100))
      status = await window.api.bible.importStatus()
    }
    if (status.state !== 'done') throw new Error(`Bundled Bible import ended in state ${status.state}`)
    bibleImport = { initial, final: status, doneAt: now() }
  }
  const versions = await window.api.bible.versions()
  const bibleChecks = []
  for (const code of expected) {
    const version = versions.find(item => item.code === code)
    const reference = version?.language === 'en' ? 'John 3:16' : 'Jean 3:16'
    const results = version ? await window.api.bible.searchReference(reference, version.id) : []
    if (!results.length || !results[0].text) throw new Error(`Bundled Bible unavailable: ${code}`)
    bibleChecks.push({ code, count: results.length })
  }
  const validatedAt = now()
  if (populateFixture) {
    const fixture = Array.from({ length: 13 }, (_, index) => ({ id: index + 1, order: index + 1, type: 'announcement', label: `Démarrage — élément ${index + 1}`, payload: { kind: 'text', text: `Élément de mesure ${index + 1}` } }))
    await window.api.deroule.save(fixture, documentData.id)
  } else if (documentData.items.length !== 13) throw new Error(`Expected 13 synthetic service items, got ${documentData.items.length}`)
  return {
    observerAt, readyStateAtInstall, domAlreadyReadyAtInstall, domAt, fontsAt, uiReadyAt, validatedAt,
    visibility: document.visibilityState, hasFocus: document.hasFocus(),
    navigationTiming: performance.getEntriesByType('navigation').map(entry => entry.toJSON()),
    paintTiming: performance.getEntriesByType('paint').map(entry => entry.toJSON()),
    resourceTiming: performance.getEntriesByType('resource').map(entry => entry.toJSON()),
    bibleChecks, bibleImport, serviceId: documentData.id, serviceItemCount: documentData.items.length
  }
}

async function outputProbe() {
  const now = () => performance.timeOrigin + performance.now()
  const observerAt = now()
  await new Promise((resolveReady, reject) => {
    const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Output screen not ready')) }, 120_000)
    const observer = new MutationObserver(check)
    function check() {
      if (!document.querySelector('.pscreen, .rscreen')) return
      observer.disconnect(); clearTimeout(timeout); resolveReady()
    }
    observer.observe(document, { childList: true, subtree: true })
    check()
  })
  const domAt = now()
  await document.fonts.ready
  await new Promise(resolveReady => requestAnimationFrame(() => requestAnimationFrame(resolveReady)))
  return { observerAt, domAt, readyAt: now(), visibility: document.visibilityState, hasFocus: document.hasFocus(), navigationTiming: performance.getEntriesByType('navigation').map(entry => entry.toJSON()) }
}

function wrapperSource(configuration) {
  return `const { app, session, ipcMain, BrowserWindow } = require('electron');
const { appendFileSync } = require('node:fs');
const { resolve } = require('node:path');
const cfg = ${JSON.stringify(configuration)};
const mark = (name, details = {}) => appendFileSync(cfg.events, JSON.stringify({ name, at: Date.now(), ...details }) + '\\n');
const windows = () => BrowserWindow.getAllWindows().map(win => ({ id: win.id, url: win.webContents.getURL(), rendererPid: win.webContents.getOSProcessId(), visible: win.isVisible(), minimized: win.isMinimized(), focused: win.isFocused(), backgroundThrottling: win.webContents.getBackgroundThrottling() }));
const fail = error => { mark('failure', { error: String(error?.stack || error) }); app.exit(1); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
const originalHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, handler) => originalHandle(channel, function (...args) {
  const startedAt = performance.now();
  const done = () => mark('ipc', { channel, ms: performance.now() - startedAt });
  try { const result = handler(...args); if (result && typeof result.then === 'function') return result.finally(done); done(); return result; }
  catch (error) { done(); throw error; }
});
app.setAppPath(cfg.root);
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
mark('bootstrap-entry', { pid: process.pid });
app.whenReady().then(() => {
  mark('app-ready', { creationTime: app.getAppMetrics().find(item => item.type === 'Browser')?.creationTime, versions: process.versions, userData: app.getPath('userData') });
  if (resolve(app.getPath('userData')) !== resolve(cfg.profile)) throw new Error('Profile isolation assertion failed');
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    mark('http-blocked', { origin: new URL(details.url).origin }); callback({ cancel: true });
  });
}).catch(fail);
let checking = false;
const outputs = [];
app.on('browser-window-created', (_event, win) => {
  mark('window-created', { windowId: win.id });
  if (cfg.noBackgroundThrottling) win.webContents.setBackgroundThrottling(false);
  if (cfg.focusOperator) setImmediate(() => {
    const operator = BrowserWindow.getAllWindows().find(candidate => candidate.getTitle() === 'ImpactParoleLive — Opérateur');
    if (operator) { operator.focus(); mark('operator-focused', { windows: windows() }); }
  });
  win.once('ready-to-show', () => mark('ready-to-show', { windowId: win.id, windows: windows() }));
  win.webContents.once('did-finish-load', () => mark('did-finish-load', { windowId: win.id, windows: windows() }));
  let resolveOutput, rejectOutput;
  const output = new Promise((resolve, reject) => { resolveOutput = resolve; rejectOutput = reject; });
  outputs.push(output); output.catch(fail);
  win.webContents.once('dom-ready', () => {
    mark('dom-ready', { windowId: win.id, url: win.webContents.getURL(), windows: windows() });
    const pathname = new URL(win.webContents.getURL()).pathname;
    if (pathname.endsWith('/projection.html') || pathname.endsWith('/return.html')) {
      win.webContents.executeJavaScript('(' + ${JSON.stringify(outputProbe.toString())} + ')()').then(result => resolveOutput({ windowId: win.id, pathname, ...result })).catch(rejectOutput); return;
    }
    resolveOutput(null);
    if (checking || !pathname.endsWith('/index.html')) return;
    checking = true;
    const source = '(' + ${JSON.stringify(rendererProbe.toString())} + ')(' + JSON.stringify(cfg.expectedCodes) + ',' + JSON.stringify(cfg.populateFixture) + ')';
    win.webContents.executeJavaScript(source).then(async result => { result.outputs = (await Promise.all(outputs)).filter(Boolean); mark('verified', { result, windows: windows() }); app.quit(); }).catch(fail);
  });
  win.webContents.on('did-fail-load', (_event, code, description, url) => fail(new Error('Load failed ' + code + ' ' + description + ' ' + url)));
});
app.on('will-quit', () => mark('will-quit'));
require(cfg.entry);
mark('main-module-required');
`
}

async function launch(phase, number, populateFixture = false, activeProfile = profile) {
  const prefix = `${phase.name.replace(/[^a-z0-9_-]/gi, '_')}-${String(number).padStart(2, '0')}`
  const events = join(output, `${prefix}.jsonl`)
  const bootstrap = join(temporary, 'bootstrap.cjs')
  const log = join(output, `${prefix}.log`)
  const isCandidate = phase === phases.at(-1)
  writeFileSync(bootstrap, wrapperSource({ root, profile: activeProfile, events, entry: join(phase.directory, 'main/index.js'), expectedCodes, populateFixture, focusOperator: isCandidate && args.has('--focus-candidate'), noBackgroundThrottling: isCandidate && args.has('--no-background-throttling') }))
  const env = {
    ...process.env, APPDATA: activeProfile, LOCALAPPDATA: join(temporary, 'localappdata'),
    IMPACTPAROLELIVE_USER_DATA_DIR: activeProfile, IMPACTPAROLELIVE_BUNDLED_BIBLES: '',
    ELECTRON_RENDERER_URL: '', OPENAI_API_KEY: '', ELEVENLABS_API_KEY: '',
    OPENAI_BASE_URL: 'http://127.0.0.1:1', ELEVENLABS_BASE_URL: 'http://127.0.0.1:1',
    IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', NODE_ENV: 'test'
  }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.NODE_OPTIONS
  const spawnedAt = Date.now()
  // windowsHide is intended for console helpers. On Windows it also hides the
  // first Electron GUI window through STARTUPINFO, making paint timing invalid.
  const child = spawn(require('electron'), [bootstrap], { cwd: root, env, windowsHide: false, stdio: ['ignore', 'pipe', 'pipe'] })
  let captured = ''
  const capture = chunk => { captured += chunk.toString(); if (captured.length > 1_000_000) captured = captured.slice(-1_000_000) }
  child.stdout.on('data', capture)
  child.stderr.on('data', capture)
  let timer
  let timedOut = false
  const exit = await new Promise((resolveExit, reject) => {
    timer = setTimeout(() => { timedOut = true; child.kill() }, timeoutMs)
    child.once('error', reject)
    child.once('close', (code, signal) => resolveExit({ code, signal }))
  }).finally(() => clearTimeout(timer))
  writeFileSync(log, captured)
  const markers = existsSync(events) ? readFileSync(events, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)) : []
  if (timedOut) throw new Error(`${prefix} timed out after ${timeoutMs} ms; ${log}`)
  const failure = markers.find(marker => marker.name === 'failure')
  if (exit.code !== 0 || failure) throw new Error(`${prefix}: ${failure?.error || `Electron exited ${exit.code}/${exit.signal}`}; ${log}`)
  const identity = markers.find(marker => marker.name === 'app-ready')
  const completed = markers.find(marker => marker.name === 'verified')
  if (!identity?.creationTime || !completed?.result) throw new Error(`${prefix}: required startup markers missing; ${log}`)
  if (resolve(identity.userData) !== resolve(activeProfile)) throw new Error('Profile isolation assertion failed')
  const data = completed.result
  const missing = expectedCodes.filter(code => !data.bibleChecks.some(item => item.code === code && item.count > 0))
  if (missing.length) throw new Error(`Missing bundled Bible checks: ${missing.join(', ')}`)
  const result = {
    index: number, uiReadyMs: data.uiReadyAt - identity.creationTime,
    domMs: data.domAt - identity.creationTime, fontsMs: data.fontsAt - identity.creationTime,
    observerInstalledMs: data.observerAt - identity.creationTime,
    appReadyMs: identity.at - identity.creationTime,
    windowStates: markers.filter(marker => Array.isArray(marker.windows)).map(({ name, at, windowId, windows }) => ({ name, at, windowId, windows })),
    firstWindowMs: markers.find(marker => marker.name === 'window-created')?.at - identity.creationTime,
    ipcTimings: markers.filter(marker => marker.name === 'ipc').map(({ channel, ms, at }) => ({ channel, ms, sinceCreationMs: at - identity.creationTime })),
    outputReadyMs: data.outputs.map(item => ({ ...item, readyMs: item.readyAt - identity.creationTime })),
    verifiedMs: data.validatedAt - identity.creationTime,
    biblesReadyMs: data.bibleImport ? data.bibleImport.doneAt - identity.creationTime : null,
    launcherToReadyMs: data.uiReadyAt - spawnedAt, launcherThroughExitMs: Date.now() - spawnedAt,
    creationTime: identity.creationTime, ...data, markers: relative(output, events), log: relative(output, log)
  }
  if (!(result.uiReadyMs > 0)) throw new Error('Invalid process/renderer clock alignment')
  report.environment.electron = identity.versions.electron
  report.environment.chromium = identity.versions.chrome
  return result
}

try {
  try { report.commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() } catch { report.commit = null }
  console.log(`Startup benchmark, no debugger: ${output}`)
  save()
  if (args.has('--seed-db')) {
    const seed = resolve(root, String(args.get('--seed-db')))
    const allowed = resolve(root, 'artifacts', 'startup') + sep
    if (!seed.startsWith(allowed)) throw new Error('--seed-db accepts only a benchmark fixture under artifacts/startup')
    if (!seed.endsWith('.db')) throw new Error('--seed-db requires a .db benchmark fixture')
    const metadata = JSON.parse(readFileSync(seed.replace(/\.db$/, '.json'), 'utf8'))
    const bytes = readFileSync(seed)
    if (metadata.synthetic !== true || metadata.sha256 !== sha256(bytes) || metadata.serviceItemCount !== 13) throw new Error('Invalid synthetic fixture metadata or SHA256')
    copyFileSync(seed, join(profile, 'impactparolelive.db'))
    report.configuration.seedSource = relative(root, seed)
    report.configuration.seedSha256 = metadata.sha256
  }
  const firstPhase = phases[0]
  fingerprint(firstPhase.directory)
  console.log(args.has('--seed-db') ? 'First launch: synthetic database copied into new private profile…' : 'First launch: empty temporary profile, importing all bundled Bibles…')
  const firstProfileState = { entryCount: readdirSync(profile).length, databaseExisted: existsSync(join(profile, 'impactparolelive.db')) }
  if (!args.has('--seed-db') && (firstProfileState.entryCount || firstProfileState.databaseExisted)) throw new Error('Initial profile must be empty before the fresh import measurement')
  report.firstLaunch = await launch(firstPhase, 0, true)
  report.firstLaunch.kind = args.has('--seed-db') ? 'seeded-profile-first-launch' : 'fresh-profile-full-import'
  report.firstLaunch.bundleDirectory = relative(root, firstPhase.directory)
  report.firstLaunch.profileBeforeLaunch = firstProfileState
  console.log(`First launch UI ready ${report.firstLaunch.uiReadyMs.toFixed(1)} ms${report.firstLaunch.biblesReadyMs != null ? `, Bibles ready ${report.firstLaunch.biblesReadyMs.toFixed(1)} ms` : ''}; corpus checked and private 13-item fixture saved`)
  save()
  if (args.has('--fresh-profiles') && phases.length > 1) {
    const candidateProfile = join(temporary, 'candidate-fresh-profile')
    mkdirSync(candidateProfile)
    const candidateState = { entryCount: readdirSync(candidateProfile).length, databaseExisted: existsSync(join(candidateProfile, 'impactparolelive.db')) }
    if (candidateState.entryCount || candidateState.databaseExisted) throw new Error('Candidate profile must be empty before the fresh import measurement')
    report.candidateFirstLaunch = await launch(phases[1], 0, true, candidateProfile)
    report.candidateFirstLaunch.kind = 'fresh-profile-full-import'
    report.candidateFirstLaunch.bundleDirectory = relative(root, phases[1].directory)
    report.candidateFirstLaunch.profileBeforeLaunch = candidateState
    console.log(`Candidate first launch UI ready ${report.candidateFirstLaunch.uiReadyMs.toFixed(1)} ms${report.candidateFirstLaunch.biblesReadyMs != null ? `, Bibles ready ${report.candidateFirstLaunch.biblesReadyMs.toFixed(1)} ms` : ''}; separate empty profile`)
    save()
  }
  for (const phase of phases) report.phases.push({ name: phase.name, bundleDirectory: relative(root, phase.directory), bundleFiles: fingerprint(phase.directory), samples: [] })
  for (let index = 1; index <= starts; index++) {
    const ordered = index % 2 ? phases : [...phases].reverse()
    for (const phase of ordered) {
      const result = report.phases.find(item => item.name === phase.name)
      const currentFiles = fingerprint(phase.directory)
      if (JSON.stringify(currentFiles) !== JSON.stringify(result.bundleFiles)) throw new Error(`Bundle changed during ${phase.name}; do not build concurrently into that directory`)
      const sample = await launch(phase, index)
      result.samples.push(sample)
      result.summary = stats(result.samples.map(item => item.uiReadyMs))
      console.log(`${phase.name} ${index}/${starts}: UI ${sample.uiReadyMs.toFixed(1)} ms; DOM ${sample.domMs.toFixed(1)}; fonts ${sample.fontsMs.toFixed(1)}; checked ${sample.bibleChecks.length} Bibles / ${sample.serviceItemCount} items`)
      save()
    }
  }
  if (report.phases.length === 2) {
    const [before, after] = report.phases
    report.comparison = { p50SavedMs: before.summary.p50 - after.summary.p50, p95SavedMs: before.summary.p95 - after.summary.p95, p95ReductionPercent: (1 - after.summary.p95 / before.summary.p95) * 100 }
  }
  // Child processes have all exited. SQLite backup includes any remaining WAL
  // pages and does not modify the source; only this harness's private data exists.
  report.fixture = await preserveFixture(profile, 'fixture.db')
  // Keep the separately imported candidate database as well: validating its FTS
  // index later must inspect the new import path, not the baseline's shared seed.
  if (report.candidateFirstLaunch) report.candidateFreshFixture = await preserveFixture(join(temporary, 'candidate-fresh-profile'), 'candidate-fresh-fixture.db')
  report.status = report.phases.at(-1).summary.p95 < 5000 ? 'completed_target_met' : 'completed_target_missed'
} catch (error) {
  report.status = 'failed'; report.error = String(error.stack || error); process.exitCode = 1
  console.error(report.error)
} finally {
  report.finishedAt = new Date().toISOString()
  save()
  // Delete only this process's mkdtemp result under the actual OS temporary root.
  const expectedParent = resolve(tmpdir()) + sep
  if (resolve(temporary).startsWith(expectedParent) && relative(tmpdir(), temporary).startsWith('impactparolelive-startup-')) rmSync(temporary, { recursive: true, force: true })
  console.log(`Report: ${join(output, 'report.json')}`)
}
