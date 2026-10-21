/**
 * Logique pure de l'écran Synthèse vocale : recherche de voix, débit de parole et
 * conditions de génération. Sans React ni IPC, donc testable isolément.
 */
import type { TtsModelId, TtsProvider, TtsStatus, TtsVoice, TtsVoiceSample } from '@shared/types'
import { DEFAULT_LOCAL_TTS_SPEED } from '@shared/tts'

export const LIBRARY_TABS = ['samples', 'history'] as const
export type LibraryTab = typeof LIBRARY_TABS[number]

/** Préréglages de débit du moteur local ; « Posé » (débit par défaut) est recommandé. */
export const LOCAL_SPEED_PRESETS = [
  { value: 0.7, key: 'tts.speedSlow' },
  { value: DEFAULT_LOCAL_TTS_SPEED, key: 'tts.speedCalm' },
  { value: 1, key: 'tts.speedNormal' },
  { value: 1.1, key: 'tts.speedFast' }
] as const

/** Deux débits sont tenus pour égaux à moins d'un demi-centième près (curseur au pas de 0,01). */
export function sameSpeed(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005
}

/** Effet du débit sur la durée lue : inchangée, ou allongée/raccourcie de `percent` %. */
export type SpeedDurationChange =
  | { kind: 'same' }
  | { kind: 'longer' | 'shorter'; percent: number }

export function speedDurationChange(speed: number): SpeedDurationChange {
  if (sameSpeed(speed, 1)) return { kind: 'same' }
  return {
    kind: speed < 1 ? 'longer' : 'shorter',
    percent: Math.round(Math.abs((1 / speed - 1) * 100))
  }
}

/**
 * Texte comparable sans accents ni casse (« Sébastien » trouve « sebastien ») : les
 * diacritiques combinants (U+0300 à U+036F) sont retirés après décomposition NFD.
 */
export function normalizedSearch(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** Voix ElevenLabs dont le nom, la description ou les étiquettes contiennent la recherche. */
export function filterVoices(voices: TtsVoice[], search: string): TtsVoice[] {
  const query = normalizedSearch(search.trim())
  if (!query) return voices
  return voices.filter((voice) => {
    const labels = Object.values(voice.labels).join(' ')
    return normalizedSearch(`${voice.name} ${voice.description ?? ''} ${labels}`).includes(query)
  })
}

/** Aperçus locaux dont le nom ou le fichier contiennent la recherche. */
export function filterSamples(samples: TtsVoiceSample[], search: string): TtsVoiceSample[] {
  const query = normalizedSearch(search.trim())
  if (!query) return samples
  return samples.filter((sample) => normalizedSearch(`${sample.name} ${sample.fileName}`).includes(query))
}

/** Le texte porte des indications entre crochets (« [chuchote] »). */
export function hasBracketDirections(text: string): boolean {
  return /\[[^\]\r\n]{2,40}\]/.test(text)
}

/** Seul le modèle Eleven v3 interprète les indications entre crochets. */
export function supportsAudioTags(provider: TtsProvider, modelId: TtsModelId): boolean {
  return provider === 'elevenlabs' && modelId === 'eleven_v3'
}

/** Le fournisseur choisi est utilisable (moteur local détecté ou clé ElevenLabs présente). */
export function isProviderConfigured(status: TtsStatus | null, provider: TtsProvider): boolean {
  return provider === 'local' ? !!status?.local.configured : !!status?.elevenLabsConfigured
}

export interface GenerationReadiness {
  provider: TtsProvider
  providerConfigured: boolean
  /** Une voix (ElevenLabs) ou un aperçu (local) est sélectionné. */
  hasIdentity: boolean
  text: string
  maxCharacters: number
  /** Droits sur la voix de référence, exigés pour le clonage local. */
  consentConfirmed: boolean
}

/** Toutes les conditions d'une génération sont réunies. */
export function canGenerateSpeech({
  provider,
  providerConfigured,
  hasIdentity,
  text,
  maxCharacters,
  consentConfirmed
}: GenerationReadiness): boolean {
  return providerConfigured
    && hasIdentity
    && !!text.trim()
    && text.length <= maxCharacters
    && (provider !== 'local' || consentConfirmed)
}
