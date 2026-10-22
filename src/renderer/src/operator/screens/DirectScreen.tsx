import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { DesktopCaptureSource, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import type { Stage } from '../stage'

const BROWSER_WINDOW_PATTERN = /(?:google chrome|microsoft edge|mozilla firefox|brave|opera|vivaldi|arc|chromium)/i
type SourceMode = 'window' | 'browser'
const SOURCE_MODES: SourceMode[] = ['browser', 'window']

export function isBrowserWindowSource(source: Pick<DesktopCaptureSource, 'name'>): boolean {
  return BROWSER_WINDOW_PATTERN.test(source.name)
}

export default function DirectScreen({ stage, livePayload }: { stage: Stage; livePayload?: ProjectionPayload | null }): JSX.Element {
  const t = useT()
  const [sources, setSources] = useState<DesktopCaptureSource[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [sourceMode, setSourceMode] = useState<SourceMode>('window')
  const tabsId = useId()
  const tabRefs = useRef<Partial<Record<SourceMode, HTMLButtonElement | null>>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [localLiveSource, setLocalLiveSource] = useState<DesktopCaptureSource | null>(null)
  const liveSource = livePayload === undefined
    ? localLiveSource
    : livePayload?.kind === 'liveCapture' ? { id: livePayload.sourceId, name: livePayload.sourceName } : null
  const previewSourceId = liveSource?.id ?? selectedId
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
      setError((e as Error).message || t('direct.loadError'))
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
    if (!previewSourceId) return
    let active = true
    const desktopVideo = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: previewSourceId, maxFrameRate: 30 } }
    void navigator.mediaDevices.getUserMedia({ video: desktopVideo, audio: false } as unknown as MediaStreamConstraints)
      .then((stream) => {
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return }
        previewStream.current = stream
        if (previewRef.current) { previewRef.current.srcObject = stream; void previewRef.current.play().catch(() => undefined) }
      })
      .catch(() => { if (active) setError(t('direct.previewError')) })
    return () => { active = false; stopPreview() }
  }, [previewSourceId])

  const start = (): void => {
    const source = sources.find((item) => item.id === selectedId)
    if (!source) return
    stage.go(
      { kind: 'liveCapture', sourceId: source.id, sourceName: source.name },
      { title: t('direct.liveTitle', { name: source.name }), text: t('direct.shared') }
    )
    setLocalLiveSource(source)
  }

  const stop = (): void => {
    stage.go({ kind: 'blank' }, { title: t('direct.stopped'), text: '' })
    setLocalLiveSource(null)
  }

  // Motif d'onglets ARIA : un seul onglet dans l'ordre de tabulation, ←/→ (et Début/Fin) pour changer.
  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (liveSource) return
    const index = SOURCE_MODES.indexOf(sourceMode)
    const next = event.key === 'ArrowRight' ? SOURCE_MODES[(index + 1) % SOURCE_MODES.length]
      : event.key === 'ArrowLeft' ? SOURCE_MODES[(index + SOURCE_MODES.length - 1) % SOURCE_MODES.length]
      : event.key === 'Home' ? SOURCE_MODES[0]
      : event.key === 'End' ? SOURCE_MODES[SOURCE_MODES.length - 1]
      : null
    if (!next) return
    event.preventDefault()
    setSourceMode(next)
    tabRefs.current[next]?.focus()
  }
  const tabProps = (mode: SourceMode) => ({
    id: `${tabsId}-${mode}`,
    role: 'tab',
    'aria-selected': sourceMode === mode,
    'aria-controls': `${tabsId}-panel`,
    tabIndex: sourceMode === mode ? 0 : -1,
    ref: (element: HTMLButtonElement | null) => { tabRefs.current[mode] = element }
  })

  return (
    <section className={`card direct-share${liveSource ? ' live' : ''}`} aria-labelledby="direct-share-title">
      <div className="ch direct-share-head">
        <span id="direct-share-title"><i aria-hidden="true" className="ti ti-device-desktop-share" /> {t('direct.title')}</span>
        <span className={`broadcast-status${liveSource ? ' live' : ''}`} role="status">
          <span className="status-dot" /> {liveSource ? t('direct.live') : t('direct.offline')}
        </span>
      </div>
      <p className="direct-share-intro">{t('direct.intro')}</p>
      <div className="direct-share-layout">
        <div className="direct-source-panel">
          <div className="share-kind direct-source-kind" role="tablist" aria-label={t('direct.sourceType')} onKeyDown={onTabKeyDown}>
            <button type="button" {...tabProps('browser')} className={sourceMode === 'browser' ? 'on' : ''} disabled={!!liveSource} onClick={() => setSourceMode('browser')}><i aria-hidden="true" className="ti ti-world-www" /> {t('direct.browser')}</button>
            <button type="button" {...tabProps('window')} className={sourceMode === 'window' ? 'on' : ''} disabled={!!liveSource} onClick={() => setSourceMode('window')}><i aria-hidden="true" className="ti ti-app-window" /> {t('direct.window')}</button>
          </div>
          <div className="direct-source-toolbar">
            <strong>{sourceMode === 'browser' ? t('direct.browsers') : t('direct.chooseWindow')}</strong>
            <button type="button" className="iconbtn" aria-label={t('direct.refresh')} title={t('direct.refresh')} disabled={loading || !!liveSource} onClick={() => void refresh()}><i aria-hidden="true" className="ti ti-refresh" /></button>
          </div>
          <div className="share-source-grid direct-source-grid" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${sourceMode}`}>
            {loading ? <div className="share-source-empty">{t('direct.loading')}</div> : visibleSources.length === 0 ? <div className="share-source-empty">{t('direct.empty')}</div> : visibleSources.map((source) => (
              <button type="button" key={source.id} disabled={!!liveSource} className={`share-source${previewSourceId === source.id ? ' selected' : ''}`} aria-pressed={previewSourceId === source.id} onClick={() => { setError(''); setSelectedId(source.id) }}>
                <img src={source.thumbnail} alt="" /><span><i aria-hidden="true" className="ti ti-app-window" /> {source.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="broadcast-preview direct-preview">
          <div className="broadcast-preview-label"><i aria-hidden="true" className="ti ti-eye" /> {t('direct.preview')}</div>
          <video ref={previewRef} muted playsInline autoPlay />
          {!previewSourceId && <div className="broadcast-preview-empty"><i aria-hidden="true" className="ti ti-app-window" /><span>{t('direct.selectHint')}</span></div>}
        </div>
      </div>
      {error && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {error}</div>}
      <div className="direct-share-actions">
        {liveSource
          ? <button type="button" className="btn capture-stop" onClick={stop}><i aria-hidden="true" className="ti ti-player-stop" /> {t('direct.stop')}</button>
          : <button type="button" className="btn primary" disabled={!selectedId || loading} onClick={start}><i aria-hidden="true" className="ti ti-broadcast" /> {t('direct.start')}</button>}
        <span className="hint">{liveSource ? t('direct.visibleHint', { name: liveSource.name }) : t('direct.replaceHint')}</span>
      </div>
    </section>
  )
}
