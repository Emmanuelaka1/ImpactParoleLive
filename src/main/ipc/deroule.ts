import { ipcMain } from 'electron'
import {
  createDerouleFromTemplate,
  currentDeroule,
  duplicateDerouleService,
  getCurrentService,
  getDerouleDocument,
  getDerouleLibrary,
  removeDerouleTemplate,
  saveDeroule,
  saveDerouleTemplate,
  selectDerouleService
} from '../db'
import type { DerouleItem } from '../../shared/types'
import { list, optional, positiveId, record, text } from './validate'

/**
 * Éléments du déroulé : le dépôt les valide en détail (shared/deroule, partagé avec le mode
 * navigateur) ; l'entrée IPC borne seulement la liste et la forme de chaque élément.
 */
const derouleItems = (value: unknown, label: string): DerouleItem[] =>
  list(record, 5_000)(value, label) as unknown as DerouleItem[]
/** Nom de culte ou de modèle : le dépôt impose ensuite 1 à 120 caractères utiles. */
const name = text(1_000)

export function registerDerouleIpc(): void {
  ipcMain.handle('deroule:current', () => currentDeroule())
  ipcMain.handle('deroule:document', () => getDerouleDocument())
  ipcMain.handle('deroule:save', (_e, items: unknown, serviceId: unknown) =>
    saveDeroule(derouleItems(items, 'Déroulé'), optional(positiveId)(serviceId, 'Identifiant du culte')))
  ipcMain.handle('deroule:library', () => getDerouleLibrary())
  ipcMain.handle('deroule:selectService', (_e, id: unknown) => selectDerouleService(positiveId(id, 'Identifiant du culte')))
  ipcMain.handle('deroule:duplicateService', (_e, title: unknown) => duplicateDerouleService(name(title, 'Titre du culte')))
  ipcMain.handle('deroule:saveTemplate', (_e, templateName: unknown) => saveDerouleTemplate(name(templateName, 'Nom du modèle')))
  ipcMain.handle('deroule:createFromTemplate', (_e, templateId: unknown, title: unknown) =>
    createDerouleFromTemplate(positiveId(templateId, 'Identifiant du modèle'), name(title, 'Titre du culte')))
  ipcMain.handle('deroule:removeTemplate', (_e, id: unknown) => removeDerouleTemplate(positiveId(id, 'Identifiant du modèle')))
  ipcMain.handle('service:current', () => getCurrentService())
}
