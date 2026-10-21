import { parentPort, workerData } from 'node:worker_threads'
import { runBibleImportWorker, type BibleImportWorkerData } from './bibleImport'

// Thread d'import des Bibles embarquées, avec sa propre connexion SQLite : le thread principal
// d'Electron reste libre (fenêtres, IPC, direct) pendant le premier lancement.
runBibleImportWorker(workerData as BibleImportWorkerData, (message) => parentPort?.postMessage(message))
