// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor, type RenderHookResult } from '@testing-library/react'

const h = vi.hoisted(() => ({ transcribe: vi.fn(), getUserMedia: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { ai: { transcribeAudio: h.transcribe } } }))

import {
  useCloudTranscription,
  type CloudTranscription,
  type CloudTranscriptionOptions
} from '@/operator/screens/audio/useCloudTranscription'

type Callbacks = Pick<CloudTranscriptionOptions, 'onMicGranted' | 'startMeter' | 'stopMeter' | 'onText' | 'setError'>

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = []
  static isTypeSupported(type: string): boolean { return type === 'audio/webm' }
  state: RecordingState = 'inactive'
  mimeType = 'audio/webm'
  ondataavailable: ((event: BlobEvent) => void) | null = null
  onstop: (() => void) | null = null
  constructor(_stream: MediaStream, readonly options?: MediaRecorderOptions) { FakeMediaRecorder.instances.push(this) }
  start(): void { this.state = 'recording' }
  stop(): void { this.state = 'inactive'; this.onstop?.() }
  /** Simule un morceau d'audio reçu pendant l'enregistrement. */
  feed(content: string): void { this.ondataavailable?.({ data: new Blob([content], { type: 'audio/webm' }) } as BlobEvent) }
}

const trackStop = vi.fn()
const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream

function setup(aiConfigured = true): RenderHookResult<CloudTranscription, unknown> & Callbacks {
  const callbacks: Callbacks = { onMicGranted: vi.fn(), startMeter: vi.fn(), stopMeter: vi.fn(), onText: vi.fn(), setError: vi.fn() }
  const view = renderHook(() => useCloudTranscription({ aiConfigured, micConstraints: { noiseSuppression: true }, ...callbacks }))
  return { ...view, ...callbacks }
}

describe('useCloudTranscription — enregistrement transcrit par OpenAI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    FakeMediaRecorder.instances = []
    h.getUserMedia.mockResolvedValue(stream)
    h.transcribe.mockResolvedValue({ text: 'Jean 3:16', model: 'gpt-4o-transcribe' })
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: h.getUserMedia } })
    Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder })
  })

  it('enregistre avec le micro choisi puis transcrit à l’arrêt', async () => {
    const view = setup()
    await act(() => view.result.current.start())
    expect(h.getUserMedia).toHaveBeenCalledWith({ audio: { noiseSuppression: true } })
    expect(view.onMicGranted).toHaveBeenCalledOnce()
    expect(view.startMeter).toHaveBeenCalledWith(stream)
    expect(view.result.current.recording).toBe(true)
    expect(view.result.current.isCapturing()).toBe(true)
    const recorder = FakeMediaRecorder.instances[0]
    expect(recorder.options).toEqual({ mimeType: 'audio/webm' })

    recorder.feed('recorded-audio')
    act(() => view.result.current.stop())
    expect(view.stopMeter).toHaveBeenCalled()
    expect(trackStop).toHaveBeenCalledOnce()
    expect(view.result.current.isCapturing()).toBe(false)
    await waitFor(() => expect(view.onText).toHaveBeenCalledWith('Jean 3:16'))
    expect(h.transcribe).toHaveBeenCalledWith({ audioBase64: 'cmVjb3JkZWQtYXVkaW8=', mimeType: 'audio/webm' })
    expect(view.result.current.busy).toBe(false)
  })

  it('n’envoie rien pour un enregistrement vide', async () => {
    const view = setup()
    await act(() => view.result.current.start())
    act(() => view.result.current.stop())
    await act(async () => { await Promise.resolve() })
    expect(h.transcribe).not.toHaveBeenCalled()
  })

  it('réserve le micro dès la demande d’autorisation et refuse un second démarrage', async () => {
    let grant!: (value: MediaStream) => void
    h.getUserMedia.mockReturnValueOnce(new Promise((done) => { grant = done }))
    const view = setup()
    let pending!: Promise<void>
    act(() => { pending = view.result.current.start() })
    expect(view.result.current.opening).toBe(true)
    expect(view.result.current.isCapturing()).toBe(true)
    await act(() => view.result.current.start())
    expect(h.getUserMedia).toHaveBeenCalledOnce()
    await act(async () => { grant(stream); await pending })
    expect(view.result.current.opening).toBe(false)
    expect(view.result.current.recording).toBe(true)
  })

  it('referme une autorisation accordée après l’arrêt', async () => {
    let grant!: (value: MediaStream) => void
    h.getUserMedia.mockReturnValueOnce(new Promise((done) => { grant = done }))
    const view = setup()
    let pending!: Promise<void>
    act(() => { pending = view.result.current.start() })
    act(() => view.result.current.stop())
    await act(async () => { grant(stream); await pending })
    expect(trackStop).toHaveBeenCalledOnce()
    expect(FakeMediaRecorder.instances).toHaveLength(0)
  })

  it('signale un refus du micro et une transcription en échec', async () => {
    h.getUserMedia.mockRejectedValueOnce(new Error('Permission refusée'))
    const view = setup()
    await act(() => view.result.current.start())
    expect(view.setError).toHaveBeenLastCalledWith('Permission refusée')
    expect(view.result.current.recording).toBe(false)

    h.transcribe.mockRejectedValueOnce(new Error('Quota atteint'))
    await act(() => view.result.current.start())
    FakeMediaRecorder.instances[0].feed('audio')
    act(() => view.result.current.stop())
    await waitFor(() => expect(view.setError).toHaveBeenLastCalledWith('Quota atteint'))
    expect(view.result.current.busy).toBe(false)
  })

  it('ne démarre pas sans OpenAI configuré', async () => {
    const view = setup(false)
    await act(() => view.result.current.start())
    expect(h.getUserMedia).not.toHaveBeenCalled()
  })

  it('annule la capture sans l’envoyer à la fermeture de l’écran', async () => {
    const view = setup()
    await act(() => view.result.current.start())
    const recorder = FakeMediaRecorder.instances[0]
    recorder.feed('recorded-audio')
    view.unmount()
    await act(async () => { await Promise.resolve() })
    expect(recorder.state).toBe('inactive')
    expect(trackStop).toHaveBeenCalledOnce()
    expect(h.transcribe).not.toHaveBeenCalled()
  })
})
