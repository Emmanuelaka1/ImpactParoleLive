// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { ChurchBrand, MediaItem, ProjectedChurchBrand } from '@shared/types'
import { DEFAULT_CHURCH_BRAND, DEFAULT_MONTH_THEME } from '@shared/churchBrand'

const h = vi.hoisted(() => ({ setChurchBrand: vi.fn<(brand: ProjectedChurchBrand) => Promise<void>>() }))
vi.mock('@/lib/api', () => ({ api: { projection: { setChurchBrand: h.setChurchBrand } } }))

import { applyChurchBrand, getChurchBrand, publishChurchBrand, subscribeChurchBrand, useChurchBrand } from '@/lib/churchBrandBus'

const grace: ChurchBrand = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'top-left', size: 'large', showOnHome: false, monthTheme: DEFAULT_MONTH_THEME }
const media: MediaItem[] = [{ id: 6, type: 'logo', title: 'Logo', category: 'Logos', color: '#000', src: 'media://m/6' }]

function Probe(): JSX.Element {
  const brand = useChurchBrand()
  return <span data-testid="probe">{brand.name || '—'}|{brand.logoSrc ?? 'sans logo'}</span>
}

afterEach(() => {
  act(() => { publishChurchBrand(DEFAULT_CHURCH_BRAND, []) })
  h.setChurchBrand.mockReset()
})

describe('identité de l’église côté régie', () => {
  it('starts empty and shows a published identity at once, its logo resolved, without relaying it', () => {
    expect(getChurchBrand()).toEqual(DEFAULT_CHURCH_BRAND)
    const { getByTestId } = render(<Probe />)
    expect(getByTestId('probe')).toHaveTextContent('—|sans logo')
    act(() => { publishChurchBrand({ ...grace, size: 'géant' }, media) })
    expect(getChurchBrand()).toEqual({ ...grace, size: 'medium', logoSrc: 'media://m/6' })
    expect(getByTestId('probe')).toHaveTextContent('Église de la Grâce|media://m/6')
    expect(h.setChurchBrand).not.toHaveBeenCalled()
  })

  it('does not wake the subscribers for an identical identity', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeChurchBrand(listener)
    expect(listener).toHaveBeenCalledTimes(1)
    publishChurchBrand({ ...DEFAULT_CHURCH_BRAND }, media)
    expect(listener).toHaveBeenCalledTimes(1)
    publishChurchBrand(grace, [])
    expect(listener).toHaveBeenLastCalledWith(grace)
    unsubscribe()
  })

  it('relays an applied identity with the displayable logo source, never a missing one', async () => {
    h.setChurchBrand.mockResolvedValue(undefined)
    await act(async () => { await expect(applyChurchBrand(grace, media)).resolves.toEqual({ ...grace, logoSrc: 'media://m/6' }) })
    expect(h.setChurchBrand).toHaveBeenCalledWith({ ...grace, logoSrc: 'media://m/6' })
    // Média supprimé : l'identité part sans logo.
    await act(async () => { await applyChurchBrand(grace, []) })
    expect(h.setChurchBrand).toHaveBeenLastCalledWith(grace)
    // Réglages anciens sans identité : rien à afficher.
    await act(async () => { await applyChurchBrand(undefined, media) })
    expect(h.setChurchBrand).toHaveBeenLastCalledWith(DEFAULT_CHURCH_BRAND)

    h.setChurchBrand.mockRejectedValueOnce(new Error('Sortie fermée'))
    await act(async () => { await expect(applyChurchBrand(grace, media)).rejects.toThrow('Sortie fermée') })
    expect(getChurchBrand()).toEqual({ ...grace, logoSrc: 'media://m/6' })
  })
})
