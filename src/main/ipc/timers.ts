import { ipcMain } from 'electron'
import { createCountdownPreset, listCountdownPresets, removeCountdownPreset } from '../db'
import type { CountdownPresetDraft } from '../../shared/types'
import { anyNumber, object, positiveId, text } from './validate'

/** Compte à rebours enregistré : le dépôt exige un nom et borne durée et seuil d'alerte. */
export const countdownPresetDraft = object<CountdownPresetDraft>({
  name: text(1_000),
  durationSeconds: anyNumber,
  warningThresholdSeconds: anyNumber
})

export function registerTimersIpc(): void {
  ipcMain.handle('timers:list', () => listCountdownPresets())
  ipcMain.handle('timers:create', (_e, draft: unknown) => createCountdownPreset(countdownPresetDraft(draft, 'Compte à rebours')))
  ipcMain.handle('timers:remove', (_e, id: unknown) => removeCountdownPreset(positiveId(id, 'Identifiant du compte à rebours')))
}
