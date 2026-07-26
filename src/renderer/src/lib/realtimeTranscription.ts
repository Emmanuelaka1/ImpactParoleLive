import type { AiRealtimeTranscriptionToken } from '@shared/types'

const VOICE_THRESHOLD = 0.018
const SILENCE_MS = 520
const MIN_SPEECH_MS = 220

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
  onError: (message: string) => void
}

export interface RealtimeTranscriptionConnection {
  stop: () => void
}

interface CommitTiming {
  committedAt: number
  speechEndedAt: number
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
 */
export async function connectRealtimeTranscription(
  token: AiRealtimeTranscriptionToken,
  stream: MediaStream,
  callbacks: RealtimeTranscriptionCallbacks
): Promise<RealtimeTranscriptionConnection> {
  callbacks.onState?.('connecting')
  const pc = new RTCPeerConnection()
  const channel = pc.createDataChannel('oai-events')
  const commits: CommitTiming[] = []
  const timings = new Map<string, CommitTiming & { firstDeltaAt?: number }>()
  const partials = new Map<string, string>()
  let stopped = false
  let meterFrame: number | null = null
  let audioContext: AudioContext | null = null
  let speaking = false
  let voiceFrames = 0
  let speechStartedAt = 0
  let lastVoiceAt = 0

  const sendCommit = (speechEndedAt: number): void => {
    if (channel.readyState !== 'open') return
    const committedAt = performance.now()
    commits.push({ committedAt, speechEndedAt })
    channel.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
  }

  const handleEvent = (event: ServerEvent): void => {
    const now = performance.now()
    if (event.type === 'error') {
      callbacks.onError(event.error?.message ?? 'Erreur OpenAI Realtime.')
      return
    }
    if (event.type === 'input_audio_buffer.committed' && event.item_id) {
      const timing = commits.shift()
      if (timing) timings.set(event.item_id, timing)
      return
    }
    if (event.type === 'conversation.item.input_audio_transcription.delta' && event.item_id) {
      const timing = timings.get(event.item_id) ?? commits[0]
      if (timing && !('firstDeltaAt' in timing)) {
        const enriched = { ...timing, firstDeltaAt: now }
        timings.set(event.item_id, enriched)
      }
      const text = `${partials.get(event.item_id) ?? ''}${event.delta ?? ''}`
      partials.set(event.item_id, text)
      callbacks.onPartial?.(text)
      return
    }
    if (event.type === 'conversation.item.input_audio_transcription.completed' && event.item_id) {
      const timing = timings.get(event.item_id) ?? commits.shift()
      const text = (event.transcript ?? partials.get(event.item_id) ?? '').trim()
      partials.delete(event.item_id)
      timings.delete(event.item_id)
      callbacks.onPartial?.('')
      if (!timing || !text) return
      const firstDeltaAt = (timing as CommitTiming & { firstDeltaAt?: number }).firstDeltaAt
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
      callbacks.onError('Événement OpenAI Realtime illisible.')
    }
  })
  channel.addEventListener('open', () => callbacks.onState?.('live'))
  channel.addEventListener('close', () => {
    if (!stopped) callbacks.onState?.('closed')
  })
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      callbacks.onError(`Connexion Realtime ${pc.connectionState}.`)
    }
  })

  for (const track of stream.getAudioTracks()) pc.addTrack(track, stream)

  try {
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    const response = await fetch(token.callsUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token.value}`,
        'Content-Type': 'application/sdp'
      },
      body: offer.sdp
    })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(`OpenAI Realtime : ${messageFromResponse(response.status, response.statusText, body)}`)
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: await response.text() })

    const AudioContextCtor = window.AudioContext
    audioContext = new AudioContextCtor()
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 256
    audioContext.createMediaStreamSource(stream).connect(analyser)
    const levels = new Uint8Array(analyser.frequencyBinCount)

    const monitor = (): void => {
      if (stopped) return
      analyser.getByteTimeDomainData(levels)
      let sum = 0
      for (const value of levels) {
        const normalized = (value - 128) / 128
        sum += normalized * normalized
      }
      const rms = Math.sqrt(sum / levels.length)
      callbacks.onLevel?.(Math.min(100, Math.round(rms * 160)))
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
    pc.close()
    stream.getTracks().forEach((track) => track.stop())
    throw error
  }

  return {
    stop: () => {
      if (stopped) return
      stopped = true
      if (speaking) sendCommit(lastVoiceAt || performance.now())
      if (meterFrame != null) cancelAnimationFrame(meterFrame)
      callbacks.onLevel?.(0)
      stream.getTracks().forEach((track) => track.stop())
      channel.close()
      pc.close()
      void audioContext?.close().catch(() => undefined)
      callbacks.onState?.('closed')
    }
  }
}
