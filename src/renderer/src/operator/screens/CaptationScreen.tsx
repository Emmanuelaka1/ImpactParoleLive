import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import { formatDuration as fmt } from '@/lib/format'
import EmptyState from '../EmptyState'
import { api } from '@/lib/api'
import type { BrowserBroadcastOffer, DesktopCaptureSource } from '@shared/types'

interface Recording { id: number; url: string; seconds: number; label: string }

/**
 * Module Captation & enregistrement (§36, V2/V3) — volet audio fonctionnel via MediaRecorder
 * (enregistre l'entrée audio par défaut). La captation vidéo multi-caméra via clients mobiles
 * nécessite le serveur de session (V3) et est ici signalée comme telle.
 */
export default function CaptationScreen(): JSX.Element {
  const t = useT()
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const recRef = useRef<Recording[]>([])
  const [shareKind, setShareKind] = useState<'screen' | 'window'>('screen')
  const [shareSources, setShareSources] = useState<DesktopCaptureSource[]>([])
  const [shareLoading, setShareLoading] = useState(false)
  const [selectedSource, setSelectedSource] = useState('')
  const [broadcastUrl, setBroadcastUrl] = useState('')
  const [broadcastError, setBroadcastError] = useState('')
  const [viewerCount, setViewerCount] = useState(0)
  const sharedStream = useRef<MediaStream | null>(null)
  const previewVideo = useRef<HTMLVideoElement | null>(null)
  const peers = useRef(new Map<string, RTCPeerConnection>())
  recRef.current = recordings // pour révoquer les blob URLs au démontage

  useEffect(() => {
    if (!recording) return
    const id = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(id)
  }, [recording])
  useEffect(() => () => {
    recRef.current.forEach((r) => URL.revokeObjectURL(r.url))
    recorder.current?.stream.getTracks().forEach((tr) => tr.stop())
    void stopBroadcast()
  }, [])

  const refreshShareSources = async (kind: 'screen' | 'window' = shareKind): Promise<void> => {
    setShareLoading(true)
    setBroadcastError('')
    try {
      const sources = await api.capture.sources(kind)
      setShareSources(sources)
      setSelectedSource((current) => sources.some((source) => source.id === current) ? current : (sources[0]?.id ?? ''))
    } catch (e) {
      setBroadcastError((e as Error).message || 'Impossible de lister les sources à partager.')
    } finally {
      setShareLoading(false)
    }
  }

  useEffect(() => { void refreshShareSources(shareKind) }, [shareKind])

  const waitForIce = (pc: RTCPeerConnection): Promise<void> => pc.iceGatheringState === 'complete'
    ? Promise.resolve()
    : new Promise((resolve) => {
      const onChange = (): void => {
        if (pc.iceGatheringState !== 'complete') return
        pc.removeEventListener('icegatheringstatechange', onChange)
        resolve()
      }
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
    stream.getTracks().forEach((track) => pc.addTrack(track, stream))
    await pc.setRemoteDescription({ type: offer.type, sdp: offer.sdp })
    await pc.setLocalDescription(await pc.createAnswer())
    await waitForIce(pc)
    if (pc.localDescription) await api.broadcast.answer(offer.id, { type: 'answer', sdp: pc.localDescription.sdp })
  }

  useEffect(() => {
    if (!broadcastUrl || !sharedStream.current) return
    let active = true
    const poll = async (): Promise<void> => {
      try {
        const stream = sharedStream.current
        if (!active || !stream) return
        const offers = await api.broadcast.offers()
        await Promise.all(offers.map((offer) => answerOffer(offer, stream)))
      } catch (e) {
        if (active) setBroadcastError((e as Error).message || 'Connexion spectateur impossible.')
      }
    }
    void poll()
    const id = window.setInterval(() => void poll(), 700)
    return () => { active = false; window.clearInterval(id) }
  }, [broadcastUrl])

  const startBroadcast = async (): Promise<void> => {
    const source = shareSources.find((item) => item.id === selectedSource)
    if (!source) return
    setBroadcastError('')
    try {
      const desktopVideo = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: source.id, maxFrameRate: 30 } }
      const desktopAudio = { mandatory: { chromeMediaSource: 'desktop' } }
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: desktopVideo, audio: desktopAudio } as unknown as MediaStreamConstraints)
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: desktopVideo, audio: false } as unknown as MediaStreamConstraints)
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => void stopBroadcast(), { once: true })
      sharedStream.current = stream
      if (previewVideo.current) { previewVideo.current.srcObject = stream; void previewVideo.current.play().catch(() => undefined) }
      const session = await api.broadcast.start()
      setBroadcastUrl(session.url)
    } catch (e) {
      sharedStream.current?.getTracks().forEach((track) => track.stop())
      sharedStream.current = null
      setBroadcastError((e as Error).message || 'Le partage a été annulé ou refusé.')
    }
  }

  async function stopBroadcast(): Promise<void> {
    sharedStream.current?.getTracks().forEach((track) => track.stop())
    sharedStream.current = null
    if (previewVideo.current) previewVideo.current.srcObject = null
    peers.current.forEach((pc) => pc.close())
    peers.current.clear()
    setViewerCount(0)
    setBroadcastUrl('')
    await api.broadcast.stop().catch(() => undefined)
  }

  const start = async (): Promise<void> => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunks.current = []
      mr.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      mr.onstop = () => {
        const url = URL.createObjectURL(new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' }))
        const seconds = Math.round((performance.now() - startedAt.current) / 1000)
        setRecordings((r) => [{ id: Date.now(), url, seconds, label: `Enregistrement ${r.length + 1}` }, ...r])
        stream.getTracks().forEach((tr) => tr.stop())
      }
      startedAt.current = performance.now()
      mr.start()
      recorder.current = mr
      setElapsed(0)
      setRecording(true)
    } catch {
      setError(t('rec.noMic'))
    }
  }
  const stop = (): void => { recorder.current?.stop(); setRecording(false) }
  const remove = (id: number): void => setRecordings((r) => {
    const rec = r.find((x) => x.id === id)
    if (rec) URL.revokeObjectURL(rec.url)
    return r.filter((x) => x.id !== id)
  })

  return (
    <div className="capture-page">
      <section className={`card browser-broadcast${broadcastUrl ? ' live' : ''}`} aria-labelledby="browser-broadcast-title">
        <div className="ch">
          <span id="browser-broadcast-title"><i className="ti ti-device-desktop-share" /> Diffusion navigateur</span>
          <span className={`broadcast-status${broadcastUrl ? ' live' : ''}`}><span className="status-dot" /> {broadcastUrl ? `EN DIRECT · ${viewerCount} spectateur${viewerCount > 1 ? 's' : ''}` : 'Hors ligne'}</span>
        </div>
        <div className="broadcast-layout">
          <div className="broadcast-setup">
            <div className="share-kind" role="tablist" aria-label="Type de source à partager">
              <button type="button" role="tab" aria-selected={shareKind === 'screen'} className={shareKind === 'screen' ? 'on' : ''} disabled={!!broadcastUrl} onClick={() => setShareKind('screen')}><i className="ti ti-device-desktop" /> Écran complet</button>
              <button type="button" role="tab" aria-selected={shareKind === 'window'} className={shareKind === 'window' ? 'on' : ''} disabled={!!broadcastUrl} onClick={() => setShareKind('window')}><i className="ti ti-app-window" /> Fenêtre précise</button>
              <button type="button" className="iconbtn" title="Actualiser les sources" disabled={shareLoading || !!broadcastUrl} onClick={() => void refreshShareSources()}><i className="ti ti-refresh" /></button>
            </div>
            {!broadcastUrl && <div className="share-source-grid" aria-label="Sources disponibles">
              {shareLoading ? <div className="share-source-empty">Recherche des sources…</div> : shareSources.length === 0 ? <div className="share-source-empty">Aucune source disponible.</div> : shareSources.map((source) => (
                <button type="button" key={source.id} className={`share-source${selectedSource === source.id ? ' selected' : ''}`} aria-pressed={selectedSource === source.id} onClick={() => setSelectedSource(source.id)}>
                  <img src={source.thumbnail} alt="" /><span><i className={`ti ${source.kind === 'screen' ? 'ti-device-desktop' : 'ti-app-window'}`} /> {source.name}</span>
                </button>
              ))}
            </div>}
            {broadcastUrl ? <div className="broadcast-link-block"><span>Lien à ouvrir sur le même Wi-Fi</span><div><input readOnly value={broadcastUrl} aria-label="Lien de diffusion" /><button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(broadcastUrl)}><i className="ti ti-copy" /> Copier</button></div></div> : <button type="button" className="btn primary broadcast-start" disabled={!selectedSource || shareLoading} onClick={() => void startBroadcast()}><i className="ti ti-broadcast" /> Démarrer la diffusion</button>}
            {broadcastUrl && <button type="button" className="btn capture-stop broadcast-stop" onClick={() => void stopBroadcast()}><i className="ti ti-player-stop" /> Arrêter la diffusion</button>}
            {broadcastError && <div className="flashline danger"><i className="ti ti-alert-triangle" /> {broadcastError}</div>}
          </div>
          <div className="broadcast-preview">
            <div className="broadcast-preview-label"><i className="ti ti-eye" /> Aperçu de la diffusion</div>
            <video ref={previewVideo} muted playsInline autoPlay />
            {!broadcastUrl && <div className="broadcast-preview-empty"><i className="ti ti-device-desktop-share" /><span>Sélectionnez une source puis démarrez la diffusion.</span></div>}
          </div>
        </div>
      </section>
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-microphone-2" /> {t('rec.audioTitle')}</div>
        <div className={`capture-console${recording ? ' recording' : ''}`}>
          <div className="capture-state" role="status" aria-live="polite">
            <span className="capture-state-mark"><i className="ti ti-microphone" /></span>
            <span className="capture-state-copy">
              <strong>{recording ? t('rec.recording') : t('rec.ready')}</strong>
              <small>{t('rec.source')}</small>
            </span>
          </div>
          <div className="big-timer">
            {recording && <span className="rec-dot" />}{fmt(elapsed)}
          </div>
          <div className="capture-wave" aria-hidden="true">
            {Array.from({ length: 13 }, (_, i) => <span key={i} />)}
          </div>
          <div className="timer-ctrls">
            {recording
              ? <button className="btn capture-stop" aria-pressed="true" onClick={stop}><i className="ti ti-player-stop" /> {t('rec.stop')}</button>
              : <button className="btn primary" aria-pressed="false" onClick={() => void start()}><i className="ti ti-player-record" /> {t('rec.start')}</button>}
          </div>
        </div>
        {error && <div className="flashline" style={{ color: 'var(--danger, #e24b4a)' }}><i className="ti ti-alert-triangle" /> {error}</div>}
        <p className="pcap"><i className="ti ti-device-mobile" /> {t('rec.cameraNote')}</p>
      </div>

      <div className="card">
        <div className="ch"><i className="ti ti-microphone-2" /> {t('rec.recordings')}</div>
        {recordings.length === 0 ? (
          <EmptyState icon="ti-wave-sine" title={t('rec.emptyTitle')} description={t('rec.empty')} fill />
        ) : (
          recordings.map((r) => (
            <div className="res" key={r.id}>
              <div className="r">{r.label} <span className="meta">{fmt(r.seconds)}</span></div>
              <audio controls src={r.url} style={{ width: '100%', marginTop: 8 }} />
              <div className="acts" style={{ marginTop: 8 }}>
                <a className="btn" href={r.url} download={`${r.label}.webm`}><i className="ti ti-download" /> {t('rec.download')}</a>
                <button className="btn" onClick={() => remove(r.id)} style={{ color: 'var(--danger, #e24b4a)' }}><i className="ti ti-trash" /> {t('poll.delete')}</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
    </div>
  )
}
