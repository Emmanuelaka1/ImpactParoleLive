import { useEffect, useRef, useState } from 'react'
import type {
  AudioSuggestionHistoryItem,
  AudioSuggestionStatus
} from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { detectReferences } from '@/lib/refdetect'
import { candidateAudioSearches } from '@/lib/audioFragments'
import { rankAudioSuggestions, type AudioSearchResult } from '@/lib/audioSuggestions'
import {
  connectRealtimeTranscription,
  type RealtimeLatencySample,
  type RealtimeTranscriptionConnection
} from '@/lib/realtimeTranscription'
import { summarizeRealtimeLatencies } from '@/lib/realtimeLatency'
import { addToDeroule } from '@/lib/deroule'
import type { Stage } from '../stage'
import EmptyState from '../EmptyState'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SpeechRec = (typeof window !== 'undefined' && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)) || null
const MIC_DEVICE_KEY = 'ipl.audio.inputDeviceId'
const MIC_ECHO_KEY = 'ipl.audio.echoCancellation'
const MIC_NOISE_KEY = 'ipl.audio.noiseSuppression'
const MIC_GAIN_KEY = 'ipl.audio.autoGainControl'

interface AudioInputDevice {
  deviceId: string
  label: string
}

type MicStatus = 'unknown' | 'ready' | 'blocked' | 'unsupported'
type ResultView = 'suggestions' | 'history'
type RealtimeState = 'idle' | 'connecting' | 'live'

function formatHistoryDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

function storedString(key: string): string {
  try { return localStorage.getItem(key) ?? '' } catch { return '' }
}

function storedBool(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key)
    return value == null ? fallback : value === '1'
  } catch {
    return fallback
  }
}

function preferredMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  return candidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? ''
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Lecture audio impossible.'))
    reader.onload = () => {
      const value = String(reader.result ?? '')
      resolve(value.includes(',') ? value.split(',', 2)[1] : value)
    }
    reader.readAsDataURL(blob)
  })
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
  const [realtimeError, setRealtimeError] = useState('')
  const [realtimePartial, setRealtimePartial] = useState('')
  const [realtimeLatency, setRealtimeLatency] = useState<RealtimeLatencySample | null>(null)
  const [suggestionLatencies, setSuggestionLatencies] = useState<number[]>([])
  const [cloudRecording, setCloudRecording] = useState(false)
  const [cloudOpening, setCloudOpening] = useState(false)
  const [cloudBusy, setCloudBusy] = useState(false)
  const [cloudError, setCloudError] = useState('')
  const [browserSpeechError, setBrowserSpeechError] = useState('')
  const [audioInputs, setAudioInputs] = useState<AudioInputDevice[]>([])
  const [selectedMic, setSelectedMic] = useState(() => storedString(MIC_DEVICE_KEY))
  const [echoCancellation, setEchoCancellation] = useState(() => storedBool(MIC_ECHO_KEY, true))
  const [noiseSuppression, setNoiseSuppression] = useState(() => storedBool(MIC_NOISE_KEY, true))
  const [autoGainControl, setAutoGainControl] = useState(() => storedBool(MIC_GAIN_KEY, true))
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
  const selectedMicRef = useRef(selectedMic)
  const meterStream = useRef<MediaStream | null>(null)
  const meterAudio = useRef<AudioContext | null>(null)
  const meterFrame = useRef<number | null>(null)
  const recordingMeterAudio = useRef<AudioContext | null>(null)
  const recordingMeterFrame = useRef<number | null>(null)
  const lastRecordedSignature = useRef('')
  const realtimeConnection = useRef<RealtimeTranscriptionConnection | null>(null)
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
    void api.ai.status().then((s) => {
      setAiConfigured(s.configured)
      setTranscriptionModel(s.transcriptionModel)
      setRealtimeModel(s.realtimeTranscriptionModel)
    })
    void refreshHistory()
  }, [])

  useEffect(() => {
    selectedMicRef.current = selectedMic
    try { localStorage.setItem(MIC_DEVICE_KEY, selectedMic) } catch { /* ignore */ }
  }, [selectedMic])
  useEffect(() => {
    try { localStorage.setItem(MIC_ECHO_KEY, echoCancellation ? '1' : '0') } catch { /* ignore */ }
  }, [echoCancellation])
  useEffect(() => {
    try { localStorage.setItem(MIC_NOISE_KEY, noiseSuppression ? '1' : '0') } catch { /* ignore */ }
  }, [noiseSuppression])
  useEffect(() => {
    try { localStorage.setItem(MIC_GAIN_KEY, autoGainControl ? '1' : '0') } catch { /* ignore */ }
  }, [autoGainControl])

  useEffect(() => {
    void refreshMics(false)
    const devices = navigator.mediaDevices
    const onDeviceChange = (): void => { void refreshMics(false) }
    devices?.addEventListener?.('devicechange', onDeviceChange)
    return () => devices?.removeEventListener?.('devicechange', onDeviceChange)
  }, [])

  // Détection (déclenchée à chaque pause de frappe/transcription) → validation via la vraie Bible.
  useEffect(() => {
    let cancelled = false
    const id = setTimeout(async () => {
      const cleanTranscript = transcript.trim()
      if (cleanTranscript.length < 6) {
        setHits([])
        return
      }
      const refs = detectReferences(transcript).slice(0, 8)
      const fragments = candidateAudioSearches(transcript).slice(0, 3)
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
        const ranked = rankAudioSuggestions(cleanTranscript, results.flat())
        if (!ranked.length) {
          setHits([])
          return
        }
        if (pendingSpeechEnd.current != null) {
          const latency = Math.max(0, Math.round(performance.now() - pendingSpeechEnd.current))
          setSuggestionLatencies((previous) => [...previous.slice(-49), latency])
          pendingSpeechEnd.current = null
        }
        const signature = `${cleanTranscript}|${ranked.map((item) => `${item.reference}:${item.confidence}`).join('|')}`
        if (signature === lastRecordedSignature.current) return
        lastRecordedSignature.current = signature
        const recorded = await api.audioHistory.record(ranked)
        if (cancelled) return
        setHits(recorded)
        setHistory((previous) => [...recorded.slice().reverse(), ...previous].slice(0, 100))
      } catch (error) {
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
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() })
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
    let stream: MediaStream | null = null
    setRealtimeError('')
    setRealtimePartial('')
    setRealtimeState('connecting')
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() })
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
          if (state === 'closed') setRealtimeState('idle')
        },
        onPartial: setRealtimePartial,
        onFinal: (text, sample) => {
          if (attempt !== realtimeAttempt.current) return
          pendingSpeechEnd.current = sample.speechEndedAt
          setRealtimeLatency(sample)
          appendTranscript(text)
        },
        onLevel: setMicLevel,
        onError: (message) => {
          if (attempt !== realtimeAttempt.current) return
          setRealtimeError(message)
          realtimeConnection.current?.stop()
          realtimeConnection.current = null
          setRealtimeState('idle')
        }
      })
      if (attempt !== realtimeAttempt.current) {
        connection.stop()
        return
      }
      realtimeConnection.current = connection
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop())
      if (attempt !== realtimeAttempt.current) return
      realtimeConnection.current = null
      setRealtimeState('idle')
      setRealtimeError((error as Error).message)
    }
  }

  function stopRealtime(): void {
    realtimeAttempt.current += 1
    realtimeConnection.current?.stop()
    realtimeConnection.current = null
    pendingSpeechEnd.current = null
    setRealtimeState('idle')
    setRealtimePartial('')
  }

  function stopRecordingMeter(): void {
    if (recordingMeterFrame.current != null) cancelAnimationFrame(recordingMeterFrame.current)
    recordingMeterFrame.current = null
    const ctx = recordingMeterAudio.current
    recordingMeterAudio.current = null
    void ctx?.close().catch(() => undefined)
    setMicLevel(0)
  }

  function startRecordingMeter(stream: MediaStream): void {
    stopRecordingMeter()
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx() as AudioContext
    recordingMeterAudio.current = ctx
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 256
    ctx.createMediaStreamSource(stream).connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)
    const loop = (): void => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const value of data) {
        const n = (value - 128) / 128
        sum += n * n
      }
      setMicLevel(Math.min(100, Math.round(Math.sqrt(sum / data.length) * 160)))
      recordingMeterFrame.current = requestAnimationFrame(loop)
    }
    loop()
  }

  function micConstraints(): MediaTrackConstraints {
    return {
      ...(selectedMic ? { deviceId: { exact: selectedMic } } : {}),
      echoCancellation,
      noiseSuppression,
      autoGainControl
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
      const inputs = devices
        .filter((device) => device.kind === 'audioinput')
        .map((device, i) => ({
          deviceId: device.deviceId,
          label: device.label || `${t('audio.microphone')} ${i + 1}`
        }))
      setAudioInputs(inputs)
      const currentSelected = selectedMicRef.current
      if (currentSelected && !inputs.some((device) => device.deviceId === currentSelected)) setSelectedMic('')
      if (!inputs.length) {
        setMicStatus('blocked')
        setMicError(t('audio.micNoInput'))
      } else {
        setMicStatus(inputs.some((device) => !/^(?:Microphone? \d+|Micro \d+)$/.test(device.label)) ? 'ready' : 'unknown')
      }
    } catch (e) {
      setMicStatus('blocked')
      setMicError((e as Error).message || t('audio.micBlocked'))
    }
  }

  function stopMicTest(): void {
    micTestAttempt.current += 1
    if (meterFrame.current != null) cancelAnimationFrame(meterFrame.current)
    meterFrame.current = null
    meterStream.current?.getTracks().forEach((track) => track.stop())
    meterStream.current = null
    const ctx = meterAudio.current
    meterAudio.current = null
    void ctx?.close().catch(() => undefined)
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
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() })
      if (!mounted.current || attempt !== micTestAttempt.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      // Register resources before constructing the meter so failure also closes
      // the stream and any partially initialized AudioContext.
      meterStream.current = stream
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctx) throw new Error(t('audio.micUnsupported'))
      const ctx = new Ctx() as AudioContext
      meterAudio.current = ctx
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      ctx.createMediaStreamSource(stream).connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      const loop = (): void => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (const value of data) {
          const n = (value - 128) / 128
          sum += n * n
        }
        setMicLevel(Math.min(100, Math.round(Math.sqrt(sum / data.length) * 160)))
        meterFrame.current = requestAnimationFrame(loop)
      }
      setMicStatus('ready')
      setMicTesting(true)
      loop()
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

  const transcribeBlob = async (blob: Blob): Promise<void> => {
    if (!mounted.current || !blob.size) return
    setCloudBusy(true)
    setCloudError('')
    try {
      const audioBase64 = await blobToBase64(blob)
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
    setHits((items) => items.map((item) => item.id === h.id ? { ...item, status } : item))
    setHistory((items) => items.map((item) => item.id === h.id ? { ...item, status } : item))
    try {
      const updated = await api.audioHistory.updateStatus(h.id, status)
      if (!updated) return
      setHits((items) => items.map((item) => item.id === h.id ? updated : item))
      setHistory((items) => items.map((item) => item.id === h.id ? updated : item))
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
    await addToDeroule(`${h.reference} (${h.versionCode})`, 'verse', {
      kind: 'verse',
      text: h.text,
      reference: `${h.reference} · ${h.versionCode}`
    })
    await markStatus(h, 'queued')
  }

  const clearHistory = async (): Promise<void> => {
    if (!window.confirm(t('audio.clearConfirm'))) return
    try {
      await api.audioHistory.clear()
      setHistory([])
      setHits([])
      lastRecordedSignature.current = ''
    } catch (error) {
      setHistoryError((error as Error).message)
    }
  }

  return (
    <div className="grid2 audio-screen">
      <div className="card audio-input-card">
        <div className="ch audio-input-head"><span><i aria-hidden="true" className="ti ti-microphone" /> {t('audio.title')}</span></div>
          <div className="audio-capture-actions">
            {aiConfigured ? (
              <>
                {realtimeBusy
                  ? <button className="btn primary" onClick={stopRealtime}><i className="ti ti-player-stop" /> {t('audio.realtimeStop')}</button>
                  : <button className="btn primary" onClick={() => void startRealtime()} disabled={!realtimeSupported || cloudRecording || cloudOpening || cloudBusy} title={!realtimeSupported ? t('audio.realtimeUnsupported') : undefined}><i className="ti ti-broadcast" /> {t('audio.realtimeStart')}</button>}
                {cloudRecording
                  ? <button className="btn" onClick={stopCloudRecording}><i className="ti ti-player-stop" /> {t('audio.stopOpenAI')}</button>
                  : <button className="btn" onClick={() => void startCloudRecording()} disabled={cloudOpening || cloudBusy || realtimeBusy}><i className="ti ti-cloud-upload" /> {cloudBusy ? t('audio.transcribing') : t('audio.recordOpenAI')}</button>}
              </>
            ) : (
              <span className="hint">{t('audio.openaiMissing')}</span>
            )}
            {SpeechRec ? (
              listening
                ? <button className="btn primary" onClick={stopListening}><i className="ti ti-player-stop" /> {t('audio.stop')}</button>
                : <button className="btn" onClick={startListening} disabled={realtimeBusy}><i className="ti ti-microphone" /> {t('audio.listen')}</button>
            ) : (
              <span className="hint">{t('audio.noSpeech')}</span>
            )}
          </div>
        {listening && <div className="flashline"><span className="rec-dot" /> {t('audio.listening')}</div>}
        {browserSpeechError && !(browserSpeechError === 'network' && cloudRecording) && <div className="flashline warn"><i className="ti ti-alert-circle" /> {t('audio.browserSpeechError')} {browserSpeechError}. {t('audio.browserSpeechFallback')}</div>}
        {cloudRecording && <div className="flashline"><span className="rec-dot" /> {t('audio.openaiRecording')} · {transcriptionModel}</div>}
        {cloudBusy && <div className="flashline"><i className="ti ti-loader-2" /> {t('audio.transcribing')} · {transcriptionModel}</div>}
        {cloudError && <div className="flashline"><i className="ti ti-alert-triangle" /> {cloudError}</div>}
        {realtimeState === 'connecting' && <div className="flashline"><i className="ti ti-loader-2" /> {t('audio.realtimeConnecting')} · {realtimeModel}</div>}
        {realtimeState === 'live' && <div className="flashline success"><span className="rec-dot" /> {t('audio.realtimeLive')} · {realtimeModel}</div>}
        {realtimeError && <div className="flashline danger"><i className="ti ti-alert-triangle" /> {realtimeError}</div>}
        {(realtimeLatency || latencySummary.count > 0) && (
          <div className="realtime-metrics" aria-label={t('audio.latencyMetrics')}>
            <span><i className="ti ti-wave-sine" /> {t('audio.transcriptionLatency')} <strong>{realtimeLatency?.finalMs ?? 0} ms</strong></span>
            <span><i className="ti ti-bolt" /> {t('audio.suggestionP95')} <strong>{latencySummary.count ? `${latencySummary.p95} ms` : '—'}</strong></span>
            <span className={latencySummary.targetMet ? 'target-ok' : 'target-pending'}>
              <i className={latencySummary.targetMet ? 'ti ti-circle-check' : 'ti ti-progress'} />
              {latencySummary.targetMet ? t('audio.targetMet') : t('audio.targetPending')}
            </span>
          </div>
        )}
        <div className="micpanel">
          <div className="microw">
            <label className="miclabel" htmlFor="audio-input-device"><i className="ti ti-device-audio-tape" /> {t('audio.micSource')}</label>
            <select
              id="audio-input-device"
              className="fselect micselect"
              value={selectedMic}
              disabled={cloudRecording || cloudOpening || micTesting || realtimeBusy}
              onChange={(e) => { stopMicTest(); setSelectedMic(e.target.value) }}
            >
              <option value="">{t('audio.defaultMic')}</option>
              {audioInputs.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
            </select>
            <button className="btn" type="button" onClick={() => void refreshMics(true)} disabled={cloudRecording || cloudOpening || micTesting || realtimeBusy}><i className="ti ti-key" /> {t('audio.allowMic')}</button>
            <button className="btn" type="button" onClick={() => void refreshMics(false)} disabled={cloudRecording || cloudOpening || realtimeBusy}><i className="ti ti-refresh" /> {t('audio.refreshMics')}</button>
            <button className={micTesting ? 'btn primary' : 'btn'} type="button" onClick={() => micTesting ? stopMicTest() : void startMicTest()} disabled={cloudRecording || cloudOpening || realtimeBusy}>
              <i className={micTesting ? 'ti ti-player-stop' : 'ti ti-wave-sine'} /> {micTesting ? t('audio.stopTest') : t('audio.testMic')}
            </button>
          </div>
          <div className="microw micopts">
            <label><input type="checkbox" checked={echoCancellation} onChange={(e) => setEchoCancellation(e.target.checked)} /> {t('audio.echoCancel')}</label>
            <label><input type="checkbox" checked={noiseSuppression} onChange={(e) => setNoiseSuppression(e.target.checked)} /> {t('audio.noiseSuppression')}</label>
            <label><input type="checkbox" checked={autoGainControl} onChange={(e) => setAutoGainControl(e.target.checked)} /> {t('audio.autoGain')}</label>
            <div className="mic-level-row">
              <span className={`micstatus ${micStatus}`}><i className="ti ti-point-filled" /> {micStatusText}</span>
              <span className="micmeter" aria-label={t('audio.micLevel')}><span style={{ width: `${micLevel}%` }} /></span>
              <span className="micpct">{micLevel}%</span>
            </div>
          </div>
          {micError && <div className="flashline danger"><i className="ti ti-alert-triangle" /> {micError}</div>}
        </div>
        <p className="pcap"><i className="ti ti-info-circle" /> {t('audio.micScope')}</p>
        <div className="transcript-block">
          <div className="transcript-meta">
            <label htmlFor="audio-transcript"><i aria-hidden="true" className="ti ti-wave-sine" /> {t('audio.transcript')}</label>
            <span className={transcriptWordCount ? 'active' : ''}>{transcriptWordCount ? `${transcriptWordCount} ${t('audio.words')}` : t('audio.waiting')}</span>
          </div>
          <textarea id="audio-transcript" className="ftext transcript-input" value={transcript} placeholder={t('audio.placeholder')} onChange={(e) => setTranscript(e.target.value)} />
          {realtimePartial && <div className="realtime-partial" aria-live="polite"><i className="ti ti-wave-sine" /> {realtimePartial}</div>}
        </div>
        <p className="pcap"><i className="ti ti-shield-check" /> {t('audio.safety')}</p>
      </div>

      <div className="card audio-results-card">
        <div className="ch audio-results-head">
          <span><i className="ti ti-list-search" /> {t('audio.results')}</span>
          <span className="ch-r">
            <span className="seg audio-result-tabs" role="tablist" aria-label={t('audio.results')}>
              <button
                type="button"
                role="tab"
                aria-selected={resultView === 'suggestions'}
                className={resultView === 'suggestions' ? 'on' : ''}
                onClick={() => setResultView('suggestions')}
              >
                <i className="ti ti-sparkles" /> {t('audio.suggestions')} <span className="audio-tab-count">{hits.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={resultView === 'history'}
                className={resultView === 'history' ? 'on' : ''}
                onClick={() => setResultView('history')}
              >
                <i className="ti ti-history" /> {t('audio.history')} <span className="audio-tab-count">{history.length}</span>
              </button>
            </span>
            {resultView === 'history' && history.length > 0 && (
              <button type="button" className="btn danger icon-only" title={t('audio.clearHistory')} aria-label={t('audio.clearHistory')} onClick={() => void clearHistory()}>
                <i className="ti ti-trash" />
              </button>
            )}
          </span>
        </div>

        {historyError && <div className="flashline danger" role="alert"><i className="ti ti-alert-triangle" /> {historyError}</div>}

        {resultView === 'suggestions' && (hits.length === 0 ? (
          <EmptyState icon="ti-book-2" title={t('audio.noneTitle')} description={t('audio.noneHint')} fill />
        ) : (
          <div className="audio-result-list" role="tabpanel">
            {hits.map((h) => (
              <article className={`res audio-suggestion status-${h.status}`} key={h.id}>
                <div className="audio-suggestion-meta">
                  <div className="r">{h.reference} — {h.versionCode}</div>
                  <span className={`audio-confidence kind-${h.kind}`}>
                    <i className="ti ti-shield-check" /> {h.confidence}%
                  </span>
                </div>
                <div className="audio-evidence">
                  <strong>{t(`audio.kind.${h.kind}`)}</strong>
                  <span>{t('audio.matchedQuery')} « {h.matchedQuery} »</span>
                </div>
                <div className="t">{h.text}</div>
                <div className="acts">
                  <span className={`audio-status status-${h.status}`}>{t(`audio.status.${h.status}`)}</span>
                  <button className="btn icon-only" title={t('btn.preview')} aria-label={t('btn.preview')} onClick={() => previewHit(h)}><i className="ti ti-eye" /></button>
                  <button className="btn icon-only" title={t('btn.toDeroule')} aria-label={t('btn.toDeroule')} onClick={() => void addHit(h)}><i className="ti ti-list-check" /></button>
                  <button className="btn icon-only" title={t('audio.ignore')} aria-label={t('audio.ignore')} onClick={() => void markStatus(h, 'ignored')}><i className="ti ti-eye-off" /></button>
                  <button className="btn primary icon-only" title={t('btn.project')} aria-label={t('btn.project')} onClick={() => projectHit(h)}><i className="ti ti-device-tv" /></button>
                </div>
              </article>
            ))}
          </div>
        ))}

        {resultView === 'history' && (historyBusy ? (
          <div className="audio-history-loading"><i className="ti ti-loader-2" /> {t('audio.historyLoading')}</div>
        ) : history.length === 0 ? (
          <EmptyState icon="ti-history" title={t('audio.historyEmptyTitle')} description={t('audio.historyEmpty')} fill />
        ) : (
          <div className="audio-result-list audio-history-list" role="tabpanel">
            {history.map((h) => (
              <article className={`res audio-history-item status-${h.status}`} key={h.id}>
                <div className="audio-suggestion-meta">
                  <div className="r">{h.reference} — {h.versionCode}</div>
                  <time dateTime={h.createdAt}>{formatHistoryDate(h.createdAt)}</time>
                </div>
                <div className="audio-history-summary">
                  <span className={`audio-confidence kind-${h.kind}`}>{h.confidence}%</span>
                  <strong>{t(`audio.kind.${h.kind}`)}</strong>
                  <span className={`audio-status status-${h.status}`}>{t(`audio.status.${h.status}`)}</span>
                </div>
                <div className="t">{h.text}</div>
                <div className="audio-history-transcript" title={h.transcript}>{h.transcript}</div>
                <div className="acts">
                  <button className="btn icon-only" title={t('btn.preview')} aria-label={t('btn.preview')} onClick={() => previewHit(h)}><i className="ti ti-eye" /></button>
                  <button className="btn icon-only" title={t('btn.toDeroule')} aria-label={t('btn.toDeroule')} onClick={() => void addHit(h)}><i className="ti ti-list-check" /></button>
                  <button className="btn primary icon-only" title={t('btn.project')} aria-label={t('btn.project')} onClick={() => projectHit(h)}><i className="ti ti-device-tv" /></button>
                </div>
              </article>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
