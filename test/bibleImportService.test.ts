import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBibleImportController, type BibleImportWorker } from '../src/main/bibleImportService'
import type { BibleImportPlan, BibleImportWorkerData } from '../src/main/bibleImport'
import type { BibleImportStatus } from '../src/shared/types'

/** Faux worker_threads.Worker : les tests émettent eux-mêmes messages, erreurs et sortie. */
class FakeWorker extends EventEmitter {
  terminate = vi.fn(async () => {
    this.emit('exit', 1)
    return 1
  })
}

const plan: BibleImportPlan = { dbFile: 'profil/impactparolelive.db', biblesDir: 'ressources/bibles', codes: ['LSG', 'KJV'] }

describe('import des Bibles en tâche de fond (processus principal)', () => {
  let worker: FakeWorker
  let received: BibleImportWorkerData | null
  const createWorker = vi.fn((data: BibleImportWorkerData): BibleImportWorker => {
    received = data
    return worker
  })

  beforeEach(() => {
    worker = new FakeWorker()
    received = null
    createWorker.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('has nothing to do, and starts no worker, when every bundled version is loaded', () => {
    const controller = createBibleImportController({ ...plan, codes: [] }, createWorker)
    expect(controller.status()).toEqual({ state: 'done', done: 0, total: 0, current: null, revision: 0 })
    controller.start()
    expect(createWorker).not.toHaveBeenCalled()
    return expect(controller.stop()).resolves.toBeUndefined()
  })

  it('starts the worker for an old full-text index even with no version to import, without showing an import', () => {
    const controller = createBibleImportController({ ...plan, codes: [], migrateFts: true }, createWorker)
    expect(controller.status()).toEqual({ state: 'done', done: 0, total: 0, current: null, revision: 0 })
    controller.start()
    controller.start()
    expect(createWorker).toHaveBeenCalledTimes(1)
    expect(received).toMatchObject({ codes: [], migrateFts: true })
    worker.emit('message', { type: 'done' })
    worker.emit('exit', 0)
    // Une tâche de fond invisible : ni erreur ni progression signalées à l'interface.
    expect(controller.status()).toMatchObject({ state: 'done', done: 0, total: 0 })
    expect(console.error).not.toHaveBeenCalled()
  })

  it.each([
    ['a worker error', (target: FakeWorker) => target.emit('error', new Error('base verrouillée'))],
    ['an unexpected worker exit', (target: FakeWorker) => target.emit('exit', 1)]
  ])('logs a full-text index migration cut short by %s, without showing an error', (_label, fail) => {
    const controller = createBibleImportController({ ...plan, codes: [], migrateFts: true }, createWorker)
    controller.start()
    fail(worker)
    // Une sortie qui suit l'erreur ne produit pas de seconde trace.
    worker.emit('exit', 1)
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('migration'), expect.any(Error))
    expect(controller.status()).toEqual({ state: 'done', done: 0, total: 0, current: null, revision: 0 })
  })

  it('logs a full-text index migration whose worker cannot be created', () => {
    const controller = createBibleImportController({ ...plan, codes: [], migrateFts: true }, () => {
      throw new Error('fichier du worker absent')
    })
    controller.start()
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('migration'), expect.any(Error))
    expect(controller.status()).toMatchObject({ state: 'done', revision: 0 })
  })

  it('only warns when a requested stop cuts a full-text index migration short', async () => {
    vi.useFakeTimers()
    const controller = createBibleImportController({ ...plan, codes: [], migrateFts: true }, createWorker, { stopTimeoutMs: 1000 })
    controller.start()
    const stopping = controller.stop()
    await vi.advanceTimersByTimeAsync(1000)
    await stopping
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(console.error).not.toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('migration'), expect.any(Error))
    expect(controller.status().state).toBe('done')
  })

  it('logs nothing when the application quits during a full-text index migration', () => {
    const controller = createBibleImportController({ ...plan, codes: [], migrateFts: true }, createWorker)
    controller.start()
    controller.terminate()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(console.error).not.toHaveBeenCalled()
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('reports the progress of each version, then the end, to every subscriber', () => {
    const controller = createBibleImportController(plan, createWorker)
    expect(controller.status()).toMatchObject({ state: 'running', done: 0, total: 2, current: null })
    const seen: BibleImportStatus[] = []
    const unsubscribe = controller.subscribe((status) => seen.push(status))
    controller.start()
    controller.start()
    expect(createWorker).toHaveBeenCalledTimes(1)
    expect(received).toMatchObject(plan)
    expect(received?.stop).toBeInstanceOf(Int32Array)
    expect(received?.stop.buffer).toBeInstanceOf(SharedArrayBuffer)

    worker.emit('message', { type: 'version-start', code: 'LSG' })
    worker.emit('message', { type: 'version-done', code: 'LSG', count: 31102 })
    worker.emit('message', { type: 'version-start', code: 'KJV' })
    expect(controller.status()).toMatchObject({ state: 'running', done: 1, total: 2, current: 'KJV' })
    worker.emit('message', { type: 'version-done', code: 'KJV', count: null })
    worker.emit('message', { type: 'done' })
    worker.emit('exit', 0)

    expect(controller.status()).toEqual({ state: 'done', done: 2, total: 2, current: null, revision: 5 })
    expect(seen.map((status) => [status.state, status.done, status.current, status.revision])).toEqual([
      ['running', 0, 'LSG', 1],
      ['running', 1, null, 2],
      ['running', 1, 'KJV', 3],
      ['running', 2, null, 4],
      ['done', 2, null, 5]
    ])
    unsubscribe()
    worker.emit('message', { type: 'version-start', code: 'WEB' })
    expect(seen).toHaveLength(5)
    expect(console.error).not.toHaveBeenCalled()
  })

  it('ends in error, rather than ready, when a version could not be imported', () => {
    const controller = createBibleImportController(plan, createWorker)
    controller.start()
    worker.emit('message', { type: 'version-start', code: 'LSG' })
    worker.emit('message', { type: 'version-failed', code: 'LSG' })
    expect(controller.status()).toMatchObject({ state: 'running', done: 1, current: null })
    worker.emit('message', { type: 'version-start', code: 'KJV' })
    worker.emit('message', { type: 'version-done', code: 'KJV', count: 31102 })
    worker.emit('message', { type: 'done' })
    worker.emit('exit', 0)
    expect(controller.status()).toMatchObject({ state: 'error', done: 2, total: 2, current: null })
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[bibles]'), 'LSG')
  })

  it.each([
    ['a worker error', (target: FakeWorker) => target.emit('error', new Error('module introuvable'))],
    ['an unexpected worker exit', (target: FakeWorker) => target.emit('exit', 1)]
  ])('marks the import as interrupted after %s', (_label, fail) => {
    const controller = createBibleImportController(plan, createWorker)
    controller.start()
    worker.emit('message', { type: 'version-start', code: 'LSG' })
    fail(worker)
    expect(controller.status()).toMatchObject({ state: 'error', done: 0, current: null })
    expect(console.error).toHaveBeenCalledTimes(1)
    // Une sortie qui suit l'erreur ne change plus rien.
    worker.emit('exit', 1)
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('marks the import as interrupted when the worker cannot be created', () => {
    const controller = createBibleImportController(plan, () => { throw new Error('fichier du worker absent') })
    controller.start()
    expect(controller.status()).toMatchObject({ state: 'error', revision: 1 })
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[bibles]'), expect.any(Error))
  })

  it('stops after the current version and waits for the worker to close its connection', async () => {
    const controller = createBibleImportController(plan, createWorker)
    controller.start()
    let stopped = false
    const stopping = controller.stop().then(() => { stopped = true })
    expect(Atomics.load(received!.stop, 0)).toBe(1)
    await Promise.resolve()
    expect(stopped).toBe(false)
    worker.emit('message', { type: 'stopped' })
    worker.emit('exit', 0)
    await stopping
    expect(worker.terminate).not.toHaveBeenCalled()
    expect(controller.status().state).toBe('error')
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('[bibles]'), 'arrêt demandé')
    // Le worker est terminé : un nouvel arrêt rend la main aussitôt.
    await expect(controller.stop()).resolves.toBeUndefined()
  })

  it('interrupts a worker that does not stop in time', async () => {
    vi.useFakeTimers()
    const controller = createBibleImportController(plan, createWorker, { stopTimeoutMs: 1000 })
    controller.start()
    const stopping = controller.stop()
    await vi.advanceTimersByTimeAsync(1000)
    await stopping
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('terminates the worker when the application quits', () => {
    const controller = createBibleImportController(plan, createWorker)
    controller.terminate()
    controller.start()
    controller.terminate()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })
})
