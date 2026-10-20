// @vitest-environment jsdom
import { createElement } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/operator/screens/BibleScreen', () => ({
  default: () => createElement('p', null, 'Écran Bible')
}))
// Captation simulée : un bouton déclare une prise en cours, comme le ferait l'écran réel.
vi.mock('@/operator/screens/CaptationScreen', () => ({
  default: ({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) =>
    createElement('button', { onClick: () => onBusyChange?.(true) }, 'Simuler une prise')
}))

import App from '../src/renderer/src/operator/App'

// Rendu complet de la coque (écrans différés compris) : lent sur une machine chargée.
const APP_TEST_TIMEOUT = 20_000

describe('changement d’onglet pendant une captation', () => {
  beforeEach(() => {
    // Le stockage Node peut masquer celui de jsdom selon la version du runtime.
    vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('demande confirmation avant de démonter une captation active', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    await act(async () => { render(createElement(App)) })
    fireEvent.click(screen.getByRole('button', { name: 'Captation' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Simuler une prise' }, { timeout: 5_000 }))

    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Une captation est en cours'))
    expect(screen.getByRole('button', { name: 'Simuler une prise' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    expect(await screen.findByText('Écran Bible', {}, { timeout: 5_000 })).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledTimes(2)
  }, APP_TEST_TIMEOUT)

  it('change d’onglet sans confirmation quand rien n’est en cours', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await act(async () => { render(createElement(App)) })
    fireEvent.click(screen.getByRole('button', { name: 'Captation' }))
    await screen.findByRole('button', { name: 'Simuler une prise' }, { timeout: 5_000 })
    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    expect(await screen.findByText('Écran Bible', {}, { timeout: 5_000 })).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  }, APP_TEST_TIMEOUT)
})
