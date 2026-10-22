import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { subscribeLatest } from '../src/preload/subscribeLatest'
import type { Api, OutputApi } from '../src/shared/api'

type Listener = (event: unknown, payload: unknown) => void
const bridge = vi.hoisted(() => ({
  listeners: new Map<string, Set<(event: unknown, payload: unknown) => void>>(),
  expose: vi.fn(),
  invoke: vi.fn().mockResolvedValue(undefined)
}))
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: bridge.expose },
  ipcRenderer: {
    invoke: bridge.invoke,
    on(channel: string, listener: Listener) {
      const listeners = bridge.listeners.get(channel) ?? new Set<Listener>()
      listeners.add(listener)
      bridge.listeners.set(channel, listeners)
    },
    removeListener(channel: string, listener: Listener) { bridge.listeners.get(channel)?.delete(listener) }
  }
}))

function bus(): { on: (channel: string, listener: Listener) => void; emit: (payload: unknown) => void; registrations: () => number } {
  const listeners: Listener[] = []
  return {
    on: (_channel, listener) => { listeners.push(listener) },
    emit: (payload) => { for (const listener of [...listeners]) listener({ sender: 'not exposed to callbacks' }, payload) },
    registrations: () => listeners.length
  }
}

describe('preload state subscriptions', () => {
  it('captures before mount, replays only the newest state and continues live delivery', () => {
    const source = bus()
    const state = subscribeLatest<{ text: string }>(source, 'state')
    source.emit({ text: 'Premier' })
    source.emit({ text: 'Dernier' })
    const receive = vi.fn()
    const stop = state.subscribe(receive)
    expect(receive.mock.calls).toEqual([[{ text: 'Dernier' }]])
    source.emit({ text: 'En direct' })
    expect(receive.mock.calls).toEqual([[{ text: 'Dernier' }], [{ text: 'En direct' }]])
    stop()
    source.emit({ text: 'Pendant le démontage' })
    expect(receive).toHaveBeenCalledTimes(2)
    const remounted = vi.fn()
    state.subscribe(remounted)
    expect(remounted).toHaveBeenCalledWith({ text: 'Pendant le démontage' })
    expect(source.registrations()).toBe(1)
  })

  it('distinguishes no received state from explicit null or undefined', () => {
    const source = bus()
    const state = subscribeLatest<string | null | undefined>(source, 'state')
    const empty = vi.fn()
    state.subscribe(empty)
    expect(empty).not.toHaveBeenCalled()
    source.emit(null)
    const cleared = vi.fn()
    state.subscribe(cleared)
    expect(cleared.mock.calls).toEqual([[null]])
    source.emit(undefined)
    const unspecified = vi.fn()
    state.subscribe(unspecified)
    expect(unspecified.mock.calls).toEqual([[undefined]])
  })

  it('keeps separate subscription identities and supports a StrictMode cleanup/remount', () => {
    const source = bus()
    const state = subscribeLatest<string>(source, 'state')
    source.emit('Visible')
    const receive = vi.fn()
    const first = state.subscribe(receive)
    first()
    first()
    const second = state.subscribe(receive)
    const third = state.subscribe(receive)
    expect(receive).toHaveBeenCalledTimes(3)
    second()
    source.emit('Suivant')
    expect(receive).toHaveBeenCalledTimes(4)
    expect(receive).toHaveBeenLastCalledWith('Suivant')
    third()
    source.emit('Sans abonné')
    expect(receive).toHaveBeenCalledTimes(4)
    expect(source.registrations()).toBe(1)
  })

  it('clears retained state without emitting a fake value or detaching live subscribers', () => {
    const source = bus()
    const state = subscribeLatest<string>(source, 'state')
    const receive = vi.fn()
    state.subscribe(receive)
    source.emit('Ancien')
    state.clear()
    const late = vi.fn()
    state.subscribe(late)
    expect(late).not.toHaveBeenCalled()
    expect(receive).toHaveBeenCalledTimes(1)
    source.emit('Nouveau')
    expect(receive).toHaveBeenLastCalledWith('Nouveau')
    expect(late).toHaveBeenCalledWith('Nouveau')
  })

  it('removes a failed replay subscription and respects unsubscribe during delivery', () => {
    const source = bus()
    const state = subscribeLatest<string>(source, 'state')
    source.emit('Initial')
    const failure = vi.fn(() => { throw new Error('Callback failed') })
    expect(() => state.subscribe(failure)).toThrow('Callback failed')
    const second = vi.fn()
    let stopSecond = (): void => undefined
    state.subscribe(() => stopSecond())
    stopSecond = state.subscribe(second)
    source.emit('Suivant')
    expect(second).toHaveBeenCalledTimes(1)
    expect(failure).toHaveBeenCalledTimes(1)
  })
})

describe('state channels exposed by the real preload', () => {
  let api: Api
  const emit = (channel: string, payload: unknown): void => {
    for (const listener of [...(bridge.listeners.get(channel) ?? [])]) listener({ sender: 'private IPC event' }, payload)
  }

  beforeEach(async () => {
    vi.resetModules()
    bridge.listeners.clear()
    bridge.expose.mockClear()
    await import('../src/preload')
    api = bridge.expose.mock.calls[0][1] as Api
  })

  it('retains all nine state channels from preload creation', () => {
    expect(bridge.listeners.size).toBe(9)
    emit('projection:update', { kind: 'image', src: 'media://m/42' })
    emit('projection:background', { scrim: 0.3 })
    emit('projection:theme', { name: 'custom:a1', vars: { '--accent': '#114488' } })
    emit('projection:referenceStyle', { preset: 'capsule', position: 'top-right', size: 'large', version: 'text', transform: 'none', colors: 'theme' })
    emit('projection:timerStyle', { countdown: { preset: 'neon', size: 'large', showLabel: false } })
    emit('projection:churchBrand', { name: 'Église de la Grâce', logoMediaId: 6, logoSrc: 'media://m/6', display: 'both', position: 'top-left', size: 'large', showOnHome: false })
    emit('return:timer', { text: '09:58' })
    emit('return:content', null)
    emit('return:background', { scrim: 0.7 })
    const update = vi.fn(), background = vi.fn(), theme = vi.fn(), timer = vi.fn(), content = vi.fn(), returnBackground = vi.fn(), referenceStyle = vi.fn(), timerStyle = vi.fn(), churchBrand = vi.fn()
    api.projection.onUpdate(update)
    api.projection.onBackground(background)
    api.projection.onTheme(theme)
    api.projection.onReferenceStyle(referenceStyle)
    api.projection.onTimerStyle(timerStyle)
    api.projection.onChurchBrand(churchBrand)
    api.returnScreen.onTimer(timer)
    api.returnScreen.onContent(content)
    api.returnScreen.onBackground(returnBackground)
    expect(update.mock.calls).toEqual([[{ kind: 'image', src: 'media://m/42' }]])
    expect(background.mock.calls).toEqual([[{ scrim: 0.3 }]])
    expect(theme.mock.calls).toEqual([[{ name: 'custom:a1', vars: { '--accent': '#114488' } }]])
    expect(referenceStyle.mock.calls).toEqual([[{ preset: 'capsule', position: 'top-right', size: 'large', version: 'text', transform: 'none', colors: 'theme' }]])
    expect(timerStyle.mock.calls).toEqual([[{ countdown: { preset: 'neon', size: 'large', showLabel: false } }]])
    expect(churchBrand.mock.calls).toEqual([[{ name: 'Église de la Grâce', logoMediaId: 6, logoSrc: 'media://m/6', display: 'both', position: 'top-left', size: 'large', showOnHome: false }]])
    expect(timer.mock.calls).toEqual([[{ text: '09:58' }]])
    expect(content.mock.calls).toEqual([[null]])
    expect(returnBackground.mock.calls).toEqual([[{ scrim: 0.7 }]])
  })

  it('never replays a video command and unsubscribes live commands', () => {
    emit('projection:control', { action: 'toggle' })
    const receive = vi.fn()
    const stop = api.projection.onControl(receive)
    expect(receive).not.toHaveBeenCalled()
    emit('projection:control', { action: 'toggle' })
    expect(receive.mock.calls).toEqual([[{ action: 'toggle' }]])
    stop()
    emit('projection:control', { action: 'toggle' })
    expect(receive).toHaveBeenCalledTimes(1)
  })

  it('does not restore stale pastor content after a newer room projection', () => {
    emit('return:content', { kind: 'text', text: 'Ancien message pasteur' })
    emit('projection:update', { kind: 'text', text: 'Projection actuelle' })
    // ReturnView subscribes to the room mirror, then dedicated pastor content.
    const payload = vi.fn()
    api.projection.onUpdate(payload)
    api.returnScreen.onContent(payload)
    expect(payload.mock.calls).toEqual([[{ kind: 'text', text: 'Projection actuelle' }]])
  })

  it('retains newer dedicated pastor content, including an explicit clear', () => {
    emit('projection:update', { kind: 'text', text: 'Assemblée' })
    emit('return:content', { kind: 'text', text: 'Pasteur' })
    const payload = vi.fn()
    api.projection.onUpdate(payload)
    api.returnScreen.onContent(payload)
    expect(payload).toHaveBeenLastCalledWith({ kind: 'text', text: 'Pasteur' })
    emit('return:content', null)
    expect(payload).toHaveBeenLastCalledWith(null)
    const remounted = vi.fn()
    api.projection.onUpdate(remounted)
    api.returnScreen.onContent(remounted)
    expect(remounted).toHaveBeenLastCalledWith(null)
  })
})

describe('erreurs IPC transmises par le preload', () => {
  let api: Api

  beforeEach(async () => {
    vi.resetModules()
    bridge.listeners.clear()
    bridge.expose.mockClear()
    bridge.invoke.mockReset()
    bridge.invoke.mockResolvedValue(undefined)
    await import('../src/preload')
    api = bridge.expose.mock.calls[0][1] as Api
  })

  it('retire l’enveloppe anglaise d’Electron et garde le message français du main', async () => {
    bridge.invoke.mockRejectedValueOnce(new Error("Error invoking remote method 'polls:start': Error: La question du sondage est vide."))
    const rejet = api.polls.start({ question: '', options: [] } as never)
    await expect(rejet).rejects.toThrow(Error)
    await expect(rejet).rejects.toHaveProperty('message', 'La question du sondage est vide.')
    expect(bridge.invoke).toHaveBeenCalledWith('polls:start', { question: '', options: [] })
  })

  it('retire aussi l’enveloppe sans préfixe « Error: », sur les émetteurs de projection', async () => {
    bridge.invoke.mockRejectedValueOnce(new Error("Error invoking remote method 'projection:theme': Thème inconnu."))
    await expect(api.projection.setTheme({ name: 'x', vars: {} })).rejects.toHaveProperty('message', 'Thème inconnu.')
  })

  it('relance une Error même quand le rejet est une simple chaîne, et laisse passer les succès', async () => {
    bridge.invoke.mockRejectedValueOnce('disque plein')
    const rejet = api.settings.get()
    await expect(rejet).rejects.toBeInstanceOf(Error)
    await expect(rejet).rejects.toHaveProperty('message', 'disque plein')
    bridge.invoke.mockResolvedValueOnce([{ id: 1 }])
    await expect(api.bible.versions()).resolves.toEqual([{ id: 1 }])
  })

  it('ne garde qu’un seul appel direct à ipcRenderer.invoke dans le preload', () => {
    const source = readFileSync(resolve(__dirname, '../src/preload/index.ts'), 'utf8')
    expect(source.match(/ipcRenderer\.invoke\(/g)).toHaveLength(1)
  })
})

describe('restricted preload of the output windows', () => {
  let exposed: Record<string, Record<string, unknown>>
  const argv = process.argv

  beforeEach(async () => {
    vi.resetModules()
    bridge.listeners.clear()
    bridge.expose.mockClear()
    bridge.invoke.mockClear()
    const { OUTPUT_WINDOW_ARGUMENT } = await import('../src/shared/api')
    // Comme additionalArguments côté main : l'argument arrive dans process.argv du renderer.
    process.argv = [...argv, OUTPUT_WINDOW_ARGUMENT]
    try {
      await import('../src/preload')
    } finally {
      process.argv = argv
    }
    exposed = bridge.expose.mock.calls[0][1] as Record<string, Record<string, unknown>>
  })

  it('exposes only live subscriptions and the reads needed to display', () => {
    const shape = Object.fromEntries(Object.entries(exposed).map(([domain, methods]) => [domain, Object.keys(methods).sort()]))
    expect(shape).toEqual({
      projection: ['onBackground', 'onChurchBrand', 'onControl', 'onReferenceStyle', 'onTheme', 'onTimerStyle', 'onUpdate'],
      returnScreen: ['onBackground', 'onContent', 'onTimer'],
      settings: ['get'],
      media: ['list']
    })
  })

  it('keeps the state replay and the allowed reads working', async () => {
    const output = exposed as unknown as OutputApi
    for (const [channel, payload] of [['projection:update', { kind: 'black' }], ['return:content', null], ['return:timer', { text: '01:00' }]] as const) {
      for (const listener of [...(bridge.listeners.get(channel) ?? [])]) listener({}, payload)
    }
    const update = vi.fn(), content = vi.fn(), timer = vi.fn()
    output.projection.onUpdate(update)
    output.returnScreen.onContent(content)
    output.returnScreen.onTimer(timer)
    expect(update).toHaveBeenCalledWith({ kind: 'black' })
    expect(content).toHaveBeenCalledWith(null)
    expect(timer).toHaveBeenCalledWith({ text: '01:00' })
    await output.settings.get()
    await output.media.list('Tous')
    expect(bridge.invoke.mock.calls).toEqual([['settings:get'], ['media:list', 'Tous']])
  })
})
