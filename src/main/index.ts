import { app, BrowserWindow, screen, dialog } from 'electron'
import { join, resolve } from 'path'
import { stopBroadcastServer } from './liveBroadcast'
import { stopPollServer } from './pollServer'
import { createBibleImportController } from './bibleImportService'
import { createBibleImportWorker } from './bibleImportWorkerFactory'
import { initDb, bundledBibleImportPlan, getSettingsView } from './db'
import { handleMediaProtocol, registerMediaScheme } from './mediaProtocol'
import { createWindowManager } from './windows'
import { registerIpc } from './ipc'

// Point d'entrée : orchestration du démarrage uniquement. Les fenêtres et l'état rejoué aux
// sorties vivent dans ./windows, les canaux IPC (validés à l'entrée) dans ./ipc/<domaine>.

const rendererUrl = process.env['ELECTRON_RENDERER_URL']
const windows = createWindowManager({
  preload: join(__dirname, '../preload/index.js'),
  rendererUrl,
  settings: getSettingsView
})

registerMediaScheme()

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
    const operator = windows.operator()
    if (operator && !operator.isDestroyed()) operator.webContents.send('bible:importStatus', status)
  })
  app.once('will-quit', () => bibles.terminate())
  registerIpc({ database, bibles, windows, rendererUrl })
  handleMediaProtocol()

  windows.createOperatorWindow()
  windows.restoreConfiguredOutputWindows()
  bibles.start()

  screen.on('display-added', () => {
    windows.restoreConfiguredOutputWindows()
  })
  screen.on('display-removed', (_event, display) => {
    windows.handleDisplayRemoved(display)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      windows.createOperatorWindow()
      windows.restoreConfiguredOutputWindows()
    }
  })
}

// Une seule console par profil : un double lancement ouvrirait deux projections plein écran,
// une seconde connexion en écriture et un second import des Bibles. Le verrou suit userData :
// chaque profil E2E garde le sien.
if (!app.requestSingleInstanceLock()) {
  app.exit(0)
} else {
  app.on('second-instance', () => windows.focusOperator())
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
