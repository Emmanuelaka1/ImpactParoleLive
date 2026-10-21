import type { TtsProvider, TtsStatus } from '@shared/types'
import { useT } from '@/lib/i18n'

/**
 * En-tête de la carte de composition : état du fournisseur, choix moteur local /
 * ElevenLabs, chargement et marche à suivre quand le fournisseur n'est pas prêt.
 */
export default function ProviderPanel({
  status,
  provider,
  providerConfigured,
  loading,
  checkingEngine,
  onChoose,
  onRefreshEngine
}: {
  status: TtsStatus | null
  provider: TtsProvider
  providerConfigured: boolean
  loading: boolean
  checkingEngine: boolean
  onChoose: (provider: TtsProvider) => void
  onRefreshEngine: () => void
}): JSX.Element {
  const t = useT()
  return (
    <>
      <div className="ch">
        <span><i aria-hidden="true" className="ti ti-wave-sine" /> {t('tts.title')}</span>
        {status && (
          <span className={`tts-provider ${providerConfigured ? 'ready' : 'missing'}`}>
            <i aria-hidden="true" className={`ti ${provider === 'local' ? 'ti-device-desktop' : 'ti-cloud'}`} />
            {provider === 'local'
              ? (status.local.configured ? `${t('tts.localReady')} · ${status.local.device.toUpperCase()}` : t('tts.localMissing'))
              : (status.elevenLabsConfigured ? 'ElevenLabs' : t('tts.notConfigured'))}
          </span>
        )}
      </div>

      <div className="seg tts-provider-switch" role="group" aria-label={t('tts.provider')}>
        <button
          type="button"
          aria-pressed={provider === 'local'}
          className={provider === 'local' ? 'on' : ''}
          onClick={() => onChoose('local')}
        >
          <i aria-hidden="true" className="ti ti-cpu" /> {t('tts.providerLocal')}
        </button>
        <button
          type="button"
          aria-pressed={provider === 'elevenlabs'}
          className={provider === 'elevenlabs' ? 'on' : ''}
          onClick={() => onChoose('elevenlabs')}
        >
          <i aria-hidden="true" className="ti ti-cloud" /> ElevenLabs
        </button>
      </div>

      {loading && <div className="tts-loading"><i aria-hidden="true" className="ti ti-loader-2" /> {t('tts.loading')}</div>}
      {!loading && provider === 'local' && !status?.local.configured && (
        <div className="flashline warn tts-config-note tts-local-setup">
          <i aria-hidden="true" className="ti ti-package" />
          <span>
            <strong>{t('tts.localEngineMissing')}</strong>
            {t('tts.localInstallHint')} <code>npm run tts:local:setup</code>
          </span>
          <button type="button" className="btn" disabled={checkingEngine} onClick={onRefreshEngine}>
            <i aria-hidden="true" className={`ti ${checkingEngine ? 'ti-loader-2' : 'ti-refresh'}`} />
            {t('tts.checkEngine')}
          </button>
        </div>
      )}
      {!loading && provider === 'elevenlabs' && !status?.elevenLabsConfigured && (
        <div className="flashline warn tts-config-note">
          <i aria-hidden="true" className="ti ti-key" />
          <span><strong>{t('tts.keyMissing')}</strong>{t('tts.keyHint')}</span>
        </div>
      )}
    </>
  )
}
