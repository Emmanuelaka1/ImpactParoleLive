import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { formatDuration as fmt } from '@/lib/format'
import { publishReturnTimer } from '@/lib/returnbus'

type TType = 'clock' | 'countdown' | 'target' | 'stopwatch' | 'speaker'
const TYPES: { id: TType; icon: string; label: string }[] = [
  { id: 'clock', icon: 'ti-clock', label: 'Horloge' },
  { id: 'countdown', icon: 'ti-hourglass', label: 'Compte à rebours (durée)' },
  { id: 'target', icon: 'ti-clock-play', label: 'Compte à rebours (heure cible)' },
  { id: 'stopwatch', icon: 'ti-stopwatch', label: 'Chronomètre' },
  { id: 'speaker', icon: 'ti-microphone-2', label: 'Décompteur de parole' }
]
const DURATIONS = [1, 3, 5, 10, 15, 30, 45, 60, 90, 120, 180]
const THRESHOLDS = [1, 2, 5]

export default function MinuteursScreen(): JSX.Element {
  const tr = useT()
  const [type, setType] = useState<TType>('countdown')
  const [total, setTotal] = useState(600)
  const [remaining, setRemaining] = useState(600)
  const [elapsed, setElapsed] = useState(0)
  const [running, setRunning] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [targetHM, setTargetHM] = useState('11:00')
  const [threshold, setThreshold] = useState(120)
  const [speaker, setSpeaker] = useState('Prédication')
  const [onReturn, setOnReturn] = useState(false)

  useEffect(() => {
    const id = setInterval(() => {
      if (type === 'clock' || type === 'target') setNow(new Date())
      else if (running) {
        if (type === 'stopwatch') setElapsed((e) => e + 1)
        else setRemaining((r) => Math.max(0, r - 1))
      }
    }, 1000)
    return () => clearInterval(id)
  }, [type, running])

  const targetRemaining = useMemo(() => {
    const [h, m] = targetHM.split(':').map(Number)
    const t = new Date(now)
    t.setHours(h || 0, m || 0, 0, 0)
    return Math.max(0, Math.floor((t.getTime() - now.getTime()) / 1000))
  }, [targetHM, now])

  const display =
    type === 'clock' ? now.toLocaleTimeString('fr-FR')
    : type === 'stopwatch' ? fmt(elapsed)
    : type === 'target' ? fmt(targetRemaining)
    : fmt(remaining)

  const label =
    type === 'speaker' ? speaker
    : type === 'clock' ? 'Horloge'
    : type === 'stopwatch' ? 'Chronomètre'
    : 'Compte à rebours'

  // Écran de retour pasteur (§4.3) : pousse le décompteur tant que la bascule est active, avec un
  // battement par seconde pour qu'un écran de retour ouvert/rafraîchi tardivement le rattrape (≤ 1 s).
  useEffect(() => {
    if (!onReturn) { void api.returnScreen.setTimer({ text: '' }); publishReturnTimer(null); return }
    const push = (): void => {
      const tm = { text: display, label }
      void api.returnScreen.setTimer(tm) // → fenêtre de retour pasteur
      publishReturnTimer(tm) // → aperçu côté opérateur
    }
    push()
    const id = setInterval(push, 1000)
    return () => clearInterval(id)
  }, [onReturn, display, label])

  const reset = (): void => { setRunning(false); setRemaining(total); setElapsed(0) }
  const setDuration = (min: number): void => { const s = min * 60; setTotal(s); setRemaining(s); setRunning(false) }
  const isCountdown = type === 'countdown' || type === 'speaker'

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-clock-hour-4" /> {tr('timer.type')}</div>
        {TYPES.map((ty) => (
          <div key={ty.id} className={`row${type === ty.id ? ' on' : ''}`} style={{ cursor: 'pointer' }} onClick={() => { setType(ty.id); setRunning(false) }}>
            <i className={`ti ${ty.icon}`} /> {tr(`timer.${ty.id}`)}
          </div>
        ))}
      </div>

      <div className="card">
        <div className="ch"><i className="ti ti-adjustments" /> {tr(`timer.${type}`)}</div>
        <div className="big-timer" style={threshold && isCountdown && remaining <= threshold && remaining > 0 ? { color: 'var(--danger, #e24b4a)' } : undefined}>{display}</div>

        <div className="timer-ctrls">
          {type !== 'clock' && type !== 'target' && (
            <>
              <button className="btn primary" onClick={() => setRunning((r) => !r)}>
                <i className={`ti ${running ? 'ti-player-pause' : 'ti-player-play'}`} /> {running ? tr('timer.pause') : tr('timer.start')}
              </button>
              <button className="btn" onClick={reset}><i className="ti ti-refresh" /> {tr('timer.reset')}</button>
            </>
          )}
          {isCountdown && (<><button className="btn" onClick={() => setRemaining((r) => r + 60)}>+1 min</button><button className="btn" onClick={() => setRemaining((r) => r + 300)}>+5 min</button></>)}
          <button className={`btn${onReturn ? ' primary' : ''}`} onClick={() => setOnReturn((v) => !v)}>
            <i className="ti ti-device-tv" /> {onReturn ? tr('timer.onReturnOn') : tr('timer.onReturnOff')}
          </button>
        </div>

        {isCountdown && (
          <div className="frow"><div className="lb">Durée</div>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select className="fselect" value={total / 60} onChange={(e) => setDuration(Number(e.target.value))}>
                {DURATIONS.map((d) => <option key={d} value={d}>{d} min</option>)}
                {!DURATIONS.includes(total / 60) && <option value={total / 60}>{total / 60} min</option>}
              </select>
              <input className="finput" type="number" min={1} max={600} step={1} style={{ maxWidth: 78 }}
                value={Math.round(total / 60)}
                onChange={(e) => { const m = Math.floor(Number(e.target.value)); if (m >= 1) setDuration(m) }}
                title="Durée personnalisée (minutes)" aria-label="Durée personnalisée (minutes)" />
              <span className="meta">min</span>
            </span>
          </div>
        )}
        {type === 'target' && (
          <div className="frow"><div className="lb">Heure cible</div>
            <input className="finput" type="time" value={targetHM} onChange={(e) => setTargetHM(e.target.value)} />
          </div>
        )}
        {type === 'speaker' && (
          <div className="frow"><div className="lb">Intervention</div>
            <input className="finput" style={{ maxWidth: 220, fontFamily: 'var(--font)' }} value={speaker} onChange={(e) => setSpeaker(e.target.value)} />
          </div>
        )}
        {(isCountdown || type === 'target') && (
          <div className="frow"><div className="lb">Seuil d'alerte</div>
            <select className="fselect" value={threshold / 60} onChange={(e) => setThreshold(Number(e.target.value) * 60)}>
              {THRESHOLDS.map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </div>
        )}
        <p className="pcap"><i className="ti ti-info-circle" /> {tr('timer.pastorOnly')}</p>
      </div>
    </div>
  )
}
