import { memo } from 'react'
import { useT } from '@/lib/i18n'
import { micStatusText } from './helpers'
import type { Microphone } from './useMicrophone'

/** Vumètre isolé : ses mises à jour (limitées par levelMeter) ne touchent que lui. */
const MicLevelMeter = memo(function MicLevelMeter({ level, label }: { level: number; label: string }): JSX.Element {
  return (
    <>
      <span className="micmeter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level}>
        <span style={{ width: `${level}%` }} />
      </span>
      <span className="micpct">{level}%</span>
    </>
  )
})

/**
 * Source micro : choix du périphérique, autorisation, relecture de la liste, test avec
 * vumètre et traitements (écho, bruit, gain). Verrouillé pendant une capture.
 */
export default function MicPanel({
  mic,
  captureBusy,
  onStartTest
}: {
  mic: Microphone
  /** Une capture (OpenAI ou direct) s'ouvre ou tient le micro. */
  captureBusy: boolean
  onStartTest: () => void
}): JSX.Element {
  const t = useT()
  const { prefs, updatePrefs, testing } = mic
  return (
    <div className="micpanel">
      <div className="microw">
        <label className="miclabel" htmlFor="audio-input-device">
          <i aria-hidden="true" className="ti ti-device-audio-tape" /> {t('audio.micSource')}
        </label>
        <select
          id="audio-input-device"
          className="fselect micselect"
          value={prefs.deviceId}
          disabled={captureBusy || testing}
          onChange={(e) => { mic.stopTest(); updatePrefs({ deviceId: e.target.value }) }}
        >
          <option value="">{t('audio.defaultMic')}</option>
          {mic.inputs.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
        </select>
        <button className="btn" type="button" onClick={() => void mic.refresh(true)} disabled={captureBusy || testing}>
          <i aria-hidden="true" className="ti ti-key" /> {t('audio.allowMic')}
        </button>
        <button className="btn" type="button" onClick={() => void mic.refresh(false)} disabled={captureBusy}>
          <i aria-hidden="true" className="ti ti-refresh" /> {t('audio.refreshMics')}
        </button>
        <button
          className={testing ? 'btn primary' : 'btn'}
          type="button"
          onClick={() => testing ? mic.stopTest() : onStartTest()}
          disabled={captureBusy}
        >
          <i aria-hidden="true" className={testing ? 'ti ti-player-stop' : 'ti ti-wave-sine'} /> {testing ? t('audio.stopTest') : t('audio.testMic')}
        </button>
      </div>
      <div className="microw micopts">
        <label>
          <input type="checkbox" checked={prefs.echoCancellation} onChange={(e) => updatePrefs({ echoCancellation: e.target.checked })} /> {t('audio.echoCancel')}
        </label>
        <label>
          <input type="checkbox" checked={prefs.noiseSuppression} onChange={(e) => updatePrefs({ noiseSuppression: e.target.checked })} /> {t('audio.noiseSuppression')}
        </label>
        <label>
          <input type="checkbox" checked={prefs.autoGainControl} onChange={(e) => updatePrefs({ autoGainControl: e.target.checked })} /> {t('audio.autoGain')}
        </label>
        <div className="mic-level-row">
          <span className={`micstatus ${mic.status}`}><i aria-hidden="true" className="ti ti-point-filled" /> {micStatusText(t, mic.status)}</span>
          <MicLevelMeter level={mic.level} label={t('audio.micLevel')} />
        </div>
      </div>
      {mic.error && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {mic.error}</div>}
    </div>
  )
}
