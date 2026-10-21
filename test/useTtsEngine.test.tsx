// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor, type RenderHookResult } from '@testing-library/react'
import type { TtsGeneration, TtsStatus, TtsVoiceSample } from '@shared/types'
import { DEFAULT_TTS_SETTINGS } from '@shared/tts'
import { translate } from '@/lib/i18n'

const h = vi.hoisted(() => ({
  status: vi.fn(),
  voices: vi.fn(),
  history: vi.fn(),
  generate: vi.fn(),
  export: vi.fn(),
  remove: vi.fn(),
  samples: vi.fn(),
  importSamples: vi.fn(),
  removeSample: vi.fn()
}))
const ai = vi.hoisted(() => ({ status: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { tts: h, ai } }))

import { useTtsEngine, type TtsEngine, type TtsSpeechRequest } from '@/operator/screens/tts/useTtsEngine'

const status: TtsStatus = {
  configured: true,
  elevenLabsConfigured: true,
  defaultProvider: 'local',
  defaultModel: 'chatterbox_multilingual_v3',
  outputFormat: 'wav_24000',
  local: { configured: true, engine: 'chatterbox', model: 'chatterbox_multilingual_v3', device: 'cpu', message: 'Prêt.' },
  models: [
    { id: 'chatterbox_multilingual_v3', provider: 'local', name: 'Local', description: 'Clone', maxCharacters: 2_000 },
    { id: 'eleven_multilingual_v2', provider: 'elevenlabs', name: 'Qualité', description: 'Naturel', maxCharacters: 10_000 },
    { id: 'eleven_v3', provider: 'elevenlabs', name: 'Expressif', description: 'Riche', maxCharacters: 5_000 }
  ]
}
const sample = (id: number, name: string): TtsVoiceSample => ({
  id, name, fileName: `${name}.wav`, createdAt: '2026-07-25T10:00:00Z', src: `media://tts-sample/${id}`
})
const generation = (id: number): TtsGeneration => ({
  id,
  provider: 'local',
  text: `Discours ${id}`,
  voiceId: 'local:1',
  voiceName: 'Audrey',
  modelId: 'chatterbox_multilingual_v3',
  settings: { ...DEFAULT_TTS_SETTINGS },
  createdAt: '2026-07-25T10:00:00Z',
  src: `media://tts/${id}`
})
const request: TtsSpeechRequest = {
  text: 'Bienvenue',
  settings: { ...DEFAULT_TTS_SETTINGS, speed: 0.8 },
  language: 'fr',
  consentConfirmed: true
}
const t = (key: string): string => translate('fr', key)

interface Feedback {
  setError: ReturnType<typeof vi.fn<(message: string) => void>>
  setNotice: ReturnType<typeof vi.fn<(message: string) => void>>
}

function setup(): RenderHookResult<TtsEngine, unknown> & Feedback {
  const setError = vi.fn<(message: string) => void>()
  const setNotice = vi.fn<(message: string) => void>()
  const view = renderHook(() => useTtsEngine({ t, setError, setNotice }))
  return { ...view, setError, setNotice }
}

describe('useTtsEngine — moteur de l’écran Synthèse vocale', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.status.mockResolvedValue(status)
    h.samples.mockResolvedValue([sample(1, 'Audrey'), sample(2, 'Bernard')])
    h.history.mockResolvedValue([generation(5)])
    h.voices.mockResolvedValue([{ id: 'seb', name: 'Sébastien', labels: {} }])
    h.generate.mockResolvedValue(generation(9))
    ai.status.mockResolvedValue({ configured: true, textModel: 'gpt', imageModel: '', transcriptionModel: '', realtimeTranscriptionModel: '' })
  })

  it('charge le catalogue et sélectionne le fournisseur, le modèle et les voix par défaut', async () => {
    const { result } = setup()
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(h.history).toHaveBeenCalledWith(100)
    expect(result.current.provider).toBe('local')
    expect(result.current.modelId).toBe('chatterbox_multilingual_v3')
    expect(result.current.sampleId).toBe(1)
    expect(result.current.voiceId).toBe('seb')
    expect(result.current.selectedIdentity?.name).toBe('Audrey')
    expect(result.current.providerConfigured).toBe(true)
    expect(result.current.providerModels.map((model) => model.id)).toEqual(['chatterbox_multilingual_v3'])
    expect(result.current.aiStatus?.configured).toBe(true)
  })

  it('ne demande pas les voix ElevenLabs sans clé et signale un chargement en échec', async () => {
    h.status.mockResolvedValueOnce({ ...status, elevenLabsConfigured: false })
    const first = setup()
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    expect(h.voices).not.toHaveBeenCalled()
    expect(first.result.current.voiceId).toBe('')

    h.samples.mockRejectedValueOnce(new Error('Dossier des aperçus illisible.'))
    const second = setup()
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    expect(second.setError).toHaveBeenCalledWith('Dossier des aperçus illisible.')
  })

  it('ignore un catalogue arrivé après la fermeture de l’écran', async () => {
    let release!: (value: TtsStatus) => void
    h.status.mockReturnValueOnce(new Promise((done) => { release = done }))
    const { result, unmount, setError } = setup()
    unmount()
    await act(async () => release(status))
    expect(result.current.samples).toEqual([])
    expect(result.current.loading).toBe(true)
    expect(h.voices).not.toHaveBeenCalled()
    expect(setError).not.toHaveBeenCalled()
  })

  it('retient le premier modèle du fournisseur choisi', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => result.current.selectProvider('elevenlabs'))
    expect(result.current.provider).toBe('elevenlabs')
    expect(result.current.modelId).toBe('eleven_multilingual_v2')
    expect(result.current.selectedIdentity?.name).toBe('Sébastien')
  })

  it('force la relecture du moteur local et annonce le résultat', async () => {
    const { result, setNotice } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    h.status.mockResolvedValueOnce({ ...status, local: { ...status.local, configured: false, message: 'Python introuvable.' } })
    await act(() => result.current.refreshEngine())
    expect(h.status).toHaveBeenLastCalledWith(true)
    expect(setNotice).toHaveBeenLastCalledWith('Python introuvable.')
    expect(result.current.checkingEngine).toBe(false)
    expect(result.current.providerConfigured).toBe(false)
  })

  it('génère avec l’aperçu local choisi puis montre l’historique', async () => {
    const { result, setNotice } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => result.current.setSampleId(2))
    await act(() => result.current.generate(request))
    expect(h.generate).toHaveBeenCalledWith({
      provider: 'local',
      text: 'Bienvenue',
      voiceId: 'local:2',
      voiceName: 'Bernard',
      modelId: 'chatterbox_multilingual_v3',
      settings: request.settings,
      sampleId: 2,
      language: 'fr',
      consentConfirmed: true
    })
    expect(result.current.history.map((item) => item.id)).toEqual([9, 5])
    expect(result.current.tab).toBe('history')
    expect(setNotice).toHaveBeenLastCalledWith(t('tts.generated'))
    expect(result.current.busy).toBe(false)
  })

  it('génère avec la voix ElevenLabs choisie', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => result.current.selectProvider('elevenlabs'))
    await act(() => result.current.generate(request))
    expect(h.generate).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'elevenlabs', voiceId: 'seb', voiceName: 'Sébastien', modelId: 'eleven_multilingual_v2', sampleId: 1
    }))
  })

  it('ne génère rien sans voix sélectionnée et signale un échec de génération', async () => {
    const { result, setError } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => result.current.setSampleId(null))
    await act(() => result.current.generate(request))
    expect(h.generate).not.toHaveBeenCalled()

    act(() => result.current.setSampleId(1))
    h.generate.mockRejectedValueOnce(new Error('Moteur saturé.'))
    await act(() => result.current.generate(request))
    expect(setError).toHaveBeenLastCalledWith('Moteur saturé.')
    expect(result.current.tab).toBe('samples')
    expect(result.current.busy).toBe(false)
  })

  it('ajoute les aperçus importés en tête sans changer la voix déjà choisie', async () => {
    const { result, setNotice } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => result.current.setTab('history'))
    h.importSamples.mockResolvedValueOnce([sample(3, 'Chorale')])
    await act(() => result.current.importSamples())
    expect(result.current.samples.map((item) => item.id)).toEqual([3, 1, 2])
    expect(result.current.sampleId).toBe(1)
    expect(result.current.tab).toBe('samples')
    expect(setNotice).toHaveBeenLastCalledWith(t('tts.samplesImported'))
  })

  it('choisit le premier aperçu importé quand aucun n’était sélectionné', async () => {
    h.samples.mockResolvedValueOnce([])
    const { result } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.sampleId).toBeNull()
    h.importSamples.mockResolvedValueOnce([sample(4, 'Diane')])
    await act(() => result.current.importSamples())
    expect(result.current.sampleId).toBe(4)
  })

  it('supprime un aperçu confirmé et libère sa sélection', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { result } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(() => result.current.removeSample(sample(1, 'Audrey')))
    expect(h.removeSample).not.toHaveBeenCalled()

    confirm.mockReturnValue(true)
    h.removeSample.mockResolvedValueOnce(true)
    await act(() => result.current.removeSample(sample(1, 'Audrey')))
    expect(result.current.samples.map((item) => item.id)).toEqual([2])
    expect(result.current.sampleId).toBeNull()
  })

  it('supprime un discours confirmé de l’historique', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    h.remove.mockResolvedValueOnce(true)
    const { result } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(() => result.current.removeGeneration(generation(5)))
    expect(h.remove).toHaveBeenCalledWith(5)
    expect(result.current.history).toEqual([])
  })

  it('distingue export réussi, annulé et en échec', async () => {
    const { result, setError, setNotice } = setup()
    await waitFor(() => expect(result.current.loading).toBe(false))
    h.export
      .mockResolvedValueOnce({ ok: true, message: 'Audio exporté.' })
      .mockResolvedValueOnce({ ok: false, canceled: true, message: 'Export annulé.' })
      .mockResolvedValueOnce({ ok: false, message: 'Audio introuvable.' })
    await act(() => result.current.exportGeneration(generation(5)))
    expect(setNotice).toHaveBeenLastCalledWith('Audio exporté.')
    await act(() => result.current.exportGeneration(generation(5)))
    expect(setError).not.toHaveBeenCalledWith('Export annulé.')
    expect(setNotice).not.toHaveBeenCalledWith('Export annulé.')
    await act(() => result.current.exportGeneration(generation(5)))
    expect(setError).toHaveBeenLastCalledWith('Audio introuvable.')
  })
})
