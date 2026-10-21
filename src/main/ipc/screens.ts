import { ipcMain } from 'electron'
import type { WindowManager } from '../windows'
import { integer, list, omittable } from './validate'

/** Identifiant d'écran Electron : entier quelconque (-1 et -10 sont des valeurs documentées). */
const displayId = integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)

export function registerScreensIpc(windows: WindowManager): void {
  ipcMain.handle('screens:list', () => windows.listDisplays())
  ipcMain.handle('screens:setProjection', (_e, id: unknown) => windows.setProjectionDisplay(displayId(id, 'Écran de projection')))
  // null (ou rien) ferme l'écran de retour pasteur.
  ipcMain.handle('screens:setReturn', (_e, id: unknown) =>
    windows.setReturnDisplay(omittable(displayId)(id, 'Écran de retour') ?? null))
  ipcMain.handle('screens:setMirror', (_e, ids: unknown) => windows.setMirrorDisplays(list(displayId, 64)(ids, 'Écrans miroirs')))
}
