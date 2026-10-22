// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { ReferenceStyle } from '@shared/types'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'

const h = vi.hoisted(() => ({ setReferenceStyle: vi.fn<(style: ReferenceStyle) => Promise<void>>() }))
vi.mock('@/lib/api', () => ({ api: { projection: { setReferenceStyle: h.setReferenceStyle } } }))

import { applyReferenceStyle, getReferenceStyle, publishReferenceStyle, subscribeReferenceStyle, useReferenceStyle } from '@/lib/referenceStyleBus'

const capsule: ReferenceStyle = { preset: 'capsule', position: 'top-right', size: 'large', version: 'text', transform: 'none', colors: 'theme' }

function Probe(): JSX.Element {
  return <span data-testid="probe">{useReferenceStyle().preset}</span>
}

afterEach(() => {
  act(() => { publishReferenceStyle(DEFAULT_REFERENCE_STYLE) })
  h.setReferenceStyle.mockReset()
})

describe('style de la référence côté régie', () => {
  it('starts from the default style and shows a published one at once, normalized', () => {
    expect(getReferenceStyle()).toEqual(DEFAULT_REFERENCE_STYLE)
    const { getByTestId } = render(<Probe />)
    expect(getByTestId('probe')).toHaveTextContent('badge')
    let shown: ReferenceStyle | null = null
    act(() => { shown = publishReferenceStyle({ ...capsule, size: 'géant' }) })
    expect(shown).toEqual({ ...capsule, size: 'medium' })
    expect(getByTestId('probe')).toHaveTextContent('capsule')
    expect(h.setReferenceStyle).not.toHaveBeenCalled()
  })

  it('does not wake the subscribers for an identical style', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeReferenceStyle(listener)
    expect(listener).toHaveBeenCalledTimes(1)
    publishReferenceStyle({ ...DEFAULT_REFERENCE_STYLE })
    expect(listener).toHaveBeenCalledTimes(1)
    publishReferenceStyle(capsule)
    expect(listener).toHaveBeenLastCalledWith(capsule)
    unsubscribe()
    publishReferenceStyle(DEFAULT_REFERENCE_STYLE)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('relays an applied style to the outputs after showing it in the monitors', async () => {
    h.setReferenceStyle.mockResolvedValue(undefined)
    await act(async () => { await expect(applyReferenceStyle(capsule)).resolves.toEqual(capsule) })
    expect(getReferenceStyle()).toEqual(capsule)
    expect(h.setReferenceStyle).toHaveBeenCalledWith(capsule)
    // Réglages illisibles ou anciens : le style par défaut part aux sorties.
    await act(async () => { await applyReferenceStyle(undefined) })
    expect(h.setReferenceStyle).toHaveBeenLastCalledWith(DEFAULT_REFERENCE_STYLE)

    h.setReferenceStyle.mockRejectedValueOnce(new Error('Sortie fermée'))
    await act(async () => { await expect(applyReferenceStyle(capsule)).rejects.toThrow('Sortie fermée') })
    expect(getReferenceStyle()).toEqual(capsule)
  })
})
