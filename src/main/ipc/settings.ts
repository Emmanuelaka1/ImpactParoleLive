import { ipcMain } from 'electron'
import { getSettingsView, saveSettings } from '../db'
import type { AppSettingsView } from '../../shared/types'
import { anyNumber, boolean, finite, list, nullable, object, optional, text } from './validate'
import { customThemes } from './themeValidation'
import { referenceStyle } from './referenceStyleValidation'
import { timerStyle } from './timerStyleValidation'
import { churchBrand } from './churchBrandValidation'

const backgroundId = optional(nullable(finite()))
/** Voile : saveSettings le borne entre 0 et 1 (une valeur non finie retombe sur la valeur par défaut). */
const scrim = optional(anyNumber)

/**
 * Correctif partiel des réglages : chaque champ est facultatif mais typé. Les champs inconnus
 * sont ignorés (saveSettings ne les lit pas), et un champ absent ne remplace jamais la valeur
 * enregistrée.
 */
export const settingsPatch = object<Partial<AppSettingsView>>({
  appLanguage: optional(text(50)),
  bibleLanguage: optional(text(50)),
  defaultVersion: optional(text(200)),
  visibleBibleVersionCodes: optional(list(text(50), 500)),
  theme: optional(text(100)),
  projectionScreen: optional(text(100)),
  returnScreen: optional(nullable(text(100))),
  mediaFolder: optional(text(4_096)),
  defaultProjectionBackgroundId: backgroundId,
  defaultProjectionScrim: scrim,
  defaultHomeBackgroundId: backgroundId,
  defaultHomeScrim: scrim,
  defaultReturnBackgroundId: backgroundId,
  defaultReturnScrim: scrim,
  defaultReturnHomeBackgroundId: backgroundId,
  defaultReturnHomeScrim: scrim,
  verseLineBreak: optional(boolean),
  customThemes: optional(customThemes),
  // Style de la référence biblique : complet et validé (énumérations, #rrggbb, opacité 0–1).
  referenceStyle: optional(referenceStyle),
  // Styles de l'horloge, du minuteur pasteur et du compte à rebours : complets et validés.
  timerStyle: optional(timerStyle),
  // Identité de l'église : complète et validée (énumérations, nom borné, identifiant du logo).
  churchBrand: optional(churchBrand)
})

export function registerSettingsIpc(): void {
  ipcMain.handle('settings:get', () => getSettingsView())
  ipcMain.handle('settings:save', (_e, patch: unknown) => saveSettings(settingsPatch(patch, 'Réglages')))
}
