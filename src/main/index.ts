import { app, BrowserWindow, screen, ipcMain, dialog, protocol, desktopCapturer, nativeImage } from 'electron'
import { createImageStudio } from './imageStudio'
import { cropRectangle, visualDimensions } from '../shared/imageStudio'
import { basename, extname, join, resolve, sep } from 'path'
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { serveFile } from './media'
import { createVideoPosterService } from './mediaPosters'
import { captureVideoPoster } from './videoPosterCapture'
import { parseOpenLyrics, toOpenLyrics } from './openlyrics'
import {
  createRealtimeTranscriptionToken,
  enhanceTtsText,
  generateOpenAIImages,
  getOpenAIStatus,
  transcribeOpenAIAudio
} from './openai'
import { generateElevenLabsSpeech, getTtsStatus, listElevenLabsVoices } from './elevenlabs'
import { cancelLocalTts, generateLocalTtsSpeech, getLocalTtsStatus } from './localTts'
import { DEFAULT_LOCAL_TTS_MODEL, TTS_MODELS, ttsSampleName } from '../shared/tts'
import { answerBroadcastOffer, startBroadcastServer, stopBroadcastServer, takeBroadcastOffers } from './liveBroadcast'
import {
  adjustPollVote,
  closePollServerSession,
  deleteCurrentPollArchive,
  getPollServerState,
  pollExportContent,
  reopenPollServerSession,
  resetPollVotes,
  startPollServer,
  stopPollServer
} from './pollServer'
import { createBibleImportController, type BibleImportController } from './bibleImportService'
import { createBibleImportWorker } from './bibleImportWorkerFactory'
import {
  initDb,
  bundledBibleImportPlan,
  listVersions,
  searchReference,
  searchVerses,
  listBooks,
  listChapterVerses,
  compareVerses,
  listSongs,
  getSong,
  listMedia,
  currentDeroule,
  getDerouleDocument,
  getDerouleLibrary,
  selectDerouleService,
  duplicateDerouleService,
  saveDerouleTemplate,
  createDerouleFromTemplate,
  removeDerouleTemplate,
  getSettingsView,
  createSong,
  saveSong,
  removeSong,
  importSong,
  listCollections,
  createCollection,
  renameCollection,
  removeCollection,
  songsInCollection,
  getSongCollections,
  setSongCollections,
  addSongToCollection,
  reorderCollectionSongs,
  saveDeroule,
  saveSettings,
  insertMedia,
  getMediaPath,
  getMediaPosterStore,
  getMediaPosterPath,
  updateMedia,
  removeMedia,
  listAudioSuggestionHistory,
  recordAudioSuggestions,
  updateAudioSuggestionStatus,
  clearAudioSuggestionHistory,
  getTtsGenerationPath,
  getTtsVoiceSamplePath,
  listTtsGenerations,
  listTtsVoiceSamples,
  recordTtsGeneration,
  recordTtsVoiceSample,
  removeTtsGeneration,
  removeTtsVoiceSample,
  listCountdownPresets,
  createCountdownPreset,
  removeCountdownPreset,
  getCurrentService,
  importBible,
  createBackup,
  createSafetyBackup,
  stageBackup,
  discardStagedBackup,
  installStagedBackup,
  type ImportVerse
} from './db'
import type {
  DisplayInfo,
  ProjectionBackground,
  ProjectionPayload,
  ReturnTimer,
  CountdownPresetDraft,
  SongDetail,
  DerouleItem,
  AppSettingsView,
  ActionResult,
  AiImageRequest,
  AiImageResult,
  AiImageSaveRequest,
  AiRealtimeTranscriptionToken,
  AiRealtimeTranscriptionTokenRequest,
  AiTtsEnhanceRequest,
  AiTtsEnhanceResult,
  AiTranscriptionRequest,
  AiTranscriptionResult,
  AudioSuggestionDraft,
  AudioSuggestionStatus,
  PollServerStartRequest,
  TtsGenerateRequest,
  TtsGeneration,
  TtsStatus,
  TtsVoiceSample
} from '../shared/types'

let operatorWin: BrowserWindow | null = null
let projectionWin: BrowserWindow | null = null
let projectionDisplayId: number | null = null
let returnWin: BrowserWindow | null = null
let returnDisplayId: number | null = null
let mirrorWins = new Map<number, BrowserWindow>()
let lastProjectionPayload: ProjectionPayload | null = null
let lastProjectionBackground: ProjectionBackground | null = null
let lastReturnTimer: ReturnTimer | null = null
// undefined = miroir ; null = effacement explicite du contenu pasteur.
// Un envoi dédié reste prioritaire jusqu'à la prochaine projection assemblée.
let lastReturnContent: ProjectionPayload | null | undefined
let lastReturnBackground: ProjectionBackground | null = null

const preload = join(__dirname, '../preload/index.js')
const rendererUrl = process.env['ELECTRON_RENDERER_URL']

// Le preload compilé ne requiert que 'electron' (contextBridge + ipcRenderer) : le
// renderer peut rester isolé et sandboxé, sans aucun accès à Node.
const secureWebPreferences = { preload, sandbox: true, contextIsolation: true, nodeIntegration: false } as const

function loadPage(win: BrowserWindow, page: 'index' | 'projection' | 'return'): void {
  if (rendererUrl) win.loadURL(`${rendererUrl}/${page}.html`)
  else win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

/**
 * Une fenêtre applicative ne quitte jamais sa page : un fichier glissé depuis l'Explorateur
 * (navigation file://), un lien ou un window.open remplaceraient la console — minuteurs live
 * compris — par une page qui recevrait le preload. Le rechargement de la même page reste permis.
 */
function hardenWindow(win: BrowserWindow): void {
  win.webContents.on('will-navigate', (event) => {
    if (event.url !== win.webContents.getURL()) event.preventDefault()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())
}

const RECOVERY_WINDOW_MS = 60_000
const MAX_RECOVERIES = 3

/**
 * Recharge un renderer qui a planté (GPU, décodage vidéo, mémoire) : les sorties rejouent
 * l'état courant sur did-finish-load. Borné à 3 rechargements par minute pour ne pas boucler.
 */
function autoRecover(win: BrowserWindow, label: string): void {
  const recoveries: number[] = []
  win.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit' || win.isDestroyed()) return
    const now = Date.now()
    while (recoveries.length && now - recoveries[0] > RECOVERY_WINDOW_MS) recoveries.shift()
    if (recoveries.length >= MAX_RECOVERIES) {
      console.error(`[fenêtres] ${label} : renderer arrêté (${details.reason}), rechargement automatique abandonné.`)
      return
    }
    recoveries.push(now)
    console.warn(`[fenêtres] ${label} : renderer arrêté (${details.reason}), rechargement.`)
    win.webContents.reload()
  })
}

function makeProjectionWindow(display: Electron.Display, fullscreen: boolean): BrowserWindow {
  const win = new BrowserWindow({
    x: display.bounds.x + (fullscreen ? 0 : 40),
    y: display.bounds.y + (fullscreen ? 0 : 40),
    width: fullscreen ? display.bounds.width : 960,
    height: fullscreen ? display.bounds.height : 540,
    fullscreen,
    backgroundColor: '#06070e',
    autoHideMenuBar: true,
    webPreferences: { ...secureWebPreferences, autoplayPolicy: 'no-user-gesture-required' }
  })
  hardenWindow(win)
  autoRecover(win, 'projection')
  loadPage(win, 'projection')
  // The preload retains this state until React subscribes, including after reload.
  win.webContents.on('did-finish-load', () => {
    if (lastProjectionPayload) win.webContents.send('projection:update', lastProjectionPayload)
    if (lastProjectionBackground) win.webContents.send('projection:background', lastProjectionBackground)
  })
  return win
}

/** Déplace une sortie existante sans recréer son BrowserWindow ni recharger son renderer. */
function moveOutputWindow(win: BrowserWindow, display: Electron.Display, fullscreen: boolean): void {
  if (win.isDestroyed()) return
  if (win.isFullScreen()) win.setFullScreen(false)
  win.setBounds(fullscreen
    ? display.bounds
    : {
        x: display.bounds.x + 40,
        y: display.bounds.y + 40,
        width: Math.min(960, display.bounds.width),
        height: Math.min(540, display.bounds.height)
      })
  win.setFullScreen(fullscreen)
  // Une sortie masquée après le retrait de son écran réapparaît, sans voler le focus à l'opérateur.
  if (!win.isVisible()) win.showInactive()
}

function createOperatorWindow(): void {
  operatorWin = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'ImpactParoleLive — Opérateur',
    backgroundColor: '#0a0c11',
    autoHideMenuBar: true,
    icon: app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(__dirname, '../../build/icon.png'), // exe non retouché par dist:unsigned/portable
    // This renderer owns the live countdown sent to the pastor display. It
    // must keep ticking while the operator works in another app/minimizes it.
    webPreferences: { ...secureWebPreferences, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false }
  })
  hardenWindow(operatorWin)
  // Un rechargement perd l'état React non enregistré, mais vaut mieux qu'une console vide.
  autoRecover(operatorWin, 'console opérateur')
  loadPage(operatorWin, 'index')
  operatorWin.on('closed', () => {
    operatorWin = null
    projectionWin?.close()
    returnWin?.close()
    mirrorWins.forEach((w) => w.close())
  })
}

function createProjectionWindow(preferredDisplayId?: number | null): void {
  const displays = screen.getAllDisplays()
  const primaryId = screen.getPrimaryDisplay().id
  const target = displays.find((d) => d.id === preferredDisplayId)
    ?? displays.find((d) => d.id !== primaryId)
    ?? displays[0]
  const win = makeProjectionWindow(target, target.id !== primaryId)
  projectionWin = win
  projectionDisplayId = target.id
  win.on('closed', () => {
    if (projectionWin !== win) return
    projectionWin = null
    projectionDisplayId = null
  })
}

function projectionWindows(): BrowserWindow[] {
  return [projectionWin, ...mirrorWins.values()].filter((w): w is BrowserWindow => !!w && !w.isDestroyed())
}

/** Toutes les fenêtres de sortie (projection + miroirs + écran de retour) — destinataires du contenu/thème. */
function outputWindows(): BrowserWindow[] {
  return [...projectionWindows(), returnWin].filter((w): w is BrowserWindow => !!w && !w.isDestroyed())
}

/** Écran de retour pasteur (§4.3) : fenêtre plein écran sur le moniteur de retour, miroir du contenu. */
function createReturnWindow(display: Electron.Display): void {
  const win = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    fullscreen: true,
    backgroundColor: '#06070e',
    autoHideMenuBar: true,
    webPreferences: { ...secureWebPreferences, backgroundThrottling: false }
  })
  hardenWindow(win)
  autoRecover(win, 'écran de retour')
  returnWin = win
  returnDisplayId = display.id
  loadPage(win, 'return')
  win.on('closed', () => {
    if (returnWin !== win) return
    returnWin = null
    returnDisplayId = null
  })
  // Pousse le contenu + le décompteur courants dès que la page est prête (replay).
  returnWin.webContents.on('did-finish-load', () => {
    // Envoi pasteur dédié prioritaire ; sinon miroir de la dernière projection assemblée.
    if (lastReturnContent !== undefined) returnWin?.webContents.send('return:content', lastReturnContent)
    else if (lastProjectionPayload) returnWin?.webContents.send('projection:update', lastProjectionPayload)
    if (lastReturnTimer && lastReturnTimer.text) returnWin?.webContents.send('return:timer', lastReturnTimer)
    if (lastReturnBackground) returnWin?.webContents.send('return:background', lastReturnBackground)
  })
}

function listDisplays(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: `Moniteur ${i + 1}`,
    width: d.size.width,
    height: d.size.height,
    primary: d.id === primaryId
  }))
}

function storedDisplayId(value: string | null): number | null {
  if (!value) return null
  const id = Number(value)
  return Number.isFinite(id) ? id : null
}

/** Restaure les sorties persistées ; un identifiant de moniteur absent retombe sur le choix sûr par défaut. */
function restoreConfiguredOutputWindows(): void {
  const settings = getSettingsView()
  const displays = screen.getAllDisplays()
  const primaryId = screen.getPrimaryDisplay().id
  const savedProjectionId = storedDisplayId(settings.projectionScreen)
  const savedProjection = displays.find((display) => display.id === savedProjectionId)
  const savedReturnId = storedDisplayId(settings.returnScreen)

  if (!projectionWin || projectionWin.isDestroyed()) {
    createProjectionWindow(savedProjectionId)
  } else if (savedProjection && projectionDisplayId !== savedProjection.id) {
    moveOutputWindow(projectionWin, savedProjection, savedProjection.id !== primaryId)
    projectionDisplayId = savedProjection.id
  } else if (!savedProjection && projectionDisplayId === null) {
    // Projection masquée après le retrait de son écran, sans écran enregistré joignable :
    // premier écran secondaire, sauf celui du retour pasteur (sinon la projection le
    // recouvrirait et, faute d'écran enregistré, n'en repartirait plus).
    const fallback = displays.find((display) =>
      display.id !== primaryId && display.id !== savedReturnId && display.id !== returnDisplayId)
    if (fallback) {
      moveOutputWindow(projectionWin, fallback, true)
      projectionDisplayId = fallback.id
    }
  }

  const savedReturn = displays.find((display) => display.id === savedReturnId)
  if (!savedReturn) return
  if (!returnWin || returnWin.isDestroyed()) {
    createReturnWindow(savedReturn)
  } else if (returnDisplayId !== savedReturn.id) {
    moveOutputWindow(returnWin, savedReturn, true)
    returnDisplayId = savedReturn.id
  }
}

/**
 * Écran débranché (HDMI, veille du projecteur, sélecteur vidéo) : Windows replacerait la
 * sortie plein écran par-dessus la console. On la masque (son renderer continue de recevoir
 * le direct) et on oublie l'écran, pour que son retour la replace via display-added.
 */
function handleDisplayRemoved(display: Electron.Display): void {
  if (projectionDisplayId === display.id) {
    if (projectionWin && !projectionWin.isDestroyed()) projectionWin.hide()
    projectionDisplayId = null
  }
  if (returnDisplayId === display.id) {
    if (returnWin && !returnWin.isDestroyed()) returnWin.hide()
    returnDisplayId = null
  }
  const mirror = mirrorWins.get(display.id)
  if (mirror) {
    mirrorWins.delete(display.id)
    if (!mirror.isDestroyed()) mirror.close()
  }
}

function safeFilePart(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\d_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 54)
    .toLowerCase() || 'visuel'
}

function removeOwnedFile(filePath: string | null, ownedDir: string): boolean {
  if (!filePath) return false
  const file = resolve(filePath).toLowerCase()
  const root = `${resolve(ownedDir).toLowerCase()}${sep}`
  if (!file.startsWith(root)) return false
  // La ligne est déjà supprimée en base : un fichier verrouillé (EBUSY/EPERM sous Windows,
  // encore lu par un <audio>) ne doit pas faire échouer l'appel ni laisser l'élément affiché.
  try {
    if (existsSync(filePath)) unlinkSync(filePath)
  } catch (error) {
    console.warn('[tts] fichier non supprimé :', filePath, error)
  }
  return true
}

function registerIpc(database: ReturnType<typeof initDb>, bibles: BibleImportController): void {
  ipcMain.handle('bible:versions', () => listVersions())
  ipcMain.handle('bible:importStatus', () => bibles.status())
  ipcMain.handle('bible:searchReference', (_e, query: string, versionId?: number) => searchReference(query, versionId))
  ipcMain.handle('bible:search', (_e, query: string, versionId?: number) => searchVerses(query, versionId))
  ipcMain.handle('bible:books', (_e, versionId?: number) => listBooks(versionId))
  ipcMain.handle('bible:chapterVerses', (_e, versionId: number, bookId: number, chapter: number) =>
    listChapterVerses(versionId, bookId, chapter)
  )
  ipcMain.handle('bible:compare', (_e, query: string) => compareVerses(query))
  ipcMain.handle('bible:import', async (): Promise<ActionResult> => {
    const res = await dialog.showOpenDialog({ title: 'Importer une Bible (JSON)', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] })
    if (res.canceled || !res.filePaths[0]) return { ok: false, message: 'Import annulé.' }
    try {
      const data = JSON.parse(readFileSync(res.filePaths[0], 'utf8')) as { code: string; verses: ImportVerse[] }
      const n = importBible(data.code, data.verses)
      return { ok: true, message: `${n} versets importés (${data.code}).` }
    } catch (e) {
      return { ok: false, message: `Échec de l'import : ${(e as Error).message}` }
    }
  })

  ipcMain.handle('songs:list', (_e, query?: string) => listSongs(query))
  ipcMain.handle('songs:get', (_e, id: number) => getSong(id))
  ipcMain.handle('songs:create', (_e, title: string) => createSong(title))
  ipcMain.handle('songs:save', (_e, song: SongDetail) => saveSong(song))
  ipcMain.handle('songs:remove', (_e, id: number) => removeSong(id))
  ipcMain.handle('songs:importFile', async (): Promise<SongDetail | null> => {
    const res = await dialog.showOpenDialog({ title: 'Importer un chant (OpenLyrics)', properties: ['openFile'], filters: [{ name: 'OpenLyrics', extensions: ['xml'] }] })
    if (res.canceled || !res.filePaths[0]) return null
    try {
      const parsed = parseOpenLyrics(readFileSync(res.filePaths[0], 'utf8'))
      return parsed ? importSong(parsed) : null
    } catch {
      return null
    }
  })
  ipcMain.handle('songs:exportFile', async (_e, id: number): Promise<ActionResult> => {
    const song = getSong(id)
    if (!song) return { ok: false, message: 'Chant introuvable.' }
    const safe = song.title.replace(/[^\p{L}\d ._-]/gu, '').trim() || 'chant'
    const res = await dialog.showSaveDialog({ title: 'Exporter le chant (OpenLyrics)', defaultPath: `${safe}.xml`, filters: [{ name: 'OpenLyrics', extensions: ['xml'] }] })
    if (res.canceled || !res.filePath) return { ok: false, message: 'Export annulé.' }
    writeFileSync(res.filePath, toOpenLyrics(song), 'utf8')
    return { ok: true, message: `Chant exporté : ${res.filePath}` }
  })
  ipcMain.handle('collections:list', () => listCollections())
  ipcMain.handle('collections:create', (_e, name: string) => createCollection(name))
  ipcMain.handle('collections:rename', (_e, id: number, name: string) => renameCollection(id, name))
  ipcMain.handle('collections:remove', (_e, id: number) => removeCollection(id))
  ipcMain.handle('collections:songs', (_e, id: number) => songsInCollection(id))
  ipcMain.handle('songs:collections', (_e, id: number) => getSongCollections(id))
  ipcMain.handle('songs:setCollections', (_e, id: number, ids: number[]) => setSongCollections(id, ids))
  ipcMain.handle('collections:add', (_e, collectionId: number, songId: number) => addSongToCollection(collectionId, songId))
  ipcMain.handle('collections:reorder', (_e, collectionId: number, songIds: number[]) => reorderCollectionSongs(collectionId, songIds))

  ipcMain.handle('media:list', (_e, category?: string) => listMedia(category))
  const videoPosters = createVideoPosterService({
    directory: join(app.getPath('userData'), 'video-posters'),
    store: getMediaPosterStore(),
    capture: captureVideoPoster
  })
  app.once('before-quit', () => videoPosters.stop())
  ipcMain.handle('media:generatePoster', async (_event, id: number, retry?: boolean) => {
    await videoPosters.generate(id, retry === true)
    return listMedia().find((media) => media.id === id) ?? null
  })
  ipcMain.handle('media:import', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Importer des médias (images / vidéos)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Médias', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov', 'm4v'] },
        { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] },
        { name: 'Vidéos', extensions: ['mp4', 'webm', 'mov', 'm4v', 'ogv'] }
      ]
    })
    if (res.canceled) return []
    const added = insertMedia(res.filePaths.map((p) => ({ path: p, title: basename(p) })))
    for (const media of added) {
      if (media.type === 'video') void videoPosters.generate(media.id).catch(() => undefined)
    }
    return added
  })
  ipcMain.handle('media:update', (_e, id: number, patch) => updateMedia(id, patch))
  ipcMain.handle('media:remove', (_e, id: number) => {
    const poster = getMediaPosterStore().get(id)?.posterPath ?? null
    const removed = removeMedia(id)
    if (removed) videoPosters.remove(poster)
    return removed
  })

  ipcMain.handle('ai:status', () => getOpenAIStatus())
  const decodeImage = (bytes: Buffer): Electron.NativeImage => {
    const source = nativeImage.createFromBuffer(bytes)
    const size = source.getSize()
    if (source.isEmpty() || size.width * size.height > 40_000_000) throw new Error('Image vide, illisible ou trop grande.')
    return source
  }
  const imageStudio = createImageStudio(database, {
    directory: join(app.getPath('userData'), 'generated-images'),
    listMedia, mediaPath: getMediaPath, insertMedia, removeMedia,
    labelMedia: (id, rights) => { updateMedia(id, { category: 'IA générées', usageRights: rights, tags: ['visuel'] }) },
    generate: generateOpenAIImages,
    // Simple décodage pour valider une référence : ni recadrage ni encodage PNG.
    validate: (bytes) => { decodeImage(bytes) },
    normalize: (bytes, ratio) => {
      const source = decodeImage(bytes)
      const size = source.getSize()
      const [width, height] = visualDimensions(ratio)
      const crop = cropRectangle(size.width, size.height, width, height)
      return source.crop({ x: Math.floor(crop.x), y: Math.floor(crop.y), width: Math.floor(crop.width), height: Math.floor(crop.height) }).resize({ width, height, quality: 'best' }).toPNG()
    }
  })
  ipcMain.handle('ai:generateImages', (_e, req: AiImageRequest) => imageStudio.generate(req))
  ipcMain.handle('ai:imageHistory', () => imageStudio.list())
  ipcMain.handle('ai:archiveImage', (_e, id: string) => imageStudio.archive(id))
  ipcMain.handle('ai:imageData', (_e, mediaId: number) => imageStudio.imageData(mediaId))
  ipcMain.handle('ai:saveImage', (_e, req: AiImageSaveRequest) => imageStudio.save(req))
  ipcMain.handle('ai:generateImage', async (_e, req: AiImageRequest): Promise<AiImageResult> => {
    return (await imageStudio.generate({ ...req, count: 1 }))[0]
  })
  ipcMain.handle('ai:transcribeAudio', async (_e, req: AiTranscriptionRequest): Promise<AiTranscriptionResult> =>
    transcribeOpenAIAudio(req)
  )
  ipcMain.handle('ai:enhanceTtsText', async (_e, req: AiTtsEnhanceRequest): Promise<AiTtsEnhanceResult> =>
    enhanceTtsText(req)
  )
  ipcMain.handle(
    'ai:createRealtimeTranscriptionToken',
    async (_e, req?: AiRealtimeTranscriptionTokenRequest): Promise<AiRealtimeTranscriptionToken> =>
      createRealtimeTranscriptionToken(req)
  )
  // Une génération locale encore en cours ne doit pas survivre à l'application (macOS, Linux).
  app.once('will-quit', () => { cancelLocalTts() })
  ipcMain.handle('tts:status', async (_e, force?: boolean): Promise<TtsStatus> => {
    const elevenLabs = getTtsStatus()
    // Statut local mis en cache par localTts ; `force` (actualisation explicite du moteur) relance le contrôle Python.
    const local = await getLocalTtsStatus(app.getPath('userData'), app.getAppPath(), force === true)
    return {
      configured: local.configured || elevenLabs.configured,
      elevenLabsConfigured: elevenLabs.configured,
      defaultProvider: 'local',
      defaultModel: DEFAULT_LOCAL_TTS_MODEL,
      outputFormat: local.configured ? 'wav_24000' : elevenLabs.outputFormat,
      models: TTS_MODELS,
      local
    }
  })
  ipcMain.handle('tts:voices', () => listElevenLabsVoices())
  ipcMain.handle('tts:history', (_e, limit?: number) => listTtsGenerations(limit))
  ipcMain.handle('tts:generate', async (_e, req: TtsGenerateRequest): Promise<TtsGeneration> => {
    const dir = join(app.getPath('userData'), 'generated-speech')
    mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const provider = req.provider === 'local' ? 'local' : 'elevenlabs'

    if (provider === 'local') {
      const sample = listTtsVoiceSamples().find((candidate) => candidate.id === req.sampleId)
      const referencePath = sample ? getTtsVoiceSamplePath(sample.id) : null
      if (!sample || !referencePath || !existsSync(referencePath)) {
        throw new Error('Le modèle vocal local sélectionné est introuvable.')
      }
      const local = await getLocalTtsStatus(app.getPath('userData'), app.getAppPath())
      if (!local.configured || !local.pythonPath) throw new Error(local.message)

      const file = join(dir, `${stamp}-${safeFilePart(sample.name || 'voix-locale')}.wav`)
      const requestPath = join(dir, `.${stamp}-local-tts-request.json`)
      const workerPath = app.isPackaged
        ? join(process.resourcesPath, 'local-tts-worker.py')
        : join(app.getAppPath(), 'scripts', 'local-tts-worker.py')
      const speech = await generateLocalTtsSpeech({
        request: req,
        referencePath,
        outputPath: file,
        requestPath,
        workerPath,
        pythonPath: local.pythonPath,
        cacheDir: join(app.getPath('userData'), 'local-tts-cache')
      })
      return recordTtsGeneration({
        provider,
        text: req.text,
        voiceId: `local:${sample.id}`,
        voiceName: sample.name,
        modelId: speech.modelId,
        settings: speech.settings,
        filePath: file
      })
    }

    const speech = await generateElevenLabsSpeech(req)
    const file = join(dir, `${stamp}-${safeFilePart(req.voiceName || 'voix')}.mp3`)
    writeFileSync(file, speech.bytes)
    return recordTtsGeneration({
      provider,
      text: req.text,
      voiceId: req.voiceId,
      voiceName: req.voiceName,
      modelId: speech.modelId,
      settings: speech.settings,
      filePath: file
    })
  })
  ipcMain.handle('tts:export', async (_e, id: number): Promise<ActionResult> => {
    const source = getTtsGenerationPath(id)
    if (!source || !existsSync(source)) return { ok: false, message: 'Audio TTS introuvable.' }
    const res = await dialog.showSaveDialog({
      title: 'Exporter le discours',
      defaultPath: basename(source),
      filters: [{ name: 'Audio', extensions: [extname(source).replace(/^\./, '') || 'wav'] }]
    })
    if (res.canceled || !res.filePath) return { ok: false, canceled: true, message: 'Export annulé.' }
    try {
      copyFileSync(source, res.filePath)
    } catch (error) {
      // Destination verrouillée ou en lecture seule : un résultat explicite plutôt qu'un rejet IPC.
      return { ok: false, message: `Export impossible : ${(error as Error).message}` }
    }
    return { ok: true, message: `Audio exporté : ${res.filePath}` }
  })
  ipcMain.handle('tts:remove', (_e, id: number): boolean => {
    const dir = join(app.getPath('userData'), 'generated-speech')
    return removeOwnedFile(removeTtsGeneration(id), dir)
  })
  ipcMain.handle('tts:samples', () => listTtsVoiceSamples())
  ipcMain.handle('tts:importSamples', async (): Promise<TtsVoiceSample[]> => {
    const res = await dialog.showOpenDialog({
      title: 'Importer des modèles vocaux de référence',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac'] }]
    })
    if (res.canceled) return []
    const dir = join(app.getPath('userData'), 'voice-samples')
    mkdirSync(dir, { recursive: true })
    return res.filePaths.map((source, index) => {
      const fileName = basename(source)
      const ext = extname(fileName).toLowerCase() || '.mp3'
      const name = ttsSampleName(fileName)
      const target = join(dir, `${Date.now()}-${index}-${safeFilePart(name)}${ext}`)
      copyFileSync(source, target)
      return recordTtsVoiceSample({ name, fileName, filePath: target })
    })
  })
  ipcMain.handle('tts:removeSample', (_e, id: number): boolean => {
    const dir = join(app.getPath('userData'), 'voice-samples')
    return removeOwnedFile(removeTtsVoiceSample(id), dir)
  })
  ipcMain.handle('audioHistory:list', (_e, limit?: number) => listAudioSuggestionHistory(limit))
  ipcMain.handle('audioHistory:record', (_e, items: AudioSuggestionDraft[]) => recordAudioSuggestions(items))
  ipcMain.handle('audioHistory:updateStatus', (_e, id: number, status: AudioSuggestionStatus) =>
    updateAudioSuggestionStatus(id, status)
  )
  ipcMain.handle('audioHistory:clear', () => clearAudioSuggestionHistory())
  ipcMain.handle('polls:start', (_e, request: PollServerStartRequest) =>
    startPollServer(request, join(app.getPath('userData'), 'poll-archives'))
  )
  ipcMain.handle('polls:status', () => getPollServerState())
  ipcMain.handle('polls:close', () => closePollServerSession())
  ipcMain.handle('polls:reopen', () => reopenPollServerSession())
  ipcMain.handle('polls:stop', async () => { await stopPollServer() })
  ipcMain.handle('polls:adjustVote', (_e, optionId: number, delta: number) => adjustPollVote(optionId, delta))
  ipcMain.handle('polls:reset', () => resetPollVotes())
  ipcMain.handle('polls:deleteArchive', () => deleteCurrentPollArchive())
  ipcMain.handle('polls:export', async (_e, format: 'json' | 'csv'): Promise<ActionResult> => {
    const exported = pollExportContent(format)
    const res = await dialog.showSaveDialog({
      title: 'Exporter les résultats du sondage',
      defaultPath: `sondage-${new Date().toISOString().slice(0, 10)}.${exported.extension}`,
      filters: [{
        name: exported.extension.toUpperCase(),
        extensions: [exported.extension]
      }]
    })
    if (res.canceled || !res.filePath) return { ok: false, message: 'Export annulé.' }
    writeFileSync(res.filePath, exported.content, 'utf8')
    return { ok: true, message: `Résultats exportés : ${res.filePath}` }
  })

  ipcMain.handle('deroule:current', () => currentDeroule())
  ipcMain.handle('deroule:document', () => getDerouleDocument())
  ipcMain.handle('deroule:save', (_e, items: DerouleItem[], serviceId?: number) => saveDeroule(items, serviceId))
  ipcMain.handle('deroule:library', () => getDerouleLibrary())
  ipcMain.handle('deroule:selectService', (_e, id: number) => selectDerouleService(id))
  ipcMain.handle('deroule:duplicateService', (_e, title: string) => duplicateDerouleService(title))
  ipcMain.handle('deroule:saveTemplate', (_e, name: string) => saveDerouleTemplate(name))
  ipcMain.handle('deroule:createFromTemplate', (_e, templateId: number, title: string) => createDerouleFromTemplate(templateId, title))
  ipcMain.handle('deroule:removeTemplate', (_e, id: number) => removeDerouleTemplate(id))
  ipcMain.handle('timers:list', () => listCountdownPresets())
  ipcMain.handle('timers:create', (_e, draft: CountdownPresetDraft) => createCountdownPreset(draft))
  ipcMain.handle('timers:remove', (_e, id: number) => removeCountdownPreset(id))

  ipcMain.handle('settings:get', () => getSettingsView())
  ipcMain.handle('settings:save', (_e, patch: Partial<AppSettingsView>) => saveSettings(patch))
  ipcMain.handle('service:current', () => getCurrentService())

  ipcMain.handle('backup:create', async (): Promise<ActionResult> => {
    const res = await dialog.showSaveDialog({ title: 'Sauvegarder les données', defaultPath: 'impactparolelive-backup.db', filters: [{ name: 'Base', extensions: ['db'] }] })
    if (res.canceled || !res.filePath) return { ok: false, message: 'Sauvegarde annulée.' }
    try {
      createBackup(res.filePath)
    } catch (e) {
      return { ok: false, message: `Échec de la sauvegarde : ${(e as Error).message}` }
    }
    return { ok: true, message: `Sauvegarde créée : ${res.filePath}` }
  })
  const restoreBackup = async (): Promise<ActionResult> => {
    const res = await dialog.showOpenDialog({ title: 'Restaurer une sauvegarde', properties: ['openFile'], filters: [{ name: 'Base', extensions: ['db'] }] })
    if (res.canceled || !res.filePaths[0]) return { ok: false, message: 'Restauration annulée.' }
    let staged: string
    try {
      staged = stageBackup(res.filePaths[0])
    } catch (e) {
      return { ok: false, message: `Restauration impossible : ${(e as Error).message}` }
    }
    const confirm = await dialog.showMessageBox({
      type: 'warning',
      title: 'Restaurer une sauvegarde',
      message: 'Remplacer toutes les données actuelles par cette sauvegarde ?',
      detail: 'Une copie de sécurité de la base actuelle sera conservée dans le dossier des données. L’application redémarrera ensuite.',
      buttons: ['Annuler', 'Remplacer et redémarrer'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    })
    if (confirm.response !== 1) {
      discardStagedBackup(staged)
      return { ok: false, message: 'Restauration annulée.' }
    }
    // Le worker d'import des Bibles écrit sur sa propre connexion : il termine la version en
    // cours puis ferme la base, qui peut alors être copiée et remplacée. La base restaurée
    // reprendra les versions manquantes au redémarrage.
    await bibles.stop()
    try {
      createSafetyBackup()
    } catch (e) {
      discardStagedBackup(staged)
      return { ok: false, message: `Copie de sécurité impossible, restauration annulée : ${(e as Error).message}` }
    }
    // Tout ce qui suit est synchrone : aucun autre handler IPC ne peut toucher la base fermée.
    // Les résultats du sondage en cours sont archivés comme à une fermeture normale.
    void stopPollServer()
    void stopBroadcastServer()
    try {
      installStagedBackup(staged)
    } catch (e) {
      dialog.showErrorBox('Restauration impossible', `${(e as Error).message}\nLa base précédente est conservée.`)
    }
    // En dev, le serveur Vite s'arrête avec Electron : une relance n'afficherait qu'une page vide.
    if (!rendererUrl) app.relaunch()
    app.exit(0)
    return { ok: true, message: 'Sauvegarde restaurée, redémarrage…' }
  }
  // Une seule restauration à la fois : les boîtes de dialogue ne sont pas modales, et deux
  // demandes (double clic) partageraient le même fichier préparé, au risque d'installer l'autre.
  let restoring = false
  ipcMain.handle('backup:restore', async (): Promise<ActionResult> => {
    if (restoring) return { ok: false, message: 'Une restauration est déjà en cours.' }
    restoring = true
    try {
      return await restoreBackup()
    } finally {
      restoring = false
    }
  })

  ipcMain.handle('projection:show', (_e, payload: ProjectionPayload, options?: { preserveReturn?: boolean }) => {
    lastProjectionPayload = payload
    // Un vote actualise l'assemblée sans effacer un message/noir dédié au pasteur.
    const preserveReturn = options?.preserveReturn === true && lastReturnContent !== undefined
    if (!options?.preserveReturn) lastReturnContent = undefined
    const targets = preserveReturn ? projectionWindows() : outputWindows()
    targets.forEach((w) => w.webContents.send('projection:update', payload))
    return true
  })
  // Relais opérateur → fenêtres de sortie : même mécanisme pour contrôle vidéo, fond, thème.
  const relayToProjection = (channel: string): void => {
    ipcMain.handle(channel, (_e, payload) => outputWindows().forEach((w) => w.webContents.send(channel, payload)))
  }
  relayToProjection('projection:control')
  relayToProjection('projection:theme')
  ipcMain.handle('projection:background', (_e, bg: ProjectionBackground) => {
    lastProjectionBackground = bg
    projectionWindows().forEach((w) => w.webContents.send('projection:background', bg))
  })
  // Décompteur de l'écran de retour pasteur (mémorisé pour replay à l'ouverture de la fenêtre).
  ipcMain.handle('return:timer', (_e, tm: ReturnTimer) => {
    lastReturnTimer = tm
    if (returnWin && !returnWin.isDestroyed()) returnWin.webContents.send('return:timer', tm)
  })
  // Contenu poussé spécifiquement sur l'écran pasteur (indépendant de la projection assemblée).
  ipcMain.handle('return:content', (_e, payload: ProjectionPayload | null) => {
    lastReturnContent = payload
    if (returnWin && !returnWin.isDestroyed()) returnWin.webContents.send('return:content', payload)
  })
  // Fond propre à l'écran de retour pasteur, indépendant du fond de projection assemblée.
  ipcMain.handle('return:background', (_e, bg: ProjectionBackground) => {
    lastReturnBackground = bg
    if (returnWin && !returnWin.isDestroyed()) returnWin.webContents.send('return:background', bg)
  })
  ipcMain.handle('capture:sources', async (_e, kind: 'screen' | 'window') => {
    const sources = await desktopCapturer.getSources({ types: [kind], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true })
    return sources
      .filter((source) => source.id !== operatorWin?.getMediaSourceId())
      .map((source) => ({ id: source.id, name: source.name, kind, thumbnail: source.thumbnail.toDataURL() }))
  })
  ipcMain.handle('broadcast:start', () => startBroadcastServer())
  ipcMain.handle('broadcast:stop', () => stopBroadcastServer())
  ipcMain.handle('broadcast:offers', () => takeBroadcastOffers())
  ipcMain.handle('broadcast:answer', (_e, id: string, answer: { sdp: string; type: 'answer' }) => answerBroadcastOffer(id, answer))
  ipcMain.handle('screens:list', () => listDisplays())
  ipcMain.handle('screens:setProjection', (_e, displayId: number) => {
    const d = screen.getAllDisplays().find((x) => x.id === displayId)
    if (!d) return
    if (!projectionWin || projectionWin.isDestroyed()) {
      createProjectionWindow(d.id)
      return
    }
    if (projectionDisplayId === d.id) return
    moveOutputWindow(projectionWin, d, d.id !== screen.getPrimaryDisplay().id)
    projectionDisplayId = d.id
  })
  ipcMain.handle('screens:setReturn', (_e, displayId: number | null) => {
    if (displayId == null) {
      if (returnWin && !returnWin.isDestroyed()) returnWin.close()
      returnWin = null
      returnDisplayId = null
      return
    }
    const d = screen.getAllDisplays().find((x) => x.id === displayId)
    if (!d) return
    if (!returnWin || returnWin.isDestroyed()) {
      createReturnWindow(d)
      return
    }
    if (returnDisplayId === d.id) return
    moveOutputWindow(returnWin, d, true)
    returnDisplayId = d.id
  })
  ipcMain.handle('screens:setMirror', (_e, displayIds: number[]) => {
    const wanted = new Set(displayIds)
    for (const [id, win] of mirrorWins) {
      if (!wanted.has(id)) { win.close(); mirrorWins.delete(id) }
    }
    const displays = screen.getAllDisplays()
    for (const id of displayIds) {
      if (mirrorWins.has(id)) continue
      const d = displays.find((x) => x.id === id)
      if (!d) continue
      const w = makeProjectionWindow(d, true)
      // close() est asynchrone : le « closed » d'un ancien miroir ne doit pas retirer son remplaçant.
      w.on('closed', () => { if (mirrorWins.get(id) === w) mirrorWins.delete(id) })
      mirrorWins.set(id, w)
    }
  })
}

// Schéma `media://` pour servir les fichiers (images/vidéos) au renderer — à déclarer avant « ready ».
protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

// Profil isolé pour les tests E2E. Sans cette variable, le chemin Electron
// standard reste strictement inchangé.
const userDataOverride = process.env['IMPACTPAROLELIVE_USER_DATA_DIR']
if (userDataOverride) app.setPath('userData', resolve(userDataOverride))

function startApp(): void {
  const database = initDb()
  // Bibles embarquées manquantes (premier lancement : toutes) importées dans un worker, sur sa
  // propre connexion : la console s'ouvre sans attendre et suit la progression par IPC.
  const bibles = createBibleImportController(bundledBibleImportPlan(), createBibleImportWorker)
  bibles.subscribe((status) => {
    if (operatorWin && !operatorWin.isDestroyed()) operatorWin.webContents.send('bible:importStatus', status)
  })
  app.once('will-quit', () => bibles.terminate())
  registerIpc(database, bibles)

  // media://m/<id> → fichier disque (streaming, supporte les requêtes Range vidéo).
  protocol.handle('media', (request) => {
    try {
      const url = new URL(request.url)
      const id = Number(url.pathname.replace(/^\/+/, ''))
      const p = url.host === 'tts'
        ? getTtsGenerationPath(id)
        : url.host === 'tts-sample'
          ? getTtsVoiceSamplePath(id)
          : url.host === 'poster'
            ? getMediaPosterPath(id)
            : url.host === 'm' ? getMediaPath(id) : null
      if (!p || !existsSync(p)) return new Response('Not found', { status: 404 })
      return serveFile(p, request.headers.get('Range'))
    } catch {
      return new Response('Error', { status: 500 })
    }
  })
  createOperatorWindow()
  restoreConfiguredOutputWindows()
  bibles.start()

  screen.on('display-added', () => {
    restoreConfiguredOutputWindows()
  })
  screen.on('display-removed', (_event, display) => {
    handleDisplayRemoved(display)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createOperatorWindow()
      restoreConfiguredOutputWindows()
    }
  })
}

// Une seule console par profil : un double lancement ouvrirait deux projections plein écran,
// une seconde connexion en écriture et un second import des Bibles. Le verrou suit userData :
// chaque profil E2E garde le sien.
if (!app.requestSingleInstanceLock()) {
  app.exit(0)
} else {
  app.on('second-instance', () => {
    if (!operatorWin || operatorWin.isDestroyed()) return
    if (operatorWin.isMinimized()) operatorWin.restore()
    operatorWin.focus()
  })
  // Sans ce catch, un échec d'initDb (base endommagée, schéma introuvable…) laisserait un
  // processus invisible : aucune fenêtre, donc jamais de window-all-closed.
  app.whenReady().then(startApp).catch((e: unknown) => {
    dialog.showErrorBox('ImpactParoleLive ne peut pas démarrer', e instanceof Error ? e.message : String(e))
    app.exit(1)
  })
}

app.on('window-all-closed', () => {
  void stopBroadcastServer()
  void stopPollServer()
  if (process.platform !== 'darwin') app.quit()
})
