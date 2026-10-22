import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useT, type Translator } from '@/lib/i18n'
import { formatDuration as fmt } from '@/lib/format'
import { preferredMicConstraints } from '@/lib/micPreferences'
import { createLevelMeter, type LevelMeter } from '@/lib/levelMeter'
import { tabListKeyDown } from '@/lib/ariaTabs'
import EmptyState from '../EmptyState'
import { LiveStatus } from '../LiveStatus'
import { api } from '@/lib/api'
import type { BrowserBroadcastOffer, DesktopCaptureSource } from '@shared/types'

/** Prise terminée, gardée en mémoire seulement (URL blob) : `downloaded` une fois son lien activé. */
interface Recording { id: number; url: string; seconds: number; label: string; downloaded: boolean }

const SHARE_KINDS = ['screen', 'window'] as const
type ShareKind = typeof SHARE_KINDS[number]
/** Collecte ICE bloquée : au-delà, la réponse part avec les candidats déjà réunis. */
const ICE_TIMEOUT_MS = 3000
/** Profil de la vague (barres centrales plus hautes) : poids appliqué au niveau du micro. */
const WAVE_WEIGHTS = [0.35, 0.5, 0.65, 0.8, 0.9, 1, 0.95, 1, 0.9, 0.8, 0.65, 0.5, 0.35]

/**
 * Niveau publié par levelMeter (0–100) → amplitude de la vague (0–1). La racine carrée rend
 * visible la voix parlée, dont le RMS reste faible (niveau ≈ 10–30).
 */
export function waveAmplitude(level: number): number {
  return Math.min(1, Math.sqrt(Math.max(0, level) / 100))
}

/**
 * Message de confirmation avant de quitter l'onglet, ou chaîne vide quand rien ne serait perdu :
 * prise ou diffusion en cours (`active`) et prises terminées non téléchargées (`pendingTakes`).
 */
export function captationLeaveMessage(t: Translator, active: boolean, pendingTakes: number): string {
  const losses = [
    active ? t('capture.leaveActive') : '',
    pendingTakes > 0 ? t(pendingTakes > 1 ? 'capture.leavePendingMany' : 'capture.leavePendingOne', { count: pendingTakes }) : ''
  ].filter(Boolean)
  return losses.length ? [...losses, t('capture.leaveContinue')].join(' ') : ''
}

/**
 * Module Captation & enregistrement (§36, V2/V3) — volet audio fonctionnel via MediaRecorder
 * (enregistre le micro choisi dans IA Audio, sinon l'entrée par défaut). La captation vidéo
 * multi-caméra via clients mobiles nécessite le serveur de session (V3) et est ici signalée comme telle.
 * L'écran est démonté à chaque changement d'onglet, ce qui coupe la prise et la diffusion et perd les
 * prises gardées en mémoire : `onBusyChange` transmet à la coque le message de confirmation à
 * afficher avant de quitter (chaîne vide quand rien ne serait perdu).
 */
export default function CaptationScreen({ onBusyChange }: { onBusyChange?: (leaveMessage: string) => void }): JSX.Element {
  const t = useT()
  const [recording, setRecording] = useState(false)
  const [starting, setStarting] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const startedAt = useRef(0)
  const audioRequest = useRef(0)
  const audioPending = useRef(false)
  const mounted = useRef(false)
  const recordingUrls = useRef(new Set<string>())
  const wave = useRef<HTMLDivElement | null>(null)
  const meter = useRef<LevelMeter | null>(null)
  const [shareKind, setShareKind] = useState<ShareKind>('screen')
  const [shareSources, setShareSources] = useState<DesktopCaptureSource[]>([])
  const [shareLoading, setShareLoading] = useState(false)
  const [selectedSource, setSelectedSource] = useState('')
  const [broadcastUrl, setBroadcastUrl] = useState('')
  const [broadcastStarting, setBroadcastStarting] = useState(false)
  const [broadcastError, setBroadcastError] = useState('')
  const [viewerCount, setViewerCount] = useState(0)
  const sharedStream = useRef<MediaStream | null>(null)
  const previewVideo = useRef<HTMLVideoElement | null>(null)
  const peers = useRef(new Map<string, RTCPeerConnection>())
  const sourceRequest = useRef(0)
  const broadcastRequest = useRef(0)
  const broadcastPending = useRef(false)
  const pollError = useRef('')
  const onBusyChangeRef = useRef(onBusyChange)
  onBusyChangeRef.current = onBusyChange
  // Numéro de la prise suivante : jamais réattribué après une suppression (noms et fichiers distincts).
  const nextRecordingNumber = useRef(1)
  // Ce qui serait perdu en quittant l'onglet : la prise en cours, la diffusion et les prises
  // terminées qui n'ont pas été téléchargées.
  const pendingTakes = recordings.filter((r) => !r.downloaded).length
  const leaveMessage = captationLeaveMessage(t, recording || !!broadcastUrl, pendingTakes)

  useEffect(() => { onBusyChangeRef.current?.(leaveMessage) }, [leaveMessage])
  useEffect(() => () => onBusyChangeRef.current?.(''), [])

  useEffect(() => {
    if (!recording) return
    const id = setInterval(() => setElapsed(Math.floor((performance.now() - startedAt.current) / 1000)), 250)
    return () => clearInterval(id)
  }, [recording])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      audioRequest.current++
      audioPending.current = false
      stopLevel()
      const current = recorder.current
      if (current) {
        current.ondataavailable = null
        current.onstop = null
        if (current.state !== 'inactive') current.stop()
        current.stream.getTracks().forEach((tr) => tr.stop())
        recorder.current = null
      }
      recordingUrls.current.forEach((url) => URL.revokeObjectURL(url))
      recordingUrls.current.clear()
      void stopBroadcast()
    }
  }, [])

  const refreshShareSources = async (kind: ShareKind = shareKind): Promise<void> => {
    const request = ++sourceRequest.current
    setShareLoading(true)
    setBroadcastError('')
    try {
      const sources = await api.capture.sources(kind)
      if (!mounted.current || request !== sourceRequest.current) return
      setShareSources(sources)
      setSelectedSource((current) => sources.some((source) => source.id === current) ? current : (sources[0]?.id ?? ''))
    } catch (e) {
      if (mounted.current && request === sourceRequest.current) setBroadcastError((e as Error).message || t('capture.loadError'))
    } finally {
      if (mounted.current && request === sourceRequest.current) setShareLoading(false)
    }
  }

  useEffect(() => { void refreshShareSources(shareKind) }, [shareKind])

  const waitForIce = (pc: RTCPeerConnection): Promise<void> => pc.iceGatheringState === 'complete'
    ? Promise.resolve()
    : new Promise((resolve) => {
      const done = (): void => {
        window.clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange', onChange)
        resolve()
      }
      const onChange = (): void => {
        if (pc.iceGatheringState === 'complete') done()
      }
      const timer = window.setTimeout(done, ICE_TIMEOUT_MS)
      pc.addEventListener('icegatheringstatechange', onChange)
    })

  const updateViewerCount = (): void => {
    setViewerCount([...peers.current.values()].filter((pc) => pc.connectionState === 'connected').length)
  }

  const answerOffer = async (offer: BrowserBroadcastOffer, stream: MediaStream): Promise<void> => {
    if (peers.current.has(offer.id)) return
    const pc = new RTCPeerConnection()
    peers.current.set(offer.id, pc)
    pc.onconnectionstatechange = (): void => {
      updateViewerCount()
      if (['failed', 'closed'].includes(pc.connectionState)) { pc.close(); peers.current.delete(offer.id); updateViewerCount() }
    }
    try {
      stream.getTracks().forEach((track) => pc.addTrack(track, stream))
      await pc.setRemoteDescription({ type: offer.type, sdp: offer.sdp })
      await pc.setLocalDescription(await pc.createAnswer())
      await waitForIce(pc)
      if (pc.localDescription) await api.broadcast.answer(offer.id, { type: 'answer', sdp: pc.localDescription.sdp })
    } catch (e) {
      // Offre invalide ou réponse refusée : seul ce spectateur est abandonné (nouvel essai au cycle suivant).
      pc.close()
      peers.current.delete(offer.id)
      updateViewerCount()
      throw e
    }
  }

  /** Erreur du cycle de signalisation ; un cycle réussi n'efface que sa propre erreur. */
  const reportPoll = (message: string): void => {
    const previous = pollError.current
    pollError.current = message
    setBroadcastError((current) => message || (current === previous ? '' : current))
  }

  useEffect(() => {
    if (!broadcastUrl || !sharedStream.current) return
    let active = true
    const poll = async (): Promise<void> => {
      try {
        const stream = sharedStream.current
        if (!active || !stream) return
        const offers = await api.broadcast.offers()
        if (!active || sharedStream.current !== stream) return
        // Une offre en échec ne fait pas échouer les autres spectateurs du cycle.
        const results = await Promise.allSettled(offers.map((offer) => answerOffer(offer, stream)))
        if (!active) return
        const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
        reportPoll(failure ? (failure.reason as Error | undefined)?.message || t('capture.viewerError') : '')
      } catch (e) {
        if (active) reportPoll((e as Error).message || t('capture.viewerError'))
      }
    }
    void poll()
    const id = window.setInterval(() => void poll(), 700)
    return () => { active = false; window.clearInterval(id) }
  }, [broadcastUrl])

  const startBroadcast = async (): Promise<void> => {
    const source = shareSources.find((item) => item.id === selectedSource)
    if (!source || broadcastPending.current || sharedStream.current) return
    broadcastPending.current = true
    const request = ++broadcastRequest.current
    const current = (): boolean => mounted.current && request === broadcastRequest.current
    setBroadcastStarting(true)
    setBroadcastError('')
    let stream: MediaStream | undefined
    try {
      const desktopVideo = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: source.id, maxFrameRate: 30 } }
      const desktopAudio = { mandatory: { chromeMediaSource: 'desktop' } }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: desktopVideo, audio: desktopAudio } as unknown as MediaStreamConstraints)
      } catch {
        if (!current()) return
        stream = await navigator.mediaDevices.getUserMedia({ video: desktopVideo, audio: false } as unknown as MediaStreamConstraints)
      }
      if (!current()) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => void stopBroadcast(), { once: true })
      sharedStream.current = stream
      if (previewVideo.current) { previewVideo.current.srcObject = stream; void previewVideo.current.play().catch(() => undefined) }
      const session = await api.broadcast.start()
      if (!current()) {
        await api.broadcast.stop().catch(() => undefined)
        return
      }
      setBroadcastUrl(session.url)
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop())
      if (sharedStream.current === stream) sharedStream.current = null
      if (current()) {
        if (previewVideo.current) previewVideo.current.srcObject = null
        setBroadcastError((e as Error).message || t('capture.startError'))
      }
    } finally {
      broadcastPending.current = false
      if (current()) setBroadcastStarting(false)
    }
  }

  async function stopBroadcast(): Promise<void> {
    broadcastRequest.current++
    sharedStream.current?.getTracks().forEach((track) => track.stop())
    sharedStream.current = null
    if (previewVideo.current) previewVideo.current.srcObject = null
    peers.current.forEach((pc) => pc.close())
    peers.current.clear()
    if (mounted.current) {
      setViewerCount(0)
      setBroadcastUrl('')
      setBroadcastStarting(false)
    }
    await api.broadcast.stop().catch(() => undefined)
  }

  /** Niveau écrit directement dans la variable CSS de la vague : aucun rendu React par mesure. */
  const showLevel = (level: number): void => {
    wave.current?.style.setProperty('--level', waveAmplitude(level).toFixed(3))
  }
  /** Coupe le vumètre (AudioContext fermé) et ramène la vague au repos. */
  function stopLevel(): void {
    meter.current?.stop()
    meter.current = null
    showLevel(0)
  }
  const startLevel = (stream: MediaStream): void => {
    stopLevel()
    try {
      meter.current = createLevelMeter(stream, showLevel)
    } catch {
      // La vague est accessoire : sans Web Audio, la prise continue et la vague reste au repos.
      meter.current = null
    }
  }

  const start = async (): Promise<void> => {
    if (audioPending.current || recorder.current) return
    audioPending.current = true
    const request = ++audioRequest.current
    setStarting(true)
    setError('')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: preferredMicConstraints() })
      if (!mounted.current || request !== audioRequest.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      const started = performance.now()
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      mr.onstop = () => {
        mr.stream.getTracks().forEach((tr) => tr.stop())
        if (recorder.current === mr) {
          recorder.current = null
          stopLevel()
        }
        if (!mounted.current || request !== audioRequest.current) return
        const url = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }))
        recordingUrls.current.add(url)
        const seconds = Math.round((performance.now() - started) / 1000)
        // Le numéro sert aussi d'identifiant : deux prises arrêtées dans la même milliseconde restent distinctes.
        const id = nextRecordingNumber.current++
        const label = t('capture.recordingName', { count: id })
        setRecordings((r) => [{ id, url, seconds, label, downloaded: false }, ...r])
        setRecording(false)
      }
      startedAt.current = started
      mr.start()
      recorder.current = mr
      startLevel(stream)
      setElapsed(0)
      setRecording(true)
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      if (mounted.current && request === audioRequest.current) setError(t('rec.noMic'))
    } finally {
      if (mounted.current && request === audioRequest.current) {
        audioPending.current = false
        setStarting(false)
      }
    }
  }
  const stop = (): void => {
    const current = recorder.current
    if (current && current.state !== 'inactive') current.stop()
  }
  /** Supprime une prise après confirmation : elle n'existe qu'en mémoire, rien ne permet de la retrouver. */
  const remove = (rec: Recording): void => {
    if (!window.confirm(t('rec.deleteConfirm', { name: rec.label }))) return
    URL.revokeObjectURL(rec.url)
    recordingUrls.current.delete(rec.url)
    setRecordings((r) => r.filter((x) => x.id !== rec.id))
  }
  /**
   * Lien de téléchargement activé : la prise ne compte plus parmi celles que quitter l'onglet perdrait
   * (approximation : la boîte d'enregistrement peut encore être annulée).
   */
  const markDownloaded = (id: number): void => {
    setRecordings((r) => r.map((x) => (x.id === id && !x.downloaded ? { ...x, downloaded: true } : x)))
  }

  return (
    <div className="capture-page">
      <section className={`card browser-broadcast${broadcastUrl ? ' live' : ''}`} aria-labelledby="browser-broadcast-title">
        <div className="ch">
          <span id="browser-broadcast-title"><i aria-hidden="true" className="ti ti-device-desktop-share" /> {t('capture.title')}</span>
          <span className={`broadcast-status${broadcastUrl ? ' live' : ''}`}><span className="status-dot" /> {broadcastUrl ? t(viewerCount > 1 ? 'capture.liveMany' : 'capture.liveOne', { count: viewerCount }) : t('capture.offline')}</span>
        </div>
        <div className="broadcast-layout">
          <div className="broadcast-setup">
            <div className="share-kind-row">
              <div
                className="share-kind"
                role="tablist"
                aria-label={t('capture.sourceType')}
                onKeyDown={tabListKeyDown(SHARE_KINDS, shareKind, setShareKind, (kind) => `capture-kind-${kind}`)}
              >
                {SHARE_KINDS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    role="tab"
                    id={`capture-kind-${kind}`}
                    aria-controls="capture-share-sources"
                    aria-selected={shareKind === kind}
                    tabIndex={shareKind === kind ? 0 : -1}
                    className={shareKind === kind ? 'on' : ''}
                    disabled={!!broadcastUrl || broadcastStarting}
                    onClick={() => setShareKind(kind)}
                  >
                    <i aria-hidden="true" className={`ti ${kind === 'screen' ? 'ti-device-desktop' : 'ti-app-window'}`} /> {t(kind === 'screen' ? 'capture.fullScreen' : 'capture.window')}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="iconbtn"
                title={t('capture.refresh')}
                aria-label={t('capture.refresh')}
                disabled={shareLoading || !!broadcastUrl || broadcastStarting}
                onClick={() => void refreshShareSources()}
              >
                <i aria-hidden="true" className="ti ti-refresh" />
              </button>
            </div>
            {!broadcastUrl && <div className="share-source-grid" role="tabpanel" id="capture-share-sources" aria-labelledby={`capture-kind-${shareKind}`}>
              {shareLoading ? <div className="share-source-empty">{t('capture.loading')}</div> : shareSources.length === 0 ? <div className="share-source-empty">{t('capture.empty')}</div> : shareSources.map((source) => (
                <button type="button" key={source.id} disabled={broadcastStarting} className={`share-source${selectedSource === source.id ? ' selected' : ''}`} aria-pressed={selectedSource === source.id} onClick={() => setSelectedSource(source.id)}>
                  <img src={source.thumbnail} alt="" /><span><i aria-hidden="true" className={`ti ${source.kind === 'screen' ? 'ti-device-desktop' : 'ti-app-window'}`} /> {source.name}</span>
                </button>
              ))}
            </div>}
            {broadcastUrl ? (
              <div className="broadcast-link-block">
                <span>{t('capture.linkHint')}</span>
                <div>
                  <input readOnly value={broadcastUrl} aria-label={t('capture.link')} />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void navigator.clipboard.writeText(broadcastUrl).catch(() => setBroadcastError(t('poll.copyFailed')))}
                  >
                    <i aria-hidden="true" className="ti ti-copy" /> {t('capture.copy')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn primary broadcast-start"
                disabled={!selectedSource || shareLoading || broadcastStarting}
                aria-busy={broadcastStarting}
                onClick={() => void startBroadcast()}
              >
                <i aria-hidden="true" className="ti ti-broadcast" /> {t('capture.start')}
              </button>
            )}
            {broadcastUrl && <button type="button" className="btn capture-stop broadcast-stop" onClick={() => void stopBroadcast()}><i aria-hidden="true" className="ti ti-player-stop" /> {t('capture.stop')}</button>}
            <LiveStatus className="flashline warn">{broadcastUrl && <><i aria-hidden="true" className="ti ti-alert-circle" /> {t('capture.leaveWarning')}</>}</LiveStatus>
            {broadcastError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {broadcastError}</div>}
          </div>
          <div className="broadcast-preview">
            <div className="broadcast-preview-label"><i aria-hidden="true" className="ti ti-eye" /> {t('capture.preview')}</div>
            <video ref={previewVideo} muted playsInline autoPlay />
            {!broadcastUrl && <div className="broadcast-preview-empty"><i aria-hidden="true" className="ti ti-device-desktop-share" /><span>{t('capture.selectHint')}</span></div>}
          </div>
        </div>
      </section>
    <div className="grid2">
      <div className="card capture-audio-card">
        <div className="ch"><i aria-hidden="true" className="ti ti-microphone-2" /> {t('rec.audioTitle')}</div>
        <div className={`capture-console${recording ? ' recording' : ''}`}>
          <div className="capture-state" role="status" aria-live="polite">
            <span className="capture-state-mark"><i aria-hidden="true" className="ti ti-microphone" /></span>
            <span className="capture-state-copy">
              <strong>{recording ? t('rec.recording') : t('rec.ready')}</strong>
              <small>{t('rec.source')}</small>
            </span>
          </div>
          <div className="big-timer">
            {recording && <span className="rec-dot" />}{fmt(elapsed)}
          </div>
          <div className="capture-wave" ref={wave} aria-hidden="true">
            {WAVE_WEIGHTS.map((weight, i) => <span key={i} style={{ '--w': weight, '--i': i } as CSSProperties} />)}
          </div>
          <div className="timer-ctrls">
            {recording
              ? <button className="btn capture-stop" onClick={stop}><i aria-hidden="true" className="ti ti-player-stop" /> {t('rec.stop')}</button>
              : <button className="btn primary" disabled={starting} aria-busy={starting} onClick={() => void start()}><i aria-hidden="true" className="ti ti-player-record" /> {t('rec.start')}</button>}
          </div>
        </div>
        <LiveStatus className="flashline warn">{recording && <><i aria-hidden="true" className="ti ti-alert-circle" /> {t('capture.leaveWarning')}</>}</LiveStatus>
        {error && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {error}</div>}
        <p className="pcap"><i aria-hidden="true" className="ti ti-device-mobile" /> {t('rec.cameraNote')}</p>
      </div>

      <div className="card capture-recordings-card">
        <div className="ch"><i aria-hidden="true" className="ti ti-microphone-2" /> {t('rec.recordings')}<span className="ch-r badge">{recordings.length}</span></div>
        {recordings.length === 0 ? (
          <EmptyState icon="ti-wave-sine" title={t('rec.emptyTitle')} description={t('rec.empty')} fill />
        ) : (
          recordings.map((r) => (
            <div className="res" key={r.id}>
              <div className="r">{r.label} <span className="meta">{fmt(r.seconds)}</span></div>
              <audio controls src={r.url} />
              <div className="acts">
                <a className="btn" href={r.url} download={`${r.label}.webm`} aria-label={t('rec.downloadNamed', { name: r.label })} onClick={() => markDownloaded(r.id)}><i aria-hidden="true" className="ti ti-download" /> {t('rec.download')}</a>
                <button type="button" className="btn danger" aria-label={t('rec.deleteNamed', { name: r.label })} onClick={() => remove(r)}><i aria-hidden="true" className="ti ti-trash" /> {t('rec.delete')}</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
    </div>
  )
}
