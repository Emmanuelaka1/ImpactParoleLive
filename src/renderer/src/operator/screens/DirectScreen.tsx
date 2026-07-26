import { useEffect, useMemo, useRef, useState } from 'react'
import type { DesktopCaptureSource } from '@shared/types'
import { api } from '@/lib/api'
import type { Stage } from '../stage'

const BROWSER_WINDOW_PATTERN = /(?:google chrome|microsoft edge|mozilla firefox|brave|opera|vivaldi|arc|chromium)/i

export function isBrowserWindowSource(source: Pick<DesktopCaptureSource, 'name'>): boolean {
  return BROWSER_WINDOW_PATTERN.test(source.name)
}

export default function DirectScreen({ stage }: { stage: Stage }): JSX.Element {
  const [sources, setSources] = useState<DesktopCaptureSource[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [sourceMode, setSourceMode] = useState<'window' | 'browser'>('window')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [liveSource, setLiveSource] = useState<DesktopCaptureSource | null>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const previewStream = useRef<MediaStream | null>(null)
  const visibleSources = useMemo(
    // Chrome/Edge peuvent exposer uniquement le titre de l'onglet actif sans le nom du
    // navigateur. En mode navigateur, on place les sources reconnues en premier mais on
    // conserve toutes les autres pour ne jamais masquer une vraie fenêtre de navigateur.
    () => sourceMode === 'browser'
      ? [...sources].sort((a, b) => Number(isBrowserWindowSource(b)) - Number(isBrowserWindowSource(a)))
      : sources,
    [sourceMode, sources]
  )

  const stopPreview = (): void => {
    previewStream.current?.getTracks().forEach((track) => track.stop())
    previewStream.current = null
    if (previewRef.current) previewRef.current.srcObject = null
  }

  const refresh = async (): Promise<void> => {
    setLoading(true)
    setError('')
    try {
      const next = await api.capture.sources('window')
      setSources(next)
      setSelectedId((current) => next.some((source) => source.id === current) ? current : (next[0]?.id ?? ''))
    } catch (e) {
      setError((e as Error).message || 'Impossible de récupérer les fenêtres du back-office.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh(); return stopPreview }, [])
  useEffect(() => {
    setSelectedId((current) => visibleSources.some((source) => source.id === current) ? current : (visibleSources[0]?.id ?? ''))
  }, [visibleSources])
  useEffect(() => {
    stopPreview()
    if (!selectedId) return
    let active = true
    const desktopVideo = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: selectedId, maxFrameRate: 30 } }
    void navigator.mediaDevices.getUserMedia({ video: desktopVideo, audio: false } as unknown as MediaStreamConstraints)
      .then((stream) => {
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return }
        previewStream.current = stream
        if (previewRef.current) { previewRef.current.srcObject = stream; void previewRef.current.play().catch(() => undefined) }
      })
      .catch(() => { if (active) setError('Impossible d’afficher l’aperçu de cette fenêtre.') })
    return () => { active = false; stopPreview() }
  }, [selectedId])

  const start = (): void => {
    const source = sources.find((item) => item.id === selectedId)
    if (!source) return
    stage.go(
      { kind: 'liveCapture', sourceId: source.id, sourceName: source.name },
      { title: `Direct · ${source.name}`, text: 'Fenêtre partagée en direct' }
    )
    setLiveSource(source)
  }

  const stop = (): void => {
    stage.go({ kind: 'blank' }, { title: 'Direct arrêté', text: '' })
    setLiveSource(null)
  }

  return (
    <section className={`card direct-share${liveSource ? ' live' : ''}`} aria-labelledby="direct-share-title">
      <div className="ch direct-share-head">
        <span id="direct-share-title"><i className="ti ti-device-desktop-share" /> Partager une fenêtre en direct</span>
        <span className={`broadcast-status${liveSource ? ' live' : ''}`} role="status">
          <span className="status-dot" /> {liveSource ? 'EN DIRECT' : 'Hors ligne'}
        </span>
      </div>
      <p className="direct-share-intro">Partagez tout votre navigateur ou sélectionnez une fenêtre précise, contrôlez son aperçu, puis envoyez-la sur l’écran de projection.</p>
      <div className="direct-share-layout">
        <div className="direct-source-panel">
          <div className="share-kind direct-source-kind" role="tablist" aria-label="Type de fenêtre à partager">
            <button type="button" role="tab" aria-selected={sourceMode === 'browser'} className={sourceMode === 'browser' ? 'on' : ''} disabled={!!liveSource} onClick={() => setSourceMode('browser')}><i className="ti ti-world-www" /> Navigateur complet</button>
            <button type="button" role="tab" aria-selected={sourceMode === 'window'} className={sourceMode === 'window' ? 'on' : ''} disabled={!!liveSource} onClick={() => setSourceMode('window')}><i className="ti ti-app-window" /> Fenêtre précise</button>
          </div>
          <div className="direct-source-toolbar">
            <strong>{sourceMode === 'browser' ? 'Navigateurs ouverts' : 'Choisir une fenêtre précise'}</strong>
            <button type="button" className="iconbtn" aria-label="Actualiser les fenêtres" title="Actualiser les fenêtres" disabled={loading || !!liveSource} onClick={() => void refresh()}><i className="ti ti-refresh" /></button>
          </div>
          <div className="share-source-grid direct-source-grid" aria-label="Fenêtres disponibles">
            {loading ? <div className="share-source-empty">Recherche des fenêtres…</div> : visibleSources.length === 0 ? <div className="share-source-empty">Aucune fenêtre disponible. Ouvrez la fenêtre à partager, puis actualisez.</div> : visibleSources.map((source) => (
              <button type="button" key={source.id} disabled={!!liveSource} className={`share-source${selectedId === source.id ? ' selected' : ''}`} aria-pressed={selectedId === source.id} onClick={() => { setError(''); setSelectedId(source.id) }}>
                <img src={source.thumbnail} alt="" /><span><i className="ti ti-app-window" /> {source.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="broadcast-preview direct-preview">
          <div className="broadcast-preview-label"><i className="ti ti-eye" /> Aperçu avant projection</div>
          <video ref={previewRef} muted playsInline autoPlay />
          {!selectedId && <div className="broadcast-preview-empty"><i className="ti ti-app-window" /><span>Sélectionnez une fenêtre à partager.</span></div>}
        </div>
      </div>
      {error && <div className="flashline danger" role="alert"><i className="ti ti-alert-triangle" /> {error}</div>}
      <div className="direct-share-actions">
        {liveSource
          ? <button type="button" className="btn capture-stop" onClick={stop}><i className="ti ti-player-stop" /> Arrêter le direct</button>
          : <button type="button" className="btn primary" disabled={!selectedId || loading} onClick={start}><i className="ti ti-broadcast" /> Partager sur l’écran de projection</button>}
        <span className="hint">{liveSource ? `${liveSource.name} est visible sur la sortie de projection.` : 'La fenêtre sélectionnée remplace temporairement le contenu projeté.'}</span>
      </div>
    </section>
  )
}
