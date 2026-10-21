import { useEffect, useRef, useState } from 'react'
import type { AudioSuggestionDraft, AudioSuggestionHistoryItem, AudioSuggestionStatus } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { detectReferences } from '@/lib/refdetect'
import { candidateAudioSearches, recentTranscriptWindow } from '@/lib/audioFragments'
import {
  audioSuggestionKey,
  mergeAudioHits,
  rankAudioSuggestions,
  type AudioSearchResult
} from '@/lib/audioSuggestions'
import { addToDeroule, derouleErrorKey } from '@/lib/deroule'
import type { Stage } from '../../stage'

/** Pause (ms) après la dernière modification du texte avant de relancer la détection. */
const DETECTION_DELAY_MS = 600

export interface AudioSuggestions {
  /** Suggestions de la session, avec leur statut (détecté, aperçu, projeté…). */
  hits: AudioSuggestionHistoryItem[]
  history: AudioSuggestionHistoryItem[]
  historyBusy: boolean
  historyError: string
  /** Délais fin de parole → suggestion (50 derniers), en ms. */
  latencies: number[]
  /** Fin de parole d'une phrase transcrite (null = rien en attente). */
  markSpeechEnd: (endedAt: number | null) => void
  preview: (hit: AudioSuggestionHistoryItem) => void
  project: (hit: AudioSuggestionHistoryItem) => void
  queue: (hit: AudioSuggestionHistoryItem) => Promise<void>
  ignore: (hit: AudioSuggestionHistoryItem) => Promise<void>
  /** Efface tout l'historique, après confirmation. */
  clear: () => Promise<void>
}

/**
 * Suggestions bibliques de la transcription : à chaque pause, les références citées
 * en dernier et les fragments prononcés sont cherchés dans la Bible embarquée, classés,
 * puis historisés une seule fois par référence/version et par session. Le texte
 * projeté vient toujours de la Bible et exige une validation humaine.
 */
export function useAudioSuggestions(transcript: string, stage: Stage): AudioSuggestions {
  const t = useT()
  const [hits, setHits] = useState<AudioSuggestionHistoryItem[]>([])
  const [history, setHistory] = useState<AudioSuggestionHistoryItem[]>([])
  const [historyBusy, setHistoryBusy] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [latencies, setLatencies] = useState<number[]>([])
  const lastRankedSignature = useRef('')
  // Une ligne d'historique par référence/version et par session : statut et id conservés.
  const recordedByKey = useRef(new Map<string, AudioSuggestionHistoryItem>())
  const recordingKeys = useRef(new Set<string>())
  const historyGeneration = useRef(0)
  const pendingSpeechEnd = useRef<number | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    void (async () => {
      setHistoryBusy(true)
      setHistoryError('')
      try {
        setHistory(await api.audioHistory.list(100))
      } catch (error) {
        setHistoryError((error as Error).message)
      } finally {
        setHistoryBusy(false)
      }
    })()
  }, [])

  /**
   * Historise seulement les références/versions nouvelles, puis affiche les lignes
   * connues (statut Projeté/Ignoré conservé). Le résultat est appliqué même si une
   * nouvelle saisie a relancé la détection entre-temps : les lignes écrites en base
   * restent visibles.
   */
  const recordSuggestions = async (ranked: AudioSuggestionDraft[]): Promise<void> => {
    const generation = historyGeneration.current
    const known = recordedByKey.current
    const fresh = ranked.filter((draft) => {
      const key = audioSuggestionKey(draft)
      return !known.has(key) && !recordingKeys.current.has(key)
    })
    fresh.forEach((draft) => recordingKeys.current.add(audioSuggestionKey(draft)))
    let recorded: AudioSuggestionHistoryItem[] = []
    try {
      if (fresh.length) recorded = await api.audioHistory.record(fresh)
    } finally {
      fresh.forEach((draft) => recordingKeys.current.delete(audioSuggestionKey(draft)))
    }
    if (!mounted.current || generation !== historyGeneration.current) return
    recorded.forEach((item) => known.set(audioSuggestionKey(item), item))
    if (recorded.length) setHistory((previous) => [...recorded.slice().reverse(), ...previous].slice(0, 100))
    const current = ranked
      .map((draft) => known.get(audioSuggestionKey(draft)))
      .filter((item): item is AudioSuggestionHistoryItem => !!item)
    setHits((previous) => mergeAudioHits(current, previous))
  }

  // Détection (déclenchée à chaque pause de frappe/transcription) → validation via la vraie Bible.
  useEffect(() => {
    let cancelled = false
    const id = setTimeout(async () => {
      const cleanTranscript = transcript.trim()
      if (cleanTranscript.length < 6) {
        lastRankedSignature.current = ''
        setHits([])
        return
      }
      // Seule la fin récente est relue : la transcription s'allonge pendant toute la
      // prédication, et les références anciennes sont déjà historisées.
      const recent = recentTranscriptWindow(cleanTranscript)
      // Les 8 références citées en dernier, dans l'ordre du texte (detectReferences regroupe par forme reconnue).
      const refs = detectReferences(recent).sort((a, b) => a.index - b.index).slice(-8)
      const fragments = candidateAudioSearches(recent).slice(0, 3)
      // Références explicites + fragments prononcés → recherches indépendantes en parallèle.
      const searches = [
        ...refs.map((ref) => ({ source: 'reference' as const, query: ref.reference })),
        ...fragments.map((query) => ({ source: 'fragment' as const, query }))
      ]
      try {
        const results = await Promise.all(searches.map(async (search) => {
          const verses = await api.bible.search(search.query)
          return verses.slice(0, 2).map((result): AudioSearchResult => ({ ...search, result }))
        }))
        if (cancelled) return
        const ranked = rankAudioSuggestions(recent, results.flat())
        if (!ranked.length) return
        if (pendingSpeechEnd.current != null) {
          const latency = Math.max(0, Math.round(performance.now() - pendingSpeechEnd.current))
          setLatencies((previous) => [...previous.slice(-49), latency])
          pendingSpeechEnd.current = null
        }
        const signature = ranked.map(audioSuggestionKey).join('|')
        if (signature === lastRankedSignature.current) return
        lastRankedSignature.current = signature
        await recordSuggestions(ranked)
      } catch (error) {
        // Un enregistrement refusé sera retenté à la prochaine pause.
        lastRankedSignature.current = ''
        if (!cancelled) setHistoryError((error as Error).message)
      }
    }, DETECTION_DELAY_MS)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [transcript])

  const markStatus = async (h: AudioSuggestionHistoryItem, status: AudioSuggestionStatus): Promise<void> => {
    const apply = (next: AudioSuggestionHistoryItem): void => {
      setHits((items) => items.map((item) => item.id === h.id ? next : item))
      setHistory((items) => items.map((item) => item.id === h.id ? next : item))
      // La détection suivante réaffiche la ligne de la session avec ce statut.
      const key = audioSuggestionKey(next)
      if (recordedByKey.current.get(key)?.id === h.id) recordedByKey.current.set(key, next)
    }
    apply({ ...h, status })
    try {
      const updated = await api.audioHistory.updateStatus(h.id, status)
      if (updated && mounted.current) apply(updated)
    } catch (error) {
      setHistoryError((error as Error).message)
    }
  }

  const preview = (h: AudioSuggestionHistoryItem): void => {
    const title = `${h.reference} · ${h.versionCode}`
    stage.preview({ title, text: h.text }, { kind: 'verse', text: h.text, reference: title })
    void markStatus(h, 'previewed')
  }

  const project = (h: AudioSuggestionHistoryItem): void => {
    const title = `${h.reference} · ${h.versionCode}`
    stage.go({ kind: 'verse', text: h.text, reference: title }, { title, text: h.text })
    void markStatus(h, 'projected')
  }

  const queue = async (h: AudioSuggestionHistoryItem): Promise<void> => {
    try {
      await addToDeroule(`${h.reference} (${h.versionCode})`, 'verse', {
        kind: 'verse',
        text: h.text,
        reference: `${h.reference} · ${h.versionCode}`
      })
    } catch (reason) {
      setHistoryError(t(derouleErrorKey(reason, 'core.addPlanError')))
      return
    }
    await markStatus(h, 'queued')
  }

  const clear = async (): Promise<void> => {
    if (!window.confirm(t('audio.clearConfirm'))) return
    try {
      await api.audioHistory.clear()
      historyGeneration.current += 1
      recordedByKey.current.clear()
      setHistory([])
      setHits([])
      lastRankedSignature.current = ''
    } catch (error) {
      setHistoryError((error as Error).message)
    }
  }

  return {
    hits,
    history,
    historyBusy,
    historyError,
    latencies,
    markSpeechEnd: (endedAt) => { pendingSpeechEnd.current = endedAt },
    preview,
    project,
    queue,
    ignore: (h) => markStatus(h, 'ignored'),
    clear
  }
}
