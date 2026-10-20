import { useEffect, useState } from 'react'
import type { MediaItem, ProjectionBackground, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { buildProjectionBackground, defaultBackgroundId, defaultBackgroundScrim, type BackgroundTarget } from '@/lib/backgrounds'
import type { Stage, Slide } from '../stage'

type BackgroundSettings = Record<BackgroundTarget, { bgId: number | null; voile: number }>
const TARGET_LABELS: Record<BackgroundTarget, string> = {
  projection: 'proj.target.projection',
  home: 'proj.target.home',
  return: 'proj.target.return',
  returnHome: 'proj.target.returnHome'
}

export default function ProjectionScreen({
  stage,
  live,
  livePayload,
  onProjectionBackgroundChange,
  onHomeBackgroundChange,
  onReturnBackgroundChange,
  onReturnContentChange,
  onOpenTimers
}: {
  stage: Stage
  live: Slide | null
  livePayload?: ProjectionPayload | null
  onProjectionBackgroundChange?: (bg: ProjectionBackground) => void
  onHomeBackgroundChange?: (bg: ProjectionBackground) => void
  onReturnBackgroundChange?: (bg: ProjectionBackground) => void
  onReturnContentChange?: (payload: ProjectionPayload | null) => void
  onOpenTimers: () => void
}): JSX.Element {
  const t = useT()
  const [fonds, setFonds] = useState<MediaItem[]>([])
  const [target, setTarget] = useState<BackgroundTarget>('projection')
  const [settings, setSettings] = useState<BackgroundSettings>({
    projection: { bgId: null, voile: 45 },
    home: { bgId: null, voile: 45 },
    returnHome: { bgId: null, voile: 45 },
    return: { bgId: null, voile: 45 }
  })
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<'load' | 'save' | null>(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setLoaded(false)
    setError(null)
    void Promise.all([api.media.list('Tous'), api.settings.get()]).then(([media, appSettings]) => {
      if (!active) return
      setFonds(media.filter((x) => x.type === 'image' || x.type === 'video'))
      setSettings({
        projection: {
          bgId: defaultBackgroundId(appSettings, 'projection'),
          voile: Math.round(defaultBackgroundScrim(appSettings, 'projection') * 100)
        },
        home: {
          bgId: defaultBackgroundId(appSettings, 'home'),
          voile: Math.round(defaultBackgroundScrim(appSettings, 'home') * 100)
        },
        return: {
          bgId: defaultBackgroundId(appSettings, 'return'),
          voile: Math.round(defaultBackgroundScrim(appSettings, 'return') * 100)
        },
        returnHome: {
          bgId: defaultBackgroundId(appSettings, 'returnHome'),
          voile: Math.round(defaultBackgroundScrim(appSettings, 'returnHome') * 100)
        }
      })
      setLoaded(true)
    }).catch(() => { if (active) setError('load') })
    return () => { active = false }
  }, [retry])

  const current = settings[target]
  const bg = fonds.find((m) => m.id === current.bgId) ?? null
  const saveTargetSettings = (nextTarget: BackgroundTarget, next: BackgroundSettings[BackgroundTarget]): void => {
    const patch = {
      projection: { defaultProjectionBackgroundId: next.bgId, defaultProjectionScrim: next.voile / 100 },
      home: { defaultHomeBackgroundId: next.bgId, defaultHomeScrim: next.voile / 100 },
      return: { defaultReturnBackgroundId: next.bgId, defaultReturnScrim: next.voile / 100 },
      returnHome: { defaultReturnHomeBackgroundId: next.bgId, defaultReturnHomeScrim: next.voile / 100 }
    }[nextTarget]
    setError(null)
    void api.settings.save(patch).catch(() => setError('save'))
  }
  const setTargetSettings = (patch: Partial<BackgroundSettings[BackgroundTarget]>): void => {
    if (!loaded) return
    const next = { ...settings[target], ...patch }
    setSettings((s) => ({ ...s, [target]: { ...s[target], ...patch } }))
    if (target === 'home') onHomeBackgroundChange?.(buildProjectionBackground(fonds, next.bgId, next.voile / 100))
    saveTargetSettings(target, next)
  }

  // Applique le fond + voile à la cible active ; debounce pour ne pas spammer l'IPC pendant le glissement.
  useEffect(() => {
    if (!loaded) return
    const id = setTimeout(() => {
      const payload: ProjectionBackground = buildProjectionBackground(fonds, current.bgId, current.voile / 100)
      if (target === 'projection') {
        onProjectionBackgroundChange?.(payload)
        void api.projection.setBackground(payload)
      } else if (target === 'return') {
        onReturnBackgroundChange?.(payload)
        void api.returnScreen.setBackground(payload)
      }
    }, 120)
    return () => clearTimeout(id)
  }, [loaded, target, current.bgId, current.voile, fonds, onProjectionBackgroundChange, onReturnBackgroundChange])

  const text = live?.text ?? ''
  const reference = live?.title ?? ''
  const textPayload = livePayload === undefined
    ? live && !live.media && text.trim() ? { kind: 'verse' as const, text, reference, verses: live.verses, emphasis: live.emphasis, emphasisColor: live.emphasisColor } : null
    : livePayload && ['verse', 'song', 'text'].includes(livePayload.kind) ? livePayload : null
  const hasContent = Boolean(textPayload)
  const homeSlide: Slide = { title: '', text: '' }
  const isHomeTarget = target === 'home' || target === 'returnHome'
  const isPastorTarget = target === 'return' || target === 'returnHome'
  const tile = (payload: ProjectionPayload, slide: Slide): void => {
    if (isPastorTarget) {
      onReturnContentChange?.(payload)
      void api.returnScreen.setContent(payload)
    } else {
      stage.go(payload, slide)
    }
  }
  const showHome = (): void => {
    const homeTarget: BackgroundTarget = isPastorTarget ? 'returnHome' : 'home'
    const home = settings[homeTarget]
    const background = buildProjectionBackground(fonds, home.bgId, home.voile / 100)
    const homePayload: ProjectionPayload = { kind: 'home', background }
    tile(homePayload, homeSlide)
  }

  return (
    <div className="projection-workspace">
      <div className="ch"><i aria-hidden="true" className="ti ti-device-tv" /> {t('proj.title')}</div>
      {error && <div className="empty" role="alert">{t(error === 'load' ? 'proj.loadError' : 'proj.saveError')}{error === 'load' && <button type="button" className="btn" onClick={() => setRetry((value) => value + 1)}>{t('core.retry')}</button>}</div>}

      <div className="ptool">
        <div className="projection-target-controls">
        <span className="lb" style={{ width: 'auto' }}>{t('proj.target')}</span>
        <span className="seg" role="group" aria-label={t('proj.target')}>
          <button className={target === 'projection' ? 'on' : ''} onClick={() => setTarget('projection')} type="button"><i aria-hidden="true" className="ti ti-device-tv" /> {t(TARGET_LABELS.projection)}</button>
          <button className={target === 'home' ? 'on' : ''} onClick={() => setTarget('home')} type="button"><i aria-hidden="true" className="ti ti-home" /> {t(TARGET_LABELS.home)}</button>
          <button className={target === 'return' ? 'on' : ''} onClick={() => setTarget('return')} type="button"><i aria-hidden="true" className="ti ti-broadcast" /> {t(TARGET_LABELS.return)}</button>
          <button className={target === 'returnHome' ? 'on' : ''} onClick={() => setTarget('returnHome')} type="button"><i aria-hidden="true" className="ti ti-home-signal" /> {t(TARGET_LABELS.returnHome)}</button>
        </span>
        </div>
        <div className="projection-scrim-controls">
        <span className="lb" style={{ width: 'auto' }}>{t('proj.scrim')}</span>
        <input className="vvol" disabled={!loaded} style={{ width: 160 }} type="range" min={0} max={100} step={5} value={current.voile} onChange={(e) => setTargetSettings({ voile: Number(e.target.value) })} title={t('proj.scrim')} />
        <span className="vttime">{current.voile} %</span>
        </div>
        <button disabled={!loaded} className={`cp${current.bgId === null ? ' on' : ''}`} onClick={() => setTargetSettings({ bgId: null })}><i aria-hidden="true" className="ti ti-ban" /> {t('proj.noBg')}</button>
      </div>

      <div className="projection-layout">
      <div className="bgpick" aria-label={t('set.defaultBackgrounds')}>
        {!loaded ? (
          !error && <div className="empty">{t('proj.loading')}</div>
        ) : fonds.length === 0 ? (
          <div className="empty">{t('proj.emptyMedia')}</div>
        ) : (
          fonds.map((m) => (
            <button key={m.id} className={`bgtile${current.bgId === m.id ? ' on' : ''}`} aria-pressed={current.bgId === m.id} onClick={() => setTargetSettings({ bgId: m.id })} title={m.title}>
              {m.type === 'video' ? (
                <video src={m.src} poster={m.poster} muted preload="metadata" />
              ) : m.src ? (
                <img src={m.src} alt={m.title} />
              ) : (
                <span className="bgph" style={{ background: m.color }} />
              )}
              {m.type === 'video' && <span className="bgvid"><i aria-hidden="true" className="ti ti-video" /></span>}
              <span className="bgname">{m.title}</span>
            </button>
          ))
        )}
      </div>

      <div className="projection-preview-panel">
      <div className="pslide">
        {bg?.src ? (
          bg.type === 'video'
            ? <video className="pbg pmedia" src={bg.src} poster={bg.poster} autoPlay loop muted playsInline />
            : <img className="pbg pmedia" src={bg.src} alt="" />
        ) : <div className="pbg" style={{ background: 'var(--slide)' }} />}
        <div className="pscrim" style={{ opacity: current.voile / 100 }} />
        {!isHomeTarget && (
          <>
            <div className="pc">
              {hasContent ? (
                <>
                  <div className="big">{text}</div>
                  <div className="sm">{reference.toUpperCase()}</div>
                </>
              ) : (
                <div className="projection-empty-content" role="status">
                  <i className="ti ti-layout-empty" aria-hidden="true" />
                  <strong>{t('proj.noContent')}</strong>
                  <span>{t('proj.selectContentHint')}</span>
                </div>
              )}
            </div>
            {hasContent && <div className="lg">{t('proj.church')}</div>}
          </>
        )}
      </div>

      <div className="acts" style={{ marginTop: 12 }}>
        <button className="btn primary" title={t('proj.projectText')} aria-label={t('proj.projectText')} disabled={!hasContent || isHomeTarget} onClick={() => { if (textPayload && live) tile(textPayload, live) }}><i aria-hidden="true" className="ti ti-device-tv" /> {t('proj.projectText')}</button>
        <span className="hint" style={{ alignSelf: 'center' }}>{isHomeTarget ? t('proj.homeHint') : target === 'projection' ? t('proj.applyMainHint') : t('proj.applyPastorHint')}</span>
      </div>

      <div className="qtiles">
        <button type="button" disabled={!loaded} className="qtile qtile-home"
          onClick={showHome}>
          <i aria-hidden="true" className="ti ti-home" style={{ fontSize: 20 }} /><span className="qs">{t(isPastorTarget ? 'proj.homePastor' : 'proj.homeRoom')}</span>
        </button>
        <button type="button" className="qtile qtile-timer" onClick={onOpenTimers}>
          <i aria-hidden="true" className="ti ti-hourglass" style={{ fontSize: 20 }} /><span className="qs">{t('proj.configureCountdown')}</span>
        </button>
        <button type="button" className="qtile qtile-black"
          onClick={() => tile({ kind: 'black' }, { title: t('proj.black'), text: '' })}>
          <i aria-hidden="true" className="ti ti-square-x" style={{ fontSize: 20 }} /><span className="qs">{t('proj.black')}</span>
        </button>
      </div>

      <p className="pcap">{t('proj.backgroundHint')}</p>
      </div>
      </div>
    </div>
  )
}
