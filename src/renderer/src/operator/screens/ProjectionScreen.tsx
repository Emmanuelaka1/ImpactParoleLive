import { useEffect, useState } from 'react'
import type { MediaItem } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import type { Stage, Slide } from '../stage'

const DEFAULT_TEXT =
  "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle."

export default function ProjectionScreen({ stage, live }: { stage: Stage; live: Slide | null }): JSX.Element {
  const t = useT()
  const [fonds, setFonds] = useState<MediaItem[]>([])
  const [bgId, setBgId] = useState<number | null>(null)
  const [voile, setVoile] = useState(45)

  useEffect(() => { api.media.list('Tous').then((m) => setFonds(m.filter((x) => x.type === 'image' || x.type === 'video'))) }, [])

  const bg = fonds.find((m) => m.id === bgId) ?? null
  // Applique le fond + voile à la projection ; debounce pour ne pas spammer l'IPC pendant le glissement.
  useEffect(() => {
    const id = setTimeout(() => {
      void api.projection.setBackground({ src: bg?.src, mediaType: bg?.type === 'video' ? 'video' : 'image', scrim: voile / 100 })
    }, 120)
    return () => clearTimeout(id)
  }, [bgId, voile]) // eslint-disable-line react-hooks/exhaustive-deps

  const text = live?.text ?? DEFAULT_TEXT
  const reference = live?.title ?? 'Jean 3:16 · LSG'
  const tile = (payload: Parameters<Stage['go']>[0], slide: Slide): void => stage.go(payload, slide)

  return (
    <div>
      <div className="ch"><i className="ti ti-device-tv" /> {t('proj.title')}</div>

      <div className="ptool">
        <span className="lb" style={{ width: 'auto' }}>{t('proj.scrim')}</span>
        <input className="vvol" style={{ width: 160 }} type="range" min={0} max={100} step={5} value={voile} onChange={(e) => setVoile(Number(e.target.value))} title={t('proj.scrim')} />
        <span className="vttime">{voile} %</span>
        <button className={`cp${bgId === null ? ' on' : ''}`} onClick={() => setBgId(null)}><i className="ti ti-ban" /> {t('proj.noBg')}</button>
      </div>

      <div className="bgpick">
        {fonds.length === 0 ? (
          <div className="empty">Aucun fond. Importe des images ou vidéos dans l'onglet Médias.</div>
        ) : (
          fonds.map((m) => (
            <button key={m.id} className={`bgtile${bgId === m.id ? ' on' : ''}`} onClick={() => setBgId(m.id)} title={m.title}>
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
        <div className="pscrim" style={{ opacity: voile / 100 }} />
        <div className="pc">
          <div className="big">{text}</div>
          <div className="sm">{reference.toUpperCase()}</div>
        </div>
        <div className="lg">Église</div>
      </div>

      <div className="acts" style={{ marginTop: 12 }}>
        <button className="btn primary" onClick={() => stage.go({ kind: 'verse', text, reference }, { title: reference, text })}><i className="ti ti-player-play" /> {t('proj.projectText')}</button>
        <span className="hint" style={{ alignSelf: 'center' }}>Le fond &amp; le voile s'appliquent en direct à la fenêtre de projection, derrière tout texte projeté.</span>
      </div>

      <div className="qtiles">
        <div className="qtile" style={{ background: 'radial-gradient(120% 100% at 30% 0%, #23436b, #0e1f38)' }}
          onClick={() => tile({ kind: 'image', label: 'Bienvenue', color: '#15233a' }, { title: 'Accueil', text: 'Bienvenue' })}>
          <i className="ti ti-home" style={{ fontSize: 20 }} /><span className="qs">Accueil · fond image</span>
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
