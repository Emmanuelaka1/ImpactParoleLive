// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent } from '@testing-library/react'

const { setTimer } = vi.hoisted(() => ({ setTimer: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { returnScreen: { setTimer } } }))

import MinuteursScreen from '@/operator/screens/MinuteursScreen'
import type { Stage } from '@/operator/stage'

const fakeStage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })
beforeEach(() => vi.clearAllMocks())

describe('MinuteursScreen — écran de retour', () => {
  it('pousse le décompteur sur l’écran de retour quand la bascule est activée (même minuteur statique)', () => {
    const { container } = render(<MinuteursScreen stage={fakeStage()} />)
    fireEvent.click(container.querySelector('.tog') as HTMLElement)
    // Compte à rebours par défaut = 10 min → « 10:00 ».
    expect(setTimer).toHaveBeenCalledWith({ text: '10:00', label: 'Compte à rebours' })
  })

  it('masque le décompteur quand la bascule est désactivée', () => {
    const { container } = render(<MinuteursScreen stage={fakeStage()} />)
    const toggle = container.querySelector('.tog') as HTMLElement
    fireEvent.click(toggle) // on
    setTimer.mockClear()
    fireEvent.click(toggle) // off
    expect(setTimer).toHaveBeenCalledWith({ text: '' })
  })
})
