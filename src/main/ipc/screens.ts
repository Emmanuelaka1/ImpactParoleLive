import { ipcMain } from 'electron'
import type { WindowManager } from '../windows'
import { finite, list, omittable } from './validate'

/**
 * Identifiant d'écran Electron : nombre quelconque (-1 et -10 sont documentés ; sous Linux/X11, les
 * identifiants dérivés de l'EDID dépassent 2^53 et arrivent arrondis, mais stables). Un identifiant
 * inconnu reste sans effet : la gestion des fenêtres ne retient que les écrans présents.
 */
const displayId = finite()

export function registerScreensIpc(windows: WindowManager): void {
  ipcMain.handle('screens:list', () => windows.listDisplays())
  ipcMain.handle('screens:setProjection', (_e, id: unknown) => windows.setProjectionDisplay(displayId(id, 'Écran de projection')))
  // null (ou rien) ferme l'écran de retour pasteur.
  ipcMain.handle('screens:setReturn', (_e, id: unknown) =>
    windows.setReturnDisplay(omittable(displayId)(id, 'Écran de retour') ?? null))
  ipcMain.handle('screens:setMirror', (_e, ids: unknown) => windows.setMirrorDisplays(list(displayId, 64)(ids, 'Écrans miroirs')))
}
