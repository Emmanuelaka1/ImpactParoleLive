import { afterEach, describe, expect, it, vi } from 'vitest'
import { readApiError, withTimeout } from '../src/main/httpClient'
import { createRealtimeTranscriptionToken, generateOpenAIImages, transcribeOpenAIAudio } from '../src/main/openai'
import { generateElevenLabsSpeech } from '../src/main/elevenlabs'

describe('client HTTP du processus principal', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('traduit un délai dépassé ou une annulation en message français', async () => {
    await expect(withTimeout('OpenAI /responses', 120_000, async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    })).rejects.toThrow('OpenAI /responses : délai de 120 s dépassé. Vérifie la connexion Internet.')
    await expect(withTimeout('ElevenLabs voices', 20_000, async () => {
      throw new DOMException('This operation was aborted', 'AbortError')
    })).rejects.toThrow('ElevenLabs voices : délai de 20 s dépassé.')
    await expect(withTimeout('X', 1_000, async () => { throw new Error('Quota atteint') })).rejects.toThrow('Quota atteint')
    await expect(withTimeout('X', 1_000, async (signal) => signal.aborted)).resolves.toBe(false)
  })

  it('lit les messages d’erreur OpenAI et ElevenLabs', async () => {
    expect(await readApiError(new Response(JSON.stringify({ error: { message: 'Clé invalide' } }), { status: 401 }))).toBe('Clé invalide')
    expect(await readApiError(new Response(JSON.stringify({ detail: 'Voix inconnue' }), { status: 404 }))).toBe('Voix inconnue')
    expect(await readApiError(new Response(JSON.stringify({ detail: { message: 'Quota dépassé' } }), { status: 429 }))).toBe('Quota dépassé')
    expect(await readApiError(new Response(JSON.stringify({ message: 'Erreur générique' }), { status: 500 }))).toBe('Erreur générique')
    expect(await readApiError(new Response('null', { status: 500 }))).toBe('null')
    expect(await readApiError(new Response('<html>passerelle</html>', { status: 502 }))).toBe('<html>passerelle</html>')
    expect(await readApiError(new Response('', { status: 503, statusText: 'Service Unavailable' }))).toBe('503 Service Unavailable')
  })

  it('borne chaque appel réseau et affiche le délai en français', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key')
    vi.stubEnv('ELEVENLABS_API_KEY', 'test-key')
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    })

    await expect(createRealtimeTranscriptionToken()).rejects.toThrow('OpenAI /realtime/client_secrets : délai de 20 s dépassé')
    await expect(transcribeOpenAIAudio({
      audioBase64: Buffer.from('audio-test').toString('base64'),
      mimeType: 'audio/webm'
    })).rejects.toThrow('OpenAI /audio/transcriptions : délai de 600 s dépassé')
    await expect(generateElevenLabsSpeech({
      provider: 'elevenlabs',
      text: 'Bienvenue.',
      voiceId: 'voice_123',
      voiceName: 'Voix',
      modelId: 'eleven_multilingual_v2',
      settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1, speakerBoost: true }
    })).rejects.toThrow('ElevenLabs text-to-speech : délai de 600 s dépassé')
    await expect(generateOpenAIImages({ prompt: 'Lumière', style: 'Sobre', ratio: '16:9' }))
      .rejects.toThrow('OpenAI /images/generations : délai de 300 s dépassé')
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })
})
