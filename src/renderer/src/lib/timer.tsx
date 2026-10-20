import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { api } from '@/lib/api'
import { formatDuration as fmt } from '@/lib/format'
import { publishReturnTimer } from '@/lib/returnbus'

export type TimerType = 'clock' | 'countdown' | 'target' | 'stopwatch' | 'speaker'

export interface TimerState {
  type: TimerType
  setType: (t: TimerType) => void
  total: number
  remaining: number
  setRemaining: Dispatch<SetStateAction<number>>
  elapsed: number
  running: boolean
  setRunning: Dispatch<SetStateAction<boolean>>
  now: Date
  targetHM: string
  setTargetHM: Dispatch<SetStateAction<string>>
  threshold: number
  setThreshold: Dispatch<SetStateAction<number>>
  speaker: string
  setSpeaker: Dispatch<SetStateAction<string>>
  onReturn: boolean
  setOnReturn: Dispatch<SetStateAction<boolean>>
  display: string
  label: string
  /** Niveau d'alerte : 'warn' = seuil atteint (jaune), 'over' = temps écoulé/dépassement (rouge), sinon undefined. */
  alert: 'warn' | 'over' | undefined
  reset: () => void
  setDuration: (min: number) => void
  isCountdown: boolean
}

const TimerContext = createContext<TimerState | null>(null)

interface Counter {
  type: TimerType
  total: number
  remainingMs: number
  elapsedMs: number
  running: boolean
  sampledAt: number
}

function counterView(counter: Counter) {
  return {
    type: counter.type,
    total: counter.total,
    remaining: Math.ceil(counter.remainingMs / 1000),
    elapsed: Math.floor(counter.elapsedMs / 1000),
    running: counter.running
  }
}

/** Hook d'accès à l'état du minuteur partagé. Doit être appelé sous un `<TimerProvider>`. */
export function useTimer(): TimerState {
  const v = useContext(TimerContext)
  if (!v) throw new Error('useTimer doit être utilisé dans un <TimerProvider>')
  return v
}

/**
 * Moteur du minuteur (§4.3 / §11) monté en permanence (au niveau de App), pour que le compte à rebours
 * continue de tourner et de pousser vers l'écran pasteur même quand on quitte l'onglet Minuteurs.
 */
export function TimerProvider({ children }: { children: ReactNode }): JSX.Element {
  const counter = useRef<Counter | null>(null)
  if (!counter.current) counter.current = {
    type: 'countdown', total: 600, remainingMs: 600_000, elapsedMs: 0,
    running: false, sampledAt: performance.now()
  }
  const [view, setView] = useState(() => counterView(counter.current!))
  const { type, total, remaining, elapsed, running } = view
  const [now, setNow] = useState(() => new Date())
  const [targetHM, setTargetHM] = useState('11:00')
  const [threshold, setThreshold] = useState(120)
  const [speaker, setSpeaker] = useState('Prédication')
  const [onReturn, setOnReturn] = useState(false)

  // Timers are wake-up signals, not the clock. Settle elapsed time before every
  // tick AND command, retaining fractions across pause/resume and +1/+5 minutes.
  // performance.now is monotonic, so changing the computer's wall clock does
  // not change a speaking duration (clock/target still use the real local time).
  const updateCounter = useCallback((edit?: (value: Counter) => void): void => {
    const current = counter.current!
    const sampledAt = performance.now()
    const passed = Math.max(0, sampledAt - current.sampledAt)
    if (current.running) {
      if (current.type === 'stopwatch') current.elapsedMs += passed
      else if (current.type === 'countdown' || current.type === 'speaker') current.remainingMs -= passed
    }
    current.sampledAt = sampledAt
    edit?.(current)
    const next = counterView(current)
    // The 250 ms sampling does not rerender consumers until a displayed second
    // or a control changes.
    setView((previous) => previous.type === next.type && previous.total === next.total &&
      previous.remaining === next.remaining && previous.elapsed === next.elapsed &&
      previous.running === next.running ? previous : next)
  }, [])

  const setType = useCallback((next: TimerType): void => {
    updateCounter((current) => { current.type = next })
  }, [updateCounter])
  const setRunning = useCallback<Dispatch<SetStateAction<boolean>>>((next) => {
    updateCounter((current) => {
      current.running = typeof next === 'function' ? next(current.running) : next
    })
  }, [updateCounter])
  const setRemaining = useCallback<Dispatch<SetStateAction<number>>>((next) => {
    updateCounter((current) => {
      if (typeof next === 'function') {
        const seconds = Math.ceil(current.remainingMs / 1000)
        current.remainingMs += (next(seconds) - seconds) * 1000
      } else current.remainingMs = next * 1000
    })
  }, [updateCounter])
  const reset = useCallback((): void => {
    updateCounter((current) => {
      current.running = false
      current.remainingMs = current.total * 1000
      current.elapsedMs = 0
    })
  }, [updateCounter])
  const setDuration = useCallback((min: number): void => {
    updateCounter((current) => {
      current.total = min * 60
      current.remainingMs = min * 60_000
      current.running = false
    })
  }, [updateCounter])

  useEffect(() => {
    const tick = (): void => {
      updateCounter()
      if (type === 'clock' || type === 'target') {
        const current = new Date()
        setNow((previous) => Math.floor(previous.getTime() / 1000) === Math.floor(current.getTime() / 1000) ? previous : current)
      }
    }
    tick()
    const id = running || type === 'clock' || type === 'target' ? setInterval(tick, 250) : undefined
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      if (id !== undefined) clearInterval(id)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [type, running, updateCounter])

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

  const isCountdown = type === 'countdown' || type === 'speaker'

  const label =
    isCountdown ? speaker // décompte (durée) et décompteur de parole : libellé = intervention
    : type === 'clock' ? 'Horloge'
    : type === 'stopwatch' ? 'Chronomètre'
    : 'Compte à rebours' // heure cible

  // Secondes restantes pertinentes pour l'alerte (décompte/parole → remaining ; heure cible → targetRemaining).
  const alertSeconds = isCountdown ? remaining : type === 'target' ? targetRemaining : null
  // Niveau d'alerte : rouge si le temps est écoulé/négatif, jaune si on est sous le seuil (encore positif).
  const alert: 'warn' | 'over' | undefined =
    alertSeconds == null ? undefined
    : alertSeconds <= 0 ? 'over'
    : threshold > 0 && alertSeconds <= threshold ? 'warn'
    : undefined

  // Main/preload already replay the latest state to a late/reloaded return
  // window. A second interval could resend the preceding second while React
  // was committing the new value, making the display briefly move backwards.
  useEffect(() => {
    if (!onReturn) { void api.returnScreen.setTimer({ text: '' }); publishReturnTimer(null); return }
    const tm = { text: display, label, alert }
    void api.returnScreen.setTimer(tm)
    publishReturnTimer(tm)
  }, [onReturn, display, label, alert])

  const value: TimerState = {
    type, setType, total, remaining, setRemaining, elapsed, running, setRunning, now,
    targetHM, setTargetHM, threshold, setThreshold, speaker, setSpeaker, onReturn, setOnReturn,
    display, label, alert, reset, setDuration, isCountdown
  }
  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>
}
