// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent } from '@testing-library/react'

const { setTimer } = vi.hoisted(() => ({ setTimer: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { returnScreen: { setTimer } } }))

import MinuteursScreen from '@/operator/screens/MinuteursScreen'

beforeEach(() => vi.clearAllMocks())

const pastorBtn = (c: HTMLElement): HTMLElement =>
  [...c.querySelectorAll('button')].find((b) => /pasteur|pastor/i.test(b.textContent || '')) as HTMLElement

describe('MinuteursScreen — écran de retour pasteur', () => {
  it('pousse le décompteur sur l’écran pasteur quand on l’active (même minuteur statique)', () => {
    const { container } = render(<MinuteursScreen />)
    fireEvent.click(pastorBtn(container))
    // Compte à rebours par défaut = 10 min → « 10:00 ».
    expect(setTimer).toHaveBeenCalledWith({ text: '10:00', label: 'Compte à rebours' })
  })

  it('masque le décompteur quand on le désactive', () => {
    const { container } = render(<MinuteursScreen />)
    const btn = pastorBtn(container)
    fireEvent.click(btn) // on
    setTimer.mockClear()
    fireEvent.click(btn) // off
    expect(setTimer).toHaveBeenCalledWith({ text: '' })
  })

  it('accepte une durée personnalisée saisie (ex. 90 min → 90:00)', () => {
    const { container } = render(<MinuteursScreen />)
    const input = container.querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(input, { target: { value: '90' } })
    expect(container.querySelector('.big-timer')?.textContent).toBe('90:00')
  })
})
