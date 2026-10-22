import { ipcMain } from 'electron'
import {
  clearAudioSuggestionHistory,
  listAudioSuggestionHistory,
  recordAudioSuggestions,
  updateAudioSuggestionStatus
} from '../db'
import type { AudioSuggestionDraft } from '../../shared/types'
import { finite, integer, list, object, oneOf, optional, positiveId, text } from './validate'

const STATUSES = ['detected', 'previewed', 'queued', 'projected', 'ignored'] as const

/** Suggestion IA Audio : le dépôt tronque les textes et ne garde que les 8 premières. */
export const audioSuggestionDrafts = list(object<AudioSuggestionDraft>({
  transcript: text(100_000),
  reference: text(1_000),
  versionCode: text(100),
  text: text(100_000),
  confidence: finite(),
  kind: oneOf(['explicit_reference', 'exact_fragment', 'keyword_match'] as const),
  matchedQuery: text(10_000)
}), 100)

export function registerAudioHistoryIpc(): void {
  ipcMain.handle('audioHistory:list', (_e, limit: unknown) =>
    listAudioSuggestionHistory(optional(integer(1, 100_000))(limit, 'Nombre de suggestions')))
  ipcMain.handle('audioHistory:record', (_e, items: unknown) =>
    recordAudioSuggestions(audioSuggestionDrafts(items, 'Suggestions IA Audio')))
  ipcMain.handle('audioHistory:updateStatus', (_e, id: unknown, status: unknown) =>
    updateAudioSuggestionStatus(positiveId(id, 'Identifiant de la suggestion'), oneOf(STATUSES)(status, 'Statut de la suggestion'))
  )
  ipcMain.handle('audioHistory:clear', () => clearAudioSuggestionHistory())
}
