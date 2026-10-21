import { DEFAULT_LOCAL_TTS_SPEED } from '@shared/tts'
import { useT } from '@/lib/i18n'
import { LOCAL_SPEED_PRESETS, sameSpeed, speedDurationChange } from './helpers'

/** Débit de parole du moteur local : préréglages, curseur fin et effet sur la durée lue. */
export default function SpeedControl({
  value,
  onChange
}: {
  value: number
  onChange: (value: number) => void
}): JSX.Element {
  const t = useT()
  const duration = speedDurationChange(value)
  const durationLabel = duration.kind === 'same'
    ? t('tts.speedOriginalDuration')
    : `${duration.percent} % ${duration.kind === 'longer' ? t('tts.speedLonger') : t('tts.speedShorter')}`

  return (
    <section className="tts-speed-control" aria-labelledby="tts-speed-title">
      <div className="tts-speed-head">
        <span>
          <i aria-hidden="true" className="ti ti-gauge" />
          <span><strong id="tts-speed-title">{t('tts.speechRate')}</strong><small>{t('tts.speedPitchHint')}</small></span>
        </span>
        <output aria-live="polite">{value.toFixed(2)}×</output>
      </div>
      <div className="tts-speed-presets" role="group" aria-label={t('tts.speedPresets')}>
        {LOCAL_SPEED_PRESETS.map((preset) => (
          <button
            type="button"
            key={preset.value}
            className={sameSpeed(value, preset.value) ? 'on' : ''}
            aria-pressed={sameSpeed(value, preset.value)}
            onClick={() => onChange(preset.value)}
          >
            {t(preset.key)}
            {preset.value === DEFAULT_LOCAL_TTS_SPEED && <small>{t('tts.recommended')}</small>}
          </button>
        ))}
      </div>
      <label className="tts-speed-range">
        <span className="sr-only">{t('tts.speechRate')}</span>
        <input
          type="range"
          min={0.7}
          max={1.2}
          step={0.01}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </label>
      <p><i aria-hidden="true" className="ti ti-clock" /> {t('tts.estimatedDuration')} <strong>{durationLabel}</strong></p>
    </section>
  )
}
