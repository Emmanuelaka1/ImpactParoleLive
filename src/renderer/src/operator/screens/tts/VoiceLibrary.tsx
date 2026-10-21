import { useContext } from 'react'
import type { TtsGeneration, TtsVoiceSample } from '@shared/types'
import { LangContext, useT } from '@/lib/i18n'
import { formatDateTime } from '@/lib/dateTime'
import { tabListKeyDown } from '@/lib/ariaTabs'
import EmptyState from '../../EmptyState'
import { LIBRARY_TABS, type LibraryTab } from './helpers'

/** Bibliothèque vocale : aperçus importés et discours générés, en onglets ARIA. */
export default function VoiceLibrary({
  tab,
  onTabChange,
  samples,
  history,
  sampleId,
  importing,
  onImport,
  onUseSample,
  onRemoveSample,
  onExport,
  onRemoveGeneration
}: {
  tab: LibraryTab
  onTabChange: (tab: LibraryTab) => void
  samples: TtsVoiceSample[]
  history: TtsGeneration[]
  sampleId: number | null
  importing: boolean
  onImport: () => void
  onUseSample: (sample: TtsVoiceSample) => void
  onRemoveSample: (sample: TtsVoiceSample) => void
  onExport: (generation: TtsGeneration) => void
  onRemoveGeneration: (generation: TtsGeneration) => void
}): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  return (
    <section className="card tts-library-card">
      <div className="ch tts-library-head">
        <span><i aria-hidden="true" className="ti ti-library" /> {t('tts.library')}</span>
        <span
          className="seg"
          role="tablist"
          aria-label={t('tts.library')}
          onKeyDown={tabListKeyDown(LIBRARY_TABS, tab, onTabChange, (value) => `tts-tab-${value}`)}
        >
          {LIBRARY_TABS.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`tts-tab-${value}`}
              aria-controls={`tts-panel-${value}`}
              aria-selected={tab === value}
              tabIndex={tab === value ? 0 : -1}
              className={tab === value ? 'on' : ''}
              onClick={() => onTabChange(value)}
            >
              {t(`tts.${value}`)} <b>{value === 'samples' ? samples.length : history.length}</b>
            </button>
          ))}
        </span>
      </div>

      <div className="tts-library-panel" role="tabpanel" id={`tts-panel-${tab}`} aria-labelledby={`tts-tab-${tab}`}>
        {tab === 'samples' && (
          <>
            <div className="tts-sample-intro">
              <span><i aria-hidden="true" className="ti ti-lock" /></span>
              <div>
                <strong>{t('tts.privateSamples')}</strong>
                <p>{t('tts.sampleExplanation')}</p>
              </div>
              <button type="button" className="btn" disabled={importing} onClick={onImport}>
                <i aria-hidden="true" className={`ti ${importing ? 'ti-loader-2' : 'ti-upload'}`} />
                {t('tts.importSamples')}
              </button>
            </div>
            {samples.length === 0 ? (
              <EmptyState icon="ti-headphones-off" title={t('tts.noSampleTitle')} description={t('tts.noSample')} fill />
            ) : (
              <div className="tts-library-list">
                {samples.map((sample) => (
                  <article className={`tts-audio-item${sample.id === sampleId ? ' selected' : ''}`} key={sample.id}>
                    <div className="tts-audio-meta">
                      <span className="tts-voice-avatar">{sample.name.slice(0, 1).toUpperCase()}</span>
                      <span>
                        <strong>{sample.name}</strong>
                        <small>{t('tts.localVoice')} · {sample.fileName}</small>
                      </span>
                      <button
                        className="btn icon-only"
                        type="button"
                        aria-label={t('tts.useModel')}
                        title={t('tts.useModel')}
                        onClick={() => onUseSample(sample)}
                      >
                        <i aria-hidden="true" className="ti ti-sparkles" />
                      </button>
                      <button
                        className="btn danger icon-only"
                        type="button"
                        aria-label={t('tts.removeSample')}
                        title={t('tts.removeSample')}
                        onClick={() => onRemoveSample(sample)}
                      >
                        <i aria-hidden="true" className="ti ti-trash" />
                      </button>
                    </div>
                    <audio controls preload="metadata" src={sample.src} />
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'history' && (
          history.length === 0 ? (
            <EmptyState icon="ti-wave-sine" title={t('tts.noHistoryTitle')} description={t('tts.noHistory')} fill />
          ) : (
            <div className="tts-library-list">
              {history.map((generation) => (
                <article className="tts-audio-item" key={generation.id}>
                  <div className="tts-audio-meta">
                    <span className="tts-voice-avatar"><i aria-hidden="true" className="ti ti-volume" /></span>
                    <span>
                      <strong>{generation.voiceName}</strong>
                      <small>
                        {generation.provider === 'local' ? t('tts.providerLocal') : 'ElevenLabs'}
                        {' · '}{t(`tts.model.${generation.modelId}.name`)}
                        {' · '}{generation.settings.speed.toFixed(2)}×
                        {' · '}<time dateTime={generation.createdAt}>{formatDateTime(generation.createdAt, lang)}</time>
                      </small>
                    </span>
                    <button
                      className="btn icon-only"
                      type="button"
                      aria-label={t('tts.export')}
                      title={t('tts.export')}
                      onClick={() => onExport(generation)}
                    >
                      <i aria-hidden="true" className="ti ti-download" />
                    </button>
                    <button
                      className="btn danger icon-only"
                      type="button"
                      aria-label={t('tts.removeGeneration')}
                      title={t('tts.removeGeneration')}
                      onClick={() => onRemoveGeneration(generation)}
                    >
                      <i aria-hidden="true" className="ti ti-trash" />
                    </button>
                  </div>
                  <p className="tts-generation-text">{generation.text}</p>
                  <audio controls preload="metadata" src={generation.src} />
                </article>
              ))}
            </div>
          )
        )}
      </div>
    </section>
  )
}
