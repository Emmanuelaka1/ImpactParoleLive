/// <reference types="electron-vite/node" />
import createWorker from './bibleImportWorker?nodeWorker'
import type { BibleImportWorkerData } from './bibleImport'
import type { BibleImportWorker } from './bibleImportService'

/**
 * electron-vite construit bibleImportWorker.ts en module séparé (`?nodeWorker`) à côté de
 * out/main/index.js : même chemin relatif en dev, en build et dans app.asar, d'où Electron
 * charge aussi les worker_threads.
 */
export function createBibleImportWorker(workerData: BibleImportWorkerData): BibleImportWorker {
  return createWorker({ workerData })
}
