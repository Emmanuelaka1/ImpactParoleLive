import { memo, useContext, useEffect, useRef, useState } from 'react'
import type {
  AudioSuggestionDraft,
  AudioSuggestionHistoryItem,
  AudioSuggestionStatus
} from '@shared/types'
import { api } from '@/lib/api'
import { LangContext, useT } from '@/lib/i18n'
import { detectReferences } from '@/lib/refdetect'
import { candidateAudioSearches, recentTranscriptWindow } from '@/lib/audioFragments'
import {
  audioSuggestionKey,
  mergeAudioHits,
  rankAudioSuggestions,
  type AudioSearchResult
} from '@/lib/audioSuggestions'
import {
  connectRealtimeTranscription,
  RealtimeTranscriptionError,
  type RealtimeErrorCode,
  type RealtimeLatencySample,
  type RealtimeTranscriptionConnection
} from '@/lib/realtimeTranscription'
import { summarizeRealtimeLatencies } from '@/lib/realtimeLatency'
import { createLevelMeter, type LevelMeter } from '@/lib/levelMeter'
import { micConstraints, useMicPreferences } from '@/lib/micPreferences'
import { formatDateTime } from '@/lib/dateTime'
import { tabListKeyDown } from '@/lib/ariaTabs'
import { addToDeroule, derouleErrorKey } from '@/lib/deroule'
import type { Stage } from '../stage'
import EmptyState from '../EmptyState'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SpeechRec = (typeof window !== 'undefined' && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)) || null
const RESULT_VIEWS = ['suggestions', 'history'] as const

interface AudioInputDevice {
  deviceId: string
  label: string
}

type MicStatus = 'unknown' | 'ready' | 'blocked' | 'unsupported'
type ResultView = typeof RESULT_VIEWS[number]
type RealtimeState = 'idle' | 'connecting' | 'live'
/** Erreur Realtime gardée en code et traduite au rendu ; code null = message brut (micro, IPC). */
interface RealtimeIssue {
  code: RealtimeErrorCode | 'closed' | null
  detail: string
}

function preferredMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  return candidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? ''
}

function blobToBase64(blob: Blob, readError: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error(readError))
    reader.onload = () => {
      const value = String(reader.result ?? '')
      resolve(value.includes(',') ? value.split(',', 2)[1] : value)
    }
    reader.readAsDataURL(blob)
  })
}

/** Vumètre isolé : ses mises à jour (limitées par levelMeter) ne touchent que lui. */
const MicLevelMeter = memo(function MicLevelMeter({ level, label }: { level: number; label: string }): JSX.Element {
  return (
    <>
      <span className="micmeter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level}>
        <span style={{ width: `${level}%` }} />
      </span>
      <span className="micpct">{level}%</span>
    </>
  )
})

/** Carte commune aux onglets Suggestions et Historique (mêmes actions Aperçu, Déroulé, Projeter). */
function AudioHitCard({
  hit: h,
  variant,
  onPreview,
  onQueue,
  onIgnore,
  onProject
}: {
  hit: AudioSuggestionHistoryItem
  variant: 'suggestion' | 'history'
  onPreview: (hit: AudioSuggestionHistoryItem) => void
  onQueue: (hit: AudioSuggestionHistoryItem) => void
  onIgnore?: (hit: AudioSuggestionHistoryItem) => void
  onProject: (hit: AudioSuggestionHistoryItem) => void
}): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  const status = <span className={`audio-status status-${h.status}`}>{t(`audio.status.${h.status}`)}</span>
  return (
    <article className={`res ${variant === 'suggestion' ? 'audio-suggestion' : 'audio-history-item'} status-${h.status}`}>
      <div className="audio-suggestion-meta">
        <div className="r">{h.reference} — {h.versionCode}</div>
        {variant === 'suggestion' ? (
          <span className={`audio-confidence kind-${h.kind}`}>
            <i aria-hidden="true" className="ti ti-shield-check" /> {h.confidence}%
          </span>
        ) : (
          <time dateTime={h.createdAt}>{formatDateTime(h.createdAt, lang)}</time>
        )}
      </div>
      {variant === 'suggestion' ? (
        <div className="audio-evidence">
          <strong>{t(`audio.kind.${h.kind}`)}</strong>
          <span>{t('audio.matchedQuery')} « {h.matchedQuery} »</span>
        </div>
      ) : (
        <div className="audio-history-summary">
          <span className={`audio-confidence kind-${h.kind}`}>{h.confidence}%</span>
          <strong>{t(`audio.kind.${h.kind}`)}</strong>
          {status}
        </div>
      )}
      <div className="t">{h.text}</div>
      {variant === 'history' && <div className="audio-history-transcript" title={h.transcript}>{h.transcript}</div>}
      <div className="acts">
        {variant === 'suggestion' && status}
        <button className="btn icon-only" title={t('btn.preview')} aria-label={t('btn.preview')} onClick={() => onPreview(h)}><i aria-hidden="true" className="ti ti-eye" /></button>
        <button className="btn icon-only" title={t('btn.toDeroule')} aria-label={t('btn.toDeroule')} onClick={() => onQueue(h)}><i aria-hidden="true" className="ti ti-list-check" /></button>
        {onIgnore && <button className="btn icon-only" title={t('audio.ignore')} aria-label={t('audio.ignore')} onClick={() => onIgnore(h)}><i aria-hidden="true" className="ti ti-eye-off" /></button>}
        <button className="btn primary icon-only" title={t('btn.project')} aria-label={t('btn.project')} onClick={() => onProject(h)}><i aria-hidden="true" className="ti ti-device-tv" /></button>
      </div>
    </article>
  )
}

/**
 * Module IA audio (§7) — transcription en direct (Web Speech API si disponible, sinon saisie manuelle)
 * + détection de références bibliques. Le texte projeté provient **toujours** de la Bible embarquée
 * (récupéré par la recherche), jamais inventé (§7.6), et requiert une **validation humaine** (§7.5).
 */
export default function IAAudioScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [transcript, setTranscript] = useState('')
  const [listening, setListening] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [transcriptionModel, setTranscriptionModel] = useState('browser-only')
  const [realtimeModel, setRealtimeModel] = useState('browser-only')
  const [realtimeState, setRealtimeState] = useState<RealtimeState>('idle')
  const [realtimeError, setRealtimeError] = useState<RealtimeIssue | null>(null)
  const [realtimePartial, setRealtimePartial] = useState('')
  const [realtimeLatency, setRealtimeLatency] = useState<RealtimeLatencySample | null>(null)
  const [suggestionLatencies, setSuggestionLatencies] = useState<number[]>([])
  const [cloudRecording, setCloudRecording] = useState(false)
  const [cloudOpening, setCloudOpening] = useState(false)
  const [cloudBusy, setCloudBusy] = useState(false)
  const [cloudError, setCloudError] = useState('')
  const [browserSpeechError, setBrowserSpeechError] = useState('')
  const [audioInputs, setAudioInputs] = useState<AudioInputDevice[]>([])
  const [mic, updateMic] = useMicPreferences()
  const [micStatus, setMicStatus] = useState<MicStatus>('unknown')
  const [micError, setMicError] = useState('')
  const [micTesting, setMicTesting] = useState(false)
  const [micLevel, setMicLevel] = useState(0)
  const [hits, setHits] = useState<AudioSuggestionHistoryItem[]>([])
  const [resultView, setResultView] = useState<ResultView>('suggestions')
  const [history, setHistory] = useState<AudioSuggestionHistoryItem[]>([])
  const [historyBusy, setHistoryBusy] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const reco = useRef<any>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const cloudChunks = useRef<Blob[]>([])
  const selectedMicRef = useRef(mic.deviceId)
  const meterStream = useRef<MediaStream | null>(null)
  const testMeter = useRef<LevelMeter | null>(null)
  const recordingMeter = useRef<LevelMeter | null>(null)
  const lastRankedSignature = useRef('')
  // Une ligne d'historique par référence/version et par session : statut et id conservés.
  const recordedByKey = useRef(new Map<string, AudioSuggestionHistoryItem>())
  const recordingKeys = useRef(new Set<string>())
  const historyGeneration = useRef(0)
  const realtimeConnection = useRef<RealtimeTranscriptionConnection | null>(null)
  const realtimeAbort = useRef<AbortController | null>(null)
  const realtimeAttempt = useRef(0)
  const pendingSpeechEnd = useRef<number | null>(null)
  const mounted = useRef(true)
  const cloudAttempt = useRef(0)
  const cloudStarting = useRef(false)
  const micTestAttempt = useRef(0)

  const refreshHistory = async (): Promise<void> => {
    setHistoryBusy(true)
    setHistoryError('')
    try {
      setHistory(await api.audioHistory.list(100))
    } catch (error) {
      setHistoryError((error as Error).message)
    } finally {
      setHistoryBusy(false)
    }
  }

  useEffect(() => {
    void api.ai.status()
      .then((s) => {
        setAiConfigured(s.configured)
        setTranscriptionModel(s.transcriptionModel)
        setRealtimeModel(s.realtimeTranscriptionModel)
      })
      .catch((error) => { if (mounted.current) setCloudError((error as Error).message) })
    void refreshHistory()
  }, [])

  useEffect(() => { selectedMicRef.current = mic.deviceId }, [mic.deviceId])

  useEffect(() => {
    void refreshMics(false)
    const devices = navigator.mediaDevices
    const onDeviceChange = (): void => { void refreshMics(false) }
    devices?.addEventListener?.('devicechange', onDeviceChange)
    return () => devices?.removeEventListener?.('devicechange', onDeviceChange)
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
          setSuggestionLatencies((previous) => [...previous.slice(-49), latency])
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
    }, 600)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [transcript])

  const startListening = (): void => {
    if (!SpeechRec) return
    setBrowserSpeechError('')
    const r = new SpeechRec()
    r.lang = 'fr-FR'; r.continuous = true; r.interimResults = false
    r.onresult = (e: any): void => {
      let s = ''
      for (let i = e.resultIndex; i < e.results.length; i++) s += e.results[i][0].transcript
      setTranscript((prev) => `${prev} ${s}`.trim())
    }
    r.onend = (): void => setListening(false)
    r.onerror = (e: { error?: string; message?: string }): void => {
      setListening(false)
      // Le code Web Speech brut est gardé (« network » pilote le repli) et traduit au rendu.
      const error = e.error || e.message || t('audio.browserSpeechUnknown')
      setBrowserSpeechError(error)
      // Electron peut exposer Web Speech alors que son service réseau n'est pas
      // utilisable. Continuer avec OpenAI évite un arrêt immédiat trompeur.
      if (error === 'network' && aiConfigured && !cloudRecording && !cloudBusy) {
        void startCloudRecording()
      }
    }
    try {
      r.start(); reco.current = r; setListening(true)
    } catch (e) {
      setListening(false)
      setBrowserSpeechError((e as Error).message || t('audio.browserSpeechUnknown'))
    }
  }
  const stopListening = (): void => { reco.current?.stop(); setListening(false); setBrowserSpeechError('') }
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      reco.current?.stop()
      stopRealtime()
      stopCloudRecording()
      stopMicTest()
    }
  }, [])

  const appendTranscript = (s: string): void => {
    const clean = s.replace(/\s+/g, ' ').trim()
    if (!clean) return
    setTranscript((prev) => `${prev} ${clean}`.replace(/\s+/g, ' ').trim())
  }

  const startCloudRecording = async (): Promise<void> => {
    if (!mounted.current || !aiConfigured || cloudStarting.current || recorder.current || cloudRecording || cloudBusy || realtimeState !== 'idle') return
    const attempt = ++cloudAttempt.current
    cloudStarting.current = true
    setCloudOpening(true)
    setCloudError('')
    let stream: MediaStream | null = null
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(mic) })
      if (!mounted.current || attempt !== cloudAttempt.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const activeStream = stream
      setMicStatus('ready')
      void refreshMics(false)
      const mimeType = preferredMimeType()
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      cloudChunks.current = []
      rec.ondataavailable = (e): void => {
        if (e.data.size > 0) cloudChunks.current.push(e.data)
      }
      rec.onstop = (): void => {
        stopRecordingMeter()
        activeStream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(cloudChunks.current, { type: rec.mimeType || 'audio/webm' })
        cloudChunks.current = []
        // Leaving the screen cancels the capture; it is not a request to upload.
        if (mounted.current) void transcribeBlob(blob)
      }
      recorder.current = rec
      rec.start()
      startRecordingMeter(stream)
      setCloudRecording(true)
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop())
      if (!mounted.current || attempt !== cloudAttempt.current) return
      if (recorder.current) {
        recorder.current.onstop = null
        if (recorder.current.state !== 'inactive') recorder.current.stop()
        recorder.current = null
      }
      stopRecordingMeter()
      setCloudRecording(false)
      setCloudError((e as Error).message)
    } finally {
      if (attempt === cloudAttempt.current) {
        cloudStarting.current = false
        setCloudOpening(false)
      }
    }
  }

  function stopCloudRecording(): void {
    cloudAttempt.current += 1
    cloudStarting.current = false
    setCloudOpening(false)
    const rec = recorder.current
    if (rec && rec.state !== 'inactive') rec.stop()
    else stopRecordingMeter()
    recorder.current = null
    setCloudRecording(false)
  }

  async function startRealtime(): Promise<void> {
    if (!mounted.current || cloudStarting.current || recorder.current || !aiConfigured || realtimeState !== 'idle' || typeof RTCPeerConnection === 'undefined') return
    const attempt = ++realtimeAttempt.current
    const abort = new AbortController()
    realtimeAbort.current = abort
    let stream: MediaStream | null = null
    setRealtimeError(null)
    setRealtimePartial('')
    setRealtimeState('connecting')
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(mic) })
      if (attempt !== realtimeAttempt.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      setMicStatus('ready')
      void refreshMics(false)
      const token = await api.ai.createRealtimeTranscriptionToken({ language: 'fr', delay: 'low' })
      if (attempt !== realtimeAttempt.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const connection = await connectRealtimeTranscription(token, stream, {
        onState: (state) => {
          if (attempt !== realtimeAttempt.current) return
          if (state === 'live') setRealtimeState('live')
          // Fermeture non demandée (fin de session serveur, coupure) : tout est libéré.
          if (state === 'closed') endRealtime({ code: 'closed', detail: '' })
        },
        onPartial: (text) => {
          if (attempt === realtimeAttempt.current) setRealtimePartial(text)
        },
        onFinal: (text, sample) => {
          if (attempt !== realtimeAttempt.current) return
          pendingSpeechEnd.current = sample.speechEndedAt
          setRealtimeLatency(sample)
          appendTranscript(text)
        },
        onLevel: (level) => {
          if (attempt === realtimeAttempt.current) setMicLevel(level)
        },
        onError: (error) => {
          if (attempt !== realtimeAttempt.current) return
          endRealtime({ code: error.code, detail: error.detail })
        }
      }, { signal: abort.signal })
      // Une erreur pendant la connexion a déjà invalidé la tentative : on ferme aussi celle-ci.
      if (attempt !== realtimeAttempt.current) {
        connection.stop()
        return
      }
      realtimeConnection.current?.stop()
      realtimeConnection.current = connection
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop())
      if (attempt !== realtimeAttempt.current) return
      endRealtime(error instanceof RealtimeTranscriptionError
        ? { code: error.code, detail: error.detail }
        : { code: null, detail: (error as Error).message })
    }
  }

  /** Fin du direct (arrêt, erreur ou fermeture serveur) : invalide la tentative et libère tout. */
  function endRealtime(issue: RealtimeIssue | null): void {
    realtimeAttempt.current += 1
    realtimeAbort.current?.abort()
    realtimeAbort.current = null
    realtimeConnection.current?.stop()
    realtimeConnection.current = null
    pendingSpeechEnd.current = null
    setRealtimeState('idle')
    setRealtimePartial('')
    setMicLevel(0)
    if (issue) setRealtimeError(issue)
  }

  function stopRealtime(): void {
    endRealtime(null)
  }

  function stopRecordingMeter(): void {
    recordingMeter.current?.stop()
    recordingMeter.current = null
    setMicLevel(0)
  }

  function startRecordingMeter(stream: MediaStream): void {
    stopRecordingMeter()
    try {
      recordingMeter.current = createLevelMeter(stream, setMicLevel)
    } catch {
      // Le vumètre est accessoire : l'enregistrement continue sans lui.
      recordingMeter.current = null
    }
  }

  async function refreshMics(requestPermission: boolean): Promise<void> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setMicStatus('unsupported')
      setMicError(t('audio.micUnsupported'))
      return
    }
    setMicError('')
    try {
      if (requestPermission) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        stream.getTracks().forEach((track) => track.stop())
      }
      const devices = await navigator.mediaDevices.enumerateDevices()
      const audioDevices = devices.filter((device) => device.kind === 'audioinput')
      // Sans autorisation, le navigateur masque les libellés : le statut se déduit des
      // libellés bruts, pas des noms de repli traduits affichés ci-dessous.
      const labelled = audioDevices.some((device) => device.label.trim() !== '')
      const inputs = audioDevices.map((device, i) => ({
        deviceId: device.deviceId,
        label: device.label || `${t('audio.microphone')} ${i + 1}`
      }))
      setAudioInputs(inputs)
      const currentSelected = selectedMicRef.current
      if (currentSelected && !inputs.some((device) => device.deviceId === currentSelected)) updateMic({ deviceId: '' })
      if (!inputs.length) {
        setMicStatus('blocked')
        setMicError(t('audio.micNoInput'))
      } else {
        setMicStatus(labelled ? 'ready' : 'unknown')
      }
    } catch (e) {
      setMicStatus('blocked')
      setMicError((e as Error).message || t('audio.micBlocked'))
    }
  }

  function stopMicTest(): void {
    micTestAttempt.current += 1
    testMeter.current?.stop()
    testMeter.current = null
    meterStream.current?.getTracks().forEach((track) => track.stop())
    meterStream.current = null
    setMicTesting(false)
    setMicLevel(0)
  }

  const startMicTest = async (): Promise<void> => {
    if (!mounted.current || cloudStarting.current || recorder.current) return
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicStatus('unsupported')
      setMicError(t('audio.micUnsupported'))
      return
    }
    stopMicTest()
    const attempt = micTestAttempt.current
    setMicError('')
    let stream: MediaStream | null = null
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(mic) })
      if (!mounted.current || attempt !== micTestAttempt.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      // Register the stream before constructing the meter so failure also closes it
      // (createLevelMeter closes its own partially initialized AudioContext).
      meterStream.current = stream
      setMicStatus('ready')
      setMicTesting(true)
      const meter = createLevelMeter(stream, setMicLevel)
      if (!meter) throw new Error(t('audio.micUnsupported'))
      testMeter.current = meter
      void refreshMics(false)
    } catch (e) {
      if (!mounted.current || attempt !== micTestAttempt.current) {
        stream?.getTracks().forEach((track) => track.stop())
        return
      }
      setMicStatus('blocked')
      setMicError((e as Error).message || t('audio.micBlocked'))
      stopMicTest()
    }
  }

  const micStatusText =
    micStatus === 'ready' ? t('audio.micReady')
      : micStatus === 'blocked' ? t('audio.micBlocked')
        : micStatus === 'unsupported' ? t('audio.micUnsupported')
          : t('audio.micNeedPermission')
  const transcriptWordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0
  const realtimeSupported = typeof RTCPeerConnection !== 'undefined'
  const realtimeBusy = realtimeState !== 'idle'
  const latencySummary = summarizeRealtimeLatencies(suggestionLatencies)
  const realtimeErrorText = !realtimeError ? ''
    : realtimeError.code ? t(`audio.realtimeError.${realtimeError.code}`, { detail: realtimeError.detail || t('audio.browserSpeechUnknown') })
      : realtimeError.detail
  // Codes Web Speech (« not-allowed », « no-speech »…) traduits ; un autre message reste brut.
  const speechErrorKey = `audio.speechError.${browserSpeechError}`
  const speechErrorText = t(speechErrorKey) === speechErrorKey ? browserSpeechError : t(speechErrorKey)

  const transcribeBlob = async (blob: Blob): Promise<void> => {
    if (!mounted.current || !blob.size) return
    setCloudBusy(true)
    setCloudError('')
    try {
      const audioBase64 = await blobToBase64(blob, t('audio.readError'))
      if (!mounted.current) return
      const res = await api.ai.transcribeAudio({ audioBase64, mimeType: blob.type || 'audio/webm' })
      if (mounted.current) appendTranscript(res.text)
    } catch (e) {
      if (mounted.current) setCloudError((e as Error).message)
    } finally {
      if (mounted.current) setCloudBusy(false)
    }
  }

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

  const previewHit = (h: AudioSuggestionHistoryItem): void => {
    const title = `${h.reference} · ${h.versionCode}`
    stage.preview({ title, text: h.text }, { kind: 'verse', text: h.text, reference: title })
    void markStatus(h, 'previewed')
  }

  const projectHit = (h: AudioSuggestionHistoryItem): void => {
    const title = `${h.reference} · ${h.versionCode}`
    stage.go({ kind: 'verse', text: h.text, reference: title }, { title, text: h.text })
    void markStatus(h, 'projected')
  }

  const addHit = async (h: AudioSuggestionHistoryItem): Promise<void> => {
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

  const clearHistory = async (): Promise<void> => {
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

  const onResultTabKeyDown = tabListKeyDown(RESULT_VIEWS, resultView, setResultView, (view) => `audio-tab-${view}`)

  return (
    <div className="grid2 audio-screen">
      <div className="card audio-input-card">
        <div className="ch audio-input-head"><span><i aria-hidden="true" className="ti ti-microphone" /> {t('audio.title')}</span></div>
          <div className="audio-capture-actions">
            {aiConfigured ? (
              <>
                {realtimeBusy
                  ? <button className="btn primary" onClick={stopRealtime}><i aria-hidden="true" className="ti ti-player-stop" /> {t('audio.realtimeStop')}</button>
                  : <button className="btn primary" onClick={() => void startRealtime()} disabled={!realtimeSupported || cloudRecording || cloudOpening || cloudBusy} title={!realtimeSupported ? t('audio.realtimeUnsupported') : undefined}><i aria-hidden="true" className="ti ti-broadcast" /> {t('audio.realtimeStart')}</button>}
                {cloudRecording
                  ? <button className="btn" onClick={stopCloudRecording}><i aria-hidden="true" className="ti ti-player-stop" /> {t('audio.stopOpenAI')}</button>
                  : <button className="btn" onClick={() => void startCloudRecording()} disabled={cloudOpening || cloudBusy || realtimeBusy}><i aria-hidden="true" className="ti ti-cloud-upload" /> {cloudBusy ? t('audio.transcribing') : t('audio.recordOpenAI')}</button>}
              </>
            ) : (
              <span className="hint">{t('audio.openaiMissing')}</span>
            )}
            {SpeechRec ? (
              listening
                ? <button className="btn primary" onClick={stopListening}><i aria-hidden="true" className="ti ti-player-stop" /> {t('audio.stop')}</button>
                : <button className="btn" onClick={startListening} disabled={realtimeBusy}><i aria-hidden="true" className="ti ti-microphone" /> {t('audio.listen')}</button>
            ) : (
              <span className="hint">{t('audio.noSpeech')}</span>
            )}
          </div>
        {listening && <div className="flashline"><span className="rec-dot" /> {t('audio.listening')}</div>}
        {browserSpeechError && !(browserSpeechError === 'network' && cloudRecording) && <div className="flashline warn" role="alert"><i aria-hidden="true" className="ti ti-alert-circle" /> {t('audio.browserSpeechError')} {speechErrorText}. {t('audio.browserSpeechFallback')}</div>}
        {cloudRecording && <div className="flashline"><span className="rec-dot" /> {t('audio.openaiRecording')} · {transcriptionModel}</div>}
        {cloudBusy && <div className="flashline"><i aria-hidden="true" className="ti ti-loader-2" /> {t('audio.transcribing')} · {transcriptionModel}</div>}
        {cloudError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {cloudError}</div>}
        {realtimeState === 'connecting' && <div className="flashline"><i aria-hidden="true" className="ti ti-loader-2" /> {t('audio.realtimeConnecting')} · {realtimeModel}</div>}
        {realtimeState === 'live' && <div className="flashline success"><span className="rec-dot" /> {t('audio.realtimeLive')} · {realtimeModel}</div>}
        {realtimeError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {realtimeErrorText}</div>}
        {(realtimeLatency || latencySummary.count > 0) && (
          <div className="realtime-metrics" role="group" aria-label={t('audio.latencyMetrics')}>
            <span><i aria-hidden="true" className="ti ti-wave-sine" /> {t('audio.transcriptionLatency')} <strong>{realtimeLatency?.finalMs ?? 0} ms</strong></span>
            <span><i aria-hidden="true" className="ti ti-bolt" /> {t('audio.suggestionP95')} <strong>{latencySummary.count ? `${latencySummary.p95} ms` : '—'}</strong></span>
            <span className={latencySummary.targetMet ? 'target-ok' : 'target-pending'}>
              <i aria-hidden="true" className={latencySummary.targetMet ? 'ti ti-circle-check' : 'ti ti-progress'} />
              {latencySummary.targetMet ? t('audio.targetMet') : t('audio.targetPending')}
            </span>
          </div>
        )}
        <div className="micpanel">
          <div className="microw">
            <label className="miclabel" htmlFor="audio-input-device"><i aria-hidden="true" className="ti ti-device-audio-tape" /> {t('audio.micSource')}</label>
            <select
              id="audio-input-device"
              className="fselect micselect"
              value={mic.deviceId}
              disabled={cloudRecording || cloudOpening || micTesting || realtimeBusy}
              onChange={(e) => { stopMicTest(); updateMic({ deviceId: e.target.value }) }}
            >
              <option value="">{t('audio.defaultMic')}</option>
              {audioInputs.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
            </select>
            <button className="btn" type="button" onClick={() => void refreshMics(true)} disabled={cloudRecording || cloudOpening || micTesting || realtimeBusy}><i aria-hidden="true" className="ti ti-key" /> {t('audio.allowMic')}</button>
            <button className="btn" type="button" onClick={() => void refreshMics(false)} disabled={cloudRecording || cloudOpening || realtimeBusy}><i aria-hidden="true" className="ti ti-refresh" /> {t('audio.refreshMics')}</button>
            <button className={micTesting ? 'btn primary' : 'btn'} type="button" onClick={() => micTesting ? stopMicTest() : void startMicTest()} disabled={cloudRecording || cloudOpening || realtimeBusy}>
              <i aria-hidden="true" className={micTesting ? 'ti ti-player-stop' : 'ti ti-wave-sine'} /> {micTesting ? t('audio.stopTest') : t('audio.testMic')}
            </button>
          </div>
          <div className="microw micopts">
            <label><input type="checkbox" checked={mic.echoCancellation} onChange={(e) => updateMic({ echoCancellation: e.target.checked })} /> {t('audio.echoCancel')}</label>
            <label><input type="checkbox" checked={mic.noiseSuppression} onChange={(e) => updateMic({ noiseSuppression: e.target.checked })} /> {t('audio.noiseSuppression')}</label>
            <label><input type="checkbox" checked={mic.autoGainControl} onChange={(e) => updateMic({ autoGainControl: e.target.checked })} /> {t('audio.autoGain')}</label>
            <div className="mic-level-row">
              <span className={`micstatus ${micStatus}`}><i aria-hidden="true" className="ti ti-point-filled" /> {micStatusText}</span>
              <MicLevelMeter level={micLevel} label={t('audio.micLevel')} />
            </div>
          </div>
          {micError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {micError}</div>}
        </div>
        <p className="pcap"><i aria-hidden="true" className="ti ti-info-circle" /> {t('audio.micScope')}</p>
        <div className="transcript-block">
          <div className="transcript-meta">
            <label htmlFor="audio-transcript"><i aria-hidden="true" className="ti ti-wave-sine" /> {t('audio.transcript')}</label>
            <span className={transcriptWordCount ? 'active' : ''}>{transcriptWordCount ? `${transcriptWordCount} ${t('audio.words')}` : t('audio.waiting')}</span>
          </div>
          <textarea id="audio-transcript" className="ftext transcript-input" value={transcript} placeholder={t('audio.placeholder')} onChange={(e) => setTranscript(e.target.value)} />
          {realtimePartial && <div className="realtime-partial" aria-live="polite"><i aria-hidden="true" className="ti ti-wave-sine" /> {realtimePartial}</div>}
        </div>
        <p className="pcap"><i aria-hidden="true" className="ti ti-shield-check" /> {t('audio.safety')}</p>
      </div>

      <div className="card audio-results-card">
        <div className="ch audio-results-head">
          <span><i aria-hidden="true" className="ti ti-list-search" /> {t('audio.results')}</span>
          <span className="ch-r">
            <span className="seg audio-result-tabs" role="tablist" aria-label={t('audio.results')} onKeyDown={onResultTabKeyDown}>
              {RESULT_VIEWS.map((view) => (
                <button
                  key={view}
                  type="button"
                  role="tab"
                  id={`audio-tab-${view}`}
                  aria-controls={`audio-panel-${view}`}
                  aria-selected={resultView === view}
                  tabIndex={resultView === view ? 0 : -1}
                  className={resultView === view ? 'on' : ''}
                  onClick={() => setResultView(view)}
                >
                  <i aria-hidden="true" className={view === 'suggestions' ? 'ti ti-sparkles' : 'ti ti-history'} /> {t(view === 'suggestions' ? 'audio.suggestions' : 'audio.history')} <span className="audio-tab-count">{view === 'suggestions' ? hits.length : history.length}</span>
                </button>
              ))}
            </span>
            {resultView === 'history' && history.length > 0 && (
              <button type="button" className="btn danger icon-only" title={t('audio.clearHistory')} aria-label={t('audio.clearHistory')} onClick={() => void clearHistory()}>
                <i aria-hidden="true" className="ti ti-trash" />
              </button>
            )}
          </span>
        </div>

        {historyError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {historyError}</div>}

        <div className="audio-result-panel" role="tabpanel" id={`audio-panel-${resultView}`} aria-labelledby={`audio-tab-${resultView}`}>
          {resultView === 'suggestions' && (hits.length === 0 ? (
            <EmptyState icon="ti-book-2" title={t('audio.noneTitle')} description={t('audio.noneHint')} fill />
          ) : (
            <div className="audio-result-list">
              {hits.map((h) => (
                <AudioHitCard
                  key={h.id}
                  hit={h}
                  variant="suggestion"
                  onPreview={previewHit}
                  onQueue={(hit) => void addHit(hit)}
                  onIgnore={(hit) => void markStatus(hit, 'ignored')}
                  onProject={projectHit}
                />
              ))}
            </div>
          ))}

          {resultView === 'history' && (historyBusy ? (
            <div className="audio-history-loading"><i aria-hidden="true" className="ti ti-loader-2" /> {t('audio.historyLoading')}</div>
          ) : history.length === 0 ? (
            <EmptyState icon="ti-history" title={t('audio.historyEmptyTitle')} description={t('audio.historyEmpty')} fill />
          ) : (
            <div className="audio-result-list audio-history-list">
              {history.map((h) => (
                <AudioHitCard
                  key={h.id}
                  hit={h}
                  variant="history"
                  onPreview={previewHit}
                  onQueue={(hit) => void addHit(hit)}
                  onProject={projectHit}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
