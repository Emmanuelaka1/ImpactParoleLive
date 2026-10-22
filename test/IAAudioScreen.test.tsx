// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Stage } from '@/operator/stage'
import { addToDeroule } from '@/lib/deroule'
import { LangContext } from '@/lib/i18n'
import { RealtimeTranscriptionError, type RealtimeTranscriptionCallbacks } from '@/lib/realtimeTranscription'

const h = vi.hoisted(() => ({
  status: vi.fn(),
  transcribeAudio: vi.fn(),
  realtimeToken: vi.fn(),
  connectRealtime: vi.fn(),
  bibleSearch: vi.fn(),
  historyList: vi.fn(),
  historyRecord: vi.fn(),
  historyUpdateStatus: vi.fn(),
  historyClear: vi.fn(),
  getUserMedia: vi.fn(),
  mediaRecorderStart: vi.fn()
}))

vi.mock('@/lib/api', () => ({
  api: {
    ai: {
      status: h.status,
      transcribeAudio: h.transcribeAudio,
      createRealtimeTranscriptionToken: h.realtimeToken
    },
    bible: { search: h.bibleSearch },
    audioHistory: {
      list: h.historyList,
      record: h.historyRecord,
      updateStatus: h.historyUpdateStatus,
      clear: h.historyClear
    }
  }
}))
vi.mock('@/lib/realtimeTranscription', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/realtimeTranscription')>()
  return { ...actual, connectRealtimeTranscription: h.connectRealtime }
})
vi.mock('@/lib/deroule', async (importOriginal) => ({ ...await importOriginal<typeof import('@/lib/deroule')>(), addToDeroule: vi.fn() }))

class NetworkSpeechRecognition {
  // Code d'erreur Web Speech simulé (la classe est lue une seule fois à l'import de l'écran).
  static error = 'network'
  // En mode manuel, l'échec n'arrive qu'à l'appel de fail() : le test fixe l'ordre des événements.
  static manual = false
  static last: NetworkSpeechRecognition | null = null
  onerror?: (event: { error: string }) => void
  onend?: () => void
  start(): void {
    NetworkSpeechRecognition.last = this
    if (!NetworkSpeechRecognition.manual) setTimeout(() => this.fail(), 0)
  }
  fail(): void {
    this.onerror?.({ error: NetworkSpeechRecognition.error })
    this.onend?.()
  }
  stop(): void {}
}

const jean316 = {
  reference: 'Jean 3:16',
  versionCode: 'LSG',
  text: 'Car Dieu a tant aimé le monde',
  book: 'Jean',
  chapter: 3,
  verse: 16,
  score: 100
}

const browserOnlyStatus = {
  configured: false,
  textModel: 'browser-only',
  imageModel: 'mock-svg',
  transcriptionModel: 'browser-only',
  realtimeTranscriptionModel: 'browser-only'
}

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = []
  static isTypeSupported(): boolean { return true }
  constructor() { FakeMediaRecorder.instances.push(this) }
  state: RecordingState = 'inactive'
  mimeType = 'audio/webm'
  ondataavailable: ((event: BlobEvent) => void) | null = null
  onstop: (() => void) | null = null
  start(): void { this.state = 'recording'; h.mediaRecorderStart() }
  stop(): void { this.state = 'inactive'; this.onstop?.() }
}

describe('IAAudioScreen', () => {
  // Le premier import (transformation de l'écran et de ses modules) peut dépasser le
  // délai d'un test sur une machine chargée : il est fait une fois, hors des tests.
  // Web Speech est lu à l'import de l'écran, il doit donc être simulé avant.
  beforeAll(async () => {
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: NetworkSpeechRecognition })
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    // Premier rendu complet (jsdom, styles, arbre d'accessibilité) fait ici aussi : il ne pèse
    // plus sur le premier test, qui n'a ainsi besoin d'aucun délai particulier.
    installFakes()
    render(<IAAudioScreen stage={{ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }} />)
    await screen.findByRole('button', { name: 'Enregistrer OpenAI' }, { timeout: 30_000 })
    cleanup()
    vi.restoreAllMocks()
  }, 60_000)

  beforeEach(installFakes)

  function installFakes(): void {
    vi.clearAllMocks()
    FakeMediaRecorder.instances = []
    NetworkSpeechRecognition.error = 'network'
    NetworkSpeechRecognition.manual = false
    NetworkSpeechRecognition.last = null
    h.status.mockResolvedValue({
      configured: true,
      textModel: 'gpt-5.6-terra',
      imageModel: 'gpt-image-1-mini',
      transcriptionModel: 'gpt-4o-transcribe',
      realtimeTranscriptionModel: 'gpt-realtime-whisper'
    })
    h.bibleSearch.mockResolvedValue([])
    h.historyList.mockResolvedValue([])
    h.historyRecord.mockImplementation(async (items: Array<Record<string, unknown>>) =>
      items.map((item, index) => ({
        ...item,
        id: index + 1,
        status: 'detected',
        createdAt: '2026-07-25T10:00:00.000Z'
      }))
    )
    h.historyUpdateStatus.mockImplementation(async (id: number, status: string) => ({
      id,
      transcript: 'Jean 3:16',
      reference: 'Jean 3:16',
      versionCode: 'LSG',
      text: 'Car Dieu a tant aimé le monde',
      confidence: 100,
      kind: 'explicit_reference',
      matchedQuery: 'Jean 3:16',
      status,
      createdAt: '2026-07-25T10:00:00.000Z'
    }))
    h.historyClear.mockResolvedValue(undefined)
    h.transcribeAudio.mockResolvedValue({ text: '', model: 'gpt-4o-transcribe' })
    h.realtimeToken.mockResolvedValue({
      value: 'ek_test',
      expiresAt: 1_800_000_000,
      model: 'gpt-realtime-whisper',
      callsUrl: 'https://api.openai.com/v1/realtime/calls'
    })
    h.connectRealtime.mockImplementation(async (_token, _stream, callbacks) => {
      callbacks.onState?.('live')
      return { stop: vi.fn() }
    })
    h.getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] })
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: NetworkSpeechRecognition })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: h.getUserMedia,
        enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'audioinput', deviceId: 'default', label: 'Micro test' }]),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }
    })
    Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder })
    Object.defineProperty(globalThis, 'RTCPeerConnection', {
      configurable: true,
      value: class {}
    })
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class {
        createAnalyser(): object {
          return {
            fftSize: 0,
            frequencyBinCount: 2,
            getByteTimeDomainData: (data: Uint8Array) => data.fill(160)
          }
        }
        createMediaStreamSource(): object { return { connect: vi.fn() } }
        close(): Promise<void> { return Promise.resolve() }
      }
    })
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)
  }

  it('bascule automatiquement vers OpenAI quand Web Speech échoue avec network', async () => {
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)

    // Le statut IA est attendu avant de démarrer : la bascule ne dépend pas de sa vitesse.
    await screen.findByRole('button', { name: 'Enregistrer OpenAI' })
    fireEvent.click(screen.getByRole('button', { name: "Démarrer l'écoute" }))

    expect(await screen.findByRole('button', { name: 'Arrêter OpenAI' })).toBeVisible()
    expect(screen.queryByText(/Écoute navigateur indisponible/)).not.toBeInTheDocument()
    await waitFor(() => expect(h.mediaRecorderStart).toHaveBeenCalledOnce())
    expect(h.getUserMedia).toHaveBeenCalled()
    expect(screen.getByText('40%')).toBeVisible()
  })

  it('bascule vers OpenAI même si le statut IA arrive après le démarrage de l’écoute (statut IA lent)', async () => {
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const configured = await h.status()
    h.status.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(configured), 60)))
    NetworkSpeechRecognition.manual = true
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)

    // Clic avant la réponse du statut (60 ms) : l'écoute démarre avec ai.configured encore faux.
    fireEvent.click(await screen.findByRole('button', { name: "Démarrer l'écoute" }))
    expect(screen.queryByRole('button', { name: 'Enregistrer OpenAI' })).not.toBeInTheDocument()
    // Le statut arrive, puis seulement ensuite l'échec réseau de Web Speech.
    await screen.findByRole('button', { name: 'Enregistrer OpenAI' })
    act(() => NetworkSpeechRecognition.last!.fail())

    expect(await screen.findByRole('button', { name: 'Arrêter OpenAI' })).toBeVisible()
    expect(screen.queryByText(/Écoute navigateur indisponible/)).not.toBeInTheDocument()
    await waitFor(() => expect(h.mediaRecorderStart).toHaveBeenCalledOnce())
  })

  it('explique, historise et projette une suggestion classée', async () => {
    h.status.mockResolvedValue({
      configured: false,
      textModel: 'browser-only',
      imageModel: 'mock-svg',
      transcriptionModel: 'browser-only',
      realtimeTranscriptionModel: 'browser-only'
    })
    h.bibleSearch.mockResolvedValue([{
      reference: 'Jean 3:16',
      versionCode: 'LSG',
      text: 'Car Dieu a tant aimé le monde',
      book: 'Jean',
      chapter: 3,
      verse: 16,
      score: 100
    }])
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Jean 3:16' } })

    expect(await screen.findByText('Référence explicite', {}, { timeout: 2500 })).toBeVisible()
    expect(screen.getByText('100%')).toBeVisible()
    expect(h.historyRecord).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    expect(stage.go).toHaveBeenCalled()
    await waitFor(() => expect(h.historyUpdateStatus).toHaveBeenCalledWith(1, 'projected'))

    fireEvent.click(screen.getByRole('tab', { name: /Historique/ }))
    expect(screen.getByText('Projeté')).toBeVisible()
    expect(screen.getByText('Car Dieu a tant aimé le monde')).toBeVisible()
  })

  it('ouvre une session Realtime avec le micro sélectionné et un secret éphémère', async () => {
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Direct Realtime' }))

    await waitFor(() => expect(h.realtimeToken).toHaveBeenCalledWith({ language: 'fr', delay: 'low' }))
    expect(h.connectRealtime).toHaveBeenCalledOnce()
    expect(await screen.findByText(/Transcription continue active/)).toHaveTextContent('gpt-realtime-whisper')
    expect(screen.getByRole('button', { name: 'Arrêter le direct' })).toBeVisible()
  })

  it.each(['Enregistrer OpenAI', 'Tester'])('ferme le micro autorisé tardivement après avoir quitté %s', async (button) => {
    let resolve!: (stream: MediaStream) => void
    const stop = vi.fn()
    h.getUserMedia.mockReturnValueOnce(new Promise((done) => { resolve = done }))
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    const view = render(<IAAudioScreen stage={stage} />)
    await screen.findByRole('button', { name: 'Enregistrer OpenAI' })
    fireEvent.click(screen.getByRole('button', { name: button }))
    expect(h.getUserMedia).toHaveBeenCalledOnce()
    view.unmount()

    await act(async () => resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream))
    expect(stop).toHaveBeenCalledOnce()
    expect(h.mediaRecorderStart).not.toHaveBeenCalled()
    expect(h.transcribeAudio).not.toHaveBeenCalled()
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
  })

  it('empêche deux ouvertures micro simultanées pendant la demande d’autorisation', async () => {
    let resolve!: (stream: MediaStream) => void
    const stop = vi.fn()
    h.getUserMedia.mockReturnValueOnce(new Promise((done) => { resolve = done }))
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    const view = render(<IAAudioScreen stage={stage} />)
    const record = await screen.findByRole('button', { name: 'Enregistrer OpenAI' })
    fireEvent.click(record)
    fireEvent.click(record)
    fireEvent.click(screen.getByRole('button', { name: 'Direct Realtime' }))
    expect(record).toBeDisabled()
    expect(h.getUserMedia).toHaveBeenCalledOnce()

    await act(async () => resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream))
    expect(h.mediaRecorderStart).toHaveBeenCalledOnce()
    view.unmount()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('arrête une capture active au démontage sans envoyer ses données au cloud', async () => {
    const stop = vi.fn()
    h.getUserMedia.mockResolvedValueOnce({ getTracks: () => [{ stop }] })
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    const view = render(<IAAudioScreen stage={stage} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer OpenAI' }))
    await screen.findByRole('button', { name: 'Arrêter OpenAI' })
    const recorder = FakeMediaRecorder.instances[0]
    recorder.ondataavailable?.({ data: new Blob(['recorded-audio'], { type: 'audio/webm' }) } as BlobEvent)

    const encode = vi.spyOn(FileReader.prototype, 'readAsDataURL')
    try {
      view.unmount()
      await act(async () => { await Promise.resolve() })
      expect(recorder.state).toBe('inactive')
      expect(stop).toHaveBeenCalledOnce()
      expect(encode).not.toHaveBeenCalled()
      expect(h.transcribeAudio).not.toHaveBeenCalled()
    } finally { encode.mockRestore() }
  })

  it('transcrit encore la capture lorsque l’opérateur appuie sur Arrêter OpenAI', async () => {
    const stop = vi.fn()
    h.getUserMedia.mockResolvedValueOnce({ getTracks: () => [{ stop }] })
    h.transcribeAudio.mockResolvedValueOnce({ text: 'Jean 3:16', model: 'test' })
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer OpenAI' }))
    const stopButton = await screen.findByRole('button', { name: 'Arrêter OpenAI' })
    FakeMediaRecorder.instances[0].ondataavailable?.({ data: new Blob(['recorded-audio'], { type: 'audio/webm' }) } as BlobEvent)

    fireEvent.click(stopButton)
    await waitFor(() => expect(h.transcribeAudio).toHaveBeenCalledWith({
      audioBase64: 'cmVjb3JkZWQtYXVkaW8=', mimeType: 'audio/webm'
    }))
    expect(screen.getByRole('textbox')).toHaveValue('Jean 3:16')
    expect(stop).toHaveBeenCalledOnce()
  })

  it('libère le micro si la construction du vumètre échoue', async () => {
    const stop = vi.fn()
    h.getUserMedia.mockResolvedValueOnce({ getTracks: () => [{ stop }] })
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class { constructor() { throw new Error('AudioContext indisponible') } }
    })
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    await screen.findByRole('button', { name: 'Enregistrer OpenAI' })
    fireEvent.click(screen.getByRole('button', { name: 'Tester' }))

    expect(await screen.findByText('AudioContext indisponible')).toBeVisible()
    expect(stop).toHaveBeenCalledOnce()
    expect(h.transcribeAudio).not.toHaveBeenCalled()
  })

  it('n’historise qu’une fois une suggestion et garde son statut quand la transcription continue', async () => {
    h.status.mockResolvedValue(browserOnlyStatus)
    h.bibleSearch.mockResolvedValue([jean316])
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Jean 3:16' } })
    expect(await screen.findByText('Référence explicite', {}, { timeout: 2500 })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    await waitFor(() => expect(h.historyUpdateStatus).toHaveBeenCalledWith(1, 'projected'))

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Jean 3:16 amen' } })
    await waitFor(() => expect(h.bibleSearch).toHaveBeenCalledWith('Jean 3:16 amen'), { timeout: 2500 })
    await act(async () => { await new Promise((done) => setTimeout(done, 50)) })

    expect(h.historyRecord).toHaveBeenCalledOnce()
    expect(screen.getByText('Projeté')).toBeVisible()
    expect(screen.getByRole('tab', { name: /Suggestions/ })).toHaveTextContent('1')
  })

  it('n’historise que la nouvelle référence citée et garde le statut de la précédente', async () => {
    // La signature change (nouvelle référence) : seule la Map des lignes déjà historisées évite le doublon.
    const romains828 = { ...jean316, reference: 'Romains 8:28', text: 'Toutes choses concourent au bien', book: 'Romains', chapter: 8, verse: 28 }
    h.status.mockResolvedValue(browserOnlyStatus)
    h.bibleSearch.mockImplementation(async (query: string) =>
      query === 'Jean 3:16' ? [jean316] : query === 'Romains 8:28' ? [romains828] : [])
    let nextId = 0
    h.historyRecord.mockImplementation(async (items: Array<Record<string, unknown>>) =>
      items.map((item) => ({ ...item, id: ++nextId, status: 'detected', createdAt: '2026-07-25T10:00:00.000Z' })))
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Jean 3:16' } })
    await screen.findByText('Référence explicite', {}, { timeout: 2500 })
    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    await waitFor(() => expect(h.historyUpdateStatus).toHaveBeenCalledWith(1, 'projected'))

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Jean 3:16 puis Romains 8:28' } })
    await waitFor(() => expect(h.historyRecord).toHaveBeenCalledTimes(2), { timeout: 2500 })

    expect(h.historyRecord.mock.calls[1][0].map((item: { reference: string }) => item.reference)).toEqual(['Romains 8:28'])
    await waitFor(() => expect(screen.getByRole('tab', { name: /Suggestions/ })).toHaveTextContent('2'))
    expect(screen.getByText('Projeté')).toBeVisible()
    expect(screen.getByText('Détecté')).toBeVisible()
  })

  it('cherche encore les références récentes d’une longue prédication', async () => {
    h.status.mockResolvedValue(browserOnlyStatus)
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    const sermon = `${'Nous avançons ensemble dans la parole ce matin. '.repeat(30)}${Array.from({ length: 10 }, (_, i) => `Jean ${i + 1}:1`).join(' puis ')}`

    fireEvent.change(screen.getByRole('textbox'), { target: { value: sermon } })

    await waitFor(() => expect(h.bibleSearch).toHaveBeenCalledWith('Jean 10:1'), { timeout: 2500 })
    expect(h.bibleSearch).not.toHaveBeenCalledWith('Jean 1:1')
  })

  it('demande l’autorisation micro en anglais quand les libellés sont masqués', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: h.getUserMedia,
        enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'audioinput', deviceId: 'a', label: '' }]),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }
    })
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<LangContext.Provider value="en"><IAAudioScreen stage={stage} /></LangContext.Provider>)

    expect(await screen.findByText('Permission needed')).toBeVisible()
    expect(screen.getByRole('option', { name: 'Mic 1' })).toBeInTheDocument()
  })

  it('signale un ajout au déroulé impossible sans marquer la suggestion', async () => {
    h.status.mockResolvedValue(browserOnlyStatus)
    h.bibleSearch.mockResolvedValue([jean316])
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('plan verrouillé'))
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Jean 3:16' } })
    await screen.findByText('Référence explicite', {}, { timeout: 2500 })

    fireEvent.click(screen.getByRole('button', { name: '+ Déroulé' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible d’ajouter au déroulé.')
    expect(h.historyUpdateStatus).not.toHaveBeenCalled()
    expect(screen.getByText('Détecté')).toBeVisible()
  })

  it('explique un statut IA indisponible', async () => {
    h.status.mockRejectedValue(new Error('Service IA indisponible.'))
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Service IA indisponible.')
  })

  it('libère et signale une session Realtime fermée par le serveur', async () => {
    let callbacks!: RealtimeTranscriptionCallbacks
    const stop = vi.fn()
    h.connectRealtime.mockImplementationOnce(async (_token, _stream, received: RealtimeTranscriptionCallbacks) => {
      callbacks = received
      received.onState?.('live')
      return { stop }
    })
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Direct Realtime' }))
    await screen.findByRole('button', { name: 'Arrêter le direct' })
    const options = h.connectRealtime.mock.calls[0][3] as { signal: AbortSignal }

    act(() => callbacks.onState?.('closed'))

    expect(stop).toHaveBeenCalledOnce()
    expect(options.signal.aborted).toBe(true)
    expect(screen.getByRole('button', { name: 'Direct Realtime' })).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent('Session Realtime terminée par le serveur')
  })

  it('ferme la connexion obtenue après une erreur survenue pendant la connexion', async () => {
    const stop = vi.fn()
    h.connectRealtime.mockImplementationOnce(async (_token, _stream, received: RealtimeTranscriptionCallbacks) => {
      received.onState?.('live')
      received.onError(new RealtimeTranscriptionError('connection_failed', 'failed'))
      return { stop }
    })
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Direct Realtime' }))

    await waitFor(() => expect(stop).toHaveBeenCalledOnce())
    expect(screen.getByRole('alert')).toHaveTextContent('Connexion Realtime perdue. Le micro a été libéré.')
    expect(screen.getByRole('button', { name: 'Direct Realtime' })).toBeVisible()
  })

  it('traduit le code d’erreur Web Speech au lieu de l’afficher brut', async () => {
    NetworkSpeechRecognition.error = 'not-allowed'
    h.status.mockResolvedValue(browserOnlyStatus)
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    fireEvent.click(await screen.findByRole('button', { name: "Démarrer l'écoute" }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Écoute navigateur indisponible : accès au micro refusé.')
    expect(screen.queryByText(/not-allowed/)).not.toBeInTheDocument()
  })

  it('relie onglets et panneau et les parcourt au clavier', async () => {
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)
    const suggestions = screen.getByRole('tab', { name: /Suggestions/ })
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', suggestions.id)

    fireEvent.keyDown(suggestions, { key: 'ArrowRight' })

    const history = screen.getByRole('tab', { name: /Historique/ })
    expect(history).toHaveAttribute('aria-selected', 'true')
    expect(history).toHaveFocus()
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', history.getAttribute('aria-controls'))
  })
})
