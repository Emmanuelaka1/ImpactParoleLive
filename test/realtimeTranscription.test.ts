// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  connectRealtimeTranscription,
  RealtimeTranscriptionError,
  type RealtimeTranscriptionCallbacks
} from '@/lib/realtimeTranscription'
import type { AiRealtimeTranscriptionToken } from '@shared/types'

class FakeChannel extends EventTarget {
  readyState: RTCDataChannelState = 'connecting'
  sent: string[] = []
  send(data: string): void { this.sent.push(data) }
  close(): void {
    if (this.readyState === 'closed') return
    this.readyState = 'closed'
    this.dispatchEvent(new Event('close'))
  }
  open(): void {
    this.readyState = 'open'
    this.dispatchEvent(new Event('open'))
  }
  receive(event: object | string): void {
    this.dispatchEvent(new MessageEvent('message', { data: typeof event === 'string' ? event : JSON.stringify(event) }))
  }
}

class FakePeer extends EventTarget {
  static last: FakePeer
  channel = new FakeChannel()
  connectionState: RTCPeerConnectionState = 'new'
  closed = false
  constructor() {
    super()
    FakePeer.last = this
  }
  createDataChannel(): FakeChannel { return this.channel }
  addTrack(): void {}
  async createOffer(): Promise<RTCSessionDescriptionInit> { return { type: 'offer', sdp: 'offer-sdp' } }
  async setLocalDescription(): Promise<void> {}
  async setRemoteDescription(): Promise<void> {
    if (this.closed) throw new DOMException('closed', 'InvalidStateError')
  }
  close(): void { this.closed = true }
  fail(state: RTCPeerConnectionState): void {
    this.connectionState = state
    this.dispatchEvent(new Event('connectionstatechange'))
  }
}

const token: AiRealtimeTranscriptionToken = {
  value: 'ek_test',
  expiresAt: 1_800_000_000,
  model: 'gpt-realtime-whisper',
  callsUrl: 'https://api.openai.com/v1/realtime/calls'
}

let now = 0
let frame: FrameRequestCallback | null = null
let signalLevel = 128
let audioClosed = 0
const trackStop = vi.fn()
const stream = {
  getTracks: () => [{ stop: trackStop }],
  getAudioTracks: () => [{ stop: trackStop }]
} as unknown as MediaStream

function callbacks(): RealtimeTranscriptionCallbacks & { [K in keyof RealtimeTranscriptionCallbacks]-?: ReturnType<typeof vi.fn> } {
  return { onState: vi.fn(), onPartial: vi.fn(), onFinal: vi.fn(), onLevel: vi.fn(), onError: vi.fn() }
}

/** Avance l'horloge et exécute l'image d'animation en attente (boucle de mesure). */
function step(at: number): void {
  now = at
  const next = frame
  frame = null
  next?.(at)
}

/** Parole de 1000 à 1300 ms puis silence : la détection locale envoie un commit à 1900 ms. */
function speakAndPause(): void {
  signalLevel = 200
  step(1000)
  step(1016)
  step(1300)
  signalLevel = 128
  step(1900)
}

describe('connectRealtimeTranscription', () => {
  beforeEach(() => {
    now = 0
    frame = null
    signalLevel = 128
    audioClosed = 0
    trackStop.mockClear()
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('RTCPeerConnection', FakePeer)
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => { frame = null })
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 201, statusText: 'Created', text: async () => 'answer-sdp' })))
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class {
        createAnalyser(): object {
          return { fftSize: 0, frequencyBinCount: 4, getByteTimeDomainData: (data: Uint8Array) => data.fill(signalLevel) }
        }
        createMediaStreamSource(): object { return { connect: () => undefined } }
        close(): Promise<void> { audioClosed += 1; return Promise.resolve() }
      }
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('mesure la latence d’une prise : commit, premier delta puis transcription finale', async () => {
    const cb = callbacks()
    await connectRealtimeTranscription(token, stream, cb)
    const channel = FakePeer.last.channel
    channel.open()
    expect(cb.onState).toHaveBeenCalledWith('live')

    speakAndPause()
    expect(channel.sent).toEqual([JSON.stringify({ type: 'input_audio_buffer.commit' })])
    channel.receive({ type: 'input_audio_buffer.committed', item_id: 'a' })
    now = 2000
    channel.receive({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'a', delta: 'Jean ' })
    expect(cb.onPartial).toHaveBeenLastCalledWith('Jean ')
    now = 2400
    channel.receive({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'a', transcript: 'Jean 3:16' })

    expect(cb.onFinal).toHaveBeenCalledWith('Jean 3:16', { itemId: 'a', firstDeltaMs: 700, finalMs: 1100, speechEndedAt: 1300 })
    expect(cb.onPartial).toHaveBeenLastCalledWith('')
  })

  it('conserve le premier delta reçu avant l’événement committed', async () => {
    const cb = callbacks()
    await connectRealtimeTranscription(token, stream, cb)
    const channel = FakePeer.last.channel
    channel.open()
    speakAndPause()

    now = 2000
    channel.receive({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'a', delta: 'Jean' })
    now = 2100
    channel.receive({ type: 'input_audio_buffer.committed', item_id: 'a' })
    now = 2400
    channel.receive({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'a', transcript: 'Jean 3:16' })

    expect(cb.onFinal).toHaveBeenCalledWith('Jean 3:16', expect.objectContaining({ firstDeltaMs: 700, finalMs: 1100 }))
  })

  it('libère micro, AudioContext, boucle et connexion quand le serveur ferme le canal', async () => {
    const cb = callbacks()
    const connection = await connectRealtimeTranscription(token, stream, cb)
    FakePeer.last.channel.open()
    expect(frame).not.toBeNull()

    FakePeer.last.channel.dispatchEvent(new Event('close'))

    expect(trackStop).toHaveBeenCalledOnce()
    expect(FakePeer.last.closed).toBe(true)
    expect(audioClosed).toBe(1)
    expect(frame).toBeNull()
    expect(cb.onLevel).toHaveBeenLastCalledWith(0)
    expect(cb.onState).toHaveBeenLastCalledWith('closed')
    connection.stop()
    expect(trackStop).toHaveBeenCalledOnce()
    expect(cb.onState).toHaveBeenCalledTimes(3) // connecting, live, closed
  })

  it('arrête une seule fois, même appelé deux fois', async () => {
    const cb = callbacks()
    const connection = await connectRealtimeTranscription(token, stream, cb)
    connection.stop()
    connection.stop()
    expect(trackStop).toHaveBeenCalledOnce()
    expect(audioClosed).toBe(1)
    expect(cb.onState).toHaveBeenCalledTimes(2) // connecting, closed
  })

  it('rejette une réponse SDP en erreur avec un code et libère le micro', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 401, statusText: 'Unauthorized', text: async () => JSON.stringify({ error: { message: 'Invalid key' } })
    })))
    const error = await connectRealtimeTranscription(token, stream, callbacks()).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(RealtimeTranscriptionError)
    expect(error).toMatchObject({ code: 'http', detail: 'Invalid key' })
    expect(trackStop).toHaveBeenCalledOnce()
    expect(FakePeer.last.closed).toBe(true)
    expect(audioClosed).toBe(0)
  })

  it('interrompt la négociation à la demande ou après le délai', async () => {
    const pending = vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
    vi.stubGlobal('fetch', pending)
    const controller = new AbortController()
    const aborted = connectRealtimeTranscription(token, stream, callbacks(), { signal: controller.signal })
    await vi.waitFor(() => expect(pending).toHaveBeenCalledOnce())
    controller.abort()
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' })
    expect(trackStop).toHaveBeenCalledOnce()

    const late = await connectRealtimeTranscription(token, stream, callbacks(), { timeoutMs: 5 }).catch((e: unknown) => e)
    expect(late).toMatchObject({ code: 'timeout' })
    expect(trackStop).toHaveBeenCalledTimes(2)
  })

  it('signale les erreurs serveur, les événements illisibles et la perte de connexion par code', async () => {
    const cb = callbacks()
    await connectRealtimeTranscription(token, stream, cb)
    const peer = FakePeer.last
    peer.channel.receive({ type: 'error', error: { message: 'Rate limit' } })
    peer.channel.receive('{pas du json')
    peer.fail('disconnected')
    expect(cb.onError.mock.calls.map(([error]) => [error.code, error.detail])).toEqual([
      ['server', 'Rate limit'],
      ['event_unreadable', ''],
      ['connection_failed', 'disconnected']
    ])
  })

  it('limite la fréquence du vumètre sans ralentir la détection de voix', async () => {
    const cb = callbacks()
    await connectRealtimeTranscription(token, stream, cb)
    FakePeer.last.channel.open()
    signalLevel = 200
    step(1000)
    step(1016)
    step(1032)
    expect(cb.onLevel.mock.calls.map(([level]) => level)).toEqual([0, 90])
  })
})
