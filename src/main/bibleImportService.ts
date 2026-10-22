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

  const update = (patch: Partial<Omit<BibleImportStatus, 'revision'>>): void => {
    status = { ...status, ...patch, revision: status.revision + 1 }
    for (const listener of [...listeners]) listener(status)
  }
  const interrupt = (reason: unknown, log: (...data: unknown[]) => void = console.error): void => {
    if (status.state !== 'running') return
    log('[bibles] import interrompu, repris au prochain lancement :', reason)
    update({ state: 'error', current: null })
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
        // Une version en échec reste à importer : l'interface le signale au lieu de la dire prête.
        if (failed.length) console.error('[bibles] versions non importées, reprises au prochain lancement :', failed.join(', '))
        update({ state: failed.length ? 'error' : 'done', done: status.total, current: null })
        break
      case 'stopped':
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
        interrupt(error)
        return
      }
      worker = created
      exited = new Promise((resolve) => {
        created.on('exit', (exitCode) => {
          worker = null
          interrupt(new Error(`worker arrêté (code ${exitCode}) avant la fin de l'import`))
          resolve()
        })
      })
      created.on('message', onMessage)
      created.on('error', (error) => interrupt(error))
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
      void worker?.terminate()
    }
  }
}
