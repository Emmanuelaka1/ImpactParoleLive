import type { TtsProvider, TtsVoiceSettings } from '@shared/types'
import { useT } from '@/lib/i18n'

function Slider({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
  display = `${Math.round(value * 100)} %`
}: {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (value: number) => void
  display?: string
}): JSX.Element {
  return (
    <label className="tts-slider">
      <span><b>{label}</b><output>{display}</output></span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

/** Réglages avancés : mêmes curseurs, libellés propres au moteur local ou à ElevenLabs. */
export default function AdvancedSettings({
  provider,
  settings,
  onPatch
}: {
  provider: TtsProvider
  settings: TtsVoiceSettings
  onPatch: (patch: Partial<TtsVoiceSettings>) => void
}): JSX.Element {
  const t = useT()
  return (
    <details className="tts-settings">
      <summary><i aria-hidden="true" className="ti ti-adjustments-horizontal" /> {t('tts.settings')}</summary>
      <div className="tts-settings-grid">
        <Slider
          label={provider === 'local' ? t('tts.localTemperature') : t('tts.stability')}
          value={settings.stability}
          onChange={(value) => onPatch({ stability: value })}
        />
        <Slider
          label={provider === 'local' ? t('tts.localFidelity') : t('tts.similarity')}
          value={settings.similarityBoost}
          onChange={(value) => onPatch({ similarityBoost: value })}
        />
        <Slider
          label={provider === 'local' ? t('tts.localExpression') : t('tts.style')}
          value={settings.style}
          onChange={(value) => onPatch({ style: value })}
        />
        {provider === 'elevenlabs' && (
          <Slider
            label={t('tts.speed')}
            value={settings.speed}
            min={0.7}
            max={1.2}
            step={0.01}
            display={`${settings.speed.toFixed(2)}×`}
            onChange={(value) => onPatch({ speed: value })}
          />
        )}
      </div>
      {provider === 'elevenlabs' && (
        <label className="tts-toggle">
          <input
            type="checkbox"
            checked={settings.speakerBoost}
            onChange={(event) => onPatch({ speakerBoost: event.target.checked })}
          />
          <span><strong>{t('tts.speakerBoost')}</strong><small>{t('tts.speakerBoostHint')}</small></span>
        </label>
      )}
    </details>
  )
}
