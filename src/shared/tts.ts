import type { TtsModelId, TtsModelOption, TtsProvider, TtsVoiceSettings } from './types'

/**
 * Catalogue des modèles de synthèse. `name` et `description` sont des libellés de repli
 * non traduits (process principal, mocks) : l'interface affiche les clés i18n
 * `tts.model.<id>.name` et `tts.model.<id>.description`.
 */
export const TTS_MODELS: TtsModelOption[] = [
  {
    id: 'chatterbox_multilingual_v3',
    provider: 'local',
    name: 'IA locale multilingue',
    description: 'Clone la voix de l’aperçu sélectionné sans clé API ni téléversement.',
    maxCharacters: 2_000
  },
  {
    id: 'eleven_multilingual_v2',
    provider: 'elevenlabs',
    name: 'Qualité multilingue',
    description: 'Rendu naturel et stable pour les annonces et narrations.',
    maxCharacters: 10_000
  },
  {
    id: 'eleven_flash_v2_5',
    provider: 'elevenlabs',
    name: 'Rapide',
    description: 'Faible latence pour les essais et les contenus courts.',
    maxCharacters: 40_000
  },
  {
    id: 'eleven_v3',
    provider: 'elevenlabs',
    name: 'Expressif',
    description: 'Interprétation riche pour les textes narratifs.',
    maxCharacters: 5_000
  }
]

export const DEFAULT_TTS_MODEL: TtsModelId = 'eleven_multilingual_v2'
export const DEFAULT_LOCAL_TTS_MODEL: TtsModelId = 'chatterbox_multilingual_v3'
export const DEFAULT_LOCAL_TTS_SPEED = 0.8
export const MAX_AI_TTS_TEXT_CHARACTERS = 8_000

export const DEFAULT_TTS_SETTINGS: TtsVoiceSettings = {
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0,
  speed: 1,
  speakerBoost: true
}

export function isTtsModelId(value: string): value is TtsModelId {
  return TTS_MODELS.some((model) => model.id === value)
}

export function isTtsModelForProvider(value: string, provider: TtsProvider): value is TtsModelId {
  return TTS_MODELS.some((model) => model.id === value && model.provider === provider)
}

export function ttsModelsForProvider(provider: TtsProvider): TtsModelOption[] {
  return TTS_MODELS.filter((model) => model.provider === provider)
}

export function clampTtsSettings(settings: TtsVoiceSettings): TtsVoiceSettings {
  const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))
  return {
    stability: clamp(settings.stability, 0, 1),
    similarityBoost: clamp(settings.similarityBoost, 0, 1),
    style: clamp(settings.style, 0, 1),
    speed: clamp(settings.speed, 0.7, 1.2),
    speakerBoost: settings.speakerBoost !== false
  }
}

/** Extrait un nom lisible des exports ElevenLabs horodatés fournis par l'utilisateur. */
export function ttsSampleName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '')
  const withoutPrefix = withoutExtension.replace(/^ElevenLabs_\d{4}-\d{2}-\d{2}T\d{2}_\d{2}_\d{2}_/i, '')
  const withoutSettings = withoutPrefix.replace(/_(?:pvc|ivc|tts)(?:_[a-z]+\d*)*.*$/i, '')
  return withoutSettings.trim() || 'Aperçu vocal'
}
