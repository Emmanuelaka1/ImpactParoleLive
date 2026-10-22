import type { AiRealtimeTranscriptionToken } from '@shared/types'
import { levelFromTimeDomain, throttleLevel } from './levelMeter'

const VOICE_THRESHOLD = 0.018
const SILENCE_MS = 520
const MIN_SPEECH_MS = 220
/** Délai maximal de la négociation SDP : un réseau bloqué ne garde pas le micro ouvert. */
const SDP_TIMEOUT_MS = 15_000

/**
 * Codes d'erreur traduits par l'écran (clés `audio.realtimeError.*`).
 * `detail` porte seulement le texte brut renvoyé par OpenAI ou l'état WebRTC.
 */
export type RealtimeErrorCode = 'server' | 'http' | 'timeout' | 'connection_failed' | 'event_unreadable'

export class RealtimeTranscriptionError extends Error {
  constructor(readonly code: RealtimeErrorCode, readonly detail = '') {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'RealtimeTranscriptionError'
  }
}

export interface RealtimeLatencySample {
  itemId: string
  firstDeltaMs: number | null
  finalMs: number
  speechEndedAt: number
}

export interface RealtimeTranscriptionCallbacks {
  onState?: (state: 'connecting' | 'live' | 'closed') => void
  onPartial?: (text: string) => void
  onFinal: (text: string, sample: RealtimeLatencySample) => void
  onLevel?: (level: number) => void
  onError: (error: RealtimeTranscriptionError) => void
}

export interface RealtimeTranscriptionOptions {
  /** Interrompt la négociation (ex. « Arrêter le direct » pendant la connexion). */
  signal?: AbortSignal
  timeoutMs?: number
}

export interface RealtimeTranscriptionConnection {
  stop: () => void
}

interface CommitTiming {
  committedAt: number
  speechEndedAt: number
  firstDeltaAt?: number
}

interface ServerEvent {
  type?: string
  item_id?: string
  delta?: string
  transcript?: string
  error?: { message?: string }
}

function messageFromResponse(status: number, statusText: string, body: string): string {
  if (!body) return `${status} ${statusText}`.trim()
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string }; message?: string }
    return parsed.error?.message ?? parsed.message ?? body
  } catch {
    return body.slice(0, 500)
  }
}

/**
 * Ouvre une session de transcription WebRTC et découpe localement les prises
 * de parole. Le marqueur de fin provient du dernier niveau vocal détecté afin
 * que la latence inclue bien le délai de silence avant commit.
 * Toute fin (stop, fermeture côté serveur, échec de connexion) libère micro,
 * AudioContext, boucle de mesure et RTCPeerConnection.
 */
export async function connectRealtimeTranscription(
  token: AiRealtimeTranscriptionToken,
  stream: MediaStream,
  callbacks: RealtimeTranscriptionCallbacks,
  options: RealtimeTranscriptionOptions = {}
): Promise<RealtimeTranscriptionConnection> {
  callbacks.onState?.('connecting')
  const pc = new RTCPeerConnection()
  const channel = pc.createDataChannel('oai-events')
  const commits: CommitTiming[] = []
  const timings = new Map<string, CommitTiming>()
  const partials = new Map<string, string>()
  let stopped = false
  let meterFrame: number | null = null
  let audioContext: AudioContext | null = null
  let speaking = false
  let voiceFrames = 0
  let speechStartedAt = 0
  let lastVoiceAt = 0

  const teardown = (): void => {
    if (stopped) return
    stopped = true
    if (meterFrame != null) cancelAnimationFrame(meterFrame)
    meterFrame = null
    stream.getTracks().forEach((track) => track.stop())
    channel.close()
    pc.close()
    void audioContext?.close().catch(() => undefined)
    audioContext = null
  }

  // Chaque commit est associé, dans l'ordre, au premier élément serveur qui s'y rapporte.
  const claimTiming = (itemId: string): CommitTiming | undefined => {
    const claimed = timings.get(itemId)
    if (claimed) return claimed
    const timing = commits.shift()
    if (timing) timings.set(itemId, timing)
    return timing
  }

  const sendCommit = (speechEndedAt: number): void => {
    if (channel.readyState !== 'open') return
    const committedAt = performance.now()
    commits.push({ committedAt, speechEndedAt })
    channel.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
  }

  const handleEvent = (event: ServerEvent): void => {
    const now = performance.now()
    if (event.type === 'error') {
      callbacks.onError(new RealtimeTranscriptionError('server', event.error?.message ?? ''))
      return
    }
    if (event.type === 'input_audio_buffer.committed' && event.item_id) {
      claimTiming(event.item_id)
      return
    }
    if (event.type === 'conversation.item.input_audio_transcription.delta' && event.item_id) {
      // Un delta peut précéder « committed » : il réserve alors le commit en attente,
      // que l'événement « committed » suivant retrouve sans écraser firstDeltaAt.
      const timing = claimTiming(event.item_id)
      if (timing && timing.firstDeltaAt == null) timing.firstDeltaAt = now
      const text = `${partials.get(event.item_id) ?? ''}${event.delta ?? ''}`
      partials.set(event.item_id, text)
      callbacks.onPartial?.(text)
      return
    }
    if (event.type === 'conversation.item.input_audio_transcription.completed' && event.item_id) {
      const timing = claimTiming(event.item_id)
      const text = (event.transcript ?? partials.get(event.item_id) ?? '').trim()
      partials.delete(event.item_id)
      timings.delete(event.item_id)
      callbacks.onPartial?.('')
      if (!timing || !text) return
      const firstDeltaAt = timing.firstDeltaAt
      callbacks.onFinal(text, {
        itemId: event.item_id,
        firstDeltaMs: firstDeltaAt != null
          ? Math.max(0, Math.round(firstDeltaAt - timing.speechEndedAt))
          : null,
        finalMs: Math.max(0, Math.round(now - timing.speechEndedAt)),
        speechEndedAt: timing.speechEndedAt
      })
    }
  }

  channel.addEventListener('message', (message) => {
    try {
      handleEvent(JSON.parse(String(message.data)) as ServerEvent)
    } catch {
      callbacks.onError(new RealtimeTranscriptionError('event_unreadable'))
    }
  })
  channel.addEventListener('open', () => callbacks.onState?.('live'))
  channel.addEventListener('close', () => {
    // Fin de session côté serveur ou coupure SCTP : rien ne doit rester ouvert.
    if (stopped) return
    teardown()
    callbacks.onLevel?.(0)
    callbacks.onState?.('closed')
  })
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      callbacks.onError(new RealtimeTranscriptionError('connection_failed', pc.connectionState))
    }
  })

  for (const track of stream.getAudioTracks()) pc.addTrack(track, stream)

  const negotiation = new AbortController()
  const abortNegotiation = (): void => negotiation.abort()
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    negotiation.abort()
  }, options.timeoutMs ?? SDP_TIMEOUT_MS)
  if (options.signal?.aborted) negotiation.abort()
  else options.signal?.addEventListener('abort', abortNegotiation, { once: true })

  try {
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    const response = await fetch(token.callsUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token.value}`,
        'Content-Type': 'application/sdp'
      },
      body: offer.sdp,
      signal: negotiation.signal
    })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new RealtimeTranscriptionError('http', messageFromResponse(response.status, response.statusText, body))
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: await response.text() })
    // Arrêt, délai dépassé ou fermeture du canal pendant la négociation : ne rien ouvrir de plus.
    if (stopped || negotiation.signal.aborted) throw new DOMException('Négociation interrompue.', 'AbortError')

    const AudioContextCtor = window.AudioContext
    audioContext = new AudioContextCtor()
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 256
    audioContext.createMediaStreamSource(stream).connect(analyser)
    const levels = new Uint8Array(analyser.frequencyBinCount)
    // La détection de voix garde la cadence de l'image ; seul le vumètre est limité.
    const publishLevel = callbacks.onLevel ? throttleLevel(callbacks.onLevel) : null

    const monitor = (): void => {
      if (stopped) return
      analyser.getByteTimeDomainData(levels)
      const { rms, level } = levelFromTimeDomain(levels)
      publishLevel?.(level)
      const now = performance.now()
      if (rms >= VOICE_THRESHOLD) {
        voiceFrames += 1
        lastVoiceAt = now
        if (!speaking && voiceFrames >= 2) {
          speaking = true
          speechStartedAt = now
        }
      } else {
        voiceFrames = 0
        if (speaking && now - lastVoiceAt >= SILENCE_MS) {
          if (lastVoiceAt - speechStartedAt >= MIN_SPEECH_MS) sendCommit(lastVoiceAt)
          speaking = false
        }
      }
      meterFrame = requestAnimationFrame(monitor)
    }
    monitor()
  } catch (error) {
    teardown()
    if (timedOut) throw new RealtimeTranscriptionError('timeout')
    throw error
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abortNegotiation)
  }

  return {
    stop: () => {
      if (stopped) return
      if (speaking) sendCommit(lastVoiceAt || performance.now())
      teardown()
      callbacks.onLevel?.(0)
      callbacks.onState?.('closed')
    }
  }
}
