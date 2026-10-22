import { describe, expect, it } from 'vitest'
import type { TtsStatus, TtsVoice, TtsVoiceSample } from '@shared/types'
import {
  canGenerateSpeech,
  filterSamples,
  filterVoices,
  hasBracketDirections,
  isProviderConfigured,
  LOCAL_SPEED_PRESETS,
  normalizedSearch,
  sameSpeed,
  speedDurationChange,
  supportsAudioTags,
  type GenerationReadiness
} from '@/operator/screens/tts/helpers'

const voices: TtsVoice[] = [
  { id: 'seb', name: 'Sébastien', labels: { accent: 'québécois' } },
  { id: 'aud', name: 'Audrey', description: 'Voix chaude et posée', labels: {} },
  { id: 'zed', name: 'Zed', labels: { use_case: 'narration' } }
]
const samples: TtsVoiceSample[] = [
  { id: 1, name: 'Pasteur Éric', fileName: 'eric-dimanche.wav', createdAt: '2026-07-25T10:00:00Z', src: 'media://tts-sample/1' },
  { id: 2, name: 'Chorale', fileName: 'Choeur.mp3', createdAt: '2026-07-25T10:00:00Z', src: 'media://tts-sample/2' }
]

describe('écran TTS — débit de parole', () => {
  it('compare deux débits au demi-centième près', () => {
    expect(sameSpeed(0.8, 0.804)).toBe(true)
    expect(sameSpeed(0.8, 0.81)).toBe(false)
  })

  it('traduit le débit en allongement ou raccourcissement de la durée lue', () => {
    expect(speedDurationChange(1)).toEqual({ kind: 'same' })
    expect(speedDurationChange(1.004)).toEqual({ kind: 'same' })
    expect(speedDurationChange(0.72)).toEqual({ kind: 'longer', percent: 39 })
    expect(speedDurationChange(0.8)).toEqual({ kind: 'longer', percent: 25 })
    expect(speedDurationChange(1.2)).toEqual({ kind: 'shorter', percent: 17 })
  })

  it('propose un seul préréglage par défaut, le débit posé', () => {
    expect(LOCAL_SPEED_PRESETS.map((preset) => preset.value)).toEqual([0.7, 0.8, 1, 1.1])
    expect(LOCAL_SPEED_PRESETS.find((preset) => preset.value === 0.8)?.key).toBe('tts.speedCalm')
  })
})

describe('écran TTS — recherche de voix', () => {
  it('ignore accents et casse', () => {
    expect(normalizedSearch('Sébastien ÉTÉ')).toBe('sebastien ete')
    expect(filterVoices(voices, '  SEBAS ').map((voice) => voice.id)).toEqual(['seb'])
  })

  it('cherche aussi dans la description et les étiquettes', () => {
    expect(filterVoices(voices, 'posee').map((voice) => voice.id)).toEqual(['aud'])
    expect(filterVoices(voices, 'quebecois').map((voice) => voice.id)).toEqual(['seb'])
    expect(filterVoices(voices, 'narration').map((voice) => voice.id)).toEqual(['zed'])
  })

  it('rend la liste intacte pour une recherche vide', () => {
    expect(filterVoices(voices, '   ')).toBe(voices)
    expect(filterSamples(samples, '')).toBe(samples)
  })

  it('filtre les aperçus par nom ou par fichier', () => {
    expect(filterSamples(samples, 'eric').map((sample) => sample.id)).toEqual([1])
    expect(filterSamples(samples, 'choeur.mp3').map((sample) => sample.id)).toEqual([2])
    expect(filterSamples(samples, 'absent')).toEqual([])
  })
})

describe('écran TTS — indications et fournisseur', () => {
  it('repère les indications entre crochets, de 2 à 40 caractères sur une ligne', () => {
    expect(hasBracketDirections('Bonjour [chuchote] à tous')).toBe(true)
    expect(hasBracketDirections('Note [a]')).toBe(false)
    expect(hasBracketDirections(`[${'x'.repeat(41)}]`)).toBe(false)
    expect(hasBracketDirections('[début\nfin]')).toBe(false)
  })

  it('réserve les indications audio au modèle Eleven v3', () => {
    expect(supportsAudioTags('elevenlabs', 'eleven_v3')).toBe(true)
    expect(supportsAudioTags('elevenlabs', 'eleven_multilingual_v2')).toBe(false)
    expect(supportsAudioTags('local', 'chatterbox_multilingual_v3')).toBe(false)
  })

  it('juge chaque fournisseur sur sa propre configuration', () => {
    const status = { elevenLabsConfigured: false, local: { configured: true } } as TtsStatus
    expect(isProviderConfigured(status, 'local')).toBe(true)
    expect(isProviderConfigured(status, 'elevenlabs')).toBe(false)
    expect(isProviderConfigured(null, 'local')).toBe(false)
  })
})

describe('écran TTS — conditions de génération', () => {
  const ready: GenerationReadiness = {
    provider: 'local',
    providerConfigured: true,
    hasIdentity: true,
    text: 'Bienvenue à tous.',
    maxCharacters: 2_000,
    consentConfirmed: true
  }

  it('autorise une génération complète', () => {
    expect(canGenerateSpeech(ready)).toBe(true)
  })

  it.each([
    ['fournisseur non configuré', { providerConfigured: false }],
    ['aucune voix choisie', { hasIdentity: false }],
    ['texte vide', { text: '   ' }],
    ['texte trop long', { text: 'x'.repeat(2_001) }],
    ['droits locaux non confirmés', { consentConfirmed: false }]
  ])('refuse la génération : %s', (_case, patch: Partial<GenerationReadiness>) => {
    expect(canGenerateSpeech({ ...ready, ...patch })).toBe(false)
  })

  it('accepte un texte exactement à la limite', () => {
    expect(canGenerateSpeech({ ...ready, text: 'x'.repeat(2_000) })).toBe(true)
  })

  it('n’exige pas la confirmation des droits pour ElevenLabs', () => {
    expect(canGenerateSpeech({ ...ready, provider: 'elevenlabs', consentConfirmed: false })).toBe(true)
  })
})
