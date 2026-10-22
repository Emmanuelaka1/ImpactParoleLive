import { app, dialog, ipcMain } from 'electron'
import { join } from 'path'
import { writeFileSync } from 'fs'
import {
  adjustPollVote,
  closePollServerSession,
  deleteCurrentPollArchive,
  getPollServerState,
  pollExportContent,
  reopenPollServerSession,
  resetPollVotes,
  startPollServer,
  stopPollServer
} from '../pollServer'
import type { ActionResult, PollServerOption, PollServerStartRequest } from '../../shared/types'
import { anyNumber, integer, list, object, oneOf, text } from './validate'

/** Sondage à ouvrir : le serveur tronque la question et les options, et renumérote les doublons. */
export const pollStartRequest = object<PollServerStartRequest>({
  question: text(10_000),
  options: list(object<PollServerOption>({ id: anyNumber, label: text(10_000), votes: anyNumber }), 100)
})

const safeInteger = integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)

export function registerPollsIpc(): void {
  ipcMain.handle('polls:start', (_e, request: unknown) =>
    startPollServer(pollStartRequest(request, 'Sondage'), join(app.getPath('userData'), 'poll-archives'))
  )
  ipcMain.handle('polls:status', () => getPollServerState())
  ipcMain.handle('polls:close', () => closePollServerSession())
  ipcMain.handle('polls:reopen', () => reopenPollServerSession())
  ipcMain.handle('polls:stop', async () => { await stopPollServer() })
  ipcMain.handle('polls:adjustVote', (_e, optionId: unknown, delta: unknown) =>
    adjustPollVote(safeInteger(optionId, 'Option du sondage'), integer(-1_000_000, 1_000_000)(delta, 'Écart de votes')))
  ipcMain.handle('polls:reset', () => resetPollVotes())
  ipcMain.handle('polls:deleteArchive', () => deleteCurrentPollArchive())
  ipcMain.handle('polls:export', async (_e, rawFormat: unknown): Promise<ActionResult> => {
    const format = oneOf(['json', 'csv'] as const)(rawFormat, 'Format d’export')
    const exported = pollExportContent(format)
    const res = await dialog.showSaveDialog({
      title: 'Exporter les résultats du sondage',
      defaultPath: `sondage-${new Date().toISOString().slice(0, 10)}.${exported.extension}`,
      filters: [{
        name: exported.extension.toUpperCase(),
        extensions: [exported.extension]
      }]
    })
    if (res.canceled || !res.filePath) return { ok: false, message: 'Export annulé.' }
    writeFileSync(res.filePath, exported.content, 'utf8')
    return { ok: true, message: `Résultats exportés : ${res.filePath}` }
  })
}
