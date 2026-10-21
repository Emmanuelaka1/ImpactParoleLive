// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { setTimer, publishReturnTimer } = vi.hoisted(() => ({
  setTimer: vi.fn(),
  publishReturnTimer: vi.fn()
}))
vi.mock('@/lib/api', () => ({ api: { returnScreen: { setTimer } } }))
vi.mock('@/lib/returnbus', () => ({ publishReturnTimer }))

import { TimerProvider, targetSecondsUntil, useTimer, type TimerState } from '@/lib/timer'
import { LangContext } from '@/lib/i18n'
import { publishTimerStyle } from '@/lib/timerStyleBus'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'

let monotonicMs: number
let timer: TimerState

function Consumer(): JSX.Element {
  timer = useTimer()
  return <output data-testid="timer-display">{timer.display}</output>
}

function renderTimer(showConsumer = true): ReturnType<typeof render> {
  return render(<TimerProvider>{showConsumer && <Consumer />}</TimerProvider>)
}

// The monotonic clock advances independently of JS scheduling. Only the next
// scheduled wake-up runs, even when the renderer has been delayed for 30 s.
function wakeAfter(elapsedMs: number): void {
  monotonicMs += elapsedMs
  act(() => { vi.advanceTimersToNextTimer() })
}

function startOnReturn(): void {
  act(() => {
    timer.setOnReturn(true)
    timer.setRunning(true)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  monotonicMs = 0
  vi.spyOn(performance, 'now').mockImplementation(() => monotonicMs)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.clearAllMocks()
  setTimer.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('TimerProvider — temps écoulé et reprise', () => {
  it('rattrape 30 secondes au premier réveil, y compris sur les deux retours', () => {
    renderTimer()
    startOnReturn()
    setTimer.mockClear()
    publishReturnTimer.mockClear()

    wakeAfter(30_000)

    expect(timer.remaining).toBe(570)
    expect(screen.getByTestId('timer-display')).toHaveTextContent('09:30')
    const expected = { text: '09:30', label: 'Prédication', alert: undefined, progress: 0.05 }
    expect(setTimer).toHaveBeenLastCalledWith(expected)
    expect(publishReturnTimer).toHaveBeenLastCalledWith(expected)
    // A heartbeat capturing the previous render must not publish 10:00 again
    // while the engine is already reconciling the delayed tick.
    expect(setTimer.mock.calls.every(([value]) => value.text === '09:30')).toBe(true)
    expect(publishReturnTimer.mock.calls.every(([value]) => value?.text === '09:30')).toBe(true)
  })

  it('conserve 0,6 seconde avant la pause et ajoute 0,4 seconde après la reprise', () => {
    renderTimer()
    act(() => { timer.setRunning(true) })
    monotonicMs = 600
    act(() => { timer.setRunning(false) })
    expect(timer.remaining).toBe(600)

    // Two minutes spent paused must never be deducted.
    monotonicMs += 120_000
    act(() => { timer.setRunning(true) })
    wakeAfter(400)

    expect(timer.remaining).toBe(599)
    expect(timer.running).toBe(true)
  })

  it('rattrape le retard lors de la pause, avant tout callback du moteur', () => {
    renderTimer()
    act(() => { timer.setRunning(true) })
    monotonicMs = 30_600
    act(() => { timer.setRunning(false) })

    expect(timer.remaining).toBe(570)
    expect(timer.running).toBe(false)
    wakeAfter(120_000)
    expect(timer.remaining).toBe(570)

    act(() => { timer.setRunning(true) })
    wakeAfter(400)
    expect(timer.remaining).toBe(569)
  })

  it.each([60, 300])('ajoute %i secondes au temps réel restant et conserve la fraction', (extra) => {
    renderTimer()
    act(() => { timer.setRunning(true) })
    monotonicMs = 30_600

    // The UI's +1 min / +5 min buttons use this functional setter.
    act(() => { timer.setRemaining((remaining) => remaining + extra) })
    expect(timer.remaining).toBe(570 + extra)
    expect(timer.running).toBe(true)

    wakeAfter(400)
    expect(timer.remaining).toBe(569 + extra)
  })

  it('réinitialise la durée, arrête le moteur et efface la fraction précédente', () => {
    renderTimer()
    act(() => { timer.setRunning(true) })
    wakeAfter(30_600)
    act(() => { timer.reset() })
    expect(timer.remaining).toBe(600)
    expect(timer.elapsed).toBe(0)
    expect(timer.running).toBe(false)

    monotonicMs += 120_000
    act(() => { timer.setRunning(true) })
    wakeAfter(400)
    expect(timer.remaining).toBe(600)
    wakeAfter(600)
    expect(timer.remaining).toBe(599)
  })

  it('charge une nouvelle durée avec une origine de temps neuve', () => {
    renderTimer()
    act(() => { timer.setRunning(true) })
    wakeAfter(30_600)
    act(() => { timer.setDuration(2) })
    expect(timer.total).toBe(120)
    expect(timer.remaining).toBe(120)
    expect(timer.running).toBe(false)

    act(() => { timer.setRunning(true) })
    wakeAfter(400)
    expect(timer.remaining).toBe(120)
    wakeAfter(600)
    expect(timer.remaining).toBe(119)
  })

  it('applique le même rattrapage et la même fraction au chronomètre', () => {
    renderTimer()
    act(() => { timer.setType('stopwatch') })
    act(() => { timer.setRunning(true) })
    wakeAfter(30_600)
    expect(timer.elapsed).toBe(30)
    expect(timer.display).toBe('00:30')

    act(() => { timer.setRunning(false) })
    monotonicMs += 120_000
    act(() => { timer.setRunning(true) })
    wakeAfter(400)
    expect(timer.elapsed).toBe(31)
    expect(timer.remaining).toBe(600)

    act(() => { timer.reset() })
    expect(timer.elapsed).toBe(0)
    expect(timer.running).toBe(false)
  })

  it('continue sous zéro et publie le dépassement après un retard', () => {
    renderTimer()
    act(() => { timer.setDuration(1) })
    startOnReturn()
    wakeAfter(65_000)

    expect(timer.remaining).toBe(-5)
    expect(timer.display).toBe('-00:05')
    expect(setTimer).toHaveBeenLastCalledWith({
      text: '-00:05', label: 'Prédication', alert: 'over', progress: 1
    })
  })

  it('continue lorsque l’écran enfant est démonté puis remonté', () => {
    const view = renderTimer()
    startOnReturn()
    view.rerender(<TimerProvider><div>Autre écran</div></TimerProvider>)

    wakeAfter(30_000)
    expect(setTimer).toHaveBeenLastCalledWith({
      text: '09:30', label: 'Prédication', alert: undefined, progress: 0.05
    })

    view.rerender(<TimerProvider><Consumer /></TimerProvider>)
    expect(screen.getByTestId('timer-display')).toHaveTextContent('09:30')
    expect(timer.running).toBe(true)
    wakeAfter(1_000)
    expect(timer.remaining).toBe(569)
  })

  it.each(['focus', 'visibilitychange'])('synchronise immédiatement à la reprise %s', (eventName) => {
    renderTimer()
    startOnReturn()
    monotonicMs = 30_000
    // No timer callback is delivered: returning to the app itself reconciles it.
    act(() => {
      const target = eventName === 'focus' ? window : document
      target.dispatchEvent(new Event(eventName))
    })

    expect(timer.remaining).toBe(570)
    expect(timer.display).toBe('09:30')
    expect(setTimer).toHaveBeenLastCalledWith({
      text: '09:30', label: 'Prédication', alert: undefined, progress: 0.05
    })
  })
})

describe('targetSecondsUntil — heure cible', () => {
  const at = (hours: number, minutes: number, seconds = 0): Date => new Date(2026, 9, 20, hours, minutes, seconds)

  it('compte les secondes restantes avant l’heure cible', () => {
    expect(targetSecondsUntil('11:00', at(10, 59, 30))).toBe(30)
  })

  it('continue en négatif une fois l’heure passée, comme le décompte', () => {
    expect(targetSecondsUntil('11:00', at(11, 0, 5))).toBe(-5)
  })

  it('vise le lendemain pour une cible après minuit et la veille pour une cible tout juste passée', () => {
    expect(targetSecondsUntil('00:15', at(23, 50))).toBe(25 * 60)
    expect(targetSecondsUntil('23:50', at(0, 10))).toBe(-20 * 60)
  })

  it('ne montre un dépassement que juste après l’heure cible, jamais pour une heure future de la journée', () => {
    // Culte du soir réglé le matin : plus de 12 h d'avance, pas un dépassement.
    expect(targetSecondsUntil('19:30', at(7, 0))).toBe(12 * 3600 + 30 * 60)
    // Heure du matin revue le soir : c'est celle du lendemain qui est visée.
    expect(targetSecondsUntil('11:00', at(22, 30))).toBe(12 * 3600 + 30 * 60)
    // Dépassement récent (moins de 3 h) : décompté en négatif.
    expect(targetSecondsUntil('11:00', at(13, 0))).toBe(-2 * 3600)
  })

  it.each(['', '25:00', '12:75', 'midi'])('ignore une heure invalide (« %s »)', (value) => {
    expect(targetSecondsUntil(value, at(10, 0))).toBeNull()
  })
})

describe('TimerProvider — barre de progression et format de l’horloge', () => {
  afterEach(() => { act(() => { publishTimerStyle(DEFAULT_TIMER_STYLE) }) })

  it('publie la part écoulée du décompte, bornée à 1 en dépassement et à 0 quand on ajoute du temps', () => {
    renderTimer()
    startOnReturn()
    expect(timer.progress).toBe(0)
    wakeAfter(150_000)
    expect(timer.progress).toBe(0.25)
    expect(setTimer).toHaveBeenLastCalledWith({ text: '07:30', label: 'Prédication', alert: undefined, progress: 0.25 })
    // Une seconde sur dix minutes : arrondi au millième.
    wakeAfter(1_000)
    expect(timer.progress).toBe(0.252)
    // Cinq minutes ajoutées puis encore cinq : plus de temps que la durée prévue, la barre repart de zéro.
    act(() => { timer.setRemaining((remaining) => remaining + 600) })
    expect(timer.progress).toBe(0)
    act(() => { timer.setRemaining(-30) })
    expect(timer.progress).toBe(1)
    expect(publishReturnTimer).toHaveBeenLastCalledWith({ text: '-00:30', label: 'Prédication', alert: 'over', progress: 1 })
  })

  it('n’envoie aucune part écoulée pour l’horloge, le chronomètre ni l’heure cible', () => {
    vi.setSystemTime(new Date(2026, 9, 20, 10, 0, 0))
    renderTimer()
    act(() => { timer.setOnReturn(true) })
    for (const type of ['clock', 'stopwatch', 'target'] as const) {
      act(() => { timer.setType(type) })
      expect(timer.progress, type).toBeUndefined()
      expect(setTimer.mock.lastCall?.[0], type).not.toHaveProperty('progress')
    }
    act(() => { timer.setType('speaker') })
    expect(timer.progress).toBe(0)
  })

  it('affiche le minuteur « Horloge » au format de l’horloge pasteur (12 h, sans secondes)', () => {
    vi.setSystemTime(new Date(2026, 9, 20, 21, 5, 3))
    renderTimer()
    act(() => { timer.setType('clock') })
    expect(timer.display).toBe('21:05:03')
    act(() => { publishTimerStyle({ ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, format: 'hh:mm', hour12: true } }) })
    expect(timer.display).toBe('9:05 PM')
  })
})

describe('TimerProvider — heure cible et langue', () => {
  it('affiche le dépassement de l’heure cible et retire l’alerte quand l’heure est vidée', () => {
    vi.setSystemTime(new Date(2026, 9, 20, 10, 59, 30))
    renderTimer()
    act(() => {
      timer.setType('target')
      timer.setTargetHM('11:00')
      timer.setOnReturn(true)
    })
    expect(timer.display).toBe('00:30')
    expect(timer.alert).toBe('warn')
    expect(setTimer).toHaveBeenLastCalledWith({ text: '00:30', label: 'Compte à rebours', alert: 'warn' })

    act(() => {
      vi.setSystemTime(new Date(2026, 9, 20, 11, 0, 5))
      vi.advanceTimersByTime(250)
    })
    expect(timer.display).toBe('-00:05')
    expect(setTimer).toHaveBeenLastCalledWith({ text: '-00:05', label: 'Compte à rebours', alert: 'over' })

    act(() => { timer.setTargetHM('') })
    expect(timer.display).toBe('--:--')
    expect(timer.alert).toBeUndefined()
  })

  it('publie vers l’écran pasteur des libellés dans la langue de l’interface', () => {
    render(<LangContext.Provider value="en"><TimerProvider><Consumer /></TimerProvider></LangContext.Provider>)
    act(() => { timer.setOnReturn(true) })
    expect(setTimer).toHaveBeenLastCalledWith({ text: '10:00', label: 'Sermon', alert: undefined, progress: 0 })

    act(() => { timer.setType('clock') })
    expect(timer.label).toBe('Clock')
    expect(timer.display).toBe(timer.now.toLocaleTimeString('en-GB'))
    act(() => { timer.setType('stopwatch') })
    expect(setTimer).toHaveBeenLastCalledWith({ text: '00:00', label: 'Stopwatch', alert: undefined })
  })

  // En production, App monte le moteur en français puis bascule la langue après lecture des réglages :
  // l'intervention par défaut doit suivre, mais jamais une intervention saisie par la régie.
  it('traduit l’intervention par défaut quand la langue arrive après le montage, sans retraduire une saisie', () => {
    const view = render(<LangContext.Provider value="fr"><TimerProvider><Consumer /></TimerProvider></LangContext.Provider>)
    act(() => { timer.setOnReturn(true) })
    expect(setTimer).toHaveBeenLastCalledWith({ text: '10:00', label: 'Prédication', alert: undefined, progress: 0 })

    view.rerender(<LangContext.Provider value="en"><TimerProvider><Consumer /></TimerProvider></LangContext.Provider>)
    expect(timer.speaker).toBe('Sermon')
    expect(setTimer).toHaveBeenLastCalledWith({ text: '10:00', label: 'Sermon', alert: undefined, progress: 0 })

    act(() => { timer.setSpeaker((current) => `${current} 2`) })
    view.rerender(<LangContext.Provider value="fr"><TimerProvider><Consumer /></TimerProvider></LangContext.Provider>)
    expect(timer.speaker).toBe('Sermon 2')
    act(() => { timer.setSpeaker('') })
    expect(timer.speaker).toBe('')
  })

  it('conserve le préréglage chargé tant que le moteur reste monté', () => {
    const view = renderTimer()
    act(() => { timer.setActivePresetId(7) })
    view.rerender(<TimerProvider><div>Autre écran</div></TimerProvider>)
    view.rerender(<TimerProvider><Consumer /></TimerProvider>)
    expect(timer.activePresetId).toBe(7)
  })
})
