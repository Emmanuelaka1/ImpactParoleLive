import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { ReturnTimer } from '@shared/types'
import { api } from '@/lib/api'
import { formatClockText } from '@/lib/clockFormat'
import { formatDuration as fmt } from '@/lib/format'
import { publishReturnTimer } from '@/lib/returnbus'
import { useTimerStyle } from '@/lib/timerStyleBus'
import { LangContext, useT } from '@/lib/i18n'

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
  /** Préréglage chargé dans la console (badge « Chargé »), conservé hors de l'onglet Minuteurs. */
  activePresetId: number | null
  setActivePresetId: Dispatch<SetStateAction<number | null>>
  display: string
  label: string
  /** Niveau d'alerte : 'warn' = seuil atteint (jaune), 'over' = temps écoulé/dépassement (rouge), sinon undefined. */
  alert: 'warn' | 'over' | undefined
  /** Part écoulée de la durée (0–1, 1 en dépassement) pour les décomptes ; sinon undefined. */
  progress: number | undefined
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

/**
 * Secondes signées jusqu'à l'heure cible « HH:MM » (négatif = dépassement). Un dépassement n'a de sens
 * que juste après l'heure cible : passée depuis moins de 3 h, elle est décomptée en négatif (23:50 vu à
 * 00:10 vient de passer) ; au-delà, c'est l'occurrence suivante qui est visée (00:15 réglé à 23:50 vise
 * le lendemain, 19:30 réglé à 07:00 reste dans la journée).
 * `null` si l'heure est invalide (champ vidé) : rien à décompter, pas d'alerte.
 */
export function targetSecondsUntil(targetHM: string, now: Date): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(targetHM)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  const target = new Date(now)
  target.setHours(hours, minutes, 0, 0)
  const day = 24 * 3600 * 1000
  const recentOverrun = 3 * 3600 * 1000
  const gap = target.getTime() - now.getTime()
  if (gap < -recentOverrun) target.setDate(target.getDate() + 1)
  else if (gap > day - recentOverrun) target.setDate(target.getDate() - 1)
  // Arrondi comme le décompte (secondes entamées) ; `|| 0` évite un -0 pile à l'heure cible.
  return Math.ceil((target.getTime() - now.getTime()) / 1000) || 0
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
  // Monté sous LangContext : les libellés poussés vers l'écran pasteur suivent la langue de l'interface.
  const t = useT()
  const lang = useContext(LangContext)
  // Format de l'horloge pasteur (Paramètres › Horloge et minuteurs) : le minuteur « Horloge » le suit.
  const clockStyle = useTimerStyle().clock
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
  // Intervention saisie par la régie (null = jamais saisie). Tant qu'elle ne l'est pas, l'intervention par
  // défaut suit la langue de l'interface : App ne la connaît qu'après avoir lu les réglages, bien après le
  // montage de ce moteur. Une saisie (ou un préréglage chargé) n'est jamais retraduite.
  const [customSpeaker, setCustomSpeaker] = useState<string | null>(null)
  const defaultSpeaker = t('timer.defaultSpeaker')
  const speaker = customSpeaker ?? defaultSpeaker
  const setSpeaker = useCallback<Dispatch<SetStateAction<string>>>((next) => {
    setCustomSpeaker((current) => typeof next === 'function' ? next(current ?? defaultSpeaker) : next)
  }, [defaultSpeaker])
  const [onReturn, setOnReturn] = useState(false)
  const [activePresetId, setActivePresetId] = useState<number | null>(null)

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

  // Comme le décompte : passé l'heure cible, l'écart continue en négatif (dépassement).
  const targetRemaining = useMemo(() => targetSecondsUntil(targetHM, now), [targetHM, now])

  const display =
    type === 'clock' ? formatClockText(now, lang, clockStyle)
    : type === 'stopwatch' ? fmt(elapsed)
    : type === 'target' ? (targetRemaining == null ? '--:--' : fmt(targetRemaining))
    : fmt(remaining)

  const isCountdown = type === 'countdown' || type === 'speaker'

  const label =
    isCountdown ? speaker // décompte (durée) et décompteur de parole : libellé = intervention
    : type === 'clock' ? t('timer.clock')
    : type === 'stopwatch' ? t('timer.stopwatch')
    : t('timer.targetLabel') // heure cible

  // Secondes restantes pertinentes pour l'alerte (décompte/parole → remaining ; heure cible → targetRemaining).
  const alertSeconds = isCountdown ? remaining : type === 'target' ? targetRemaining : null
  // Niveau d'alerte : rouge si le temps est écoulé/négatif, jaune si on est sous le seuil (encore positif).
  const alert: 'warn' | 'over' | undefined =
    alertSeconds == null ? undefined
    : alertSeconds <= 0 ? 'over'
    : threshold > 0 && alertSeconds <= threshold ? 'warn'
    : undefined

  // Part écoulée de la durée (barre de progression pasteur) : décomptes seulement, bornée à 1 en
  // dépassement et à 0 quand des minutes ajoutées dépassent la durée prévue.
  const progress = isCountdown && total > 0
    ? Math.round(Math.min(1, Math.max(0, (total - remaining) / total)) * 1000) / 1000
    : undefined

  // Main/preload already replay the latest state to a late/reloaded return
  // window. A second interval could resend the preceding second while React
  // was committing the new value, making the display briefly move backwards.
  useEffect(() => {
    if (!onReturn) { void api.returnScreen.setTimer({ text: '' }); publishReturnTimer(null); return }
    const tm: ReturnTimer = progress === undefined ? { text: display, label, alert } : { text: display, label, alert, progress }
    void api.returnScreen.setTimer(tm)
    publishReturnTimer(tm)
  }, [onReturn, display, label, alert, progress])

  const value: TimerState = {
    type, setType, total, remaining, setRemaining, elapsed, running, setRunning, now,
    targetHM, setTargetHM, threshold, setThreshold, speaker, setSpeaker, onReturn, setOnReturn,
    activePresetId, setActivePresetId, display, label, alert, progress, reset, setDuration, isCountdown
  }
  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>
}
