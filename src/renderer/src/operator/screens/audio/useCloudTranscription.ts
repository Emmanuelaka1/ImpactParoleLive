import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { blobToBase64, preferredMimeType } from './helpers'

export interface CloudTranscriptionOptions {
  aiConfigured: boolean
  micConstraints: MediaTrackConstraints
  /** Micro accordé : statut prêt et liste des micros relue. */
  onMicGranted: () => void
  startMeter: (stream: MediaStream) => void
  stopMeter: () => void
  /** Texte transcrit d'un enregistrement. */
  onText: (text: string) => void
  /** Erreur affichée sur la ligne OpenAI ('' l'efface). */
  setError: (message: string) => void
}

export interface CloudTranscription {
  recording: boolean
  /** Autorisation micro demandée, enregistrement pas encore lancé. */
  opening: boolean
  /** Enregistrement envoyé à OpenAI, transcription en attente. */
  busy: boolean
  start: () => Promise<void>
  /** Arrête l'enregistrement, qui part alors en transcription (sauf écran fermé). */
  stop: () => void
  /** Capture en cours d'ouverture ou active : le micro est réservé. */
  isCapturing: () => boolean
}

/**
 * « Enregistrer OpenAI » : MediaRecorder, puis transcription du fichier par OpenAI.
 * Une autorisation micro accordée trop tard ou après la fermeture est refermée ;
 * fermer l'écran annule la capture sans l'envoyer.
 */
export function useCloudTranscription({
  aiConfigured,
  micConstraints,
  onMicGranted,
  startMeter,
  stopMeter,
  onText,
  setError
}: CloudTranscriptionOptions): CloudTranscription {
  const t = useT()
  const [recording, setRecording] = useState(false)
  const [opening, setOpening] = useState(false)
  const [busy, setBusy] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const attemptRef = useRef(0)
  const starting = useRef(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stop()
    }
  }, [])

  const transcribe = async (blob: Blob): Promise<void> => {
    if (!mounted.current || !blob.size) return
    setBusy(true)
    setError('')
    try {
      const audioBase64 = await blobToBase64(blob, t('audio.readError'))
      if (!mounted.current) return
      const res = await api.ai.transcribeAudio({ audioBase64, mimeType: blob.type || 'audio/webm' })
      if (mounted.current) onText(res.text)
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  const start = async (): Promise<void> => {
    if (!mounted.current || !aiConfigured || starting.current || recorder.current || recording || busy) return
    const attempt = ++attemptRef.current
    starting.current = true
    setOpening(true)
    setError('')
    let stream: MediaStream | null = null
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints })
      if (!mounted.current || attempt !== attemptRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const activeStream = stream
      onMicGranted()
      const mimeType = preferredMimeType()
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      chunks.current = []
      rec.ondataavailable = (e): void => {
        if (e.data.size > 0) chunks.current.push(e.data)
      }
      rec.onstop = (): void => {
        stopMeter()
        activeStream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' })
        chunks.current = []
        // Quitter l'écran annule la capture : ce n'est pas une demande d'envoi.
        if (mounted.current) void transcribe(blob)
      }
      recorder.current = rec
      rec.start()
      startMeter(stream)
      setRecording(true)
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop())
      if (!mounted.current || attempt !== attemptRef.current) return
      if (recorder.current) {
        recorder.current.onstop = null
        if (recorder.current.state !== 'inactive') recorder.current.stop()
        recorder.current = null
      }
      stopMeter()
      setRecording(false)
      setError((e as Error).message)
    } finally {
      if (attempt === attemptRef.current) {
        starting.current = false
        setOpening(false)
      }
    }
  }

  function stop(): void {
    attemptRef.current += 1
    starting.current = false
    setOpening(false)
    const rec = recorder.current
    if (rec && rec.state !== 'inactive') rec.stop()
    else stopMeter()
    recorder.current = null
    setRecording(false)
  }

  return {
    recording,
    opening,
    busy,
    start,
    stop,
    isCapturing: () => starting.current || recorder.current !== null
  }
}
