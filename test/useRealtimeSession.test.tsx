// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor, type RenderHookResult } from '@testing-library/react'
import {
  RealtimeTranscriptionError,
  type RealtimeTranscriptionCallbacks,
  type RealtimeTranscriptionOptions
} from '@/lib/realtimeTranscription'

const h = vi.hoisted(() => ({ token: vi.fn(), connect: vi.fn(), getUserMedia: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { ai: { createRealtimeTranscriptionToken: h.token } } }))
vi.mock('@/lib/realtimeTranscription', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/realtimeTranscription')>(),
  connectRealtimeTranscription: h.connect
}))

import { useRealtimeSession, type RealtimeSession, type RealtimeSessionOptions } from '@/operator/screens/audio/useRealtimeSession'

type Callbacks = Pick<RealtimeSessionOptions, 'onMicGranted' | 'onLevel' | 'onText' | 'onSpeechEnd'>

const trackStop = vi.fn()
const connectionStop = vi.fn()
const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream
const sample = { itemId: 'item', firstDeltaMs: 90, finalMs: 410, speechEndedAt: 1234 }

function setup(aiConfigured = true): RenderHookResult<RealtimeSession, unknown> & Callbacks {
  const callbacks: Callbacks = { onMicGranted: vi.fn(), onLevel: vi.fn(), onText: vi.fn(), onSpeechEnd: vi.fn() }
  const view = renderHook(() => useRealtimeSession({ aiConfigured, micConstraints: { echoCancellation: true }, ...callbacks }))
  return { ...view, ...callbacks }
}

/** Ouvre une session et rend les rappels transmis à la connexion WebRTC. */
async function openLive(view: RenderHookResult<RealtimeSession, unknown>): Promise<RealtimeTranscriptionCallbacks> {
  let received!: RealtimeTranscriptionCallbacks
  h.connect.mockImplementationOnce(async (_token, _stream, callbacks: RealtimeTranscriptionCallbacks) => {
    received = callbacks
    callbacks.onState?.('live')
    return { stop: connectionStop }
  })
  await act(() => view.result.current.start())
  return received
}

describe('useRealtimeSession — direct Realtime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.token.mockResolvedValue({ value: 'ek', expiresAt: 1, model: 'gpt-realtime-whisper', callsUrl: 'https://x' })
    h.getUserMedia.mockResolvedValue(stream)
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: h.getUserMedia } })
    Object.defineProperty(globalThis, 'RTCPeerConnection', { configurable: true, value: class {} })
  })
  afterEach(() => { Reflect.deleteProperty(globalThis, 'RTCPeerConnection') })

  it('ouvre le micro choisi, obtient un secret éphémère et passe en direct', async () => {
    const view = setup()
    expect(view.result.current.supported).toBe(true)
    await openLive(view)
    expect(h.getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: true } })
    expect(view.onMicGranted).toHaveBeenCalledOnce()
    expect(h.token).toHaveBeenCalledWith({ language: 'fr', delay: 'low' })
    expect(view.result.current.state).toBe('live')
    expect(view.result.current.busy).toBe(true)
  })

  it('transmet transcription provisoire, phrase finale, latence et niveau', async () => {
    const view = setup()
    const callbacks = await openLive(view)
    act(() => callbacks.onPartial?.('Jean trois'))
    expect(view.result.current.partial).toBe('Jean trois')
    act(() => callbacks.onLevel?.(42))
    expect(view.onLevel).toHaveBeenLastCalledWith(42)
    act(() => callbacks.onFinal('Jean 3:16', sample))
    expect(view.onSpeechEnd).toHaveBeenLastCalledWith(1234)
    expect(view.onText).toHaveBeenLastCalledWith('Jean 3:16')
    expect(view.result.current.latency).toEqual(sample)
  })

  it('libère tout à l’arrêt et ignore ensuite les rappels de la session close', async () => {
    const view = setup()
    const callbacks = await openLive(view)
    const options = h.connect.mock.calls[0][3] as RealtimeTranscriptionOptions
    act(() => view.result.current.stop())
    expect(connectionStop).toHaveBeenCalledOnce()
    expect(options.signal?.aborted).toBe(true)
    expect(view.result.current.state).toBe('idle')
    expect(view.onLevel).toHaveBeenLastCalledWith(0)
    expect(view.onSpeechEnd).toHaveBeenLastCalledWith(null)
    expect(view.result.current.error).toBeNull()

    act(() => { callbacks.onPartial?.('trop tard'); callbacks.onFinal('trop tard', sample) })
    expect(view.result.current.partial).toBe('')
    expect(view.onText).not.toHaveBeenCalled()
  })

  it('signale une fermeture par le serveur et une erreur de connexion', async () => {
    const view = setup()
    const first = await openLive(view)
    act(() => first.onState?.('closed'))
    expect(view.result.current.error).toEqual({ code: 'closed', detail: '' })
    expect(view.result.current.state).toBe('idle')

    const second = await openLive(view)
    expect(view.result.current.error).toBeNull()
    act(() => second.onError(new RealtimeTranscriptionError('server', 'quota')))
    expect(view.result.current.error).toEqual({ code: 'server', detail: 'quota' })
  })

  it('garde un refus du micro comme message brut et n’ouvre aucune connexion', async () => {
    h.getUserMedia.mockRejectedValueOnce(new Error('Permission refusée'))
    const view = setup()
    await act(() => view.result.current.start())
    expect(view.result.current.error).toEqual({ code: null, detail: 'Permission refusée' })
    expect(h.token).not.toHaveBeenCalled()
    expect(h.connect).not.toHaveBeenCalled()
  })

  it('referme le micro accordé après un arrêt pendant la demande de secret', async () => {
    let release!: (value: unknown) => void
    h.token.mockReturnValueOnce(new Promise((done) => { release = done }))
    const view = setup()
    let pending!: Promise<void>
    act(() => { pending = view.result.current.start() })
    await waitFor(() => expect(h.token).toHaveBeenCalledOnce())
    act(() => view.result.current.stop())
    await act(async () => { release({ value: 'ek' }); await pending })
    expect(trackStop).toHaveBeenCalledOnce()
    expect(h.connect).not.toHaveBeenCalled()
  })

  it('ne démarre pas sans OpenAI, sans WebRTC ou pendant une session', async () => {
    const offline = setup(false)
    await act(() => offline.result.current.start())
    expect(h.getUserMedia).not.toHaveBeenCalled()

    Reflect.deleteProperty(globalThis, 'RTCPeerConnection')
    const noWebRtc = setup()
    expect(noWebRtc.result.current.supported).toBe(false)
    await act(() => noWebRtc.result.current.start())
    expect(h.getUserMedia).not.toHaveBeenCalled()

    Object.defineProperty(globalThis, 'RTCPeerConnection', { configurable: true, value: class {} })
    const live = setup()
    await openLive(live)
    await act(() => live.result.current.start())
    expect(h.getUserMedia).toHaveBeenCalledOnce()
  })

  it('ferme la session à la fermeture de l’écran', async () => {
    const view = setup()
    await openLive(view)
    view.unmount()
    expect(connectionStop).toHaveBeenCalledOnce()
  })
})
