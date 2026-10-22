import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'

/** Sous-ensemble de l'API Web Speech utilisé ici (absente des types DOM de TypeScript). */
interface SpeechRecognitionResultEventLike {
  resultIndex: number
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error?: string; message?: string }) => void) | null
  start: () => void
  stop: () => void
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

/** Reconnaissance du navigateur, lue une fois au chargement du module (null si absente). */
const SpeechRec: SpeechRecognitionConstructor | null = (typeof window !== 'undefined'
  && ((window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition)) || null

export interface SpeechRecognitionOptions {
  /** Segments reconnus d'un même résultat, concaténés. */
  onText: (text: string) => void
  /** Service réseau Web Speech indisponible (code « network ») : un repli est possible. */
  onNetworkError: () => void
}

export interface SpeechRecognition {
  supported: boolean
  listening: boolean
  /** Code Web Speech brut (« network », « not-allowed »…) ou message ; traduit au rendu. */
  error: string
  start: () => void
  stop: () => void
}

/**
 * Écoute continue en français par Web Speech. Les rappels sont lus au moment de
 * l'événement, dans le dernier rendu (et non celui où l'écoute a démarré) : la bascule
 * vers OpenAI voit ainsi le statut IA arrivé après le clic. L'écoute s'arrête à la
 * fermeture de l'écran.
 */
export function useSpeechRecognition(options: SpeechRecognitionOptions): SpeechRecognition {
  const t = useT()
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  const latest = useRef(options)
  latest.current = options

  useEffect(() => () => { recognition.current?.stop() }, [])

  const start = (): void => {
    if (!SpeechRec) return
    setError('')
    const r = new SpeechRec()
    r.lang = 'fr-FR'; r.continuous = true; r.interimResults = false
    r.onresult = (e): void => {
      let s = ''
      for (let i = e.resultIndex; i < e.results.length; i++) s += e.results[i][0].transcript
      latest.current.onText(s)
    }
    r.onend = (): void => setListening(false)
    r.onerror = (e): void => {
      setListening(false)
      // Le code Web Speech brut est gardé (« network » pilote le repli) et traduit au rendu.
      const code = e.error || e.message || t('audio.browserSpeechUnknown')
      setError(code)
      // Electron peut exposer Web Speech alors que son service réseau n'est pas
      // utilisable. Continuer avec OpenAI évite un arrêt immédiat trompeur.
      if (code === 'network') latest.current.onNetworkError()
    }
    try {
      r.start(); recognition.current = r; setListening(true)
    } catch (e) {
      setListening(false)
      setError((e as Error).message || t('audio.browserSpeechUnknown'))
    }
  }

  const stop = (): void => { recognition.current?.stop(); setListening(false); setError('') }

  return { supported: SpeechRec !== null, listening, error, start, stop }
}
