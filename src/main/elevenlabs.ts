import type {
  TtsGenerateRequest,
  TtsModelId,
  TtsStatus,
  TtsVoice,
  TtsVoiceSettings
} from '../shared/types'
import {
  clampTtsSettings,
  DEFAULT_TTS_MODEL,
  isTtsModelForProvider,
  ttsModelsForProvider
} from '../shared/tts'
import { readApiError, withTimeout } from './httpClient'

const ELEVENLABS_MODELS = ttsModelsForProvider('elevenlabs')
const API_BASE = (process.env.ELEVENLABS_BASE_URL ?? 'https://api.elevenlabs.io').replace(/\/+$/, '')
const configuredOutputFormat = process.env.ELEVENLABS_OUTPUT_FORMAT?.trim() ?? ''
const OUTPUT_FORMAT = /^mp3_\d+_\d+$/.test(configuredOutputFormat) ? configuredOutputFormat : 'mp3_44100_128'
const configuredModel = process.env.ELEVENLABS_TTS_MODEL?.trim() ?? ''
const DEFAULT_MODEL: TtsModelId = isTtsModelForProvider(configuredModel, 'elevenlabs')
  ? configuredModel
  : DEFAULT_TTS_MODEL
const VOICES_PAGE_TIMEOUT_MS = 20_000
// Flash accepte 40 000 caractères : la synthèse d'un long texte peut prendre plusieurs minutes.
const SPEECH_TIMEOUT_MS = 600_000

interface ElevenLabsVoice {
  voice_id?: string
  name?: string
  category?: string
  description?: string
  preview_url?: string
  labels?: Record<string, string>
}

interface ElevenLabsVoicePage {
  voices?: ElevenLabsVoice[]
  has_more?: boolean
  next_page_token?: string
}

export interface ElevenLabsSpeech {
  bytes: Buffer
  modelId: TtsModelId
  outputFormat: string
  settings: TtsVoiceSettings
}

function apiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) {
    throw new Error(
      'ELEVENLABS_API_KEY est absent. Définis la variable d’environnement puis redémarre l’application.'
    )
  }
  return key
}

export function getTtsStatus(): TtsStatus {
  const configured = !!process.env.ELEVENLABS_API_KEY?.trim()
  return {
    configured,
    elevenLabsConfigured: configured,
    defaultProvider: 'elevenlabs',
    defaultModel: DEFAULT_MODEL,
    outputFormat: OUTPUT_FORMAT,
    models: ELEVENLABS_MODELS,
    local: {
      configured: false,
      engine: 'chatterbox',
      model: 'chatterbox_multilingual_v3',
      device: 'unknown',
      message: 'État du moteur local non chargé.'
    }
  }
}

export async function listElevenLabsVoices(): Promise<TtsVoice[]> {
  const voices: TtsVoice[] = []
  let pageToken = ''

  for (let page = 0; page < 10; page++) {
    const query = new URLSearchParams({ page_size: '100' })
    if (pageToken) query.set('page_token', pageToken)
    const key = apiKey()
    const body = await withTimeout('ElevenLabs voices', VOICES_PAGE_TIMEOUT_MS, async (signal) => {
      const response = await fetch(`${API_BASE}/v2/voices?${query}`, {
        headers: { 'xi-api-key': key },
        signal
      })
      if (!response.ok) throw new Error(`ElevenLabs voices : ${await readApiError(response)}`)
      return (await response.json()) as ElevenLabsVoicePage
    })
    for (const voice of body.voices ?? []) {
      const id = voice.voice_id?.trim()
      const name = voice.name?.trim()
      if (!id || !name) continue
      voices.push({
        id,
        name,
        category: voice.category?.trim() || undefined,
        description: voice.description?.trim() || undefined,
        previewUrl: voice.preview_url?.trim() || undefined,
        labels: voice.labels ?? {}
      })
    }

    pageToken = body.next_page_token?.trim() ?? ''
    if (!body.has_more || !pageToken) break
  }

  return voices.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
}

function validateRequest(request: TtsGenerateRequest): {
  text: string
  voiceId: string
  modelId: TtsModelId
  settings: TtsVoiceSettings
} {
  const text = request.text.trim()
  if (!text) throw new Error('Saisis un texte à convertir en parole.')
  if (!/^[A-Za-z0-9_-]{3,100}$/.test(request.voiceId)) throw new Error('Voix ElevenLabs invalide.')
  if (!isTtsModelForProvider(request.modelId, 'elevenlabs')) throw new Error('Modèle TTS non autorisé.')
  const model = ELEVENLABS_MODELS.find((candidate) => candidate.id === request.modelId)
  if (text.length > (model?.maxCharacters ?? 5_000)) {
    throw new Error(`Le texte dépasse la limite de ${model?.maxCharacters.toLocaleString('fr-FR')} caractères pour ce modèle.`)
  }
  return {
    text,
    voiceId: request.voiceId,
    modelId: request.modelId,
    settings: clampTtsSettings(request.settings)
  }
}

export async function generateElevenLabsSpeech(request: TtsGenerateRequest): Promise<ElevenLabsSpeech> {
  const safe = validateRequest(request)
  const key = apiKey()
  const bytes = await withTimeout('ElevenLabs text-to-speech', SPEECH_TIMEOUT_MS, async (signal) => {
    const response = await fetch(
      `${API_BASE}/v1/text-to-speech/${encodeURIComponent(safe.voiceId)}?output_format=${encodeURIComponent(OUTPUT_FORMAT)}`,
      {
        method: 'POST',
        headers: {
          Accept: 'audio/mpeg',
          'Content-Type': 'application/json',
          'xi-api-key': key
        },
        body: JSON.stringify({
          text: safe.text,
          model_id: safe.modelId,
          voice_settings: {
            stability: safe.settings.stability,
            similarity_boost: safe.settings.similarityBoost,
            style: safe.settings.style,
            use_speaker_boost: safe.settings.speakerBoost,
            speed: safe.settings.speed
          }
        }),
        signal
      }
    )
    if (!response.ok) throw new Error(`ElevenLabs text-to-speech : ${await readApiError(response)}`)
    return Buffer.from(await response.arrayBuffer())
  })
  if (!bytes.length) throw new Error("ElevenLabs n'a renvoyé aucun audio.")
  return { bytes, modelId: safe.modelId, outputFormat: OUTPUT_FORMAT, settings: safe.settings }
}
