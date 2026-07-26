import { afterEach, describe, expect, it, vi } from 'vitest'
import { clampTtsSettings, ttsSampleName } from '../src/shared/tts'
import { generateElevenLabsSpeech, getTtsStatus, listElevenLabsVoices } from '../src/main/elevenlabs'
import type { TtsGenerateRequest, TtsModelId } from '../src/shared/types'

const validRequest = (patch: Partial<TtsGenerateRequest> = {}): TtsGenerateRequest => ({
  text: 'Bienvenue.',
  voiceId: 'voice_123',
  voiceName: 'Audrey',
  modelId: 'eleven_multilingual_v2',
  settings: { stability: 0.5, similarityBoost: 0.75, style: 0.2, speed: 1, speakerBoost: true },
  ...patch
})

describe('Text to Speech ElevenLabs', () => {
  const previousKey = process.env.ELEVENLABS_API_KEY

  afterEach(() => {
    vi.restoreAllMocks()
    if (previousKey == null) delete process.env.ELEVENLABS_API_KEY
    else process.env.ELEVENLABS_API_KEY = previousKey
  })

  it('extrait un nom lisible des exports ElevenLabs', () => {
    expect(ttsSampleName('ElevenLabs_2026-07-19T06_42_36_Sébastien - Pro French Voice_pvc_sp100_s50_sb75_v3.mp3'))
      .toBe('Sébastien - Pro French Voice')
    expect(ttsSampleName('Audrey.mp3')).toBe('Audrey')
    expect(ttsSampleName('.mp3')).toBe('Aperçu vocal')
  })

  it('borne tous les réglages vocaux côté principal', () => {
    expect(clampTtsSettings({
      stability: -1,
      similarityBoost: 2,
      style: Number.NaN,
      speed: 4,
      speakerBoost: false
    })).toEqual({
      stability: 0,
      similarityBoost: 1,
      style: 0,
      speed: 1.2,
      speakerBoost: false
    })
  })

  it('signale la configuration sans exposer la clé', () => {
    delete process.env.ELEVENLABS_API_KEY
    expect(getTtsStatus()).toMatchObject({
      configured: false,
      defaultModel: 'eleven_multilingual_v2',
      outputFormat: 'mp3_44100_128'
    })
    process.env.ELEVENLABS_API_KEY = 'secret-test'
    expect(getTtsStatus().configured).toBe(true)
    expect(JSON.stringify(getTtsStatus())).not.toContain('secret-test')
  })

  it('charge et trie les voix du compte avec pagination', async () => {
    process.env.ELEVENLABS_API_KEY = 'secret-test'
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        voices: [{ voice_id: 'voice_z', name: 'Zoé', labels: { language: 'fr' } }],
        has_more: true,
        next_page_token: 'next'
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        voices: [{ voice_id: 'voice_a', name: 'Audrey', preview_url: 'https://example.test/a.mp3' }],
        has_more: false
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    await expect(listElevenLabsVoices()).resolves.toEqual([
      expect.objectContaining({ id: 'voice_a', name: 'Audrey' }),
      expect.objectContaining({ id: 'voice_z', name: 'Zoé', labels: { language: 'fr' } })
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ 'xi-api-key': 'secret-test' })
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('page_token=next')
  })

  it('refuse de charger les voix sans clé', async () => {
    delete process.env.ELEVENLABS_API_KEY
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    await expect(listElevenLabsVoices()).rejects.toThrow('ELEVENLABS_API_KEY')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ignore les lignes de voix incomplètes et remonte le message API', async () => {
    process.env.ELEVENLABS_API_KEY = 'secret-test'
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        voices: [
          { voice_id: '', name: 'Sans identifiant' },
          { voice_id: 'voice_ok', name: ' Koraly ', category: ' professional ', description: ' Expressive ', labels: null }
        ],
        has_more: false
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: { message: 'Quota atteint' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' }
      }))

    await expect(listElevenLabsVoices()).resolves.toEqual([{
      id: 'voice_ok',
      name: 'Koraly',
      category: 'professional',
      description: 'Expressive',
      previewUrl: undefined,
      labels: {}
    }])
    await expect(listElevenLabsVoices()).rejects.toThrow('Quota atteint')
  })

  it('génère un MP3 en traduisant les réglages vers le contrat ElevenLabs', async () => {
    process.env.ELEVENLABS_API_KEY = 'secret-test'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      expect(String(url)).toContain('/v1/text-to-speech/voice_123?output_format=mp3_44100_128')
      expect(init?.headers).toMatchObject({
        Accept: 'audio/mpeg',
        'Content-Type': 'application/json',
        'xi-api-key': 'secret-test'
      })
      expect(JSON.parse(String(init?.body))).toEqual({
        text: 'Bienvenue.',
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0.2,
          use_speaker_boost: true,
          speed: 1
        }
      })
      return new Response(new Uint8Array([73, 68, 51, 4]), {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' }
      })
    })

    const speech = await generateElevenLabsSpeech(validRequest({ text: ' Bienvenue. ' }))

    expect(speech.bytes.length).toBe(4)
    expect(speech.modelId).toBe('eleven_multilingual_v2')
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('refuse une voix invalide avant tout appel réseau', async () => {
    process.env.ELEVENLABS_API_KEY = 'secret-test'
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    await expect(generateElevenLabsSpeech(validRequest({
      text: 'Bonjour',
      voiceId: '../secret',
      voiceName: 'Invalide'
    }))).rejects.toThrow('invalide')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuse les textes vides, modèles inconnus et limites dépassées', async () => {
    process.env.ELEVENLABS_API_KEY = 'secret-test'
    await expect(generateElevenLabsSpeech(validRequest({ text: '   ' }))).rejects.toThrow('Saisis')
    await expect(generateElevenLabsSpeech(validRequest({
      modelId: 'unknown' as TtsModelId
    }))).rejects.toThrow('non autorisé')
    await expect(generateElevenLabsSpeech(validRequest({
      modelId: 'eleven_v3',
      text: 'x'.repeat(5_001)
    }))).rejects.toThrow('5 000')
  })

  it('remonte une erreur de génération et refuse un flux audio vide', async () => {
    process.env.ELEVENLABS_API_KEY = 'secret-test'
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('service indisponible', { status: 503 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(), { status: 200 }))

    await expect(generateElevenLabsSpeech(validRequest())).rejects.toThrow('service indisponible')
    await expect(generateElevenLabsSpeech(validRequest())).rejects.toThrow('aucun audio')
  })
})
