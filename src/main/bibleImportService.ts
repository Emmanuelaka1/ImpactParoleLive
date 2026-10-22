import type { BibleImportStatus } from '../shared/types'
import type { BibleImportPlan, BibleImportWorkerData, BibleImportWorkerMessage } from './bibleImport'

/** Ce que le processus principal utilise d'un worker_threads.Worker (remplaçable dans les tests). */
export interface BibleImportWorker {
  on(event: 'message', listener: (message: BibleImportWorkerMessage) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
  on(event: 'exit', listener: (exitCode: number) => void): unknown
  terminate(): Promise<number>
}

export interface BibleImportController {
  /** État courant, exposé au renderer (bible:importStatus). */
  status(): BibleImportStatus
  subscribe(listener: (status: BibleImportStatus) => void): () => void
  /** Lance le worker s'il reste des versions à importer ou un index à migrer (une seule fois). */
  start(): void
  /**
   * Demande l'arrêt après la version en cours (sa transaction se termine normalement) et
   * attend la fin du worker, donc la fermeture de sa connexion. Au-delà du délai, le worker
   * est interrompu : SQLite annule alors la transaction inachevée.
   */
  stop(): Promise<void>
  /** Fermeture de l'application : arrêt immédiat, la version en cours est reprise au prochain lancement. */
  terminate(): void
}

const STOP_TIMEOUT_MS = 15_000

export function createBibleImportController(
  plan: BibleImportPlan,
  createWorker: (data: BibleImportWorkerData) => BibleImportWorker,
  options: { stopTimeoutMs?: number } = {}
): BibleImportController {
  let status: BibleImportStatus = {
    state: plan.codes.length ? 'running' : 'done',
    done: 0,
    total: plan.codes.length,
    current: null,
    revision: 0
  }
  const listeners = new Set<(status: BibleImportStatus) => void>()
  const stopFlag = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT))
  let started = false
  let worker: BibleImportWorker | null = null
  let exited: Promise<void> = Promise.resolve()
  const failed: string[] = []
  // Migration seule de l'index plein texte (aucune version à importer) : l'interface reste
  // « done », mais un worker qui échoue hors de migrateBibleFtsLogged (ouverture de la base,
  // chargement du module, thread mort) doit quand même laisser une trace dans le journal.
  const migrationOnly = plan.codes.length === 0
  let finished = false
  let quitting = false

  const update = (patch: Partial<Omit<BibleImportStatus, 'revision'>>): void => {
    status = { ...status, ...patch, revision: status.revision + 1 }
    for (const listener of [...listeners]) listener(status)
  }
  const interrupt = (reason: unknown, log: (...data: unknown[]) => void = console.error): void => {
    if (status.state !== 'running') return
    log('[bibles] import interrompu, repris au prochain lancement :', reason)
    update({ state: 'error', current: null })
  }
  const fail = (reason: unknown): void => {
    if (!migrationOnly) return interrupt(reason)
    // Fin normale déjà reçue, ou fermeture de l'application (terminate) : rien à signaler.
    if (finished || quitting) return
    finished = true // une seule trace pour « error » suivi de « exit »
    // Arrêt demandé (stop, restauration d'une sauvegarde) : avertissement, pas une erreur.
    const log = Atomics.load(stopFlag, 0) !== 0 ? console.warn : console.error
    log("[bibles] migration de l'index plein texte interrompue, reprise au prochain lancement :", reason)
  }
  const onMessage = (message: BibleImportWorkerMessage): void => {
    switch (message.type) {
      case 'version-start':
        update({ current: message.code })
        break
      case 'version-failed':
        failed.push(message.code)
        update({ done: Math.min(status.total, status.done + 1), current: null })
        break
      case 'version-done':
        update({ done: Math.min(status.total, status.done + 1), current: null })
        break
      case 'done':
        finished = true
        // Une version en échec reste à importer : l'interface le signale au lieu de la dire prête.
        if (failed.length) console.error('[bibles] versions non importées, reprises au prochain lancement :', failed.join(', '))
        update({ state: failed.length ? 'error' : 'done', done: status.total, current: null })
        break
      case 'stopped':
        finished = true
        interrupt('arrêt demandé', console.warn)
        break
    }
  }

  return {
    status: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start() {
      // Ancien index plein texte : le worker le migre même quand aucune version n'est à importer
      // (état « done » : rien à signaler à l'interface pendant cette tâche de fond).
      if (started || (status.state !== 'running' && !plan.migrateFts)) return
      started = true
      let created: BibleImportWorker
      try {
        created = createWorker({ ...plan, stop: stopFlag })
      } catch (error) {
        fail(error)
        return
      }
      worker = created
      exited = new Promise((resolve) => {
        created.on('exit', (exitCode) => {
          worker = null
          fail(new Error(`worker arrêté (code ${exitCode}) avant la fin de l'import`))
          resolve()
        })
      })
      created.on('message', onMessage)
      created.on('error', (error) => fail(error))
    },
    async stop() {
      const running = worker
      if (!running) return
      Atomics.store(stopFlag, 0, 1)
      let timer: ReturnType<typeof setTimeout> | undefined
      const timedOut = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(true), options.stopTimeoutMs ?? STOP_TIMEOUT_MS)
      })
      const late = await Promise.race([exited.then(() => false), timedOut])
      clearTimeout(timer)
      if (late) {
        await running.terminate()
        await exited
      }
    },
    terminate() {
      quitting = true
      void worker?.terminate()
    }
  }
}
