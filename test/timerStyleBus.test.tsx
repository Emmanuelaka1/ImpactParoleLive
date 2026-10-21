// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { TimerDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'

const h = vi.hoisted(() => ({ setTimerStyle: vi.fn<(style: TimerDisplayStyle) => Promise<void>>() }))
vi.mock('@/lib/api', () => ({ api: { projection: { setTimerStyle: h.setTimerStyle } } }))

import { applyTimerStyle, getTimerStyle, publishTimerStyle, subscribeTimerStyle, useTimerStyle } from '@/lib/timerStyleBus'

const neon: TimerDisplayStyle = { ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'neon', hour12: true } }

function Probe(): JSX.Element {
  const style = useTimerStyle()
  return <span data-testid="probe">{style.clock.preset}/{String(style.clock.hour12)}</span>
}

afterEach(() => {
  act(() => { publishTimerStyle(DEFAULT_TIMER_STYLE) })
  h.setTimerStyle.mockReset()
})

describe('styles de l’horloge et des minuteurs côté régie', () => {
  it('starts from the default styles and shows published ones at once, normalized', () => {
    expect(getTimerStyle()).toEqual(DEFAULT_TIMER_STYLE)
    const { getByTestId } = render(<Probe />)
    expect(getByTestId('probe')).toHaveTextContent('panneau/false')
    let shown: TimerDisplayStyle | null = null
    act(() => { shown = publishTimerStyle({ ...neon, timer: { ...neon.timer, size: 'géant' } }) })
    expect(shown).toEqual(neon)
    expect(getByTestId('probe')).toHaveTextContent('neon/true')
    expect(h.setTimerStyle).not.toHaveBeenCalled()
  })

  it('does not wake the subscribers for identical styles', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeTimerStyle(listener)
    expect(listener).toHaveBeenCalledTimes(1)
    publishTimerStyle(JSON.parse(JSON.stringify(DEFAULT_TIMER_STYLE)))
    expect(listener).toHaveBeenCalledTimes(1)
    publishTimerStyle(neon)
    expect(listener).toHaveBeenLastCalledWith(neon)
    unsubscribe()
    publishTimerStyle(DEFAULT_TIMER_STYLE)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('relays applied styles to the outputs after showing them in the régie', async () => {
    h.setTimerStyle.mockResolvedValue(undefined)
    await act(async () => { await expect(applyTimerStyle(neon)).resolves.toEqual(neon) })
    expect(getTimerStyle()).toEqual(neon)
    expect(h.setTimerStyle).toHaveBeenCalledWith(neon)
    // Réglages illisibles ou anciens : les styles par défaut partent aux sorties.
    await act(async () => { await applyTimerStyle(undefined) })
    expect(h.setTimerStyle).toHaveBeenLastCalledWith(DEFAULT_TIMER_STYLE)

    h.setTimerStyle.mockRejectedValueOnce(new Error('Sortie fermée'))
    await act(async () => { await expect(applyTimerStyle(neon)).rejects.toThrow('Sortie fermée') })
    expect(getTimerStyle()).toEqual(neon)
  })
})
