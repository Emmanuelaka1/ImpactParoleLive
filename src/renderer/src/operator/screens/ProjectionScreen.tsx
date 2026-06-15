import { useState } from 'react'
import type { Stage, Slide } from '../stage'

const DEFAULT_TEXT =
  "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle."

const VOILE_STEPS = [0, 25, 45, 65, 80]
const STYLES = ['Verset', 'Chant', 'Titre']

export default function ProjectionScreen({ stage, live }: { stage: Stage; live: Slide | null }): JSX.Element {
  const [bgOn, setBgOn] = useState(true)
  const [voile, setVoile] = useState(45)
  const [emphasisMode, setEmphasisMode] = useState(false)
  const [emphasized, setEmphasized] = useState<Set<string>>(new Set())
  const [style, setStyle] = useState('Verset')

  const text = live?.text ?? DEFAULT_TEXT
  const reference = live?.title ?? 'JEAN 3:16 · LSG'

  const toggleWord = (i: number): void => {
    if (!emphasisMode) return
    setEmphasized((s) => {
      const next = new Set(s)
      const k = `0:${i}`
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }

  const cycleVoile = (): void => setVoile((v) => VOILE_STEPS[(VOILE_STEPS.indexOf(v) + 1) % VOILE_STEPS.length])
  const cycleStyle = (): void => setStyle((s) => STYLES[(STYLES.indexOf(s) + 1) % STYLES.length])

  const projectVisual = (): void =>
    stage.go(
      { kind: 'verse', text, reference, emphasis: [...emphasized], emphasisColor: '#f1c875' },
      { title: reference, text, emphasis: [...emphasized], emphasisColor: '#f1c875' }
    )

  const tile = (payload: Parameters<Stage['go']>[0], slide: Slide): void => stage.go(payload, slide)

  return (
    <div>
      <div className="ch"><i className="ti ti-device-tv" /> Fenêtre de projection — sortie assemblée · Écran 2 · 16:9</div>

      <div className="ptool">
        <button className={`cp${bgOn ? ' on' : ''}`} onClick={() => setBgOn((b) => !b)}><i className="ti ti-photo" /> Fond d'image</button>
        <button className="cp" onClick={cycleVoile}><i className="ti ti-contrast" /> Voile · {voile} %</button>
        <button className={`cp${emphasisMode ? ' on' : ''}`} onClick={() => setEmphasisMode((e) => !e)}><i className="ti ti-highlight" /> Mettre en valeur</button>
        <button className="cp" onClick={cycleStyle}><i className="ti ti-typography" /> Style · {style}</button>
        <span style={{ marginLeft: 'auto' }} />
        <button className="btn primary" onClick={projectVisual}><i className="ti ti-player-play" /> Projeter</button>
      </div>
      {emphasisMode && (
        <div className="phint" style={{ marginBottom: 10 }}><i className="ti ti-info-circle" /> Clique des mots dans l'aperçu pour les surligner.</div>
      )}

      <div className={`pslide${emphasisMode ? ' emph' : ''}`}>
        <div className="pbg" style={bgOn ? undefined : { background: '#0e1019' }} />
        <div className="pscrim" style={{ opacity: voile / 100 }} />
        <div className="pc">
          <div className="big">
            {text.split(/(\s+)/).map((tok, i) =>
              tok.trim() === '' ? (
                tok
              ) : (
                <span key={i} className={`word${emphasized.has(`0:${i}`) ? ' hl' : ''}`} onClick={() => toggleWord(i)}>{tok}</span>
              )
            )}
          </div>
          <div className="sm">{reference.toUpperCase()}</div>
        </div>
        <div className="lg">Église</div>
      </div>

      <div className="qtiles">
        <div className="qtile" style={{ background: 'radial-gradient(120% 100% at 30% 0%, #23436b, #0e1f38)' }}
          onClick={() => tile({ kind: 'image', label: 'Bienvenue', color: '#15233a' }, { title: 'Accueil', text: 'Bienvenue' })}>
          <i className="ti ti-home" style={{ fontSize: 20 }} /><span className="qs">Accueil · fond image</span>
        </div>
        <div className="qtile" style={{ background: '#1b2a1f' }}
          onClick={() => tile({ kind: 'image', label: 'Chant', color: '#1b2a1f' }, { title: 'Chant', text: 'Chant' })}>
          <i className="ti ti-music" style={{ fontSize: 20 }} /><span className="qs">Chant</span>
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

      <p className="pcap">Fond d'image avec <strong style={{ color: 'var(--muted)', fontWeight: 500 }}>voile de lisibilité</strong> réglable, et <strong style={{ color: '#f1c875', fontWeight: 500 }}>mots mis en valeur</strong> — l'emphase est une couche d'affichage, elle ne modifie pas le texte biblique source.</p>
    </div>
  )
}
