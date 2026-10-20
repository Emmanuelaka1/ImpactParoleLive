// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LangContext } from '@/lib/i18n'
import type { Stage } from '@/operator/stage'

const sources = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ api: { capture: { sources } } }))

import DirectScreen, { isBrowserWindowSource } from '@/operator/screens/DirectScreen'

describe('DirectScreen', () => {
  it('reconnaît les principales fenêtres de navigateur', () => {
    expect(isBrowserWindowSource({ name: 'Dashboard - Google Chrome' })).toBe(true)
    expect(isBrowserWindowSource({ name: 'Administration - Microsoft Edge' })).toBe(true)
    expect(isBrowserWindowSource({ name: 'ImpactParoleLive' })).toBe(false)
  })

  it('permet de filtrer et partager une fenêtre de navigateur', async () => {
    sources.mockResolvedValue([
      { id: 'window:1:0', name: 'Back-office', kind: 'window', thumbnail: 'data:image/png;base64,x' },
      { id: 'window:2:0', name: 'Dashboard - Google Chrome', kind: 'window', thumbnail: 'data:image/png;base64,y' }
    ])
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) }
    })
    const stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() } satisfies Stage

    render(<DirectScreen stage={stage} />)
    await screen.findByText('Dashboard - Google Chrome')
    fireEvent.click(screen.getByRole('tab', { name: /Navigateur complet/ }))
    // Les titres Chrome sans suffixe « Google Chrome » restent visibles pour éviter
    // de masquer un onglet actif exposé uniquement par son titre de page.
    expect(screen.getByText('Back-office')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Dashboard - Google Chrome/ }))
    fireEvent.click(screen.getByRole('button', { name: /Partager sur l’écran de projection/ }))
    expect(stage.go).toHaveBeenCalledWith(
      { kind: 'liveCapture', sourceId: 'window:2:0', sourceName: 'Dashboard - Google Chrome' },
      { title: 'Direct · Dashboard - Google Chrome', text: 'Fenêtre partagée en direct' }
    )
  })

  it('projette la fenêtre sélectionnée puis arrête le direct', async () => {
    sources.mockResolvedValue([{ id: 'window:42:0', name: 'Back-office', kind: 'window', thumbnail: 'data:image/png;base64,x' }])
    const stop = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) }
    })
    const stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() } satisfies Stage

    render(<DirectScreen stage={stage} />)
    await screen.findByText('Back-office')
    fireEvent.click(screen.getByRole('button', { name: /Partager sur l’écran de projection/ }))

    expect(stage.go).toHaveBeenCalledWith(
      { kind: 'liveCapture', sourceId: 'window:42:0', sourceName: 'Back-office' },
      { title: 'Direct · Back-office', text: 'Fenêtre partagée en direct' }
    )
    expect(screen.getByText('EN DIRECT')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Arrêter le direct' }))
    expect(stage.go).toHaveBeenLastCalledWith({ kind: 'blank' }, { title: 'Direct arrêté', text: '' })
    await waitFor(() => expect(screen.getByText('Hors ligne')).toBeInTheDocument())
  })

  it('partage puis arrête en anglais en conservant le nom réel de la fenêtre', async () => {
    sources.mockResolvedValue([{ id: 'window:42:0', name: 'Prédication — navigateur', kind: 'window', thumbnail: 'data:image/png;base64,x' }])
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) } })
    const stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() } satisfies Stage
    const view = render(<LangContext.Provider value="fr"><DirectScreen stage={stage} /></LangContext.Provider>)
    await screen.findByText('Prédication — navigateur')
    view.rerender(<LangContext.Provider value="en"><DirectScreen stage={stage} /></LangContext.Provider>)
    expect(screen.getByRole('tab', { name: 'Specific window' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Share on the projection screen' }))
    expect(stage.go).toHaveBeenLastCalledWith({ kind: 'liveCapture', sourceId: 'window:42:0', sourceName: 'Prédication — navigateur' }, { title: 'Live · Prédication — navigateur', text: 'Window shared live' })
    expect(screen.getByRole('status')).toHaveTextContent('LIVE')
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    expect(stage.go).toHaveBeenLastCalledWith({ kind: 'blank' }, { title: 'Live sharing stopped', text: '' })
    expect(screen.getByRole('status')).toHaveTextContent('Offline')
  })

  it('retrouve le direct courant après navigation et suit son remplacement par un autre contenu', async () => {
    sources.mockResolvedValue([
      { id: 'window:1:0', name: 'Autre fenêtre', kind: 'window', thumbnail: '' },
      { id: 'window:42:0', name: 'Prédication', kind: 'window', thumbnail: '' }
    ])
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] })
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    const stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() } satisfies Stage
    const view = render(<DirectScreen stage={stage} livePayload={{ kind: 'liveCapture', sourceId: 'window:42:0', sourceName: 'Prédication' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('EN DIRECT')
    expect(screen.getByRole('button', { name: 'Arrêter le direct' })).toBeEnabled()
    await screen.findByRole('button', { name: 'Prédication' })
    expect(screen.getByRole('button', { name: 'Prédication' })).toHaveAttribute('aria-pressed', 'true')
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
      video: expect.objectContaining({ mandatory: expect.objectContaining({ chromeMediaSourceId: 'window:42:0' }) })
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Arrêter le direct' }))
    expect(stage.go).toHaveBeenLastCalledWith({ kind: 'blank' }, expect.anything())
    view.rerender(<DirectScreen stage={stage} livePayload={{ kind: 'text', text: 'Suite du culte' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Hors ligne')
    expect(screen.queryByRole('button', { name: 'Arrêter le direct' })).not.toBeInTheDocument()
  })

  it('complète le motif d’onglets : panneau associé, un seul arrêt de tabulation et flèches', async () => {
    sources.mockResolvedValue([{ id: 'window:1:0', name: 'Back-office', kind: 'window', thumbnail: '' }])
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) } })
    const stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() } satisfies Stage
    render(<DirectScreen stage={stage} />)
    await screen.findByText('Back-office')

    const browserTab = screen.getByRole('tab', { name: /Navigateur complet/ })
    const windowTab = screen.getByRole('tab', { name: /Fenêtre précise/ })
    expect(windowTab).toHaveAttribute('tabindex', '0')
    expect(browserTab).toHaveAttribute('tabindex', '-1')
    const panel = screen.getByRole('tabpanel', { name: /Fenêtre précise/ })
    expect(windowTab).toHaveAttribute('aria-controls', panel.id)
    expect(browserTab).toHaveAttribute('aria-controls', panel.id)

    windowTab.focus()
    fireEvent.keyDown(windowTab, { key: 'ArrowRight' })
    expect(browserTab).toHaveAttribute('aria-selected', 'true')
    expect(browserTab).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: /Navigateur complet/ })).toBe(panel)
    fireEvent.keyDown(browserTab, { key: 'End' })
    expect(windowTab).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(windowTab, { key: 'Home' })
    expect(browserTab).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(browserTab, { key: 'ArrowLeft' })
    expect(windowTab).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(windowTab, { key: 'Enter' })
    expect(windowTab).toHaveAttribute('aria-selected', 'true')
  })
})
