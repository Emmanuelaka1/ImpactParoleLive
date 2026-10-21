import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import {
  connectRealtimeTranscription,
  RealtimeTranscriptionError,
  type RealtimeLatencySample,
  type RealtimeTranscriptionConnection
} from '@/lib/realtimeTranscription'
import type { RealtimeIssue } from './helpers'

export type RealtimeState = 'idle' | 'connecting' | 'live'

export interface RealtimeSessionOptions {
  aiConfigured: boolean
  micConstraints: MediaTrackConstraints
  /** Micro accordé : statut prêt et liste des micros relue. */
  onMicGranted: () => void
  /** Niveau micro mesuré pendant le direct (0 à l'arrêt). */
  onLevel: (level: number) => void
  /** Phrase transcrite définitivement. */
  onText: (text: string) => void
  /** Fin de parole de la dernière phrase (null : session terminée), pour mesurer les suggestions. */
  onSpeechEnd: (endedAt: number | null) => void
}

export interface RealtimeSession {
  state: RealtimeState
  /** Une session est en cours d'ouverture ou active. */
  busy: boolean
  /** WebRTC disponible dans ce navigateur. */
  supported: boolean
  /** Dernière fin anormale (erreur, fermeture serveur), gardée jusqu'au prochain direct. */
  error: RealtimeIssue | null
  /** Transcription provisoire de la phrase en cours. */
  partial: string
  latency: RealtimeLatencySample | null
  start: () => Promise<void>
  stop: () => void
}

/**
 * « Direct Realtime » : secret éphémère obtenu par le main puis transcription
 * WebRTC continue. Chaque ouverture est une tentative numérotée : un rappel d'une
 * tentative dépassée est ignoré, et toute fin (arrêt, erreur, fermeture serveur,
 * fermeture de l'écran) libère micro, connexion et négociation en cours.
 */
export function useRealtimeSession({
  aiConfigured,
  micConstraints,
  onMicGranted,
  onLevel,
  onText,
  onSpeechEnd
}: RealtimeSessionOptions): RealtimeSession {
  const [state, setState] = useState<RealtimeState>('idle')
  const [error, setError] = useState<RealtimeIssue | null>(null)
  const [partial, setPartial] = useState('')
  const [latency, setLatency] = useState<RealtimeLatencySample | null>(null)
  const connection = useRef<RealtimeTranscriptionConnection | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const attemptRef = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stop()
    }
  }, [])

  async function start(): Promise<void> {
    if (!mounted.current || !aiConfigured || state !== 'idle' || typeof RTCPeerConnection === 'undefined') return
    const attempt = ++attemptRef.current
    const abort = new AbortController()
    abortRef.current = abort
    let stream: MediaStream | null = null
    setError(null)
    setPartial('')
    setState('connecting')
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints })
      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      onMicGranted()
      const token = await api.ai.createRealtimeTranscriptionToken({ language: 'fr', delay: 'low' })
      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const next = await connectRealtimeTranscription(token, stream, {
        onState: (connectionState) => {
          if (attempt !== attemptRef.current) return
          if (connectionState === 'live') setState('live')
          // Fermeture non demandée (fin de session serveur, coupure) : tout est libéré.
          if (connectionState === 'closed') end({ code: 'closed', detail: '' })
        },
        onPartial: (text) => {
          if (attempt === attemptRef.current) setPartial(text)
        },
        onFinal: (text, sample) => {
          if (attempt !== attemptRef.current) return
          onSpeechEnd(sample.speechEndedAt)
          setLatency(sample)
          onText(text)
        },
        onLevel: (level) => {
          if (attempt === attemptRef.current) onLevel(level)
        },
        onError: (reason) => {
          if (attempt !== attemptRef.current) return
          end({ code: reason.code, detail: reason.detail })
        }
      }, { signal: abort.signal })
      // Une erreur pendant la connexion a déjà invalidé la tentative : on ferme aussi celle-ci.
      if (attempt !== attemptRef.current) {
        next.stop()
        return
      }
      connection.current?.stop()
      connection.current = next
    } catch (reason) {
      stream?.getTracks().forEach((track) => track.stop())
      if (attempt !== attemptRef.current) return
      end(reason instanceof RealtimeTranscriptionError
        ? { code: reason.code, detail: reason.detail }
        : { code: null, detail: (reason as Error).message })
    }
  }

  /** Fin du direct (arrêt, erreur ou fermeture serveur) : invalide la tentative et libère tout. */
  function end(issue: RealtimeIssue | null): void {
    attemptRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    connection.current?.stop()
    connection.current = null
    onSpeechEnd(null)
    setState('idle')
    setPartial('')
    onLevel(0)
    if (issue) setError(issue)
  }

  function stop(): void {
    end(null)
  }

  return {
    state,
    busy: state !== 'idle',
    supported: typeof RTCPeerConnection !== 'undefined',
    error,
    partial,
    latency,
    start,
    stop
  }
}
