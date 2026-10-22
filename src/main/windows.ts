import { app, BrowserWindow, screen } from 'electron'
import { join } from 'path'
import { createBackgroundUsageTracker } from './backgroundUsage'
import { recordBackgroundUse } from './db'
import { OUTPUT_WINDOW_ARGUMENT } from '../shared/api'
import type { AppSettingsView, DisplayInfo, ProjectedChurchBrand, ProjectionBackground, ProjectionPayload, ReferenceStyle, ReturnTimer, TimerDisplayStyle } from '../shared/types'

type Page = 'index' | 'projection' | 'return'

export interface WindowManagerOptions {
  /** Preload compilé, commun aux trois pages. */
  preload: string
  /** Serveur Vite de développement ; absent : pages compilées du paquet. */
  rendererUrl?: string
  /** Réglages enregistrés (écrans de projection et de retour). */
  settings: () => AppSettingsView
}

/** Fenêtres de l'application et état « en direct » rejoué aux sorties qui (re)chargent. */
export interface WindowManager {
  createOperatorWindow(): void
  /** Console opérateur ouverte, ou null. */
  operator(): BrowserWindow | null
  /** Ramène la console au premier plan (second lancement). */
  focusOperator(): void
  restoreConfiguredOutputWindows(): void
  handleDisplayRemoved(display: Electron.Display): void
  listDisplays(): DisplayInfo[]
  setProjectionDisplay(displayId: number): void
  setReturnDisplay(displayId: number | null): void
  setMirrorDisplays(displayIds: number[]): void
  /** Projection assemblée (projection, miroirs et, sauf message pasteur préservé, retour). */
  showProjection(payload: ProjectionPayload, options?: { preserveReturn?: boolean }): boolean
  /** Relais opérateur → toutes les sorties (contrôle vidéo, thème), sans mémorisation. */
  relayToOutputs(channel: string, payload: unknown): void
  setProjectionBackground(background: ProjectionBackground): void
  setReturnTimer(timer: ReturnTimer): void
  setReturnContent(payload: ProjectionPayload | null): void
  setReturnBackground(background: ProjectionBackground): void
  /** Style de la référence biblique : toutes les sorties, mémorisé et rejoué à leur (re)chargement. */
  setReferenceStyle(style: ReferenceStyle): void
  /** Styles de l'horloge, du minuteur pasteur et du compte à rebours : comme le style de la référence. */
  setTimerStyle(style: TimerDisplayStyle): void
  /** Identité de l'église (logo déjà résolu par la régie) : comme le style de la référence. */
  setChurchBrand(brand: ProjectedChurchBrand): void
}

// Le preload compilé ne requiert que 'electron' (contextBridge + ipcRenderer) : le
// renderer peut rester isolé et sandboxé, sans aucun accès à Node.
const secureWebPreferences = (preload: string) => ({ preload, sandbox: true, contextIsolation: true, nodeIntegration: false }) as const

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

/** Identifiant d'écran enregistré dans les réglages (texte) → nombre, ou null. */
export function storedDisplayId(value: string | null): number | null {
  if (!value) return null
  const id = Number(value)
  return Number.isFinite(id) ? id : null
}

const alive = (win: BrowserWindow | null | undefined): win is BrowserWindow => !!win && !win.isDestroyed()

export function createWindowManager(options: WindowManagerOptions): WindowManager {
  const webPreferences = secureWebPreferences(options.preload)
  // Sorties : preload restreint aux abonnements et lectures d'affichage (OutputApi).
  const outputWebPreferences = { ...webPreferences, additionalArguments: [OUTPUT_WINDOW_ARGUMENT] }
  let operatorWin: BrowserWindow | null = null
  let projectionWin: BrowserWindow | null = null
  let projectionDisplayId: number | null = null
  let returnWin: BrowserWindow | null = null
  let returnDisplayId: number | null = null
  const mirrorWins = new Map<number, BrowserWindow>()
  let lastProjectionPayload: ProjectionPayload | null = null
  let lastProjectionBackground: ProjectionBackground | null = null
  let lastReturnTimer: ReturnTimer | null = null
  // undefined = miroir ; null = effacement explicite du contenu pasteur.
  // Un envoi dédié reste prioritaire jusqu'à la prochaine projection assemblée.
  let lastReturnContent: ProjectionPayload | null | undefined
  let lastReturnBackground: ProjectionBackground | null = null
  // Styles d'affichage (référence biblique, horloge et minuteurs, identité de l'église) : dernier relais de la régie par
  // canal, rejoué aux sorties qui (re)chargent ; avant le premier relais, elles lisent les réglages.
  const displayStyles = new Map<string, unknown>()

  function setDisplayStyle(channel: string, style: unknown): void {
    displayStyles.set(channel, style)
    outputWindows().forEach((w) => w.webContents.send(channel, style))
  }

  function replayDisplayStyles(win: BrowserWindow): void {
    displayStyles.forEach((style, channel) => win.webContents.send(channel, style))
  }

  function loadPage(win: BrowserWindow, page: Page): void {
    if (options.rendererUrl) win.loadURL(`${options.rendererUrl}/${page}.html`)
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
      webPreferences: { ...outputWebPreferences, autoplayPolicy: 'no-user-gesture-required' }
    })
    hardenWindow(win)
    autoRecover(win, 'projection')
    loadPage(win, 'projection')
    // The preload retains this state until React subscribes, including after reload.
    win.webContents.on('did-finish-load', () => {
      if (lastProjectionPayload) win.webContents.send('projection:update', lastProjectionPayload)
      if (lastProjectionBackground) win.webContents.send('projection:background', lastProjectionBackground)
      replayDisplayStyles(win)
    })
    return win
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
      webPreferences: { ...webPreferences, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false }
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
    return [projectionWin, ...mirrorWins.values()].filter(alive)
  }

  /** Toutes les fenêtres de sortie (projection + miroirs + écran de retour) — destinataires du contenu/thème. */
  function outputWindows(): BrowserWindow[] {
    return [...projectionWindows(), returnWin].filter(alive)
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
      webPreferences: { ...outputWebPreferences, backgroundThrottling: false }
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
      if (returnWin) replayDisplayStyles(returnWin)
    })
  }

  /** Restaure les sorties persistées ; un identifiant de moniteur absent retombe sur le choix sûr par défaut. */
  function restoreConfiguredOutputWindows(): void {
    const settings = options.settings()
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
      if (alive(projectionWin)) projectionWin.hide()
      projectionDisplayId = null
    }
    if (returnDisplayId === display.id) {
      if (alive(returnWin)) returnWin.hide()
      returnDisplayId = null
    }
    const mirror = mirrorWins.get(display.id)
    if (mirror) {
      mirrorWins.delete(display.id)
      if (!mirror.isDestroyed()) mirror.close()
    }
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

  function setProjectionDisplay(displayId: number): void {
    const d = screen.getAllDisplays().find((x) => x.id === displayId)
    if (!d) return
    if (!projectionWin || projectionWin.isDestroyed()) {
      createProjectionWindow(d.id)
      return
    }
    if (projectionDisplayId === d.id) return
    moveOutputWindow(projectionWin, d, d.id !== screen.getPrimaryDisplay().id)
    projectionDisplayId = d.id
  }

  function setReturnDisplay(displayId: number | null): void {
    if (displayId == null) {
      if (alive(returnWin)) returnWin.close()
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
  }

  function setMirrorDisplays(displayIds: number[]): void {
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
  }

  // Usage des fonds de la médiathèque (thème accordé au fond le plus utilisé) : un compte par
  // changement réel de fond d'une sortie, jamais pour les renvois du même fond ni pour le même
  // fond envoyé aussitôt à l'autre sortie.
  const backgroundUsage = createBackgroundUsageTracker(recordBackgroundUse)

  return {
    createOperatorWindow,
    operator: () => operatorWin,
    focusOperator() {
      if (!operatorWin || operatorWin.isDestroyed()) return
      if (operatorWin.isMinimized()) operatorWin.restore()
      operatorWin.focus()
    },
    restoreConfiguredOutputWindows,
    handleDisplayRemoved,
    listDisplays,
    setProjectionDisplay,
    setReturnDisplay,
    setMirrorDisplays,
    showProjection(payload, showOptions) {
      lastProjectionPayload = payload
      // Un vote actualise l'assemblée sans effacer un message/noir dédié au pasteur.
      const preserveReturn = showOptions?.preserveReturn === true && lastReturnContent !== undefined
      if (!showOptions?.preserveReturn) lastReturnContent = undefined
      const targets = preserveReturn ? projectionWindows() : outputWindows()
      targets.forEach((w) => w.webContents.send('projection:update', payload))
      return true
    },
    relayToOutputs(channel, payload) {
      outputWindows().forEach((w) => w.webContents.send(channel, payload))
    },
    setProjectionBackground(background) {
      lastProjectionBackground = background
      projectionWindows().forEach((w) => w.webContents.send('projection:background', background))
      backgroundUsage.applied('projection', background.src)
    },
    // Décompteur de l'écran de retour pasteur (mémorisé pour replay à l'ouverture de la fenêtre).
    setReturnTimer(timer) {
      lastReturnTimer = timer
      if (alive(returnWin)) returnWin.webContents.send('return:timer', timer)
    },
    // Contenu poussé spécifiquement sur l'écran pasteur (indépendant de la projection assemblée).
    setReturnContent(payload) {
      lastReturnContent = payload
      if (alive(returnWin)) returnWin.webContents.send('return:content', payload)
    },
    // Fond propre à l'écran de retour pasteur, indépendant du fond de projection assemblée.
    setReturnBackground(background) {
      lastReturnBackground = background
      if (alive(returnWin)) returnWin.webContents.send('return:background', background)
      backgroundUsage.applied('return', background.src)
    },
    // Style de la référence biblique, commun à la projection, aux miroirs et à l'écran pasteur.
    setReferenceStyle(style) {
      setDisplayStyle('projection:referenceStyle', style)
    },
    // Horloge et minuteur pasteur (écran de retour), compte à rebours projeté (projection, miroirs).
    setTimerStyle(style) {
      setDisplayStyle('projection:timerStyle', style)
    },
    // Identité de l'église : projection et miroirs l'affichent, l'écran pasteur l'ignore.
    setChurchBrand(brand) {
      setDisplayStyle('projection:churchBrand', brand)
    }
  }
}
