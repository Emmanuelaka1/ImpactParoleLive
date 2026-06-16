import { createContext, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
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
  const [type, setType] = useState<TimerType>('countdown')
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
        else setRemaining((r) => r - 1) // peut passer en négatif (dépassement de temps de parole)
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

  // Écran de retour pasteur (§4.3) : pousse le décompteur tant que la bascule est active, avec un
  // battement par seconde pour qu'un écran de retour ouvert/rafraîchi tardivement le rattrape (≤ 1 s).
  useEffect(() => {
    if (!onReturn) { void api.returnScreen.setTimer({ text: '' }); publishReturnTimer(null); return }
    const push = (): void => {
      const tm = { text: display, label, alert }
      void api.returnScreen.setTimer(tm) // → fenêtre de retour pasteur
      publishReturnTimer(tm) // → aperçu côté opérateur
    }
    push()
    const id = setInterval(push, 1000)
    return () => clearInterval(id)
  }, [onReturn, display, label, alert])

  const reset = (): void => { setRunning(false); setRemaining(total); setElapsed(0) }
  const setDuration = (min: number): void => { const s = min * 60; setTotal(s); setRemaining(s); setRunning(false) }

  const value: TimerState = {
    type, setType, total, remaining, setRemaining, elapsed, running, setRunning, now,
    targetHM, setTargetHM, threshold, setThreshold, speaker, setSpeaker, onReturn, setOnReturn,
    display, label, alert, reset, setDuration, isCountdown
  }
  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>
}
