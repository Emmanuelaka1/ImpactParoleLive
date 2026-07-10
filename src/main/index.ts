import { app, BrowserWindow, screen, ipcMain, dialog, protocol } from 'electron'
import { basename, join, resolve } from 'path'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { serveFile } from './media'
import { parseOpenLyrics, toOpenLyrics } from './openlyrics'
import { generateOpenAIImage, getOpenAIStatus, transcribeOpenAIAudio } from './openai'
import {
  initDb,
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
  updateMedia,
  removeMedia,
  getCurrentService,
  importBible,
  checkpoint,
  getDbPath,
  type ImportVerse
} from './db'
import type {
  DisplayInfo,
  ProjectionBackground,
  ProjectionPayload,
  ReturnTimer,
  SongDetail,
  DerouleItem,
  AppSettingsView,
  ActionResult,
  AiImageRequest,
  AiImageResult,
  AiTranscriptionRequest,
  AiTranscriptionResult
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
// Contenu poussé spécifiquement sur l'écran pasteur (prioritaire sur le miroir jusqu'à la prochaine projection).
let lastReturnContent: ProjectionPayload | null = null
let lastReturnBackground: ProjectionBackground | null = null

const preload = join(__dirname, '../preload/index.js')
const rendererUrl = process.env['ELECTRON_RENDERER_URL']

function loadPage(win: BrowserWindow, page: 'index' | 'projection' | 'return'): void {
  if (rendererUrl) win.loadURL(`${rendererUrl}/${page}.html`)
  else win.loadFile(join(__dirname, `../renderer/${page}.html`))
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
    webPreferences: { preload, sandbox: false, autoplayPolicy: 'no-user-gesture-required' }
  })
  loadPage(win, 'projection')
  win.webContents.once('did-finish-load', () => {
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
    webPreferences: { preload, sandbox: false, autoplayPolicy: 'no-user-gesture-required' }
  })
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
    webPreferences: { preload, sandbox: false }
  })
  returnWin = win
  returnDisplayId = display.id
  loadPage(win, 'return')
  win.on('closed', () => {
    if (returnWin !== win) return
    returnWin = null
    returnDisplayId = null
  })
  // Pousse le contenu + le décompteur courants dès que la page est prête (replay).
  returnWin.webContents.once('did-finish-load', () => {
    // Envoi pasteur dédié prioritaire ; sinon miroir de la dernière projection assemblée.
    if (lastReturnContent) returnWin?.webContents.send('return:content', lastReturnContent)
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

  if (!projectionWin || projectionWin.isDestroyed()) {
    createProjectionWindow(savedProjectionId)
  } else if (savedProjection && projectionDisplayId !== savedProjection.id) {
    moveOutputWindow(projectionWin, savedProjection, savedProjection.id !== primaryId)
    projectionDisplayId = savedProjection.id
  }

  const savedReturnId = storedDisplayId(settings.returnScreen)
  const savedReturn = displays.find((display) => display.id === savedReturnId)
  if (!savedReturn) return
  if (!returnWin || returnWin.isDestroyed()) {
    createReturnWindow(savedReturn)
  } else if (returnDisplayId !== savedReturn.id) {
    moveOutputWindow(returnWin, savedReturn, true)
    returnDisplayId = savedReturn.id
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

function registerIpc(): void {
  ipcMain.handle('bible:versions', () => listVersions())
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
    return insertMedia(res.filePaths.map((p) => ({ path: p, title: basename(p) })))
  })
  ipcMain.handle('media:update', (_e, id: number, patch) => updateMedia(id, patch))
  ipcMain.handle('media:remove', (_e, id: number) => removeMedia(id))

  ipcMain.handle('ai:status', () => getOpenAIStatus())
  ipcMain.handle('ai:generateImage', async (_e, req: AiImageRequest): Promise<AiImageResult> => {
    const img = await generateOpenAIImage(req)
    const dir = join(app.getPath('userData'), 'generated-images')
    mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const file = join(dir, `${stamp}-${safeFilePart(req.prompt)}.${img.ext}`)
    writeFileSync(file, img.bytes)
    const [media] = insertMedia([{ path: file, title: req.prompt.trim() || 'Visuel IA' }])
    const enriched = media
      ? updateMedia(media.id, { category: 'IA générées', usageRights: `Généré par IA OpenAI (${img.model})`, tags: ['ia', 'openai', req.style.toLowerCase()] }) ?? media
      : null
    return {
      src: enriched?.src ?? `data:${img.mimeType};base64,${img.bytes.toString('base64')}`,
      prompt: img.prompt,
      style: img.style,
      ratio: img.ratio,
      model: img.model,
      mediaId: enriched?.id
    }
  })
  ipcMain.handle('ai:transcribeAudio', async (_e, req: AiTranscriptionRequest): Promise<AiTranscriptionResult> =>
    transcribeOpenAIAudio(req)
  )

  ipcMain.handle('deroule:current', () => currentDeroule())
  ipcMain.handle('deroule:save', (_e, items: DerouleItem[]) => saveDeroule(items))

  ipcMain.handle('settings:get', () => getSettingsView())
  ipcMain.handle('settings:save', (_e, patch: Partial<AppSettingsView>) => saveSettings(patch))
  ipcMain.handle('service:current', () => getCurrentService())

  ipcMain.handle('backup:create', async (): Promise<ActionResult> => {
    const res = await dialog.showSaveDialog({ title: 'Sauvegarder les données', defaultPath: 'impactparolelive-backup.db' })
    if (res.canceled || !res.filePath) return { ok: false, message: 'Sauvegarde annulée.' }
    checkpoint()
    copyFileSync(getDbPath(), res.filePath)
    return { ok: true, message: `Sauvegarde créée : ${res.filePath}` }
  })
  ipcMain.handle('backup:restore', async (): Promise<ActionResult> => {
    const res = await dialog.showOpenDialog({ title: 'Restaurer une sauvegarde', properties: ['openFile'], filters: [{ name: 'Base', extensions: ['db'] }] })
    if (res.canceled || !res.filePaths[0]) return { ok: false, message: 'Restauration annulée.' }
    copyFileSync(res.filePaths[0], getDbPath())
    return { ok: true, message: 'Sauvegarde restaurée. Redémarrez l\'application pour l\'appliquer.' }
  })

  ipcMain.handle('projection:show', (_e, payload: ProjectionPayload) => {
    lastProjectionPayload = payload
    lastReturnContent = null // une projection assemblée reprend la main sur l'écran pasteur (miroir)
    outputWindows().forEach((w) => w.webContents.send('projection:update', payload))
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
  ipcMain.handle('screens:list', () => listDisplays())
  ipcMain.handle('screens:setProjection', (_e, displayId: number) => {
    const d = screen.getAllDisplays().find((x) => x.id === displayId)
    if (!d) return
    if (!projectionWin || projectionWin.isDestroyed()) {
      const win = makeProjectionWindow(d, d.id !== screen.getPrimaryDisplay().id)
      projectionWin = win
      projectionDisplayId = d.id
      win.on('closed', () => {
        if (projectionWin !== win) return
        projectionWin = null
        projectionDisplayId = null
      })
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
      w.on('closed', () => mirrorWins.delete(id))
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

app.whenReady().then(() => {
  initDb()
  registerIpc()

  // media://m/<id> → fichier disque (streaming, supporte les requêtes Range vidéo).
  protocol.handle('media', (request) => {
    try {
      const id = Number(new URL(request.url).pathname.replace(/^\/+/, ''))
      const p = getMediaPath(id)
      if (!p || !existsSync(p)) return new Response('Not found', { status: 404 })
      return serveFile(p, request.headers.get('Range'))
    } catch {
      return new Response('Error', { status: 500 })
    }
  })
  createOperatorWindow()
  restoreConfiguredOutputWindows()

  screen.on('display-added', () => {
    restoreConfiguredOutputWindows()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createOperatorWindow()
      restoreConfiguredOutputWindows()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
