import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import type { AppSettingsView, MediaItem, ProjectionBackground, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import {
  BACKGROUND_TARGETS, DEFAULT_SCRIM, backgroundSettingsPatch, buildProjectionBackground,
  defaultBackgroundId, defaultBackgroundScrim, type BackgroundTarget
} from '@/lib/backgrounds'
import { setProjectionBackground, setReturnBackground } from '@/lib/outputBackgrounds'
import { useChurchBrand } from '@/lib/churchBrandBus'
import { useReferenceStyle } from '@/lib/referenceStyleBus'
import { ChurchBrandMark } from '@/components/ChurchBrandMark'
import type { Stage, Slide } from '../stage'

type BackgroundSettings = Record<BackgroundTarget, { bgId: number | null; voile: number }>
const TARGET_LABELS: Record<BackgroundTarget, string> = {
  projection: 'proj.target.projection',
  home: 'proj.target.home',
  return: 'proj.target.return',
  returnHome: 'proj.target.returnHome'
}
const TARGET_ICONS: Record<BackgroundTarget, string> = {
  projection: 'ti-device-tv',
  home: 'ti-home',
  return: 'ti-broadcast',
  returnHome: 'ti-home-signal'
}

const targetSettings = (settings?: AppSettingsView): BackgroundSettings =>
  Object.fromEntries(BACKGROUND_TARGETS.map((target) => [target, settings
    ? { bgId: defaultBackgroundId(settings, target), voile: Math.round(defaultBackgroundScrim(settings, target) * 100) }
    : { bgId: null, voile: Math.round(DEFAULT_SCRIM * 100) }])) as BackgroundSettings
type ScreenError = 'load' | 'save' | 'output'
/** Échec d'envoi aux sorties : journalisé comme dans la régie, puis signalé à l'opérateur. */
const reportOutputError = (setError: (error: ScreenError) => void) => (cause: unknown): void => {
  console.error('[sorties]', cause)
  setError('output')
}
const voileByTarget =(settings: BackgroundSettings): Record<BackgroundTarget, number> =>
  Object.fromEntries(BACKGROUND_TARGETS.map((target) => [target, settings[target].voile])) as Record<BackgroundTarget, number>

export default function ProjectionScreen({
  stage,
  live,
  livePayload,
  onHomeBackgroundChange,
  onReturnContentChange,
  onOpenTimers
}: {
  stage: Stage
  live: Slide | null
  livePayload: ProjectionPayload | null
  onHomeBackgroundChange?: (bg: ProjectionBackground) => void
  onReturnContentChange?: (payload: ProjectionPayload | null) => void
  onOpenTimers: () => void
}): JSX.Element {
  const t = useT()
  const churchBrand = useChurchBrand()
  const referenceStyle = useReferenceStyle()
  const [fonds, setFonds] = useState<MediaItem[]>([])
  const [target, setTarget] = useState<BackgroundTarget>('projection')
  const [settings, setSettings] = useState<BackgroundSettings>(() => targetSettings())
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<ScreenError | null>(null)
  const [retry, setRetry] = useState(0)
  // Dernier voile enregistré par cible : le curseur n'écrit en base qu'à la fin du geste.
  const savedVoile = useRef(voileByTarget(settings))

  useEffect(() => {
    let active = true
    setLoaded(false)
    setError(null)
    void Promise.all([api.media.list('Tous'), api.settings.get()]).then(([media, appSettings]) => {
      if (!active) return
      const next = targetSettings(appSettings)
      setFonds(media.filter((x) => x.type === 'image' || x.type === 'video'))
      setSettings(next)
      savedVoile.current = voileByTarget(next)
      setLoaded(true)
    }).catch(() => { if (active) setError('load') })
    return () => { active = false }
  }, [retry])

  const current = settings[target]
  const bg = fonds.find((m) => m.id === current.bgId) ?? null
  const saveTargetSettings = (nextTarget: BackgroundTarget, next: BackgroundSettings[BackgroundTarget]): void => {
    savedVoile.current[nextTarget] = next.voile
    setError(null)
    void api.settings.save(backgroundSettingsPatch(nextTarget, next.bgId, next.voile / 100)).catch(() => setError('save'))
  }
  const setTargetSettings = (patch: Partial<BackgroundSettings[BackgroundTarget]>, persist = true): void => {
    if (!loaded) return
    const next = { ...settings[target], ...patch }
    setSettings((s) => ({ ...s, [target]: { ...s[target], ...patch } }))
    if (target === 'home') onHomeBackgroundChange?.(buildProjectionBackground(fonds, next.bgId, next.voile / 100))
    if (persist) saveTargetSettings(target, next)
  }
  // Fin du glissé (souris, clavier ou perte de focus) : une seule écriture pour tout le geste.
  const commitVoile = (event: SyntheticEvent<HTMLInputElement>): void => {
    const voile = Number(event.currentTarget.value)
    if (!loaded || !Number.isFinite(voile) || savedVoile.current[target] === voile) return
    saveTargetSettings(target, { ...settings[target], voile })
  }

  // Applique le fond + voile à la cible active ; debounce pour ne pas spammer l'IPC pendant le glissement.
  useEffect(() => {
    if (!loaded) return
    const id = setTimeout(() => {
      const payload: ProjectionBackground = buildProjectionBackground(fonds, current.bgId, current.voile / 100)
      // Le bus des fonds de sortie prévient les moniteurs de la régie une fois l'envoi réussi.
      const send = target === 'projection' ? setProjectionBackground : target === 'return' ? setReturnBackground : null
      send?.(payload).catch(reportOutputError(setError))
    }, 120)
    return () => clearTimeout(id)
  }, [loaded, target, current.bgId, current.voile, fonds])

  const text = live?.text ?? ''
  const reference = live?.title ?? ''
  const textPayload = livePayload && ['verse', 'song', 'text'].includes(livePayload.kind) ? livePayload : null
  const hasContent = Boolean(textPayload)
  const homeSlide: Slide = { title: '', text: '' }
  const isHomeTarget = target === 'home' || target === 'returnHome'
  const isPastorTarget = target === 'return' || target === 'returnHome'
  const tile = (payload: ProjectionPayload, slide: Slide): void => {
    if (isPastorTarget) {
      onReturnContentChange?.(payload)
      setError((e) => (e === 'output' ? null : e))
      api.returnScreen.setContent(payload).catch(reportOutputError(setError))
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
      {error && <div className="empty" role="alert">{t(error === 'load' ? 'proj.loadError' : error === 'save' ? 'proj.saveError' : 'app.outputError')}{error === 'load' && <button type="button" className="btn" onClick={() => setRetry((value) => value + 1)}>{t('core.retry')}</button>}</div>}

      <div className="ptool">
        <div className="projection-target-controls">
        <span className="lb" style={{ width: 'auto' }}>{t('proj.target')}</span>
        <span className="seg" role="group" aria-label={t('proj.target')}>
          {BACKGROUND_TARGETS.map((id) => (
            <button key={id} className={target === id ? 'on' : ''} aria-pressed={target === id} onClick={() => setTarget(id)} type="button"><i aria-hidden="true" className={`ti ${TARGET_ICONS[id]}`} /> {t(TARGET_LABELS[id])}</button>
          ))}
        </span>
        </div>
        <div className="projection-scrim-controls">
        <span className="lb" style={{ width: 'auto' }}>{t('proj.scrim')}</span>
        <input className="vvol" disabled={!loaded} style={{ width: 160 }} type="range" min={0} max={100} step={5} value={current.voile}
          onChange={(e) => setTargetSettings({ voile: Number(e.target.value) }, false)}
          onPointerUp={commitVoile} onKeyUp={commitVoile} onBlur={commitVoile}
          title={t('proj.scrim')} aria-valuetext={`${current.voile} %`} />
        <span className="vttime">{current.voile} %</span>
        </div>
        <button type="button" disabled={!loaded} className={`cp${current.bgId === null ? ' on' : ''}`} aria-pressed={current.bgId === null} onClick={() => setTargetSettings({ bgId: null })}><i aria-hidden="true" className="ti ti-ban" /> {t('proj.noBg')}</button>
      </div>

      <div className="projection-layout">
      <div className="bgpick" role="group" aria-label={t('set.defaultBackgrounds')}>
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
                <img src={m.src} alt="" />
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
                  <i className="ti ti-layout-off" aria-hidden="true" />
                  <strong>{t('proj.noContent')}</strong>
                  <span>{t('proj.selectContentHint')}</span>
                </div>
              )}
            </div>
            {/* Identité de l'église, comme sur la projection assemblée (jamais sur l'écran pasteur). */}
            {textPayload && target === 'projection' && (
              <ChurchBrandMark brand={churchBrand} screen={textPayload.kind} reference={textPayload.kind === 'verse' ? referenceStyle : null} />
            )}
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
