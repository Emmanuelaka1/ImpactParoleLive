import { useT } from '@/lib/i18n'
import { useTimer, type TimerType } from '@/lib/timer'

const TYPES: { id: TimerType; icon: string }[] = [
  { id: 'clock', icon: 'ti-clock' },
  { id: 'countdown', icon: 'ti-hourglass' },
  { id: 'target', icon: 'ti-clock-play' },
  { id: 'stopwatch', icon: 'ti-stopwatch' },
  { id: 'speaker', icon: 'ti-microphone-2' }
]
const DURATIONS = [1, 3, 5, 10, 15, 30, 45, 60, 90, 120, 180]
const THRESHOLDS = [1, 2, 5, 10, 15, 20, 30]

export default function MinuteursScreen(): JSX.Element {
  const tr = useT()
  // L'état/le tic du minuteur vit dans <TimerProvider> (toujours monté) → continue de tourner hors onglet.
  const {
    type, setType, total, setRemaining, running, setRunning,
    targetHM, setTargetHM, threshold, setThreshold, speaker, setSpeaker,
    onReturn, setOnReturn, display, alert, reset, setDuration, isCountdown
  } = useTimer()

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
        <div className="big-timer" style={alert === 'over' ? { color: 'var(--danger, #e24b4a)' } : alert === 'warn' ? { color: 'var(--warn, #f5c84b)' } : undefined}>{display}</div>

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
        {isCountdown && (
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
