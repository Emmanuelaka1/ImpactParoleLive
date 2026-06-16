import { useEffect, useRef, useState } from 'react'
import type { VerseResult } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { detectReferences } from '@/lib/refdetect'
import { candidateAudioSearches } from '@/lib/audioFragments'
import { addToDeroule } from '@/lib/deroule'
import type { Stage } from '../stage'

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
  const [cloudRecording, setCloudRecording] = useState(false)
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
  const [hits, setHits] = useState<VerseResult[]>([])
  const reco = useRef<any>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const cloudChunks = useRef<Blob[]>([])
  const selectedMicRef = useRef(selectedMic)
  const meterStream = useRef<MediaStream | null>(null)
  const meterAudio = useRef<AudioContext | null>(null)
  const meterFrame = useRef<number | null>(null)

  useEffect(() => {
    void api.ai.status().then((s) => {
      setAiConfigured(s.configured)
      setTranscriptionModel(s.transcriptionModel)
    })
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
    const id = setTimeout(async () => {
      const refs = detectReferences(transcript).slice(0, 8)
      const fragments = candidateAudioSearches(transcript).slice(0, 3)
      // Références explicites + fragments prononcés → recherches indépendantes en parallèle.
      const results = await Promise.all([
        ...refs.map((r) => api.bible.search(r.reference)),
        ...fragments.map((q) => api.bible.search(q))
      ])
      const seen = new Set<string>()
      const found = results
        .flatMap((res) => res.slice(0, 2))
        .filter((h): h is VerseResult => !!h && !seen.has(h.reference) && (seen.add(h.reference), true))
        .slice(0, 8)
      setHits(found)
    }, 400)
    return () => clearTimeout(id)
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
      setBrowserSpeechError(e.error || e.message || t('audio.browserSpeechUnknown'))
    }
    try {
      r.start(); reco.current = r; setListening(true)
    } catch (e) {
      setListening(false)
      setBrowserSpeechError((e as Error).message || t('audio.browserSpeechUnknown'))
    }
  }
  const stopListening = (): void => { reco.current?.stop(); setListening(false); setBrowserSpeechError('') }
  useEffect(() => () => { reco.current?.stop(); stopCloudRecording(); stopMicTest() }, [])

  const appendTranscript = (s: string): void => {
    const clean = s.replace(/\s+/g, ' ').trim()
    if (!clean) return
    setTranscript((prev) => `${prev} ${clean}`.replace(/\s+/g, ' ').trim())
  }

  const startCloudRecording = async (): Promise<void> => {
    if (!aiConfigured || cloudRecording || cloudBusy) return
    setCloudError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() })
      setMicStatus('ready')
      void refreshMics(false)
      const mimeType = preferredMimeType()
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      cloudChunks.current = []
      rec.ondataavailable = (e): void => {
        if (e.data.size > 0) cloudChunks.current.push(e.data)
      }
      rec.onstop = (): void => {
        stream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(cloudChunks.current, { type: rec.mimeType || 'audio/webm' })
        cloudChunks.current = []
        void transcribeBlob(blob)
      }
      rec.start()
      recorder.current = rec
      setCloudRecording(true)
    } catch (e) {
      setCloudRecording(false)
      setCloudError((e as Error).message)
    }
  }

  function stopCloudRecording(): void {
    const rec = recorder.current
    if (rec && rec.state !== 'inactive') rec.stop()
    recorder.current = null
    setCloudRecording(false)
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
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicStatus('unsupported')
      setMicError(t('audio.micUnsupported'))
      return
    }
    stopMicTest()
    setMicError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() })
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctx) throw new Error(t('audio.micUnsupported'))
      const ctx = new Ctx() as AudioContext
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
      meterStream.current = stream
      meterAudio.current = ctx
      setMicStatus('ready')
      setMicTesting(true)
      loop()
      void refreshMics(false)
    } catch (e) {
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

  const transcribeBlob = async (blob: Blob): Promise<void> => {
    if (!blob.size) return
    setCloudBusy(true)
    setCloudError('')
    try {
      const audioBase64 = await blobToBase64(blob)
      const res = await api.ai.transcribeAudio({ audioBase64, mimeType: blob.type || 'audio/webm' })
      appendTranscript(res.text)
    } catch (e) {
      setCloudError((e as Error).message)
    } finally {
      setCloudBusy(false)
    }
  }

  const projectHit = (h: VerseResult): void => {
    const title = `${h.reference} · ${h.versionCode}`
    stage.go({ kind: 'verse', text: h.text, reference: title }, { title, text: h.text })
  }
  const addHit = (h: VerseResult): void => { void addToDeroule(`${h.reference} (${h.versionCode})`, 'verse', { kind: 'verse', text: h.text, reference: `${h.reference} · ${h.versionCode}` }) }

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-microphone" /> {t('audio.title')}
          <span className="ch-r">
            {aiConfigured ? (
              cloudRecording
                ? <button className="btn primary" onClick={stopCloudRecording}><i className="ti ti-player-stop" /> {t('audio.stopOpenAI')}</button>
                : <button className="btn" onClick={() => void startCloudRecording()} disabled={cloudBusy}><i className="ti ti-cloud-upload" /> {cloudBusy ? t('audio.transcribing') : t('audio.recordOpenAI')}</button>
            ) : (
              <span className="hint">{t('audio.openaiMissing')}</span>
            )}
            {SpeechRec ? (
              listening
                ? <button className="btn primary" onClick={stopListening}><i className="ti ti-player-stop" /> {t('audio.stop')}</button>
                : <button className="btn" onClick={startListening}><i className="ti ti-microphone" /> {t('audio.listen')}</button>
            ) : (
              <span className="hint">{t('audio.noSpeech')}</span>
            )}
          </span>
        </div>
        {listening && <div className="flashline"><span className="rec-dot" /> {t('audio.listening')}</div>}
        {browserSpeechError && <div className="flashline warn"><i className="ti ti-alert-circle" /> {t('audio.browserSpeechError')} {browserSpeechError}. {t('audio.browserSpeechFallback')}</div>}
        {cloudRecording && <div className="flashline"><span className="rec-dot" /> {t('audio.openaiRecording')} · {transcriptionModel}</div>}
        {cloudBusy && <div className="flashline"><i className="ti ti-loader-2" /> {t('audio.transcribing')} · {transcriptionModel}</div>}
        {cloudError && <div className="flashline"><i className="ti ti-alert-triangle" /> {cloudError}</div>}
        <div className="micpanel">
          <div className="microw">
            <label className="miclabel" htmlFor="audio-input-device"><i className="ti ti-device-audio-tape" /> {t('audio.micSource')}</label>
            <select
              id="audio-input-device"
              className="fselect micselect"
              value={selectedMic}
              disabled={cloudRecording || micTesting}
              onChange={(e) => { stopMicTest(); setSelectedMic(e.target.value) }}
            >
              <option value="">{t('audio.defaultMic')}</option>
              {audioInputs.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
            </select>
            <button className="btn" type="button" onClick={() => void refreshMics(true)} disabled={cloudRecording || micTesting}><i className="ti ti-key" /> {t('audio.allowMic')}</button>
            <button className="btn" type="button" onClick={() => void refreshMics(false)} disabled={cloudRecording}><i className="ti ti-refresh" /> {t('audio.refreshMics')}</button>
            <button className={micTesting ? 'btn primary' : 'btn'} type="button" onClick={() => micTesting ? stopMicTest() : void startMicTest()} disabled={cloudRecording}>
              <i className={micTesting ? 'ti ti-player-stop' : 'ti ti-wave-sine'} /> {micTesting ? t('audio.stopTest') : t('audio.testMic')}
            </button>
          </div>
          <div className="microw micopts">
            <label><input type="checkbox" checked={echoCancellation} onChange={(e) => setEchoCancellation(e.target.checked)} /> {t('audio.echoCancel')}</label>
            <label><input type="checkbox" checked={noiseSuppression} onChange={(e) => setNoiseSuppression(e.target.checked)} /> {t('audio.noiseSuppression')}</label>
            <label><input type="checkbox" checked={autoGainControl} onChange={(e) => setAutoGainControl(e.target.checked)} /> {t('audio.autoGain')}</label>
            <span className={`micstatus ${micStatus}`}><i className="ti ti-point-filled" /> {micStatusText}</span>
            <span className="micmeter" aria-label={t('audio.micLevel')}><span style={{ width: `${micLevel}%` }} /></span>
            <span className="micpct">{micLevel}%</span>
          </div>
          {micError && <div className="flashline danger"><i className="ti ti-alert-triangle" /> {micError}</div>}
        </div>
        <p className="pcap"><i className="ti ti-info-circle" /> {t('audio.micScope')}</p>
        <textarea className="ftext" style={{ minHeight: 240 }} value={transcript} placeholder={t('audio.placeholder')} onChange={(e) => setTranscript(e.target.value)} />
        <p className="pcap"><i className="ti ti-shield-check" /> {t('audio.safety')}</p>
      </div>

      <div className="card">
        <div className="ch"><i className="ti ti-list-search" /> {t('audio.detected')}</div>
        {hits.length === 0 ? (
          <div className="empty">{t('audio.none')}</div>
        ) : (
          hits.map((h, i) => {
            const title = `${h.reference} · ${h.versionCode}`
            return (
              <div className="res" key={`${h.reference}-${i}`}>
                <div className="r">{h.reference} — {h.versionCode}</div>
                <div className="t">{h.text}</div>
                <div className="acts">
                  <button className="btn icon-only" title={t('btn.preview')} aria-label={t('btn.preview')} onClick={() => stage.preview({ title, text: h.text }, { kind: 'verse', text: h.text, reference: title })}><i className="ti ti-eye" /></button>
                  <button className="btn icon-only" title={t('btn.toDeroule')} aria-label={t('btn.toDeroule')} onClick={() => addHit(h)}><i className="ti ti-list-check" /></button>
                  <button className="btn primary icon-only" title={t('btn.project')} aria-label={t('btn.project')} onClick={() => projectHit(h)}><i className="ti ti-device-tv" /></button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
