import { dialog, ipcMain } from 'electron'
import { readFileSync } from 'fs'
import type { BibleImportController } from '../bibleImportService'
import {
  compareVerses,
  importBible,
  listBooks,
  listChapterVerses,
  listVersions,
  searchReference,
  searchVerses,
  type ImportVerse
} from '../db'
import type { ActionResult } from '../../shared/types'
import { integer, omittable, positiveId, text } from './validate'

/** Requête de recherche : le service la tronque ; la borne écarte seulement les envois aberrants. */
const query = text(10_000)
const versionId = omittable(positiveId)
const chapter = integer(1, 1_000)

export function registerBibleIpc(bibles: BibleImportController): void {
  ipcMain.handle('bible:versions', () => listVersions())
  ipcMain.handle('bible:importStatus', () => bibles.status())
  ipcMain.handle('bible:searchReference', (_e, q: unknown, version: unknown) =>
    searchReference(query(q, 'Recherche biblique'), versionId(version, 'Version biblique')))
  ipcMain.handle('bible:search', (_e, q: unknown, version: unknown) =>
    searchVerses(query(q, 'Recherche biblique'), versionId(version, 'Version biblique')))
  ipcMain.handle('bible:books', (_e, version: unknown) => listBooks(versionId(version, 'Version biblique')))
  ipcMain.handle('bible:chapterVerses', (_e, version: unknown, book: unknown, chapterNumber: unknown) =>
    listChapterVerses(
      positiveId(version, 'Version biblique'),
      positiveId(book, 'Livre biblique'),
      chapter(chapterNumber, 'Chapitre')
    )
  )
  ipcMain.handle('bible:compare', (_e, q: unknown) => compareVerses(query(q, 'Référence à comparer')))
  ipcMain.handle('bible:import', async (): Promise<ActionResult> => {
    const res = await dialog.showOpenDialog({ title: 'Importer une Bible (JSON)', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] })
    if (res.canceled || !res.filePaths[0]) return { ok: false, message: 'Import annulé.' }
    try {
      const data = JSON.parse(readFileSync(res.filePaths[0], 'utf8')) as { code: string; verses: ImportVerse[] }
      const n = importBible(data.code, data.verses)
      return { ok: true, message: `${n} versets importés (${data.code}).` }
    } catch (e) {
      return { ok: false, message: `Échec de l'import : ${(e as Error).message}` }
    }
  })
}
