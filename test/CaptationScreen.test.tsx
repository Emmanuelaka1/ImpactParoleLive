// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LangContext } from '@/lib/i18n'
import CaptationScreen from '@/operator/screens/CaptationScreen'

const mocks = vi.hoisted(() => ({ sources: vi.fn(), startBroadcast: vi.fn(), stopBroadcast: vi.fn(), offers: vi.fn() }))
vi.mock('@/lib/api', () => ({
  api: { capture: { sources: mocks.sources }, broadcast: { start: mocks.startBroadcast, stop: mocks.stopBroadcast, offers: mocks.offers } }
}))

describe('CaptationScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.sources.mockResolvedValue([])
    mocks.stopBroadcast.mockResolvedValue(undefined)
    mocks.offers.mockResolvedValue([])
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('signale proprement un microphone indisponible', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(new Error('permission refusée')) }
    })

    render(<CaptationScreen />)
    expect(screen.getByText('Prêt à enregistrer')).toBeInTheDocument()
    expect(screen.getByText('Aucune prise enregistrée')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))

    await waitFor(() => expect(screen.getByText(/Micro indisponible/)).toBeInTheDocument())
    expect(screen.getByText('00:00')).toBeInTheDocument()
  })

  it('affiche les commandes de diffusion et le refus microphone en anglais', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(new Error('permission refusée')) } })
    render(<LangContext.Provider value="en"><CaptationScreen /></LangContext.Provider>)
    expect(screen.getByText('Browser broadcast')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Specific window' }))
    expect(screen.getByRole('tab', { name: 'Specific window' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Start broadcast' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findByText('Microphone unavailable or access denied.')).toBeInTheDocument()
    expect(screen.getByText('00:00')).toBeInTheDocument()
  })

  it('ne demande le micro qu’une fois et libère une autorisation reçue après fermeture', async () => {
    let resolve!: (stream: MediaStream) => void
    const request = new Promise<MediaStream>((done) => { resolve = done })
    const getUserMedia = vi.fn().mockReturnValue(request)
    const stop = vi.fn()
    const MediaRecorderMock = vi.fn()
    vi.stubGlobal('MediaRecorder', MediaRecorderMock)
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    const view = render(<CaptationScreen />)
    const button = screen.getByRole('button', { name: 'Démarrer' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(button).toBeDisabled()
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    view.unmount()
    await act(async () => { resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream); await request })
    expect(stop).toHaveBeenCalledTimes(1)
    expect(MediaRecorderMock).not.toHaveBeenCalled()
  })

  it('libère le microphone si la création de l’enregistreur échoue et permet de réessayer', async () => {
    const stop = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) }
    })
    vi.stubGlobal('MediaRecorder', vi.fn().mockImplementation(() => { throw new Error('codec indisponible') }))
    render(<CaptationScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    expect(await screen.findByText(/Micro indisponible/)).toBeInTheDocument()
    expect(stop).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Démarrer' })).toBeEnabled()
  })

  it('arrête un enregistrement au démontage sans créer de prise ni d’URL inutilisable', async () => {
    const stopTrack = vi.fn()
    const stream = { getTracks: () => [{ stop: stopTrack }] }
    const mr = {
      stream, state: 'inactive', onstop: null as null | (() => void), ondataavailable: null,
      start: vi.fn(() => { mr.state = 'recording' }),
      stop: vi.fn(() => { mr.state = 'inactive'; mr.onstop?.() })
    }
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
    vi.stubGlobal('MediaRecorder', vi.fn().mockImplementation(() => mr))
    const createObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() })
    const view = render(<CaptationScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    await waitFor(() => expect(mr.start).toHaveBeenCalled())
    view.unmount()
    expect(mr.stop).toHaveBeenCalledTimes(1)
    expect(stopTrack).toHaveBeenCalledTimes(1)
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it('conserve une prise arrêtée puis révoque son URL à la fermeture', async () => {
    const stopTrack = vi.fn()
    const stream = { getTracks: () => [{ stop: stopTrack }] }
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
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:prise-test'), revokeObjectURL })
    const view = render(<CaptationScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Arrêter' }))
    expect(await screen.findByRole('link', { name: 'Télécharger' })).toHaveAttribute('href', 'blob:prise-test')
    expect(stopTrack).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:prise-test')
  })

  it('ignore une ancienne liste d’écrans après le passage aux fenêtres', async () => {
    let resolve!: (value: unknown[]) => void
    mocks.sources.mockReturnValueOnce(new Promise((done) => { resolve = done }))
      .mockResolvedValueOnce([{ id: 'window:1', name: 'Fenêtre actuelle', kind: 'window', thumbnail: '' }])
    render(<CaptationScreen />)
    fireEvent.click(screen.getByRole('tab', { name: 'Fenêtre précise' }))
    expect(await screen.findByRole('button', { name: 'Fenêtre actuelle' })).toBeInTheDocument()
    await act(async () => { resolve([{ id: 'screen:1', name: 'Ancien écran', kind: 'screen', thumbnail: '' }]) })
    expect(screen.getByRole('button', { name: 'Fenêtre actuelle' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ancien écran' })).not.toBeInTheDocument()
  })

  it('libère un partage autorisé après fermeture sans lancer de serveur ni doubler la demande', async () => {
    mocks.sources.mockResolvedValue([{ id: 'screen:1', name: 'Écran test', kind: 'screen', thumbnail: '' }])
    let resolve!: (value: unknown) => void
    const getUserMedia = vi.fn().mockReturnValue(new Promise((done) => { resolve = done }))
    const stop = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    const view = render(<CaptationScreen />)
    await screen.findByRole('button', { name: 'Écran test' })
    const start = screen.getByRole('button', { name: 'Démarrer la diffusion' })
    fireEvent.click(start)
    fireEvent.click(start)
    expect(start).toBeDisabled()
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    view.unmount()
    await act(async () => { resolve({ getTracks: () => [{ stop }] }) })
    expect(stop).toHaveBeenCalledTimes(1)
    expect(mocks.startBroadcast).not.toHaveBeenCalled()
  })

  it('ne relance pas une capture vidéo seule après un refus reçu une fois l’onglet fermé', async () => {
    mocks.sources.mockResolvedValue([{ id: 'screen:1', name: 'Écran test', kind: 'screen', thumbnail: '' }])
    let reject!: (reason: Error) => void
    const getUserMedia = vi.fn().mockReturnValue(new Promise((_, fail) => { reject = fail }))
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    const view = render(<CaptationScreen />)
    await screen.findByRole('button', { name: 'Écran test' })
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer la diffusion' }))
    view.unmount()
    await act(async () => { reject(new Error('autorisation refusée')) })
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(mocks.startBroadcast).not.toHaveBeenCalled()
  })

  it('ferme aussi un serveur dont le démarrage se termine après fermeture de l’onglet', async () => {
    mocks.sources.mockResolvedValue([{ id: 'screen:1', name: 'Écran test', kind: 'screen', thumbnail: '' }])
    let resolve!: (session: { url: string }) => void
    mocks.startBroadcast.mockReturnValueOnce(new Promise((done) => { resolve = done }))
    const stop = vi.fn()
    const stream = { getTracks: () => [{ stop }], getVideoTracks: () => [{ addEventListener: vi.fn() }] }
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
    const view = render(<CaptationScreen />)
    await screen.findByRole('button', { name: 'Écran test' })
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer la diffusion' }))
    await waitFor(() => expect(mocks.startBroadcast).toHaveBeenCalledTimes(1))
    view.unmount()
    expect(stop).toHaveBeenCalledTimes(1)
    const stopCalls = mocks.stopBroadcast.mock.calls.length
    await act(async () => { resolve({ url: 'http://localhost/factice' }) })
    expect(mocks.stopBroadcast).toHaveBeenCalledTimes(stopCalls + 1)
  })

})
