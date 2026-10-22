import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettingsView } from '../src/shared/types'
import { DEFAULT_MONTH_THEME } from '../src/shared/churchBrand'

// Faux Electron minimal : assez pour exécuter src/main/index.ts (fenêtres, écrans, IPC,
// démarrage) sans lancer Electron. Chaque test réimporte le module pour repartir d'un état neuf.
type Listener = (...args: any[]) => void
interface FakeDisplay { id: number; bounds: { x: number; y: number; width: number; height: number }; size: { width: number; height: number } }

const fake = vi.hoisted(() => {
  class Emitter {
    private listeners = new Map<string, Listener[]>()
    on(event: string, listener: Listener): this {
      this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener])
      return this
    }
    once(event: string, listener: Listener): this {
      const wrapped: Listener = (...args) => {
        this.listeners.set(event, (this.listeners.get(event) ?? []).filter((entry) => entry !== wrapped))
        listener(...args)
      }
      return this.on(event, wrapped)
    }
    emit(event: string, ...args: unknown[]): void {
      for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args)
    }
    removeAllListeners(): void { this.listeners.clear() }
  }

  class FakeWebContents extends Emitter {
    url = ''
    send = vi.fn()
    reload = vi.fn()
    openHandler: (() => unknown) | null = null
    setWindowOpenHandler(handler: () => unknown): void { this.openHandler = handler }
    getURL(): string { return this.url }
  }

  class FakeWindow extends Emitter {
    static windows: FakeWindow[] = []
    static getAllWindows(): FakeWindow[] { return FakeWindow.windows.filter((win) => !win.destroyed) }
    webContents = new FakeWebContents()
    destroyed = false
    visible = true
    minimized = false
    fullScreen: boolean
    bounds: { x: number; y: number; width: number; height: number }
    hide = vi.fn(() => { this.visible = false })
    showInactive = vi.fn(() => { this.visible = true })
    restore = vi.fn(() => { this.minimized = false })
    focus = vi.fn()
    constructor(public options: Record<string, any>) {
      super()
      this.fullScreen = options.fullscreen === true
      this.bounds = { x: options.x ?? 0, y: options.y ?? 0, width: options.width, height: options.height }
      FakeWindow.windows.push(this)
    }
    loadURL(url: string): void { this.webContents.url = url }
    loadFile(file: string): void { this.webContents.url = `file:///${file.replace(/\\/g, '/')}` }
    isDestroyed(): boolean { return this.destroyed }
    isVisible(): boolean { return this.visible }
    isMinimized(): boolean { return this.minimized }
    isFullScreen(): boolean { return this.fullScreen }
    setFullScreen(value: boolean): void { this.fullScreen = value }
    setBounds(bounds: FakeWindow['bounds']): void { this.bounds = bounds }
    getMediaSourceId(): string { return 'window:operator' }
    // Comme Electron : « closed » arrive plus tard, après le déchargement du renderer.
    close(): void {
      if (this.destroyed) return
      setTimeout(() => {
        this.destroyed = true
        this.emit('closed')
      }, 0)
    }
  }

  const app = Object.assign(new Emitter(), {
    isPackaged: false,
    whenReady: vi.fn(() => Promise.resolve()),
    requestSingleInstanceLock: vi.fn(() => true),
    exit: vi.fn(),
    quit: vi.fn(),
    relaunch: vi.fn(),
    setPath: vi.fn(),
    getPath: vi.fn(() => 'profil-de-test'),
    getAppPath: vi.fn(() => 'application-de-test')
  })
  const screen = Object.assign(new Emitter(), {
    displays: [] as FakeDisplay[],
    primaryId: 1,
    getAllDisplays(): FakeDisplay[] { return screen.displays },
    getPrimaryDisplay(): FakeDisplay { return screen.displays.find((display) => display.id === screen.primaryId)! }
  })
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const ipcMain = { handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => { handlers.set(channel, handler) }) }
  const dialog = {
    showOpenDialog: vi.fn(),
    showSaveDialog: vi.fn(),
    showMessageBox: vi.fn(),
    showErrorBox: vi.fn()
  }
  // Worker d'import des Bibles : on garde ses données et le nombre de fenêtres déjà ouvertes à sa création.
  class FakeImportWorker extends Emitter {
    windowsAtStart = FakeWindow.windows.length
    terminate = vi.fn(async () => 1)
    constructor(public data: { codes: string[]; stop: Int32Array }) { super() }
  }
  const importWorkers: FakeImportWorker[] = []
  const createImportWorker = vi.fn((data: { codes: string[]; stop: Int32Array }) => {
    const worker = new FakeImportWorker(data)
    importWorkers.push(worker)
    return worker
  })
  // Côté preload : de quoi l'importer avec ce même faux Electron et relever les canaux utilisés.
  const contextBridge = { exposeInMainWorld: vi.fn() }
  const ipcRenderer = { invoke: vi.fn(() => Promise.resolve()), on: vi.fn(), removeListener: vi.fn() }
  const desktopCapturer = { getSources: vi.fn() }
  return { Emitter, FakeWindow, app, screen, handlers, ipcMain, dialog, importWorkers, createImportWorker, contextBridge, ipcRenderer, desktopCapturer }
})

vi.mock('electron', () => ({
  app: fake.app,
  BrowserWindow: fake.FakeWindow,
  screen: fake.screen,
  ipcMain: fake.ipcMain,
  dialog: fake.dialog,
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  desktopCapturer: fake.desktopCapturer,
  nativeImage: {},
  contextBridge: fake.contextBridge,
  ipcRenderer: fake.ipcRenderer
}))
// Vite 5 does not classify the newer node:sqlite builtin; delegate to Node (automock of db.ts).
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})
vi.mock('../src/main/db')
// Le vrai module importe le worker via `?nodeWorker`, que seul electron-vite sait construire.
vi.mock('../src/main/bibleImportWorkerFactory', () => ({ createBibleImportWorker: fake.createImportWorker }))
vi.mock('../src/main/pollServer')
vi.mock('../src/main/liveBroadcast')
vi.mock('../src/main/imageStudio')
vi.mock('../src/main/mediaPosters')
vi.mock('../src/main/videoPosterCapture')
vi.mock('../src/main/openai')
vi.mock('../src/main/elevenlabs')
vi.mock('../src/main/localTts')

type FakeWindow = InstanceType<typeof fake.FakeWindow>
type Db = typeof import('../src/main/db')

const display = (id: number, x: number): FakeDisplay => ({
  id,
  bounds: { x, y: 0, width: 1920, height: 1080 },
  size: { width: 1920, height: 1080 }
})
const PRIMARY = display(1, 0)
const PROJECTOR = display(2, 1920)
const PASTOR = display(3, 3840)

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
/** Style de référence complet, tel que la régie le relaie. */
const REFERENCE = { preset: 'capsule', position: 'bottom-right', size: 'large', version: 'text', transform: 'none', colors: 'custom', accent: '#e8607a', background: 0.4 }
/** Identité de l'église telle que la régie la relaie (logo résolu en media://m/<id>). */
const CHURCH_BRAND = { name: 'Église de la Grâce', logoMediaId: 6, logoSrc: 'media://m/6', display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false, monthTheme: DEFAULT_MONTH_THEME }
/** Styles de l'horloge, du minuteur pasteur et du compte à rebours, complets, tels que la régie les relaie. */
const TIMER_STYLE = {
  clock: { preset: 'segments', format: 'hh:mm', hour12: true, size: 'large', colors: 'custom', accent: '#e8607a', background: 0.5 },
  timer: { preset: 'neon', label: 'above', size: 'small', progress: true, colors: 'custom', normal: '#1d2a6b', warn: '#ff8800', over: '#a000c8' },
  countdown: { preset: 'minimal', size: 'large', showLabel: false }
}
const invoke = (channel: string, ...args: unknown[]): unknown => {
  const handler = fake.handlers.get(channel)
  if (!handler) throw new Error(`Canal IPC absent : ${channel}`)
  return handler({ sender: {} }, ...args)
}
const pageWindows = (page: 'index' | 'projection' | 'return'): FakeWindow[] =>
  fake.FakeWindow.getAllWindows().filter((win) => win.webContents.url.endsWith(`/${page}.html`))
const only = (page: 'index' | 'projection' | 'return'): FakeWindow => {
  const windows = pageWindows(page)
  expect(windows, page).toHaveLength(1)
  return windows[0]
}
const removeDisplay = (removed: FakeDisplay): void => {
  fake.screen.displays = fake.screen.displays.filter((entry) => entry.id !== removed.id)
  fake.screen.emit('display-removed', {}, removed)
}
const addDisplay = (added: FakeDisplay): void => {
  fake.screen.displays = [...fake.screen.displays, added]
  fake.screen.emit('display-added', {}, added)
}

async function boot(settings: { projectionScreen?: string | null; returnScreen?: string | null } = {}, setup?: (db: Db) => void): Promise<Db> {
  vi.resetModules()
  const db = await import('../src/main/db')
  vi.mocked(db.initDb).mockReturnValue({} as ReturnType<Db['initDb']>)
  vi.mocked(db.getSettingsView).mockReturnValue({ projectionScreen: null, returnScreen: null, ...settings } as AppSettingsView)
  vi.mocked(db.bundledBibleImportPlan).mockReturnValue({ dbFile: 'profil/impactparolelive.db', biblesDir: 'bibles', codes: [] })
  setup?.(db)
  await import('../src/main/index')
  await flush()
  return db
}

beforeAll(async () => {
  // Première transformation d'index.ts et de ses dépendances hors du délai de chaque test
  // (la suite complète tourne en parallèle). Sans verrou d'instance, le module s'arrête aussitôt.
  fake.app.requestSingleInstanceLock.mockReturnValueOnce(false)
  await import('../src/main/index')
}, 120_000)

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('ELECTRON_RENDERER_URL', '')
  fake.FakeWindow.windows = []
  fake.importWorkers.length = 0
  fake.app.removeAllListeners()
  fake.screen.removeAllListeners()
  fake.handlers.clear()
  fake.app.requestSingleInstanceLock.mockReturnValue(true)
  fake.screen.displays = [PRIMARY, PROJECTOR, PASTOR]
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('processus principal : écrans débranchés', () => {
  it('hides the outputs of a removed display, keeps them live, then shows them back without stealing focus', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    const projection = only('projection')
    const pastor = only('return')
    expect(projection.bounds).toEqual(PROJECTOR.bounds)
    expect(pastor.bounds).toEqual(PASTOR.bounds)

    removeDisplay(PROJECTOR)
    removeDisplay(PASTOR)
    expect(projection.isVisible()).toBe(false)
    expect(pastor.isVisible()).toBe(false)
    // Masquées, les sorties continuent de recevoir le direct.
    const payload = { kind: 'text', text: 'Pendant la coupure' }
    invoke('projection:show', payload)
    expect(projection.webContents.send).toHaveBeenCalledWith('projection:update', payload)

    addDisplay(PROJECTOR)
    addDisplay(PASTOR)
    for (const [win, target] of [[projection, PROJECTOR], [pastor, PASTOR]] as const) {
      expect(win.bounds).toEqual(target.bounds)
      expect(win.isFullScreen()).toBe(true)
      expect(win.showInactive).toHaveBeenCalledTimes(1)
      expect(win.isVisible()).toBe(true)
    }
    expect(only('index').focus).not.toHaveBeenCalled()
  })

  it('falls back to the first secondary display when no screen was saved', async () => {
    fake.screen.displays = [PRIMARY, PROJECTOR]
    await boot()
    const projection = only('projection')
    expect(projection.bounds).toEqual(PROJECTOR.bounds)

    removeDisplay(PROJECTOR)
    expect(projection.isVisible()).toBe(false)
    const replacement = display(7, 1920)
    addDisplay(replacement)
    expect(projection.bounds).toEqual(replacement.bounds)
    expect(projection.isVisible()).toBe(true)
  })

  it('never falls back onto the pastor display, even when it comes back first', async () => {
    await boot({ returnScreen: '3' })
    const projection = only('projection')
    const pastor = only('return')
    expect(projection.bounds).toEqual(PROJECTOR.bounds)

    removeDisplay(PROJECTOR)
    removeDisplay(PASTOR)
    addDisplay(PASTOR)
    expect(pastor.bounds).toEqual(PASTOR.bounds)
    expect(pastor.isVisible()).toBe(true)
    // Sans écran de projection enregistré, l'écran pasteur n'est pas un repli : la projection attend.
    expect(projection.isVisible()).toBe(false)

    addDisplay(PROJECTOR)
    expect(projection.bounds).toEqual(PROJECTOR.bounds)
    expect(projection.isVisible()).toBe(true)
  })

  it('shows a hidden projection again when the operator picks another screen', async () => {
    await boot({ projectionScreen: '2' })
    const projection = only('projection')
    removeDisplay(PROJECTOR)
    invoke('screens:setProjection', PASTOR.id)
    expect(projection.bounds).toEqual(PASTOR.bounds)
    expect(projection.isVisible()).toBe(true)
    expect(pageWindows('projection')).toEqual([projection])
  })

  it('closes the mirror of a removed display and stops sending it content', async () => {
    await boot({ projectionScreen: '2' })
    invoke('screens:setMirror', [PASTOR.id])
    const mirror = pageWindows('projection').find((win) => win.bounds.x === PASTOR.bounds.x)!
    removeDisplay(PASTOR)
    await flush()
    expect(mirror.isDestroyed()).toBe(true)
    invoke('projection:show', { kind: 'text', text: 'Après retrait' })
    expect(mirror.webContents.send).not.toHaveBeenCalled()
  })
})

describe('processus principal : miroirs', () => {
  it('keeps a mirror re-created before the old one finished closing', async () => {
    await boot({ projectionScreen: '2' })
    invoke('screens:setMirror', [PASTOR.id])
    const first = pageWindows('projection').find((win) => win.bounds.x === PASTOR.bounds.x)!
    invoke('screens:setMirror', [])
    invoke('screens:setMirror', [PASTOR.id])
    await flush() // « closed » du premier miroir après l'inscription du second
    const second = pageWindows('projection').find((win) => win !== first && win.bounds.x === PASTOR.bounds.x)!
    expect(first.isDestroyed()).toBe(true)

    const payload = { kind: 'text', text: 'Toujours relié' }
    invoke('projection:show', payload)
    expect(second.webContents.send).toHaveBeenCalledWith('projection:update', payload)

    // La fermeture de la console ferme aussi ce miroir (sinon le processus resterait en vie).
    only('index').close()
    await flush()
    await flush()
    expect(second.isDestroyed()).toBe(true)
  })
})

describe('processus principal : durcissement des fenêtres', () => {
  it('sandboxes every window and blocks navigation, popups and webviews', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    invoke('screens:setMirror', [PRIMARY.id])
    const windows = fake.FakeWindow.getAllWindows()
    expect(windows).toHaveLength(4)
    for (const win of windows) {
      expect(win.options.webPreferences).toMatchObject({ sandbox: true, contextIsolation: true, nodeIntegration: false })
      const outside = { url: 'file:///C:/Users/operateur/Images/photo.jpg', preventDefault: vi.fn() }
      win.webContents.emit('will-navigate', outside)
      expect(outside.preventDefault).toHaveBeenCalled()
      const reload = { url: win.webContents.getURL(), preventDefault: vi.fn() }
      win.webContents.emit('will-navigate', reload)
      expect(reload.preventDefault).not.toHaveBeenCalled()
      expect(win.webContents.openHandler?.()).toEqual({ action: 'deny' })
      const webview = { preventDefault: vi.fn() }
      win.webContents.emit('will-attach-webview', webview)
      expect(webview.preventDefault).toHaveBeenCalled()
    }
  })

  it('reloads a crashed renderer, at most three times per minute', async () => {
    await boot({ projectionScreen: '2' })
    const projection = only('projection')
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    projection.webContents.emit('render-process-gone', {}, { reason: 'clean-exit', exitCode: 0 })
    expect(projection.webContents.reload).not.toHaveBeenCalled()
    for (let i = 0; i < 4; i++) projection.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 })
    expect(projection.webContents.reload).toHaveBeenCalledTimes(3)
    now += 61_000
    projection.webContents.emit('render-process-gone', {}, { reason: 'oom', exitCode: 1 })
    expect(projection.webContents.reload).toHaveBeenCalledTimes(4)

    const operator = only('index')
    operator.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 })
    expect(operator.webContents.reload).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('console opérateur'))
  })
})

describe('processus principal : démarrage', () => {
  it('quits a second instance before any initialization', async () => {
    fake.app.requestSingleInstanceLock.mockReturnValue(false)
    const db = await boot()
    expect(fake.app.exit).toHaveBeenCalledWith(0)
    expect(fake.app.whenReady).not.toHaveBeenCalled()
    expect(db.initDb).not.toHaveBeenCalled()
    expect(fake.FakeWindow.getAllWindows()).toEqual([])
  })

  it('brings the existing console forward when a second launch is attempted', async () => {
    await boot()
    const operator = only('index')
    operator.minimized = true
    fake.app.emit('second-instance')
    expect(operator.restore).toHaveBeenCalled()
    expect(operator.focus).toHaveBeenCalled()
    expect(fake.FakeWindow.getAllWindows()).toHaveLength(2)
  })

  it('shows the startup error and exits instead of leaving an invisible process', async () => {
    await boot({}, (db) => {
      vi.mocked(db.initDb).mockImplementation(() => { throw new Error('database disk image is malformed') })
    })
    expect(fake.dialog.showErrorBox).toHaveBeenCalledWith('ImpactParoleLive ne peut pas démarrer', 'database disk image is malformed')
    expect(fake.app.exit).toHaveBeenCalledWith(1)
    expect(fake.FakeWindow.getAllWindows()).toEqual([])
  })
})

describe('processus principal : sauvegarde et restauration', () => {
  it('writes the backup through the database instead of copying the live file', async () => {
    const db = await boot()
    fake.dialog.showSaveDialog.mockResolvedValue({ canceled: false, filePath: 'C:/Sauvegardes/culte.db' })
    await expect(invoke('backup:create')).resolves.toEqual({ ok: true, message: 'Sauvegarde créée : C:/Sauvegardes/culte.db' })
    expect(db.createBackup).toHaveBeenCalledWith('C:/Sauvegardes/culte.db')

    vi.mocked(db.createBackup).mockImplementation(() => { throw new Error('disque plein') })
    await expect(invoke('backup:create')).resolves.toEqual({ ok: false, message: 'Échec de la sauvegarde : disque plein' })
  })

  it('validates, asks for confirmation, keeps a safety copy, closes the base, then relaunches', async () => {
    const db = await boot()
    fake.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/Sauvegardes/culte.db'] })
    vi.mocked(db.stageBackup).mockReturnValue('profil/impactparolelive.db.restauration')
    fake.dialog.showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false })

    await invoke('backup:restore')
    expect(db.stageBackup).toHaveBeenCalledWith('C:/Sauvegardes/culte.db')
    expect(fake.dialog.showMessageBox).toHaveBeenCalledWith(expect.objectContaining({ buttons: ['Annuler', 'Remplacer et redémarrer'], cancelId: 0 }))
    expect(db.installStagedBackup).toHaveBeenCalledWith('profil/impactparolelive.db.restauration')
    const polls = await import('../src/main/pollServer')
    const order = [
      vi.mocked(db.stageBackup).mock.invocationCallOrder[0],
      fake.dialog.showMessageBox.mock.invocationCallOrder[0],
      vi.mocked(db.createSafetyBackup).mock.invocationCallOrder[0],
      vi.mocked(polls.stopPollServer).mock.invocationCallOrder[0],
      vi.mocked(db.installStagedBackup).mock.invocationCallOrder[0],
      fake.app.relaunch.mock.invocationCallOrder[0],
      fake.app.exit.mock.invocationCallOrder[0]
    ]
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(fake.app.exit).toHaveBeenCalledWith(0)
    expect(db.discardStagedBackup).not.toHaveBeenCalled()
  })

  it('leaves the base untouched when the file is rejected or the operator cancels', async () => {
    const db = await boot()
    fake.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/Documents/notes.db'] })
    vi.mocked(db.stageBackup).mockImplementationOnce(() => { throw new Error('Ce fichier n’est pas une sauvegarde ImpactParoleLive.') })
    await expect(invoke('backup:restore')).resolves.toEqual({
      ok: false,
      message: 'Restauration impossible : Ce fichier n’est pas une sauvegarde ImpactParoleLive.'
    })
    expect(fake.dialog.showMessageBox).not.toHaveBeenCalled()

    vi.mocked(db.stageBackup).mockReturnValue('profil/impactparolelive.db.restauration')
    fake.dialog.showMessageBox.mockResolvedValue({ response: 0, checkboxChecked: false })
    await expect(invoke('backup:restore')).resolves.toEqual({ ok: false, message: 'Restauration annulée.' })
    expect(db.discardStagedBackup).toHaveBeenCalledWith('profil/impactparolelive.db.restauration')

    for (const fn of [db.createSafetyBackup, db.installStagedBackup, fake.app.relaunch, fake.app.exit]) {
      expect(fn).not.toHaveBeenCalled()
    }
  })

  it('refuses a second restore while the first one is still choosing or confirming', async () => {
    const db = await boot()
    let choose: (value: { canceled: boolean; filePaths: string[] }) => void = () => {}
    fake.dialog.showOpenDialog.mockReturnValueOnce(new Promise((resolve) => { choose = resolve }))
    vi.mocked(db.stageBackup).mockReturnValue('profil/impactparolelive.db.restauration')
    fake.dialog.showMessageBox.mockResolvedValue({ response: 0, checkboxChecked: false })

    const first = invoke('backup:restore') as Promise<unknown>
    // Double clic : la seconde demande ne doit ni ouvrir une autre boîte ni écraser le fichier préparé.
    await expect(invoke('backup:restore')).resolves.toEqual({ ok: false, message: 'Une restauration est déjà en cours.' })
    expect(fake.dialog.showOpenDialog).toHaveBeenCalledTimes(1)
    choose({ canceled: false, filePaths: ['C:/Sauvegardes/culte.db'] })
    await expect(first).resolves.toEqual({ ok: false, message: 'Restauration annulée.' })
    expect(db.stageBackup).toHaveBeenCalledTimes(1)

    // Une fois la première terminée (ici annulée), une nouvelle restauration est possible.
    fake.dialog.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    await expect(invoke('backup:restore')).resolves.toEqual({ ok: false, message: 'Restauration annulée.' })
    expect(fake.dialog.showOpenDialog).toHaveBeenCalledTimes(2)
  })

  it('cancels before closing the base when the safety copy fails', async () => {
    const db = await boot()
    fake.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/Sauvegardes/culte.db'] })
    vi.mocked(db.stageBackup).mockReturnValue('profil/impactparolelive.db.restauration')
    fake.dialog.showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false })
    vi.mocked(db.createSafetyBackup).mockImplementation(() => { throw new Error('disque plein') })

    await expect(invoke('backup:restore')).resolves.toEqual({
      ok: false,
      message: 'Copie de sécurité impossible, restauration annulée : disque plein'
    })
    expect(db.discardStagedBackup).toHaveBeenCalledWith('profil/impactparolelive.db.restauration')
    for (const fn of [db.installStagedBackup, fake.app.relaunch, fake.app.exit]) {
      expect(fn).not.toHaveBeenCalled()
    }
  })

  it('still restarts on the previous base when the replacement itself fails', async () => {
    const db = await boot()
    fake.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/Sauvegardes/culte.db'] })
    vi.mocked(db.stageBackup).mockReturnValue('profil/impactparolelive.db.restauration')
    fake.dialog.showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false })
    // La connexion est déjà fermée : l'application ne peut plus continuer sans redémarrer.
    vi.mocked(db.installStagedBackup).mockImplementation(() => { throw new Error('EPERM: operation not permitted, rename') })

    await invoke('backup:restore')
    expect(fake.dialog.showErrorBox).toHaveBeenCalledWith('Restauration impossible', expect.stringContaining('La base précédente est conservée.'))
    expect(fake.app.relaunch).toHaveBeenCalled()
    expect(fake.app.exit).toHaveBeenCalledWith(0)
  })

  it('does not relaunch in development, where the Vite server stops with Electron', async () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')
    const db = await boot()
    fake.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/Sauvegardes/culte.db'] })
    vi.mocked(db.stageBackup).mockReturnValue('profil/impactparolelive.db.restauration')
    fake.dialog.showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false })

    await invoke('backup:restore')
    expect(db.installStagedBackup).toHaveBeenCalled()
    expect(fake.app.relaunch).not.toHaveBeenCalled()
    expect(fake.app.exit).toHaveBeenCalledWith(0)
  })
})

describe('processus principal : import OpenLyrics', () => {
  let dir = ''
  const file = (name: string, content: string): string => {
    const path = join(dir, name)
    writeFileSync(path, content, 'utf8')
    return path
  }
  const choose = (path: string): void => { fake.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [path] }) }
  const OPENLYRICS = '<song><properties><titles><title>Grâce infinie</title></titles></properties><lyrics><verse name="v1"><lines>Ta grâce</lines></verse></lyrics></song>'

  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ipl-openlyrics-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('renvoie null pour une annulation, sans lire de fichier ni toucher la base', async () => {
    const db = await boot()
    fake.dialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    await expect(invoke('songs:importFile')).resolves.toBeNull()
    expect(db.importSong).not.toHaveBeenCalled()
  })

  it('importe un fichier reconnu', async () => {
    const db = await boot()
    const imported = { id: 7, title: 'Grâce infinie', author: null, language: null, ccli: null, sections: [] }
    vi.mocked(db.importSong).mockReturnValue(imported)
    choose(file('chant.xml', OPENLYRICS))
    await expect(invoke('songs:importFile')).resolves.toEqual(imported)
    expect(db.importSong).toHaveBeenCalledWith(expect.objectContaining({ title: 'Grâce infinie' }))
  })

  it('lève une erreur française pour un fichier non reconnu au lieu de se faire passer pour une annulation', async () => {
    const db = await boot()
    choose(file('notes.xml', '<?xml version="1.0"?><notes><note>Pas un chant</note></notes>'))
    await expect(invoke('songs:importFile')).rejects.toThrow('Fichier OpenLyrics non reconnu : aucun chant (titre ou couplet) trouvé.')
    expect(db.importSong).not.toHaveBeenCalled()
  })

  it('remonte en français une erreur de lecture ou de la base', async () => {
    const db = await boot()
    choose(join(dir, 'absent.xml'))
    await expect(invoke('songs:importFile')).rejects.toThrow(/^Lecture du fichier impossible : /)
    vi.mocked(db.importSong).mockImplementation(() => { throw new Error('database is locked') })
    choose(file('chant.xml', OPENLYRICS))
    await expect(invoke('songs:importFile')).rejects.toThrow('Enregistrement du chant impossible : database is locked')
  })
})

describe('processus principal : import des Bibles en tâche de fond', () => {
  const withPendingBibles = (db: Db): void => {
    vi.mocked(db.bundledBibleImportPlan).mockReturnValue({ dbFile: 'profil/impactparolelive.db', biblesDir: 'bibles', codes: ['LSG', 'KJV'] })
  }

  it('starts no worker when every bundled Bible is already loaded', async () => {
    await boot()
    expect(fake.createImportWorker).not.toHaveBeenCalled()
    expect(invoke('bible:importStatus')).toEqual({ state: 'done', done: 0, total: 0, current: null, revision: 0 })
  })

  it('opens the console and its outputs before the import, then relays the progress to the console only', async () => {
    await boot({ projectionScreen: '2' }, withPendingBibles)
    expect(fake.createImportWorker).toHaveBeenCalledTimes(1)
    const [worker] = fake.importWorkers
    // Console et projection existent déjà quand le worker démarre : rien n'attend l'import.
    expect(worker.windowsAtStart).toBe(2)
    expect(worker.data).toMatchObject({ dbFile: 'profil/impactparolelive.db', biblesDir: 'bibles', codes: ['LSG', 'KJV'] })
    expect(invoke('bible:importStatus')).toMatchObject({ state: 'running', done: 0, total: 2 })

    const operator = only('index')
    const projection = only('projection')
    worker.emit('message', { type: 'version-start', code: 'LSG' })
    expect(operator.webContents.send).toHaveBeenLastCalledWith('bible:importStatus', expect.objectContaining({ state: 'running', current: 'LSG' }))
    worker.emit('message', { type: 'version-done', code: 'LSG', count: 31102 })
    worker.emit('message', { type: 'version-done', code: 'KJV', count: 31102 })
    worker.emit('message', { type: 'done' })
    expect(operator.webContents.send).toHaveBeenLastCalledWith('bible:importStatus', expect.objectContaining({ state: 'done', done: 2 }))
    expect(projection.webContents.send).not.toHaveBeenCalledWith('bible:importStatus', expect.anything())
    expect(invoke('bible:importStatus')).toMatchObject({ state: 'done', done: 2, total: 2 })
  })

  it('stops the import, and waits for its connection to close, before copying and replacing the base', async () => {
    const db = await boot({}, withPendingBibles)
    const [worker] = fake.importWorkers
    fake.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/Sauvegardes/culte.db'] })
    vi.mocked(db.stageBackup).mockReturnValue('profil/impactparolelive.db.restauration')
    fake.dialog.showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false })

    const restoring = invoke('backup:restore') as Promise<unknown>
    await vi.waitFor(() => expect(Atomics.load(worker.data.stop, 0)).toBe(1))
    await flush()
    expect(db.createSafetyBackup).not.toHaveBeenCalled()
    expect(db.installStagedBackup).not.toHaveBeenCalled()

    worker.emit('message', { type: 'stopped' })
    worker.emit('exit', 0)
    await restoring
    expect(db.createSafetyBackup).toHaveBeenCalled()
    expect(db.installStagedBackup).toHaveBeenCalledWith('profil/impactparolelive.db.restauration')
    expect(worker.terminate).not.toHaveBeenCalled()
  })

  it('terminates the worker when the application quits', async () => {
    await boot({}, withPendingBibles)
    fake.app.emit('will-quit')
    expect(fake.importWorkers[0].terminate).toHaveBeenCalledTimes(1)
  })
})

describe('processus principal : contrat IPC', () => {
  it('registers each preload channel exactly once, and no channel the preload does not use', async () => {
    await boot()
    const registered = fake.ipcMain.handle.mock.calls.map(([channel]) => channel)
    expect(new Set(registered).size).toBe(registered.length)

    // Le vrai preload, appelé méthode par méthode : chaque canal qu'il invoque doit exister côté main.
    await import('../src/preload')
    const exposed = fake.contextBridge.exposeInMainWorld.mock.calls[0][1] as Record<string, Record<string, unknown>>
    for (const domain of Object.values(exposed)) {
      for (const [name, method] of Object.entries(domain)) {
        const call = method as (...args: unknown[]) => unknown
        if (name.startsWith('on')) call(() => {})
        else void call()
      }
    }
    const invoked = fake.ipcRenderer.invoke.mock.calls.map((args: unknown[]) => args[0] as string)
    expect(invoked).toHaveLength(new Set(invoked).size)
    expect([...invoked].sort()).toEqual([...registered].sort())
    // Abonnements : seulement les canaux que le main pousse aux fenêtres.
    const listened = new Set(fake.ipcRenderer.on.mock.calls.map((args: unknown[]) => args[0] as string))
    expect([...listened].sort()).toEqual([
      'bible:importStatus', 'projection:background', 'projection:churchBrand', 'projection:control', 'projection:referenceStyle', 'projection:theme',
      'projection:timerStyle', 'projection:update', 'return:background', 'return:content', 'return:timer'
    ])
  })

  it('gives the restricted preload argument to the output windows only', async () => {
    const { OUTPUT_WINDOW_ARGUMENT } = await import('../src/shared/api')
    await boot({ projectionScreen: '2', returnScreen: '3' })
    invoke('screens:setMirror', [PRIMARY.id])
    const windows = fake.FakeWindow.getAllWindows()
    expect(windows).toHaveLength(4)
    for (const win of windows) {
      const args = win.options.webPreferences.additionalArguments
      if (win === only('index')) expect(args).toBeUndefined()
      else expect(args).toEqual([OUTPUT_WINDOW_ARGUMENT])
    }
  })
})

describe('processus principal : validation des arguments IPC', () => {
  interface Modules {
    db: Db
    polls: typeof import('../src/main/pollServer')
    openai: typeof import('../src/main/openai')
    broadcast: typeof import('../src/main/liveBroadcast')
  }
  const voice = { stability: 0.5, similarityBoost: 0.5, style: 0, speed: 1, speakerBoost: true }
  const cases: { channel: string; args: unknown[]; message: string; untouched: (m: Modules) => unknown }[] = [
    { channel: 'songs:get', args: ['1 OR 1=1'], message: 'Identifiant du chant invalide : entier positif attendu.', untouched: (m) => m.db.getSong },
    { channel: 'songs:remove', args: [0], message: 'Identifiant du chant invalide : entier positif attendu.', untouched: (m) => m.db.removeSong },
    { channel: 'songs:save', args: [{ id: 1, title: 5, sections: [] }], message: 'Chant, champ « title » invalide : texte attendu.', untouched: (m) => m.db.saveSong },
    { channel: 'songs:setCollections', args: [1, [2, '3']], message: 'Recueils du chant, élément 2 invalide : entier positif attendu.', untouched: (m) => m.db.setSongCollections },
    { channel: 'collections:reorder', args: [1, 'abc'], message: 'Ordre des chants invalide : liste attendue.', untouched: (m) => m.db.reorderCollectionSongs },
    { channel: 'bible:chapterVerses', args: [1, 2, 0], message: 'Chapitre invalide : entier entre 1 et', untouched: (m) => m.db.listChapterVerses },
    { channel: 'bible:search', args: [{ query: 'Jean' }], message: 'Recherche biblique invalide : texte attendu.', untouched: (m) => m.db.searchVerses },
    { channel: 'media:update', args: [3, { tags: 'louange' }], message: 'Modification du média, champ « tags » invalide : liste attendue.', untouched: (m) => m.db.updateMedia },
    { channel: 'media:remove', args: [Number.NaN], message: 'Identifiant du média invalide : entier positif attendu.', untouched: (m) => m.db.removeMedia },
    { channel: 'settings:save', args: [{ defaultProjectionScrim: '0.5' }], message: 'Réglages, champ « defaultProjectionScrim » invalide : nombre attendu.', untouched: (m) => m.db.saveSettings },
    { channel: 'settings:save', args: [null], message: 'Réglages invalide : objet attendu.', untouched: (m) => m.db.saveSettings },
    {
      channel: 'settings:save',
      args: [{ timerStyle: { ...TIMER_STYLE, timer: { ...TIMER_STYLE.timer, over: 'url(evil)' } } }],
      message: 'Réglages, champ « timerStyle », champ « timer », champ « over » invalide : 7 caractères au plus.',
      untouched: (m) => m.db.saveSettings
    },
    {
      channel: 'settings:save',
      args: [{ timerStyle: { clock: TIMER_STYLE.clock, timer: TIMER_STYLE.timer } }],
      message: 'Réglages, champ « timerStyle », champ « countdown » invalide : objet attendu.',
      untouched: (m) => m.db.saveSettings
    },
    {
      channel: 'settings:save',
      args: [{ referenceStyle: { preset: 'capsule', position: 'top-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'custom', accent: 'red' } }],
      message: 'Réglages, champ « referenceStyle », champ « accent » invalide : couleur #rrggbb attendue.',
      untouched: (m) => m.db.saveSettings
    },
    {
      channel: 'settings:save',
      args: [{ churchBrand: { ...CHURCH_BRAND, logoMediaId: 'C:/logos/eglise.png' } }],
      message: 'Réglages, champ « churchBrand », champ « logoMediaId » invalide : entier positif attendu.',
      untouched: (m) => m.db.saveSettings
    },
    {
      channel: 'settings:save',
      args: [{ churchBrand: { ...CHURCH_BRAND, name: 'É'.repeat(81) } }],
      message: 'Réglages, champ « churchBrand », champ « name » invalide : 80 caractères au plus.',
      untouched: (m) => m.db.saveSettings
    },
    {
      channel: 'settings:save',
      // Identité enregistrée avant le thème du mois : la régie l'envoie toujours complète.
      args: [{ churchBrand: { ...CHURCH_BRAND, monthTheme: undefined } }],
      message: 'Réglages, champ « churchBrand », champ « monthTheme » invalide : objet attendu.',
      untouched: (m) => m.db.saveSettings
    },
    {
      channel: 'settings:save',
      args: [{ churchBrand: { ...CHURCH_BRAND, monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: 'C:/themes/juin.png' } } }],
      message: 'Réglages, champ « churchBrand », champ « monthTheme », champ « mediaId » invalide : entier positif attendu.',
      untouched: (m) => m.db.saveSettings
    },
    { channel: 'deroule:save', args: [[], null], message: 'Identifiant du culte invalide : entier positif attendu.', untouched: (m) => m.db.saveDeroule },
    { channel: 'deroule:save', args: ['[]'], message: 'Déroulé invalide : liste attendue.', untouched: (m) => m.db.saveDeroule },
    { channel: 'deroule:createFromTemplate', args: [2, ['Culte']], message: 'Titre du culte invalide : texte attendu.', untouched: (m) => m.db.createDerouleFromTemplate },
    { channel: 'timers:create', args: [{ name: 12, durationSeconds: 60, warningThresholdSeconds: 0 }], message: 'Compte à rebours, champ « name » invalide : texte attendu.', untouched: (m) => m.db.createCountdownPreset },
    { channel: 'audioHistory:updateStatus', args: [1, 'supprimé'], message: 'Statut de la suggestion invalide : une valeur parmi detected, previewed, queued, projected, ignored.', untouched: (m) => m.db.updateAudioSuggestionStatus },
    { channel: 'audioHistory:record', args: [[{ transcript: 'Jean', confidence: Number.NaN }]], message: 'Suggestions IA Audio, élément 1, champ « reference » invalide : texte attendu.', untouched: (m) => m.db.recordAudioSuggestions },
    // Un chemin n'est jamais accepté là où un identifiant suffit.
    { channel: 'tts:remove', args: ['C:/Windows/win.ini'], message: 'Identifiant du discours invalide : entier positif attendu.', untouched: (m) => m.db.removeTtsGeneration },
    { channel: 'tts:removeSample', args: [-1], message: 'Identifiant du modèle vocal invalide : entier positif attendu.', untouched: (m) => m.db.removeTtsVoiceSample },
    { channel: 'tts:export', args: ['1'], message: 'Identifiant du discours invalide : entier positif attendu.', untouched: (m) => m.db.getTtsGenerationPath },
    {
      channel: 'tts:generate',
      args: [{ provider: 'local', text: 'Bonjour', voiceId: 'local:1', voiceName: 'Voix', modelId: 'chatterbox_multilingual_v3', settings: voice, sampleId: '../voix.wav' }],
      message: 'Demande de synthèse vocale, champ « sampleId » invalide : entier positif attendu.',
      untouched: (m) => m.db.listTtsVoiceSamples
    },
    { channel: 'ai:transcribeAudio', args: [{ audioBase64: 42, mimeType: 'audio/webm' }], message: 'Enregistrement à transcrire, champ « audioBase64 » invalide : texte attendu.', untouched: (m) => m.openai.transcribeOpenAIAudio },
    {
      channel: 'ai:enhanceTtsText',
      args: [{ text: 'Bonjour', language: 'de', provider: 'local', modelId: 'chatterbox_multilingual_v3', maxCharacters: 2000 }],
      message: 'Texte à améliorer, champ « language » invalide : une valeur parmi fr, en.',
      untouched: (m) => m.openai.enhanceTtsText
    },
    { channel: 'polls:export', args: ['xml'], message: 'Format d’export invalide : une valeur parmi json, csv.', untouched: (m) => m.polls.pollExportContent },
    { channel: 'polls:adjustVote', args: [1, 1.5], message: 'Écart de votes invalide : entier entre', untouched: (m) => m.polls.adjustPollVote },
    { channel: 'polls:start', args: [{ question: 'Q ?', options: 'Oui,Non' }], message: 'Sondage, champ « options » invalide : liste attendue.', untouched: (m) => m.polls.startPollServer },
    { channel: 'broadcast:answer', args: ['offre', { sdp: 'v=0', type: 'offer' }], message: 'Réponse de diffusion, champ « type » invalide : une valeur parmi answer.', untouched: (m) => m.broadcast.answerBroadcastOffer },
    { channel: 'capture:sources', args: ['desktop'], message: 'Type de source invalide : une valeur parmi screen, window.', untouched: () => fake.desktopCapturer.getSources }
  ]

  // Un seul démarrage pour toute la table : chaque relance réimporte tout le processus principal.
  it('rejects invalid arguments with an explicit French error, before any database or file access', async () => {
    const db = await boot()
    const modules: Modules = {
      db,
      polls: await import('../src/main/pollServer'),
      openai: await import('../src/main/openai'),
      broadcast: await import('../src/main/liveBroadcast')
    }
    for (const { channel, args, message, untouched } of cases) {
      await expect((async () => invoke(channel, ...args))(), channel).rejects.toThrow(message)
      expect(untouched(modules), channel).not.toHaveBeenCalled()
    }
    expect(fake.dialog.showSaveDialog).not.toHaveBeenCalled()
  })

  it('never relays an invalid output command to the windows', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    const outputs = [only('projection'), only('return')]
    expect(() => invoke('projection:show', { kind: 'script', text: 'alert(1)' })).toThrow('Contenu projeté, champ « kind » invalide')
    expect(() => invoke('projection:control', { action: 'eject' })).toThrow('Commande vidéo, champ « action » invalide')
    expect(() => invoke('projection:theme', 42)).toThrow('Thème invalide : objet attendu.')
    expect(() => invoke('projection:theme', 'Daylight')).toThrow('Thème invalide : objet attendu.')
    expect(() => invoke('projection:theme', { name: 'custom:a1', vars: { '--bg': 'url(https://exemple.test/x.png)' } })).toThrow('valeur CSS simple attendue')
    expect(() => invoke('projection:theme', { name: '', vars: {} })).toThrow('Thème, champ « name » invalide')
    expect(() => invoke('projection:background', { src: 'media://m/1' })).toThrow('Fond de projection, champ « scrim » invalide : nombre attendu.')
    expect(() => invoke('return:timer', { text: 5 })).toThrow('Décompteur pasteur, champ « text » invalide : texte attendu.')
    expect(() => invoke('return:content', undefined)).toThrow('Contenu pasteur invalide : objet attendu.')
    expect(() => invoke('return:background', 'noir')).toThrow('Fond pasteur invalide : objet attendu.')
    expect(() => invoke('projection:referenceStyle', { preset: 'néon' })).toThrow('Style de référence, champ « preset » invalide')
    expect(() => invoke('projection:referenceStyle', { ...REFERENCE, background: 2 })).toThrow('Style de référence, champ « background » invalide')
    // Le logo n'atteint les sorties que servi par media:// : jamais un chemin disque ni une autre URL.
    for (const logoSrc of ['C:/logos/eglise.png', 'file:///C:/logos/eglise.png', 'media://m/6/../../x', 'https://exemple.test/logo.png']) {
      expect(() => invoke('projection:churchBrand', { ...CHURCH_BRAND, logoSrc }), logoSrc).toThrow('Identité de l’église, champ « logoSrc » invalide')
    }
    expect(() => invoke('projection:churchBrand', { ...CHURCH_BRAND, position: 'center' })).toThrow('Identité de l’église, champ « position » invalide')
    // Le thème du mois de même : seule une source media:// atteint les sorties.
    const THEMED = { ...CHURCH_BRAND, monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: 9 } }
    for (const monthThemeSrc of ['C:/themes/juin.png', 'file:///C:/themes/juin.png', 'https://exemple.test/theme.png']) {
      expect(() => invoke('projection:churchBrand', { ...THEMED, monthThemeSrc }), monthThemeSrc).toThrow('Identité de l’église, champ « monthThemeSrc » invalide')
    }
    expect(() => invoke('projection:timerStyle', { ...TIMER_STYLE, clock: { ...TIMER_STYLE.clock, format: 'hh' } })).toThrow('Style des minuteurs, champ « clock », champ « format » invalide')
    expect(() => invoke('projection:timerStyle', { ...TIMER_STYLE, timer: { ...TIMER_STYLE.timer, progress: 'oui' } })).toThrow('Style des minuteurs, champ « timer », champ « progress » invalide : booléen attendu.')
    expect(() => invoke('return:timer', { text: '09:58', progress: 1.5 })).toThrow('Décompteur pasteur, champ « progress » invalide : nombre attendu.')
    for (const win of outputs) expect(win.webContents.send).not.toHaveBeenCalled()

    expect(() => invoke('screens:setMirror', '1')).toThrow('Écrans miroirs invalide : liste attendue.')
    expect(() => invoke('screens:setProjection', '3')).toThrow('Écran de projection invalide')
    expect(fake.FakeWindow.getAllWindows()).toHaveLength(3)
  })

  it('passes detached, typed copies and keeps the previous meaning of optional arguments', async () => {
    const db = await boot()
    const song = { id: 4, title: 'Grâce', author: undefined, language: 'fr', ccli: null, sections: [{ type: 'Couplet 1', order: 7, lyrics: 'Grâce infinie' }], extra: true }
    invoke('songs:save', song)
    expect(db.saveSong).toHaveBeenCalledWith({ id: 4, title: 'Grâce', author: null, language: 'fr', ccli: null, sections: [{ type: 'Couplet 1', order: 7, lyrics: 'Grâce infinie' }] })
    expect(vi.mocked(db.saveSong).mock.calls[0][0]).not.toBe(song)

    // Correctif partiel : champs inconnus ignorés, null conservé, champ absent jamais ajouté.
    invoke('settings:save', { theme: 'Daylight', returnScreen: null, inconnu: 1 })
    const patch = vi.mocked(db.saveSettings).mock.calls[0][0]
    expect(patch).toEqual({ theme: 'Daylight', returnScreen: null })
    expect(Object.keys(patch)).toEqual(['theme', 'returnScreen'])

    invoke('bible:search', 'Jean 3:16', null)
    expect(db.searchVerses).toHaveBeenCalledWith('Jean 3:16', undefined)
    invoke('bible:books')
    expect(db.listBooks).toHaveBeenCalledWith(undefined)
    invoke('songs:list')
    expect(db.listSongs).toHaveBeenCalledWith(undefined)
    // Extrait de paroles collé dans la recherche (titres et paroles) : cherché, jamais refusé.
    const pastedLyrics = 'À toi la gloire, ô Ressuscité ! '.repeat(60)
    expect(pastedLyrics.length).toBeGreaterThan(1_000)
    invoke('songs:list', pastedLyrics)
    expect(db.listSongs).toHaveBeenLastCalledWith(pastedLyrics)
    invoke('media:list', 'Tous')
    expect(db.listMedia).toHaveBeenCalledWith('Tous')
    invoke('tts:history', 100)
    expect(db.listTtsGenerations).toHaveBeenCalledWith(100)
    const items = [{ id: 1, order: 1, type: 'verse', label: 'Jean 3:16' }]
    invoke('deroule:save', items, 7)
    expect(db.saveDeroule).toHaveBeenCalledWith(items, 7)
    invoke('deroule:save', items)
    expect(db.saveDeroule).toHaveBeenLastCalledWith(items, undefined)
  })

  it('closes the pastor screen for a null or missing display, as before', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    const pastor = only('return')
    invoke('screens:setReturn')
    await flush()
    expect(pastor.isDestroyed()).toBe(true)
    invoke('screens:setReturn', PASTOR.id)
    invoke('screens:setReturn', null)
    await flush()
    expect(pageWindows('return')).toEqual([])
  })

  it('place projection, retour pasteur et miroir sur des écrans aux identifiants X11 au-delà des entiers sûrs', async () => {
    // Linux/X11 : identifiants dérivés de l'EDID, supérieurs à 2^53 (arrondis, mais stables).
    const base = Number('21442238669925630')
    expect(Number.isSafeInteger(base)).toBe(false)
    const projector = display(base, 5760)
    const pastor = display(base + 1024, 7680)
    const mirrored = display(base + 2048, 9600)
    fake.screen.displays = [PRIMARY, projector, pastor, mirrored]
    await boot({ projectionScreen: '2' })
    const projection = only('projection')
    expect(pageWindows('return')).toEqual([])

    invoke('screens:setProjection', projector.id)
    expect(projection.bounds).toEqual(projector.bounds)
    invoke('screens:setReturn', pastor.id)
    expect(only('return').bounds).toEqual(pastor.bounds)
    invoke('screens:setMirror', [mirrored.id])
    expect(pageWindows('projection').map((win) => win.bounds)).toContainEqual(mirrored.bounds)
  })

  it('laisse les sorties en place pour un identifiant d’écran inconnu, même au-delà des entiers sûrs', async () => {
    await boot({ projectionScreen: '2' })
    const projection = only('projection')
    const before = fake.FakeWindow.getAllWindows().length
    const unknown = Number('21442238669925630')

    invoke('screens:setProjection', unknown)
    invoke('screens:setReturn', unknown)
    invoke('screens:setMirror', [unknown])
    expect(projection.bounds).toEqual(PROJECTOR.bounds)
    expect(fake.FakeWindow.getAllWindows()).toHaveLength(before)
    expect(pageWindows('return')).toEqual([])
  })
})

describe('processus principal : utilitaires extraits', () => {
  it('reads a saved display identifier', async () => {
    const { storedDisplayId } = await import('../src/main/windows')
    expect(storedDisplayId('2528732444')).toBe(2528732444)
    expect(storedDisplayId(null)).toBeNull()
    expect(storedDisplayId('')).toBeNull()
    expect(storedDisplayId('écran')).toBeNull()
  })

  it('builds safe file names from voice labels', async () => {
    const { safeFilePart } = await import('../src/main/ipc/tts')
    expect(safeFilePart('Sébastien — Voix chaude !')).toBe('sebastien-voix-chaude')
    expect(safeFilePart('../../Windows')).toBe('windows')
    expect(safeFilePart('***')).toBe('visuel')
    expect(safeFilePart('a'.repeat(80))).toHaveLength(54)
  })

  it('deletes only files stored in the owned folder', async () => {
    const { removeOwnedFile } = await import('../src/main/ipc/tts')
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const root = mkdtempSync(join(tmpdir(), 'ipl-owned-'))
    try {
      const owned = join(root, 'generated-speech')
      const sibling = join(root, 'generated-speech-autre')
      mkdirSync(owned)
      mkdirSync(sibling)
      const inside = join(owned, 'discours.wav')
      const outside = join(sibling, 'discours.wav')
      writeFileSync(inside, 'audio')
      writeFileSync(outside, 'audio')
      expect(removeOwnedFile(outside, owned)).toBe(false)
      expect(existsSync(outside)).toBe(true)
      expect(removeOwnedFile(inside, owned)).toBe(true)
      expect(existsSync(inside)).toBe(false)
      // Déjà absent : la ligne est supprimée, l'appel réussit quand même.
      expect(removeOwnedFile(inside, owned)).toBe(true)
      expect(removeOwnedFile(null, owned)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('processus principal : usage des fonds', () => {
  const background = (src: string | undefined, scrim = 0.45): Record<string, unknown> => ({ src, mediaType: 'image', scrim })

  it('counts a library background once per real change of each output, without ever blocking the relay', async () => {
    const db = await boot({ projectionScreen: '2', returnScreen: '3' })
    const projection = only('projection')
    const pastor = only('return')
    invoke('projection:background', background('media://m/4'))
    // Curseur de voile, renvoi de la régie au démarrage ou à la réouverture de l'écran Projection.
    invoke('projection:background', background('media://m/4', 0.6))
    invoke('projection:background', background('media://m/4', 0.6))
    expect(db.recordBackgroundUse).toHaveBeenCalledTimes(1)
    expect(db.recordBackgroundUse).toHaveBeenLastCalledWith(4)
    expect(projection.webContents.send).toHaveBeenLastCalledWith('projection:background', background('media://m/4', 0.6))

    // Même fond envoyé aussitôt à l'écran pasteur (fonds par défaut au démarrage) : un seul usage.
    invoke('return:background', background('media://m/4'))
    invoke('return:background', background('media://m/4', 0.2))
    expect(db.recordBackgroundUse).toHaveBeenCalledTimes(1)
    expect(pastor.webContents.send).toHaveBeenLastCalledWith('return:background', background('media://m/4', 0.2))
    // L'écran pasteur suit son propre fond.
    invoke('return:background', background('media://m/7'))
    expect(db.recordBackgroundUse).toHaveBeenCalledTimes(2)
    expect(db.recordBackgroundUse).toHaveBeenLastCalledWith(7)

    // Fond sans identifiant de médiathèque : jamais compté, mais le retour au fond précédent l'est.
    invoke('projection:background', { scrim: 0.45 })
    invoke('projection:background', background('data:image/png;base64,AAAA'))
    expect(db.recordBackgroundUse).toHaveBeenCalledTimes(2)
    invoke('projection:background', background('media://m/4'))
    expect(db.recordBackgroundUse).toHaveBeenCalledTimes(3)

    // Échec d'écriture : signalé, le fond est quand même affiché.
    vi.mocked(db.recordBackgroundUse).mockImplementationOnce(() => { throw new Error('SQLITE_BUSY') })
    expect(() => invoke('return:background', background('media://m/9'))).not.toThrow()
    expect(pastor.webContents.send).toHaveBeenLastCalledWith('return:background', background('media://m/9'))
    expect(console.warn).toHaveBeenCalledWith('[fonds] usage du fond non enregistré :', expect.any(Error))

    // Un fond invalide est refusé avant d'être compté.
    expect(() => invoke('projection:background', { src: 'media://m/12' })).toThrow('Fond de projection')
    expect(db.recordBackgroundUse).not.toHaveBeenCalledWith(12)
  })

  it('serves the most used background to the console', async () => {
    const db = await boot()
    const item = { id: 4, type: 'image', title: 'Bordeaux', category: 'Fonds', color: '#1c2e4a', src: 'media://m/4' }
    vi.mocked(db.mostUsedBackground).mockReturnValue(item as ReturnType<Db['mostUsedBackground']>)
    expect(invoke('media:mostUsedBackground')).toBe(item)
    vi.mocked(db.mostUsedBackground).mockReturnValue(null)
    expect(invoke('media:mostUsedBackground')).toBeNull()
  })

  it('serves a video poster as a data: URL only through the poster store', async () => {
    const db = await boot()
    const posters = await import('../src/main/mediaPosters')
    // Le chemin vient toujours du magasin des vignettes, jamais du renderer.
    vi.mocked(db.getMediaPosterPath).mockReturnValue('profil/video-posters/5-abc.png')
    vi.mocked(posters.posterDataUrl).mockReturnValue('data:image/png;base64,AAAA')
    expect(invoke('media:posterData', 5)).toBe('data:image/png;base64,AAAA')
    expect(db.getMediaPosterPath).toHaveBeenCalledWith(5)
    expect(posters.posterDataUrl).toHaveBeenCalledWith('profil/video-posters/5-abc.png')
    // L'identifiant est validé avant toute lecture.
    expect(() => invoke('media:posterData', 'media://poster/5')).toThrow('Identifiant du média invalide')
    expect(db.getMediaPosterPath).toHaveBeenCalledTimes(1)
  })
})

describe('processus principal : relais vers les sorties', () => {
  it('relays the church identity like the display styles, and replays it to a mirror or a reloaded output', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    const projection = only('projection')
    const pastor = only('return')
    // Copie validée : un champ inconnu n'atteint pas les sorties.
    invoke('projection:churchBrand', { ...CHURCH_BRAND, cheminDisque: 'C:/logos/eglise.png' })
    expect(projection.webContents.send).toHaveBeenCalledWith('projection:churchBrand', CHURCH_BRAND)
    const withoutLogo = { ...CHURCH_BRAND, logoMediaId: null }
    delete (withoutLogo as { logoSrc?: string }).logoSrc
    invoke('projection:churchBrand', withoutLogo)
    invoke('screens:setMirror', [PRIMARY.id])
    const mirror = pageWindows('projection').find((win) => win !== projection)!
    for (const win of [projection, mirror, pastor]) {
      win.webContents.send.mockClear()
      win.webContents.emit('did-finish-load')
      expect(win.webContents.send.mock.calls, win.webContents.url).toEqual([['projection:churchBrand', withoutLogo]])
    }
  })

  it('relays the clock and timer styles like the reference style, and replays both to an output that (re)loads', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    const projection = only('projection')
    const pastor = only('return')
    // Copie validée : un champ inconnu n'atteint pas les sorties.
    invoke('projection:timerStyle', { ...TIMER_STYLE, inconnu: true, clock: { ...TIMER_STYLE.clock, futur: 1 } })
    for (const win of [projection, pastor]) expect(win.webContents.send).toHaveBeenCalledWith('projection:timerStyle', TIMER_STYLE)
    invoke('projection:referenceStyle', REFERENCE)
    invoke('screens:setMirror', [PRIMARY.id])
    const mirror = pageWindows('projection').find((win) => win !== projection)!
    // Chaque style est rejoué, une fois, dans l'ordre de son premier relais.
    for (const win of [projection, mirror, pastor]) {
      win.webContents.send.mockClear()
      win.webContents.emit('did-finish-load')
      expect(win.webContents.send.mock.calls, win.webContents.url).toEqual([
        ['projection:timerStyle', TIMER_STYLE],
        ['projection:referenceStyle', REFERENCE]
      ])
    }
    // Le minuteur pasteur transmet sa part écoulée.
    invoke('return:timer', { text: '01:12', label: 'Prédication', alert: 'warn', progress: 0.88 })
    expect(pastor.webContents.send).toHaveBeenLastCalledWith('return:timer', { text: '01:12', label: 'Prédication', alert: 'warn', progress: 0.88 })
  })

  it('relays the reference style to every output, remembers it and replays it to an output that (re)loads', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    const projection = only('projection')
    const pastor = only('return')
    // Avant tout relais : rien à rejouer, les sorties lisent les réglages enregistrés.
    projection.webContents.emit('did-finish-load')
    pastor.webContents.emit('did-finish-load')
    expect(projection.webContents.send).not.toHaveBeenCalled()
    expect(pastor.webContents.send).not.toHaveBeenCalled()

    // Copie validée : un champ inconnu n'atteint pas les sorties.
    invoke('projection:referenceStyle', { ...REFERENCE, inconnu: 'x' })
    invoke('screens:setMirror', [PRIMARY.id])
    const mirror = pageWindows('projection').find((win) => win !== projection)!
    for (const win of [projection, pastor]) expect(win.webContents.send).toHaveBeenCalledWith('projection:referenceStyle', REFERENCE)

    // Un miroir ouvert ensuite, une projection rechargée et l'écran pasteur rouvert reçoivent le dernier style.
    const latest = { preset: 'bandeau', position: 'top-left', size: 'small', version: 'hidden', transform: 'theme', colors: 'theme' }
    invoke('projection:referenceStyle', latest)
    for (const win of [projection, mirror, pastor]) {
      win.webContents.send.mockClear()
      win.webContents.emit('did-finish-load')
      expect(win.webContents.send.mock.calls, win.webContents.url).toEqual([['projection:referenceStyle', latest]])
    }
  })

  it('routes each live channel to its outputs and replays the state to a reloaded output', async () => {
    await boot({ projectionScreen: '2', returnScreen: '3' })
    invoke('screens:setMirror', [PRIMARY.id])
    const [projection, mirror] = pageWindows('projection')
    const pastor = only('return')
    const room = { kind: 'text', text: 'Bienvenue' }
    const background = { src: 'media://m/4', mediaType: 'image', scrim: 0.4 }
    const timer = { text: '09:58', label: 'Prédication', alert: 'warn' }
    invoke('projection:show', room)
    invoke('projection:control', { action: 'play' })
    const theme = { name: 'custom:a1', vars: { '--bg': '#1a0a10', '--accent': '#c2185b' } }
    invoke('projection:theme', theme)
    invoke('projection:background', background)
    invoke('return:timer', timer)
    invoke('return:background', { scrim: 0.7 })
    for (const win of [projection, mirror, pastor]) {
      expect(win.webContents.send).toHaveBeenCalledWith('projection:update', room)
      expect(win.webContents.send).toHaveBeenCalledWith('projection:control', { action: 'play' })
      expect(win.webContents.send).toHaveBeenCalledWith('projection:theme', theme)
    }
    // Fond de l'assemblée et état pasteur ne se mélangent pas.
    for (const win of [projection, mirror]) {
      expect(win.webContents.send).toHaveBeenCalledWith('projection:background', background)
      expect(win.webContents.send).not.toHaveBeenCalledWith('return:timer', expect.anything())
    }
    expect(pastor.webContents.send).not.toHaveBeenCalledWith('projection:background', expect.anything())
    expect(pastor.webContents.send).toHaveBeenCalledWith('return:timer', timer)
    expect(pastor.webContents.send).toHaveBeenCalledWith('return:background', { scrim: 0.7 })

    // Un message dédié au pasteur survit à une mise à jour de vote, pas à une nouvelle projection.
    const message = { kind: 'text', text: 'Conclure' }
    invoke('return:content', message)
    pastor.webContents.send.mockClear()
    const poll = { kind: 'poll', question: 'Q ?', options: [], total: 0 }
    expect(invoke('projection:show', poll, { preserveReturn: true })).toBe(true)
    expect(projection.webContents.send).toHaveBeenLastCalledWith('projection:update', poll)
    expect(pastor.webContents.send).not.toHaveBeenCalled()

    pastor.webContents.emit('did-finish-load')
    expect(pastor.webContents.send.mock.calls).toEqual([
      ['return:content', message],
      ['return:timer', timer],
      ['return:background', { scrim: 0.7 }]
    ])
    projection.webContents.send.mockClear()
    projection.webContents.emit('did-finish-load')
    expect(projection.webContents.send.mock.calls).toEqual([
      ['projection:update', poll],
      ['projection:background', background]
    ])

    invoke('projection:show', room)
    invoke('return:timer', { text: '' })
    pastor.webContents.send.mockClear()
    pastor.webContents.emit('did-finish-load')
    // Miroir de la projection repris ; un décompteur masqué n'est pas rejoué.
    expect(pastor.webContents.send.mock.calls).toEqual([
      ['projection:update', room],
      ['return:background', { scrim: 0.7 }]
    ])
  })
})
