import { dialog, ipcMain } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { parseOpenLyrics, toOpenLyrics } from '../openlyrics'
import {
  addSongToCollection,
  createCollection,
  createSong,
  getSong,
  getSongCollections,
  importSong,
  listCollections,
  listSongs,
  removeCollection,
  removeSong,
  renameCollection,
  reorderCollectionSongs,
  saveSong,
  setSongCollections,
  songsInCollection
} from '../db'
import type { ActionResult, SongDetail, SongSection } from '../../shared/types'
import { finite, list, nullable, object, omittable, optional, positiveId, text, type Validator } from './validate'

const MAX_IDS = 10_000
/**
 * Recherche dans les titres et les paroles : un extrait de paroles collé dans le champ doit
 * aboutir (à « aucun chant ») plutôt qu'à une erreur ; même borne que la recherche biblique.
 */
const query = text(10_000)
const title = text(1_000)
const name = text(500)
const ids = list(positiveId, MAX_IDS)

/** Section enregistrée : `order` est recalculé par saveSong (position dans la liste). */
const section: Validator<SongSection> = (value, label) => {
  const checked = object<{ type: string; order: number | undefined; lyrics: string }>({
    type: text(200),
    order: optional(finite()),
    lyrics: text(100_000)
  })(value, label)
  return { type: checked.type, order: checked.order ?? 0, lyrics: checked.lyrics }
}

/** Chant complet envoyé par l'éditeur : seuls les champs enregistrés sont recopiés. */
export const songDetail: Validator<SongDetail> = (value, label) => {
  const song = object<{ id: number; title: string; author: string | null | undefined; language: string | null | undefined; ccli: string | null | undefined; sections: SongSection[] }>({
    id: positiveId,
    title,
    author: optional(nullable(text(500))),
    language: optional(nullable(text(50))),
    ccli: optional(nullable(text(100))),
    sections: list(section, 500)
  })(value, label)
  return { ...song, author: song.author ?? null, language: song.language ?? null, ccli: song.ccli ?? null }
}

export function registerSongsIpc(): void {
  ipcMain.handle('songs:list', (_e, search: unknown) => listSongs(omittable(query)(search, 'Recherche de chants')))
  ipcMain.handle('songs:get', (_e, id: unknown) => getSong(positiveId(id, 'Identifiant du chant')))
  ipcMain.handle('songs:create', (_e, songTitle: unknown) => createSong(title(songTitle, 'Titre du chant')))
  ipcMain.handle('songs:save', (_e, song: unknown) => saveSong(songDetail(song, 'Chant')))
  ipcMain.handle('songs:remove', (_e, id: unknown) => removeSong(positiveId(id, 'Identifiant du chant')))
  /**
   * null signifie uniquement que l'opérateur a annulé la boîte de dialogue. Un fichier illisible,
   * non reconnu ou refusé par la base lève une erreur en français, affichée en rouge par la régie.
   */
  ipcMain.handle('songs:importFile', async (): Promise<SongDetail | null> => {
    const res = await dialog.showOpenDialog({ title: 'Importer un chant (OpenLyrics)', properties: ['openFile'], filters: [{ name: 'OpenLyrics', extensions: ['xml'] }] })
    if (res.canceled || !res.filePaths[0]) return null
    let xml: string
    try {
      xml = readFileSync(res.filePaths[0], 'utf8')
    } catch (error) {
      throw new Error(`Lecture du fichier impossible : ${(error as Error).message}`)
    }
    const parsed = parseOpenLyrics(xml)
    if (!parsed) throw new Error('Fichier OpenLyrics non reconnu : aucun chant (titre ou couplet) trouvé.')
    try {
      return importSong(parsed)
    } catch (error) {
      throw new Error(`Enregistrement du chant impossible : ${(error as Error).message}`)
    }
  })
  ipcMain.handle('songs:exportFile', async (_e, id: unknown): Promise<ActionResult> => {
    const song = getSong(positiveId(id, 'Identifiant du chant'))
    if (!song) return { ok: false, message: 'Chant introuvable.' }
    const safe = song.title.replace(/[^\p{L}\d ._-]/gu, '').trim() || 'chant'
    const res = await dialog.showSaveDialog({ title: 'Exporter le chant (OpenLyrics)', defaultPath: `${safe}.xml`, filters: [{ name: 'OpenLyrics', extensions: ['xml'] }] })
    if (res.canceled || !res.filePath) return { ok: false, message: 'Export annulé.' }
    writeFileSync(res.filePath, toOpenLyrics(song), 'utf8')
    return { ok: true, message: `Chant exporté : ${res.filePath}` }
  })
  ipcMain.handle('collections:list', () => listCollections())
  ipcMain.handle('collections:create', (_e, collectionName: unknown) => createCollection(name(collectionName, 'Nom du recueil')))
  ipcMain.handle('collections:rename', (_e, id: unknown, collectionName: unknown) =>
    renameCollection(positiveId(id, 'Identifiant du recueil'), name(collectionName, 'Nom du recueil')))
  ipcMain.handle('collections:remove', (_e, id: unknown) => removeCollection(positiveId(id, 'Identifiant du recueil')))
  ipcMain.handle('collections:songs', (_e, id: unknown) => songsInCollection(positiveId(id, 'Identifiant du recueil')))
  ipcMain.handle('songs:collections', (_e, id: unknown) => getSongCollections(positiveId(id, 'Identifiant du chant')))
  ipcMain.handle('songs:setCollections', (_e, id: unknown, collectionIds: unknown) =>
    setSongCollections(positiveId(id, 'Identifiant du chant'), ids(collectionIds, 'Recueils du chant')))
  ipcMain.handle('collections:add', (_e, collectionId: unknown, songId: unknown) =>
    addSongToCollection(positiveId(collectionId, 'Identifiant du recueil'), positiveId(songId, 'Identifiant du chant')))
  ipcMain.handle('collections:reorder', (_e, collectionId: unknown, songIds: unknown) =>
    reorderCollectionSongs(positiveId(collectionId, 'Identifiant du recueil'), ids(songIds, 'Ordre des chants')))
}
