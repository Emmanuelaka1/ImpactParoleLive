// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  static isTypeSupported(): boolean { return true }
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
})
