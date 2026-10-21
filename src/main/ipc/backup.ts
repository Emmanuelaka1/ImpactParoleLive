import { app, dialog, ipcMain } from 'electron'
import type { BibleImportController } from '../bibleImportService'
import { stopBroadcastServer } from '../liveBroadcast'
import { stopPollServer } from '../pollServer'
import { createBackup, createSafetyBackup, discardStagedBackup, installStagedBackup, stageBackup } from '../db'
import type { ActionResult } from '../../shared/types'

export interface BackupIpcOptions {
  bibles: BibleImportController
  /** En dev (serveur Vite), l'application n'est pas relancée après une restauration. */
  rendererUrl?: string
}

export function registerBackupIpc({ bibles, rendererUrl }: BackupIpcOptions): void {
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
}
