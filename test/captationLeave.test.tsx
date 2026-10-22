// @vitest-environment jsdom
import { createElement } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/operator/screens/BibleScreen', () => ({
  default: () => createElement('p', null, 'Écran Bible')
}))

import App from '../src/renderer/src/operator/App'

// Rendu complet de la coque (écrans différés compris) : lent sur une machine chargée.
const APP_TEST_TIMEOUT = 30_000

/** Micro et enregistreur simulés : « Arrêter » produit aussitôt une prise (URL blob). */
function fakeRecorder(): void {
  const stream = { getTracks: () => [{ stop: vi.fn() }] }
  const mr = {
    stream, state: 'inactive', mimeType: 'audio/webm',
    onstop: null as null | (() => void), ondataavailable: null as null | ((event: { data: Blob }) => void),
    start: vi.fn(() => { mr.state = 'recording' }),
    stop: vi.fn(() => {
      mr.state = 'inactive'
      mr.ondataavailable?.({ data: new Blob(['prise simulée']) })
      mr.onstop?.()
    })
  }
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
  vi.stubGlobal('MediaRecorder', vi.fn().mockImplementation(() => mr))
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:prise'), revokeObjectURL: vi.fn() })
}

async function openCaptation(): Promise<void> {
  await act(async () => { render(createElement(App)) })
  fireEvent.click(screen.getByRole('button', { name: 'Captation' }))
  // Premier import de l'écran (transformé à la demande, instrumenté pour la couverture) : lent sous charge.
  await screen.findByRole('button', { name: 'Démarrer' }, { timeout: 15_000 })
}

describe('changement d’onglet pendant une captation', () => {
  // Le lien de téléchargement ne doit pas tenter de naviguer dans jsdom.
  const noNavigation = (event: Event): void => event.preventDefault()
  beforeEach(() => {
    // Le stockage Node peut masquer celui de jsdom selon la version du runtime.
    vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
    document.addEventListener('click', noNavigation)
    fakeRecorder()
  })
  afterEach(() => {
    document.removeEventListener('click', noNavigation)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('demande confirmation avant de démonter une prise en cours, au clic comme aux touches B et M', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openCaptation()
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    await screen.findByRole('button', { name: 'Arrêter' })

    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    fireEvent.keyDown(window, { key: 'b' })
    fireEvent.keyDown(window, { key: 'm' })
    expect(confirm).toHaveBeenCalledTimes(3)
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('Une captation est en cours'))
    expect(screen.getByRole('button', { name: 'Arrêter' })).toBeInTheDocument()

    confirm.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    expect(await screen.findByText('Écran Bible', {}, { timeout: 5_000 })).toBeInTheDocument()
  }, APP_TEST_TIMEOUT)

  it('compte les prises terminées non téléchargées, puis laisse partir une fois la prise téléchargée', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openCaptation()
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Arrêter' }))
    await screen.findByRole('link', { name: 'Télécharger Enregistrement 1' })

    // La prise terminée n'existe qu'en mémoire : quitter l'onglet, au clic ou au clavier, la perdrait.
    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    expect(confirm).toHaveBeenLastCalledWith('1 prise non téléchargée sera perdue. Quitter cet onglet quand même ?')
    fireEvent.keyDown(window, { key: 'm' })
    fireEvent.keyDown(window, { key: 'b' })
    expect(confirm).toHaveBeenCalledTimes(3)
    expect(screen.getByRole('link', { name: 'Télécharger Enregistrement 1' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Télécharger Enregistrement 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    expect(await screen.findByText('Écran Bible', {}, { timeout: 5_000 })).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledTimes(3)
  }, APP_TEST_TIMEOUT)

  it('change d’onglet sans confirmation quand rien n’est en cours', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await openCaptation()
    fireEvent.click(screen.getByRole('button', { name: 'Bible' }))
    expect(await screen.findByText('Écran Bible', {}, { timeout: 5_000 })).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  }, APP_TEST_TIMEOUT)
})
