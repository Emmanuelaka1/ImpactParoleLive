import { useMemo } from 'react'
import type { TtsProvider, TtsVoice, TtsVoiceSample } from '@shared/types'
import { useT } from '@/lib/i18n'
import { filterSamples, filterVoices } from './helpers'

/**
 * Choix du modèle vocal : aperçu importé (moteur local) ou voix ElevenLabs,
 * avec une recherche insensible aux accents. La recherche reste contrôlée par
 * l'écran, qui la vide au changement de fournisseur.
 */
export default function VoicePicker({
  provider,
  samples,
  voices,
  sampleId,
  voiceId,
  search,
  loading,
  elevenLabsConfigured,
  onSearchChange,
  onSelectSample,
  onSelectVoice,
  onImport
}: {
  provider: TtsProvider
  samples: TtsVoiceSample[]
  voices: TtsVoice[]
  sampleId: number | null
  voiceId: string
  search: string
  loading: boolean
  elevenLabsConfigured: boolean
  onSearchChange: (search: string) => void
  onSelectSample: (id: number) => void
  onSelectVoice: (id: string) => void
  onImport: () => void
}): JSX.Element {
  const t = useT()
  const filteredVoices = useMemo(() => filterVoices(voices, search), [search, voices])
  const filteredSamples = useMemo(() => filterSamples(samples, search), [search, samples])
  const searchLabel = provider === 'local' ? t('tts.searchLocalVoice') : t('tts.searchVoice')

  return (
    <>
      <div className="tts-section-head">
        <span>
          <i aria-hidden="true" className="ti ti-user-sound" /> {provider === 'local' ? t('tts.referenceVoice') : t('tts.voice')}
        </span>
        <span>{provider === 'local' ? samples.length : voices.length} {t('tts.available')}</span>
      </div>
      <label className="search tts-search">
        <i aria-hidden="true" className="ti ti-search" />
        <input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchLabel}
          aria-label={searchLabel}
        />
      </label>
      <div className="tts-voice-list" role="radiogroup" aria-label={t('tts.voice')}>
        {provider === 'local' && filteredSamples.map((sample) => (
          <button
            type="button"
            role="radio"
            aria-checked={sample.id === sampleId}
            className={`tts-voice-card${sample.id === sampleId ? ' on' : ''}`}
            key={sample.id}
            onClick={() => onSelectSample(sample.id)}
          >
            <span className="tts-voice-avatar">{sample.name.slice(0, 1).toUpperCase()}</span>
            <span>
              <strong>{sample.name}</strong>
              <small>{t('tts.localVoice')} · {sample.fileName}</small>
            </span>
            {sample.id === sampleId && <i aria-hidden="true" className="ti ti-check" />}
          </button>
        ))}
        {provider === 'elevenlabs' && filteredVoices.map((voice) => (
          <button
            type="button"
            role="radio"
            aria-checked={voice.id === voiceId}
            className={`tts-voice-card${voice.id === voiceId ? ' on' : ''}`}
            key={voice.id}
            onClick={() => onSelectVoice(voice.id)}
          >
            <span className="tts-voice-avatar">{voice.name.slice(0, 1).toUpperCase()}</span>
            <span>
              <strong>{voice.name}</strong>
              <small>{voice.description || voice.labels.accent || voice.category || t('tts.elevenVoice')}</small>
            </span>
            {voice.id === voiceId && <i aria-hidden="true" className="ti ti-check" />}
          </button>
        ))}
        {!loading && provider === 'local' && filteredSamples.length === 0 && (
          <div className="empty compact tts-inline-empty">
            <span>{t('tts.noLocalVoice')}</span>
            <button type="button" className="btn" onClick={onImport}>{t('tts.importSamples')}</button>
          </div>
        )}
        {!loading && provider === 'elevenlabs' && elevenLabsConfigured && filteredVoices.length === 0 && (
          <div className="empty compact">{t('tts.noVoice')}</div>
        )}
      </div>
    </>
  )
}
