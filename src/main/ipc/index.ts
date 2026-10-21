import type { DatabaseSync } from 'node:sqlite'
import type { BibleImportController } from '../bibleImportService'
import type { WindowManager } from '../windows'
import { registerAiIpc } from './ai'
import { registerAudioHistoryIpc } from './audioHistory'
import { registerBackupIpc } from './backup'
import { registerBibleIpc } from './bible'
import { registerBroadcastIpc } from './broadcast'
import { registerCaptureIpc } from './capture'
import { registerDerouleIpc } from './deroule'
import { registerMediaIpc } from './media'
import { registerPollsIpc } from './polls'
import { registerProjectionIpc } from './projection'
import { registerScreensIpc } from './screens'
import { registerSettingsIpc } from './settings'
import { registerSongsIpc } from './songs'
import { registerTimersIpc } from './timers'
import { registerTtsIpc } from './tts'

export interface IpcDependencies {
  database: DatabaseSync
  bibles: BibleImportController
  windows: WindowManager
  /** Serveur Vite de développement (aucune relance après restauration). */
  rendererUrl?: string
}

/**
 * Enregistre tous les canaux `domaine:action` exposés par le preload. Chaque domaine valide
 * ses arguments à l'entrée (./validate) avant d'appeler SQLite, le disque ou un service.
 */
export function registerIpc({ database, bibles, windows, rendererUrl }: IpcDependencies): void {
  registerBibleIpc(bibles)
  registerSongsIpc()
  registerMediaIpc()
  registerAiIpc(database)
  registerTtsIpc()
  registerAudioHistoryIpc()
  registerPollsIpc()
  registerDerouleIpc()
  registerTimersIpc()
  registerSettingsIpc()
  registerBackupIpc({ bibles, rendererUrl })
  registerProjectionIpc(windows)
  registerCaptureIpc(windows)
  registerBroadcastIpc()
  registerScreensIpc(windows)
}
