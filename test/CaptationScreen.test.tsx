// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { LangContext, translate, type Translator } from '@/lib/i18n'
import CaptationScreen, { captationLeaveMessage, waveAmplitude } from '@/operator/screens/CaptationScreen'

const mocks = vi.hoisted(() => ({ sources: vi.fn(), startBroadcast: vi.fn(), stopBroadcast: vi.fn(), offers: vi.fn(), answer: vi.fn() }))
vi.mock('@/lib/api', () => ({
  api: {
    capture: { sources: mocks.sources },
    broadcast: { start: mocks.startBroadcast, stop: mocks.stopBroadcast, offers: mocks.offers, answer: mocks.answer }
  }
}))
// Vumètre simulé : sans Web Audio (jsdom), le vrai renverrait null ; chaque test peut capter le niveau publié.
const meter = vi.hoisted(() => ({
  create: vi.fn((_stream: MediaStream, _onLevel: (level: number) => void): { stop: () => void } | null => null),
  stop: vi.fn()
}))
vi.mock('@/lib/levelMeter', () => ({ createLevelMeter: meter.create }))

/** Connexion pair simulée : une offre « invalide » échoue à setRemoteDescription. */
class FakePeer {
  static all: FakePeer[] = []
  iceGatheringState: RTCIceGatheringState = 'complete'
  connectionState: RTCPeerConnectionState = 'new'
  localDescription: { sdp: string } | null = null
  onconnectionstatechange: (() => void) | null = null
  close = vi.fn()
  constructor() { FakePeer.all.push(this) }
  addTrack(): void {}
  async setRemoteDescription(description: { sdp: string }): Promise<void> {
    if (description.sdp === 'invalide') throw new Error('SDP invalide')
  }
  async createAnswer(): Promise<{ type: 'answer'; sdp: string }> { return { type: 'answer', sdp: 'réponse' } }
  async setLocalDescription(description: { sdp: string }): Promise<void> { this.localDescription = description }
  addEventListener(): void {}
  removeEventListener(): void {}
}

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
    expect(await screen.findByRole('link', { name: 'Télécharger Enregistrement 1' })).toHaveAttribute('href', 'blob:prise-test')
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

  it('avertit qu’une prise en cours sera perdue et le signale à la coque', async () => {
    const stream = { getTracks: () => [{ stop: vi.fn() }] }
    const mr = {
      stream, state: 'inactive', mimeType: 'audio/webm', onstop: null as null | (() => void), ondataavailable: null,
      start: vi.fn(() => { mr.state = 'recording' }),
      stop: vi.fn(() => { mr.state = 'inactive'; mr.onstop?.() })
    }
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
    vi.stubGlobal('MediaRecorder', vi.fn().mockImplementation(() => mr))
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:prise'), revokeObjectURL: vi.fn() })
    // Le lien de téléchargement ne doit pas tenter de naviguer dans jsdom.
    const noNavigation = (event: Event): void => event.preventDefault()
    document.addEventListener('click', noNavigation)
    const onBusyChange = vi.fn()
    const view = render(<CaptationScreen onBusyChange={onBusyChange} />)
    try {
      expect(onBusyChange).toHaveBeenLastCalledWith('')

      fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
      expect(await screen.findByText(/Quitter cet onglet arrête la captation/)).toBeInTheDocument()
      expect(onBusyChange).toHaveBeenLastCalledWith('Une captation est en cours : quitter cet onglet arrêtera l’enregistrement (la prise en cours sera perdue) et la diffusion. Quitter cet onglet quand même ?')
      expect(screen.getByRole('button', { name: 'Arrêter' })).not.toHaveAttribute('aria-pressed')

      // La prise terminée n'existe qu'en mémoire : la quitter sans l'avoir téléchargée la perdrait.
      fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }))
      await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith('1 prise non téléchargée sera perdue. Quitter cet onglet quand même ?'))
      expect(screen.queryByText(/Quitter cet onglet arrête la captation/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Supprimer Enregistrement 1' })).toHaveClass('btn', 'danger')

      fireEvent.click(screen.getByRole('link', { name: 'Télécharger Enregistrement 1' }))
      expect(onBusyChange).toHaveBeenLastCalledWith('')
      onBusyChange.mockClear()
      view.unmount()
      expect(onBusyChange).toHaveBeenCalledWith('')
    } finally {
      document.removeEventListener('click', noNavigation)
    }
  })

  it('compose le message de sortie selon la prise en cours et le nombre de prises non téléchargées', () => {
    const t: Translator = (key, params) => translate('fr', key, params)
    expect(captationLeaveMessage(t, false, 0)).toBe('')
    expect(captationLeaveMessage(t, false, 3)).toBe('3 prises non téléchargées seront perdues. Quitter cet onglet quand même ?')
    expect(captationLeaveMessage(t, true, 1)).toBe('Une captation est en cours : quitter cet onglet arrêtera l’enregistrement (la prise en cours sera perdue) et la diffusion. 1 prise non téléchargée sera perdue. Quitter cet onglet quand même ?')
    expect(captationLeaveMessage((key, params) => translate('en', key, params), false, 2)).toBe('2 takes that have not been downloaded will be lost. Leave this tab anyway?')
  })

  it('confirme la suppression d’une prise et ne réattribue jamais son numéro', async () => {
    const stream = { getTracks: () => [{ stop: vi.fn() }] }
    const mr = {
      stream, state: 'inactive', mimeType: 'audio/webm', onstop: null as null | (() => void), ondataavailable: null,
      start: vi.fn(() => { mr.state = 'recording' }),
      stop: vi.fn(() => { mr.state = 'inactive'; mr.onstop?.() })
    }
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
    vi.stubGlobal('MediaRecorder', vi.fn().mockImplementation(() => mr))
    let blob = 0
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => `blob:prise-${++blob}`), revokeObjectURL })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(<CaptationScreen />)
    const record = async (): Promise<void> => {
      fireEvent.click(await screen.findByRole('button', { name: 'Démarrer' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Arrêter' }))
      await screen.findByRole('button', { name: 'Démarrer' })
    }
    await record()
    await record()

    // Refus : la prise reste. Accord : elle disparaît et son URL est libérée.
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Enregistrement 1' }))
    expect(confirm).toHaveBeenLastCalledWith('Supprimer « Enregistrement 1 » ? Cette prise sera définitivement perdue.')
    expect(screen.getByRole('button', { name: 'Supprimer Enregistrement 1' })).toBeInTheDocument()
    expect(revokeObjectURL).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Enregistrement 1' }))
    expect(screen.queryByRole('button', { name: 'Supprimer Enregistrement 1' })).not.toBeInTheDocument()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:prise-1')

    // La prise suivante ne reprend pas le nom d'« Enregistrement 2 », toujours présent.
    await record()
    expect(screen.getByRole('link', { name: 'Télécharger Enregistrement 3' })).toHaveAttribute('download', 'Enregistrement 3.webm')
    expect(screen.getAllByRole('link', { name: /^Télécharger Enregistrement 2$/ })).toHaveLength(1)
  })

  it('enregistre de préférence le micro choisi dans IA Audio', async () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'ipl.audio.inputDeviceId' ? 'usb-1' : null, setItem: vi.fn() })
    const getUserMedia = vi.fn().mockRejectedValue(new Error('refus'))
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    render(<CaptationScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Micro indisponible')
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { deviceId: { ideal: 'usb-1' } } })
  })

  it('n’abandonne que le spectateur dont l’offre échoue et efface l’erreur au cycle suivant', async () => {
    FakePeer.all = []
    vi.stubGlobal('RTCPeerConnection', FakePeer)
    mocks.sources.mockResolvedValue([{ id: 'screen:1', name: 'Écran test', kind: 'screen', thumbnail: '' }])
    mocks.startBroadcast.mockResolvedValue({ url: 'http://192.168.1.2:4000/' })
    mocks.answer.mockResolvedValue(undefined)
    mocks.offers
      .mockResolvedValueOnce([
        { id: 'v1', type: 'offer', sdp: 'invalide' },
        { id: 'v2', type: 'offer', sdp: 'valide' }
      ])
      .mockResolvedValue([])
    const stream = { getTracks: () => [{ stop: vi.fn() }], getVideoTracks: () => [{ addEventListener: vi.fn() }] }
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
    render(<CaptationScreen />)
    await screen.findByRole('button', { name: 'Écran test' })
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer la diffusion' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('SDP invalide')
    expect(mocks.answer).toHaveBeenCalledWith('v2', { type: 'answer', sdp: 'réponse' })
    expect(mocks.answer).not.toHaveBeenCalledWith('v1', expect.anything())
    expect(FakePeer.all[0].close).toHaveBeenCalled()
    expect(FakePeer.all[1].close).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument(), { timeout: 2500 })
  })

  it('sépare l’actualisation des onglets et les parcourt au clavier', async () => {
    render(<CaptationScreen />)
    const tablist = screen.getByRole('tablist', { name: 'Type de source à partager' })
    expect(within(tablist).queryByRole('button', { name: 'Actualiser les sources' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actualiser les sources' })).toBeInTheDocument()
    const fullScreen = screen.getByRole('tab', { name: 'Écran complet' })
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', fullScreen.id)

    fireEvent.keyDown(fullScreen, { key: 'ArrowRight' })

    const windowTab = screen.getByRole('tab', { name: 'Fenêtre précise' })
    expect(windowTab).toHaveAttribute('aria-selected', 'true')
    expect(windowTab).toHaveFocus()
  })
})
describe('CaptationScreen — vague suivant le micro', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.sources.mockResolvedValue([])
    mocks.stopBroadcast.mockResolvedValue(undefined)
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  const recorderFor = (stream: { getTracks: () => Array<{ stop: () => void }> }) => {
    const mr = {
      stream, state: 'inactive', mimeType: 'audio/webm', onstop: null as null | (() => void), ondataavailable: null,
      start: vi.fn(() => { mr.state = 'recording' }),
      stop: vi.fn(() => { mr.state = 'inactive'; mr.onstop?.() })
    }
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
    vi.stubGlobal('MediaRecorder', vi.fn().mockImplementation(() => mr))
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:prise'), revokeObjectURL: vi.fn() })
    return mr
  }

  it('adoucit et borne le niveau publié par le vumètre', () => {
    expect(waveAmplitude(0)).toBe(0)
    expect(waveAmplitude(25)).toBe(0.5)
    expect(waveAmplitude(100)).toBe(1)
    expect(waveAmplitude(400)).toBe(1)
    expect(waveAmplitude(-3)).toBe(0)
  })

  it('reste statique au repos, suit le niveau réel pendant la prise puis revient au repos', async () => {
    let publish: (level: number) => void = () => undefined
    meter.create.mockImplementation((_stream, onLevel) => { publish = onLevel; return { stop: meter.stop } })
    const stream = { getTracks: () => [{ stop: vi.fn() }] }
    recorderFor(stream)
    const view = render(<CaptationScreen />)
    const wave = view.container.querySelector('.capture-wave') as HTMLElement
    expect(wave.children).toHaveLength(13)
    expect((wave.children[6] as HTMLElement).style.getPropertyValue('--w')).toBe('0.95')
    expect(wave.style.getPropertyValue('--level')).toBe('')
    expect(meter.create).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    await screen.findByRole('button', { name: 'Arrêter' })
    expect(meter.create).toHaveBeenCalledWith(stream, expect.any(Function))
    publish(25)
    expect(wave.style.getPropertyValue('--level')).toBe('0.500')
    publish(100)
    expect(wave.style.getPropertyValue('--level')).toBe('1.000')

    fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }))
    await screen.findByRole('button', { name: 'Démarrer' })
    expect(meter.stop).toHaveBeenCalledTimes(1)
    expect(wave.style.getPropertyValue('--level')).toBe('0.000')
  })

  it('libère le vumètre quand l’onglet se ferme pendant la prise', async () => {
    meter.create.mockImplementation(() => ({ stop: meter.stop }))
    const mr = recorderFor({ getTracks: () => [{ stop: vi.fn() }] })
    const view = render(<CaptationScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    await waitFor(() => expect(mr.start).toHaveBeenCalled())
    view.unmount()
    expect(meter.stop).toHaveBeenCalledTimes(1)
  })

  it('enregistre quand même si le vumètre ne peut pas démarrer', async () => {
    meter.create.mockImplementation(() => { throw new Error('AudioContext refusé') })
    const mr = recorderFor({ getTracks: () => [{ stop: vi.fn() }] })
    render(<CaptationScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    expect(await screen.findByRole('button', { name: 'Arrêter' })).toBeInTheDocument()
    expect(mr.start).toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
