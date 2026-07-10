// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent, act } from '@testing-library/react'

const { setTimer } = vi.hoisted(() => ({ setTimer: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { returnScreen: { setTimer } } }))

import MinuteursScreen from '@/operator/screens/MinuteursScreen'
import { TimerProvider } from '@/lib/timer'

beforeEach(() => vi.clearAllMocks())

// Le moteur du minuteur vit dans <TimerProvider> (toujours monté) → on l'enveloppe pour le test.
const renderScreen = (): ReturnType<typeof render> => render(<TimerProvider><MinuteursScreen /></TimerProvider>)

const pastorBtn = (c: HTMLElement): HTMLElement =>
  [...c.querySelectorAll('button')].find((b) => /pasteur|pastor/i.test(b.textContent || '')) as HTMLElement

describe('MinuteursScreen — écran de retour pasteur', () => {
  it('pousse le décompteur sur l’écran pasteur quand on l’active (même minuteur statique)', () => {
    const { container } = renderScreen()
    fireEvent.click(pastorBtn(container))
    // Compte à rebours par défaut = 10 min → « 10:00 » ; libellé = intervention (« Prédication »), au-dessus du seuil → pas d'alerte.
    expect(setTimer).toHaveBeenCalledWith({ text: '10:00', label: 'Prédication', alert: undefined })
  })

  it('masque le décompteur quand on le désactive', () => {
    const { container } = renderScreen()
    const btn = pastorBtn(container)
    fireEvent.click(btn) // on
    setTimer.mockClear()
    fireEvent.click(btn) // off
    expect(setTimer).toHaveBeenCalledWith({ text: '' })
  })

  it('accepte une durée personnalisée saisie (ex. 90 min → 90:00)', () => {
    const { container } = renderScreen()
    const input = container.querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(input, { target: { value: '90' } })
    expect(container.querySelector('.big-timer')?.textContent).toBe('1:30:00')
  })

  it('signale le seuil atteint (jaune = « warn ») quand la durée est sous le seuil (1 min < seuil 2 min)', () => {
    const { container } = renderScreen()
    const input = container.querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(input, { target: { value: '1' } }) // 1 min, sous le seuil par défaut (2 min)
    fireEvent.click(pastorBtn(container))
    expect(setTimer).toHaveBeenCalledWith({ text: '01:00', label: 'Prédication', alert: 'warn' })
  })

  it('continue en négatif (dépassement « over » = rouge) après 00:00', () => {
    vi.useFakeTimers()
    try {
      const { container } = renderScreen()
      const input = container.querySelector('input[type="number"]') as HTMLInputElement
      fireEvent.change(input, { target: { value: '1' } }) // 60 s
      fireEvent.click(container.querySelector('.timer-ctrls .btn.primary') as HTMLElement) // Démarrer
      fireEvent.click(pastorBtn(container)) // pousser vers l'écran pasteur
      act(() => { vi.advanceTimersByTime(65_000) }) // 65 s → -00:05
      expect(container.querySelector('.big-timer')?.textContent).toBe('-00:05')
      expect(setTimer).toHaveBeenLastCalledWith({ text: '-00:05', label: 'Prédication', alert: 'over' })
    } finally {
      vi.useRealTimers()
    }
  })
})
