import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettingsView } from '../src/shared/types'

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
  return { Emitter, FakeWindow, app, screen, handlers, ipcMain, dialog, importWorkers, createImportWorker }
})

vi.mock('electron', () => ({
  app: fake.app,
  BrowserWindow: fake.FakeWindow,
  screen: fake.screen,
  ipcMain: fake.ipcMain,
  dialog: fake.dialog,
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  desktopCapturer: { getSources: vi.fn() },
  nativeImage: {}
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
