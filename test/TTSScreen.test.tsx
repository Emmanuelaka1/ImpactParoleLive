// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LangContext } from '@/lib/i18n'
import type { AiTtsEnhanceResult } from '@shared/types'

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

const ai = vi.hoisted(() => ({
  status: vi.fn(),
  enhanceTtsText: vi.fn()
}))

vi.mock('@/lib/api', () => ({ api: { tts: h, ai } }))

import TTSScreen from '@/operator/screens/TTSScreen'

const configuredStatus = {
  configured: true,
  elevenLabsConfigured: true,
  defaultProvider: 'local' as const,
  defaultModel: 'chatterbox_multilingual_v3' as const,
  outputFormat: 'wav_24000',
  local: {
    configured: true,
    engine: 'chatterbox' as const,
    model: 'chatterbox_multilingual_v3' as const,
    device: 'cpu' as const,
    message: 'Moteur local prêt sur CPU.'
  },
  models: [
    { id: 'chatterbox_multilingual_v3' as const, provider: 'local' as const, name: 'IA locale multilingue', description: 'Clone local', maxCharacters: 2_000 },
    { id: 'eleven_multilingual_v2' as const, provider: 'elevenlabs' as const, name: 'Qualité multilingue', description: 'Naturel', maxCharacters: 10_000 },
    { id: 'eleven_flash_v2_5' as const, provider: 'elevenlabs' as const, name: 'Rapide', description: 'Faible latence', maxCharacters: 40_000 },
    { id: 'eleven_v3' as const, provider: 'elevenlabs' as const, name: 'Expressif', description: 'Interprétation riche', maxCharacters: 5_000 }
  ]
}

describe('TTSScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.status.mockResolvedValue(configuredStatus)
    ai.status.mockResolvedValue({
      configured: true,
      textModel: 'gpt-5.6-terra',
      imageModel: 'gpt-image-1-mini',
      transcriptionModel: 'gpt-4o-transcribe',
      realtimeTranscriptionModel: 'gpt-realtime-whisper'
    })
    ai.enhanceTtsText.mockResolvedValue({
      text: 'Bienvenue à Impact Centre Chrétien !\n\nNous sommes heureux de vous accueillir pour ce temps de célébration.',
      summary: 'Respirations et ponctuation adaptées au moteur local.',
      tags: [],
      mode: 'natural_punctuation',
      model: 'gpt-5.6-terra'
    })
    h.voices.mockResolvedValue([
      { id: 'sebastien_demo', name: 'Sébastien', labels: { language: 'fr' } },
      { id: 'audrey_demo', name: 'Audrey Cloud', labels: { language: 'fr' } }
    ])
    h.samples.mockResolvedValue([
      { id: 1, name: 'Audrey', fileName: 'Audrey.mp3', createdAt: '2026-07-25T10:00:00Z', src: 'data:audio/wav;base64,AAAA' }
    ])
    h.history.mockResolvedValue([])
    h.generate.mockImplementation(async (request) => ({
      id: 1,
      provider: request.provider,
      text: request.text,
      voiceId: request.voiceId,
      voiceName: request.voiceName,
      modelId: request.modelId,
      settings: request.settings,
      createdAt: '2026-07-25T10:00:00Z',
      src: 'data:audio/wav;base64,AAAA'
    }))
  })

  it('utilise les aperçus comme modèles locaux sans clé par défaut', async () => {
    render(<TTSScreen />)

    expect(await screen.findByRole('radio', { name: /Audrey/ })).toBeInTheDocument()
    expect(screen.getAllByText(/Modèle vocal local/).length).toBeGreaterThan(0)
    expect(screen.getByText(/moteur Chatterbox local/)).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Débit de parole' })).toHaveValue('0.8')
    expect(screen.getByRole('button', { name: /Posé/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Générer localement' })).toBeDisabled()
  })

  it('exige les droits puis génère localement avec le fichier sélectionné', async () => {
    render(<TTSScreen />)
    await screen.findByRole('radio', { name: /Audrey/ })
    fireEvent.click(screen.getByRole('checkbox', { name: /Je confirme disposer des droits/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Générer localement' }))

    await waitFor(() => expect(h.generate).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'local',
      sampleId: 1,
      voiceId: 'local:1',
      voiceName: 'Audrey',
      modelId: 'chatterbox_multilingual_v3',
      language: 'fr',
      consentConfirmed: true,
      settings: expect.objectContaining({ speed: 0.8 })
    })))
    expect(await screen.findByText('Discours généré et ajouté à l’historique.')).toBeInTheDocument()
    expect(screen.getByText('0.80×', { exact: true })).toBeInTheDocument()
  })

  it('applique un débit local personnalisé à la génération', async () => {
    render(<TTSScreen />)
    await screen.findByRole('radio', { name: /Audrey/ })

    fireEvent.change(screen.getByRole('slider', { name: 'Débit de parole' }), { target: { value: '0.72' } })
    expect(screen.getByText('39 % plus long')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /Je confirme disposer des droits/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Générer localement' }))

    await waitFor(() => expect(h.generate).toHaveBeenCalledWith(expect.objectContaining({
      settings: expect.objectContaining({ speed: 0.72 })
    })))
  })

  it('prévisualise, applique puis annule une amélioration IA sans écraser le texte immédiatement', async () => {
    render(<TTSScreen />)
    await screen.findByRole('radio', { name: /Audrey/ })
    const source = screen.getByRole('textbox', { name: 'Texte à interpréter' })
    const original = String(source.getAttribute('value') ?? '') || (source as HTMLTextAreaElement).value
    const improve = screen.getByRole('button', { name: 'Améliorer avec l’IA' })
    await waitFor(() => expect(improve).toBeEnabled())

    fireEvent.click(improve)

    expect(await screen.findByText('Proposition de l’IA')).toBeInTheDocument()
    expect(source).toHaveValue(original)
    expect(screen.getByText(/Respirations et ponctuation/)).toBeInTheDocument()
    expect(screen.getByText('Rythme local compatible')).toBeInTheDocument()
    expect(ai.enhanceTtsText).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'local',
      modelId: 'chatterbox_multilingual_v3',
      language: 'fr',
      maxCharacters: 2_000
    }))

    fireEvent.click(screen.getByRole('button', { name: 'Appliquer le texte' }))
    expect((source as HTMLTextAreaElement).value).toContain('Bienvenue à Impact Centre Chrétien !')
    expect(screen.getByText(/Texte amélioré appliqué/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Annuler l’amélioration' }))
    expect(source).toHaveValue(original)
    expect(screen.getByText('Texte original restauré.')).toBeInTheDocument()
  })

  it('conserve ElevenLabs comme fournisseur cloud optionnel', async () => {
    render(<TTSScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'ElevenLabs' }))
    fireEvent.click(await screen.findByRole('radio', { name: /Audrey Cloud/ }))
    fireEvent.click(screen.getByRole('button', { name: /Expressif/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Générer le MP3' }))

    await waitFor(() => expect(h.generate).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'elevenlabs',
      voiceId: 'audrey_demo',
      voiceName: 'Audrey Cloud',
      modelId: 'eleven_v3'
    })))
  })

  it('explique l’installation locale sans masquer les modèles importés', async () => {
    h.status.mockResolvedValue({
      ...configuredStatus,
      local: { ...configuredStatus.local, configured: false, device: 'unknown', message: 'Moteur absent.' }
    })
    render(<TTSScreen />)

    expect(await screen.findByText('Moteur vocal local absent.')).toBeInTheDocument()
    expect(screen.getByText('npm run tts:local:setup')).toBeInTheDocument()
    expect(screen.getAllByText('Audrey').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Générer localement' })).toBeDisabled()
  })

  it('désactive l’amélioration IA quand OpenAI n’est pas configuré', async () => {
    ai.status.mockResolvedValue({
      configured: false,
      textModel: 'gpt-5.6-terra',
      imageModel: 'gpt-image-1-mini',
      transcriptionModel: 'gpt-4o-transcribe',
      realtimeTranscriptionModel: 'gpt-realtime-whisper'
    })
    render(<TTSScreen />)

    expect(await screen.findByText('IA texte non configurée')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Améliorer avec l’IA' })).toBeDisabled()
  })

  it.each(['texte', 'langue', 'fournisseur', 'modèle'])('ignore une proposition tardive après changement de %s', async (change) => {
    let resolve!: (value: AiTtsEnhanceResult) => void
    ai.enhanceTtsText.mockReturnValueOnce(new Promise((done) => { resolve = done }))
    render(<TTSScreen />)
    await screen.findByRole('radio', { name: /Audrey/ })
    if (change === 'modèle') fireEvent.click(screen.getByRole('button', { name: 'ElevenLabs' }))
    const improve = screen.getByRole('button', { name: 'Améliorer avec l’IA' })
    await waitFor(() => expect(improve).toBeEnabled())
    fireEvent.click(improve)
    expect(ai.enhanceTtsText).toHaveBeenCalledOnce()

    if (change === 'texte') fireEvent.change(screen.getByRole('textbox', { name: 'Texte à interpréter' }), { target: { value: 'Mon nouveau texte à conserver.' } })
    if (change === 'langue') fireEvent.change(screen.getByRole('combobox', { name: 'Langue du texte' }), { target: { value: 'en' } })
    if (change === 'fournisseur') fireEvent.click(screen.getByRole('button', { name: 'ElevenLabs' }))
    if (change === 'modèle') fireEvent.click(screen.getByRole('button', { name: /Expressif/ }))
    await act(async () => resolve({
      text: 'Proposition devenue obsolète.', summary: 'Ancienne requête', tags: [],
      mode: 'natural_punctuation', model: 'test'
    }))

    expect(screen.queryByText('Proposition de l’IA')).not.toBeInTheDocument()
    expect(screen.queryByText('Proposition devenue obsolète.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Améliorer avec l’IA' })).toBeEnabled()
    if (change === 'texte') expect(screen.getByRole('textbox', { name: 'Texte à interpréter' })).toHaveValue('Mon nouveau texte à conserver.')
    expect(h.generate).not.toHaveBeenCalled()
  })

  it('une ancienne erreur ne perturbe pas la nouvelle amélioration en cours', async () => {
    let rejectFirst!: (reason: Error) => void
    let resolveSecond!: (value: AiTtsEnhanceResult) => void
    ai.enhanceTtsText
      .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectFirst = reject }))
      .mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve }))
    render(<TTSScreen />)
    await screen.findByRole('radio', { name: /Audrey/ })
    const improve = screen.getByRole('button', { name: 'Améliorer avec l’IA' })
    await waitFor(() => expect(improve).toBeEnabled())
    fireEvent.click(improve)
    fireEvent.change(screen.getByRole('textbox', { name: 'Texte à interpréter' }), { target: { value: 'Version actuelle.' } })
    fireEvent.click(improve)
    expect(ai.enhanceTtsText).toHaveBeenCalledTimes(2)

    await act(async () => rejectFirst(new Error('Erreur de la requête obsolète')))
    expect(improve).toBeDisabled()
    expect(screen.queryByText('Erreur de la requête obsolète')).not.toBeInTheDocument()
    await act(async () => resolveSecond({
      text: 'Version actuelle améliorée.', summary: 'Dernière requête', tags: [],
      mode: 'natural_punctuation', model: 'test'
    }))
    expect(screen.getByText('Version actuelle améliorée.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Texte à interpréter' })).toHaveValue('Version actuelle.')
  })

  it('traduit modèles et réglages sans toucher au texte, à la voix ou à la langue de synthèse', async () => {
    const view = render(<LangContext.Provider value="fr"><TTSScreen /></LangContext.Provider>)
    await screen.findByRole('radio', { name: /Audrey/ })
    fireEvent.change(screen.getByRole('textbox', { name: 'Texte à interpréter' }), { target: { value: 'Bonjour, contenu à conserver.' } })
    fireEvent.change(screen.getByRole('slider', { name: 'Débit de parole' }), { target: { value: '0.9' } })
    view.rerender(<LangContext.Provider value="en"><TTSScreen /></LangContext.Provider>)
    expect(screen.getByRole('radio', { name: /Audrey/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('combobox', { name: 'Text language' })).toHaveValue('fr')
    expect(screen.getByRole('slider', { name: 'Speech rate' })).toHaveValue('0.9')
    expect(screen.getByRole('button', { name: /Local multilingual AI/ })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Text to perform' })).toHaveValue('Bonjour, contenu à conserver.')
    fireEvent.click(screen.getByRole('checkbox', { name: /I confirm/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate locally' }))
    await waitFor(() => expect(h.generate).toHaveBeenCalledWith(expect.objectContaining({ text: 'Bonjour, contenu à conserver.', language: 'fr', modelId: 'chatterbox_multilingual_v3', sampleId: 1, settings: expect.objectContaining({ speed: 0.9 }) })))
  })

  describe('bibliothèque et erreurs', () => {
    const generation = {
      id: 7,
      provider: 'local' as const,
      text: 'Annonce enregistrée',
      voiceId: 'local:1',
      voiceName: 'Audrey',
      modelId: 'chatterbox_multilingual_v3' as const,
      settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speed: 0.8, speakerBoost: true },
      createdAt: '2026-07-25T10:00:00Z',
      src: 'data:audio/wav;base64,AAAA'
    }

    const openHistory = async (): Promise<void> => {
      h.history.mockResolvedValue([generation])
      render(<TTSScreen />)
      await screen.findByRole('radio', { name: /Audrey/ })
      fireEvent.click(screen.getByRole('tab', { name: /Historique/ }))
      await screen.findByText('Annonce enregistrée')
    }

    it('présente un export échoué comme une erreur et non comme un succès', async () => {
      h.export.mockResolvedValueOnce({ ok: false, message: 'Audio TTS introuvable.' })
      await openHistory()
      fireEvent.click(screen.getByRole('button', { name: 'Exporter l’audio' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Audio TTS introuvable.')
      expect(screen.getByRole('alert')).toHaveClass('flashline', 'danger')
      expect(document.querySelector('.flashline.success')).toBeNull()
    })

    it('reste silencieux quand l’export est annulé et confirme un export réussi', async () => {
      h.export
        .mockResolvedValueOnce({ ok: false, canceled: true, message: 'Export annulé.' })
        .mockResolvedValueOnce({ ok: true, message: 'Audio exporté.' })
      await openHistory()
      fireEvent.click(screen.getByRole('button', { name: 'Exporter l’audio' }))
      await waitFor(() => expect(h.export).toHaveBeenCalledOnce())
      expect(screen.queryByText('Export annulé.')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Exporter l’audio' }))
      expect(await screen.findByText('Audio exporté.')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('signale une suppression impossible sans retirer le discours', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      h.remove.mockRejectedValueOnce(new Error('EBUSY: fichier utilisé'))
      await openHistory()
      fireEvent.click(screen.getByRole('button', { name: 'Supprimer le discours' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('EBUSY: fichier utilisé')
      expect(screen.getByText('Annonce enregistrée')).toBeInTheDocument()
    })

    it('signale une suppression d’aperçu impossible', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      h.removeSample.mockRejectedValueOnce(new Error('EPERM'))
      render(<TTSScreen />)
      await screen.findByRole('radio', { name: /Audrey/ })
      fireEvent.click(screen.getByRole('button', { name: 'Supprimer l’aperçu' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('EPERM')
    })

    it('relie les onglets à leur panneau et les parcourt au clavier', async () => {
      render(<TTSScreen />)
      await screen.findByRole('radio', { name: /Audrey/ })
      const samples = screen.getByRole('tab', { name: /Aperçus/ })
      expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', samples.id)
      fireEvent.keyDown(samples, { key: 'End' })
      const history = screen.getByRole('tab', { name: /Historique/ })
      expect(history).toHaveAttribute('aria-selected', 'true')
      expect(history).toHaveFocus()
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', history.getAttribute('aria-controls'))
    })

    it('propose le texte par défaut dans la langue de l’interface', async () => {
      render(<LangContext.Provider value="en"><TTSScreen /></LangContext.Provider>)
      await screen.findByRole('radio', { name: /Audrey/ })
      expect(screen.getByRole('textbox', { name: 'Text to perform' })).toHaveValue('Welcome to Impact Centre Chrétien. We are glad to welcome you to this time of celebration.')
    })
  })
})
