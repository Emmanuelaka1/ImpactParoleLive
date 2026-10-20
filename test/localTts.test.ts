import { afterEach, describe, expect, it } from 'vitest'
import { getLocalTtsStatus, localTtsPythonCandidates, validateLocalTtsRequest } from '../src/main/localTts'
import type { TtsGenerateRequest, TtsModelId } from '../src/shared/types'

const request = (patch: Partial<TtsGenerateRequest> = {}): TtsGenerateRequest => ({
  provider: 'local',
  text: 'Bienvenue à toutes et à tous.',
  voiceId: 'local:1',
  voiceName: 'Audrey',
  modelId: 'chatterbox_multilingual_v3',
  sampleId: 1,
  language: 'fr',
  consentConfirmed: true,
  settings: {
    stability: 0.5,
    similarityBoost: 0.75,
    style: 0.4,
    speed: 1,
    speakerBoost: true
  },
  ...patch
})

describe('Text to Speech local', () => {
  const previousPython = process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON
  const previousDisabled = process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS

  afterEach(() => {
    if (previousPython == null) delete process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON
    else process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON = previousPython
    if (previousDisabled == null) delete process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS
    else process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS = previousDisabled
  })

  it('cherche en priorité le Python explicitement configuré', () => {
    process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON = 'C:\\voice-ai\\python.exe'
    expect(localTtsPythonCandidates('C:\\data', 'C:\\app')[0]).toBe('C:\\voice-ai\\python.exe')
  })

  it('peut désactiver la détection locale pour une session isolée', async () => {
    process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS = '1'
    await expect(getLocalTtsStatus('C:\\data', 'C:\\app')).resolves.toMatchObject({
      configured: false,
      device: 'unknown'
    })
  })

  it('traduit les réglages partagés vers Chatterbox', () => {
    expect(validateLocalTtsRequest(request())).toMatchObject({
      text: 'Bienvenue à toutes et à tous.',
      language: 'fr',
      modelId: 'chatterbox_multilingual_v3',
      exaggeration: 0.4,
      cfgWeight: 0.75,
      temperature: 0.8,
      settings: expect.objectContaining({ speed: 1 })
    })
  })

  it('borne les réglages et normalise la langue', () => {
    const safe = validateLocalTtsRequest(request({
      language: undefined,
      settings: {
        stability: 4,
        similarityBoost: -1,
        style: 3,
        speed: 5,
        speakerBoost: false
      }
    }))
    expect(safe).toMatchObject({
      language: 'fr',
      exaggeration: 1,
      cfgWeight: 0,
      temperature: 0.4
    })
    expect(safe.settings.speed).toBe(1.2)
  })

  it('refuse une génération sans consentement ou sans référence', () => {
    expect(() => validateLocalTtsRequest(request({ consentConfirmed: false }))).toThrow('droits et le consentement')
    expect(() => validateLocalTtsRequest(request({ sampleId: undefined }))).toThrow('modèle vocal local')
  })

  it('refuse le mauvais modèle, le texte vide et la limite locale', () => {
    expect(() => validateLocalTtsRequest(request({ text: '   ' }))).toThrow('Saisis')
    expect(() => validateLocalTtsRequest(request({
      modelId: 'eleven_v3'
    }))).toThrow('local non autorisé')
    expect(() => validateLocalTtsRequest(request({
      modelId: 'unknown' as TtsModelId
    }))).toThrow('local non autorisé')
    expect(() => validateLocalTtsRequest(request({ text: 'x'.repeat(2_001) }))).toThrow('2 000')
  })
})
