// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Stage } from '@/operator/stage'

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
vi.mock('@/lib/deroule', () => ({ addToDeroule: vi.fn() }))

class NetworkSpeechRecognition {
  onerror?: (event: { error: string }) => void
  onend?: () => void
  start(): void {
    setTimeout(() => {
      this.onerror?.({ error: 'network' })
      this.onend?.()
    }, 0)
  }
  stop(): void {}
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
  beforeEach(() => {
    vi.clearAllMocks()
    FakeMediaRecorder.instances = []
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
  })

  it('bascule automatiquement vers OpenAI quand Web Speech échoue avec network', async () => {
    const { default: IAAudioScreen } = await import('@/operator/screens/IAAudioScreen')
    const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
    render(<IAAudioScreen stage={stage} />)

    fireEvent.click(await screen.findByRole('button', { name: "Démarrer l'écoute" }))

    expect(await screen.findByRole('button', { name: 'Arrêter OpenAI' })).toBeVisible()
    expect(screen.queryByText(/Écoute navigateur indisponible/)).not.toBeInTheDocument()
    await waitFor(() => expect(h.mediaRecorderStart).toHaveBeenCalledOnce())
    expect(h.getUserMedia).toHaveBeenCalled()
    expect(screen.getByText('40%')).toBeVisible()
  }, 10_000)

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
    fireEvent.click(screen.getByRole('button', { name: button, exact: true }))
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
    fireEvent.click(screen.getByRole('button', { name: 'Tester', exact: true }))

    expect(await screen.findByText('AudioContext indisponible')).toBeVisible()
    expect(stop).toHaveBeenCalledOnce()
    expect(h.transcribeAudio).not.toHaveBeenCalled()
  })
})
