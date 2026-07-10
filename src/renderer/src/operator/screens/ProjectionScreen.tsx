import { useEffect, useState } from 'react'
import type { MediaItem, ProjectionBackground, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { buildProjectionBackground, defaultBackgroundId, defaultBackgroundScrim, type BackgroundTarget } from '@/lib/backgrounds'
import type { Stage, Slide } from '../stage'

const DEFAULT_TEXT =
  "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle."

type BackgroundSettings = Record<BackgroundTarget, { bgId: number | null; voile: number }>
const TARGET_LABELS: Record<BackgroundTarget, string> = {
  projection: 'Projection',
  home: 'Accueil',
  return: 'Pasteur',
  returnHome: 'Accueil pasteur'
}

export default function ProjectionScreen({
  stage,
  live,
  onProjectionBackgroundChange,
  onReturnBackgroundChange,
  onReturnContentChange
}: {
  stage: Stage
  live: Slide | null
  onProjectionBackgroundChange?: (bg: ProjectionBackground) => void
  onReturnBackgroundChange?: (bg: ProjectionBackground) => void
  onReturnContentChange?: (payload: ProjectionPayload | null) => void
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

  useEffect(() => {
    Promise.all([api.media.list('Tous'), api.settings.get()]).then(([media, appSettings]) => {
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
    })
  }, [])

  const current = settings[target]
  const bg = fonds.find((m) => m.id === current.bgId) ?? null
  const saveTargetSettings = (nextTarget: BackgroundTarget, next: BackgroundSettings[BackgroundTarget]): void => {
    const patch = {
      projection: { defaultProjectionBackgroundId: next.bgId, defaultProjectionScrim: next.voile / 100 },
      home: { defaultHomeBackgroundId: next.bgId, defaultHomeScrim: next.voile / 100 },
      return: { defaultReturnBackgroundId: next.bgId, defaultReturnScrim: next.voile / 100 },
      returnHome: { defaultReturnHomeBackgroundId: next.bgId, defaultReturnHomeScrim: next.voile / 100 }
    }[nextTarget]
    void api.settings.save(patch)
  }
  const setTargetSettings = (patch: Partial<BackgroundSettings[BackgroundTarget]>): void => {
    const next = { ...settings[target], ...patch }
    setSettings((s) => ({ ...s, [target]: { ...s[target], ...patch } }))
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

  const text = live?.text ?? DEFAULT_TEXT
  const reference = live?.title ?? 'Jean 3:16 · LSG'
  const tile = (payload: Parameters<Stage['go']>[0], slide: Slide): void => stage.go(payload, slide)
  const homeSlide: Slide = { title: '', text: '' }
  const isHomeTarget = target === 'home' || target === 'returnHome'
  const isPastorTarget = target === 'return' || target === 'returnHome'
  const showHome = (): void => {
    const homeTarget: BackgroundTarget = isPastorTarget ? 'returnHome' : 'home'
    const home = settings[homeTarget]
    const background = buildProjectionBackground(fonds, home.bgId, home.voile / 100)
    const homePayload: ProjectionPayload = { kind: 'home', background }
    if (isPastorTarget) {
      onReturnContentChange?.(homePayload)
      void api.returnScreen.setContent(homePayload)
    } else {
      stage.go(homePayload, homeSlide)
    }
  }

  return (
    <div>
      <div className="ch"><i className="ti ti-device-tv" /> {t('proj.title')}</div>

      <div className="ptool">
        <span className="lb" style={{ width: 'auto' }}>{t('proj.target')}</span>
        <span className="seg" role="tablist" aria-label={t('proj.target')}>
          <button className={target === 'projection' ? 'on' : ''} onClick={() => setTarget('projection')} type="button"><i className="ti ti-device-tv" /> {TARGET_LABELS.projection}</button>
          <button className={target === 'home' ? 'on' : ''} onClick={() => setTarget('home')} type="button"><i className="ti ti-home" /> {TARGET_LABELS.home}</button>
          <button className={target === 'return' ? 'on' : ''} onClick={() => setTarget('return')} type="button"><i className="ti ti-broadcast" /> {TARGET_LABELS.return}</button>
          <button className={target === 'returnHome' ? 'on' : ''} onClick={() => setTarget('returnHome')} type="button"><i className="ti ti-home-signal" /> {TARGET_LABELS.returnHome}</button>
        </span>
        <span className="lb" style={{ width: 'auto' }}>{t('proj.scrim')}</span>
        <input className="vvol" style={{ width: 160 }} type="range" min={0} max={100} step={5} value={current.voile} onChange={(e) => setTargetSettings({ voile: Number(e.target.value) })} title={t('proj.scrim')} />
        <span className="vttime">{current.voile} %</span>
        <button className={`cp${current.bgId === null ? ' on' : ''}`} onClick={() => setTargetSettings({ bgId: null })}><i className="ti ti-ban" /> {t('proj.noBg')}</button>
      </div>

      <div className="bgpick">
        {fonds.length === 0 ? (
          <div className="empty">Aucun fond. Importe des images ou vidéos dans l'onglet Médias.</div>
        ) : (
          fonds.map((m) => (
            <button key={m.id} className={`bgtile${current.bgId === m.id ? ' on' : ''}`} onClick={() => setTargetSettings({ bgId: m.id })} title={m.title}>
              {m.type === 'video' ? (
                <video src={m.src} poster={m.poster} muted preload="metadata" />
              ) : m.src ? (
                <img src={m.src} alt={m.title} />
              ) : (
                <span className="bgph" style={{ background: m.color }} />
              )}
              {m.type === 'video' && <span className="bgvid"><i className="ti ti-video" /></span>}
              <span className="bgname">{m.title}</span>
            </button>
          ))
        )}
      </div>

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
              <div className="big">{text}</div>
              <div className="sm">{reference.toUpperCase()}</div>
            </div>
            <div className="lg">Église</div>
          </>
        )}
      </div>

      <div className="acts" style={{ marginTop: 12 }}>
        <button className="btn primary icon-only" title={t('proj.projectText')} aria-label={t('proj.projectText')} onClick={() => stage.go({ kind: 'verse', text, reference }, { title: reference, text })}><i className="ti ti-device-tv" /></button>
        <span className="hint" style={{ alignSelf: 'center' }}>{isHomeTarget ? 'Réglage dédié à l’accueil sans texte.' : target === 'projection' ? t('proj.applyMainHint') : t('proj.applyPastorHint')}</span>
      </div>

      <div className="qtiles">
        <div className="qtile" style={{ background: 'radial-gradient(120% 100% at 30% 0%, #23436b, #0e1f38)' }}
          onClick={showHome}>
          <i className="ti ti-home" style={{ fontSize: 20 }} /><span className="qs">{isPastorTarget ? 'Accueil pasteur' : 'Accueil assemblée'} · sans texte</span>
        </div>
        <div className="qtile" style={{ background: '#2a2433' }}
          onClick={() => tile({ kind: 'timer', text: '09:58', label: 'Compte à rebours' }, { title: 'Compte à rebours', text: '09:58' })}>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 18 }}>09:58</span><span className="qs">Compte à rebours</span>
        </div>
        <div className="qtile" style={{ background: '#000' }}
          onClick={() => tile({ kind: 'black' }, { title: 'Écran noir', text: '' })}>
          <i className="ti ti-square-x" style={{ fontSize: 20, opacity: 0.5 }} /><span className="qs" style={{ opacity: 0.5 }}>Écran noir</span>
        </div>
      </div>

      <p className="pcap">Le <strong style={{ color: 'var(--muted)', fontWeight: 500 }}>fond d'image</strong> et le <strong style={{ color: 'var(--muted)', fontWeight: 500 }}>voile de lisibilité</strong> sont une couche d'affichage (REQ-DISP-001/002) : ils n'altèrent jamais le texte source.</p>
    </div>
  )
}
