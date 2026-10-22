// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent, act } from '@testing-library/react'

const { setTimer, listTimers } = vi.hoisted(() => ({ setTimer: vi.fn(), listTimers: vi.fn() }))
vi.mock('@/lib/api', () => ({
  api: {
    returnScreen: { setTimer },
    timers: { list: listTimers, create: vi.fn(), remove: vi.fn() }
  }
}))

import MinuteursScreen from '@/operator/screens/MinuteursScreen'
import { TimerProvider } from '@/lib/timer'

beforeEach(() => {
  vi.clearAllMocks()
  listTimers.mockResolvedValue([])
})

const renderScreen = (): ReturnType<typeof render> => render(<TimerProvider><MinuteursScreen /></TimerProvider>)
/** Badge d'alerte du minuteur : région live propre, distincte des notices de l'écran. */
const timerAlert = (): HTMLElement => document.querySelector<HTMLElement>('.timer-alert[role="status"]')!

describe('MinuteursScreen — alerte du grand minuteur', () => {
  it('ne signale rien au-dessus du seuil', () => {
    const { container } = renderScreen()
    expect(container.querySelector('.big-timer')?.className).toBe('big-timer')
    expect(timerAlert().textContent).toBe('')
  })

  it('porte le seuil atteint par une classe et un libellé, pas seulement par la couleur', () => {
    const { container } = renderScreen()
    fireEvent.change(container.querySelector('input[type="number"]') as HTMLInputElement, { target: { value: '1' } })
    const timer = container.querySelector('.big-timer') as HTMLElement
    expect(timer.classList.contains('warn')).toBe(true)
    // Le style inline n'est plus utilisé : la couleur suit le thème via la feuille.
    expect(timer.getAttribute('style')).toBeNull()
    expect(timer.textContent).toBe('01:00')
    expect(timerAlert().textContent).toContain('Seuil atteint')
  })

  it('annonce le dépassement une fois le temps écoulé', () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    try {
      const { container } = renderScreen()
      fireEvent.change(container.querySelector('input[type="number"]') as HTMLInputElement, { target: { value: '1' } })
      fireEvent.click(container.querySelector('.timer-ctrls .btn.primary') as HTMLElement)
      act(() => { vi.advanceTimersByTime(65_000) })
      const timer = container.querySelector('.big-timer') as HTMLElement
      expect(timer.classList.contains('over')).toBe(true)
      expect(timer.textContent).toBe('-00:05')
      expect(timerAlert().textContent).toContain('Temps dépassé')
    } finally {
      vi.useRealTimers()
    }
  })
})
