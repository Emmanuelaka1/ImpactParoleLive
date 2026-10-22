import { useState } from 'react'
import type { TtsProvider, TtsVoiceSettings } from '@shared/types'
import { DEFAULT_LOCAL_TTS_SPEED, DEFAULT_TTS_SETTINGS } from '@shared/tts'
import { useT } from '@/lib/i18n'
import AdvancedSettings from './tts/AdvancedSettings'
import ProviderPanel from './tts/ProviderPanel'
import SpeedControl from './tts/SpeedControl'
import TextEnhancer from './tts/TextEnhancer'
import VoiceLibrary from './tts/VoiceLibrary'
import VoicePicker from './tts/VoicePicker'
import { canGenerateSpeech, hasBracketDirections, supportsAudioTags } from './tts/helpers'
import { useTextEnhancer } from './tts/useTextEnhancer'
import { useTtsEngine } from './tts/useTtsEngine'
import { LiveStatus } from '../LiveStatus'

/**
 * Synthèse vocale : moteur local (clonage d'un aperçu importé, avec droits confirmés)
 * ou ElevenLabs. Le texte peut être amélioré par l'IA avant la génération ; chaque
 * discours généré rejoint la bibliothèque.
 */
export default function TTSScreen(): JSX.Element {
  const t = useT()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const engine = useTtsEngine({ t, setError, setNotice })
  const { status, provider } = engine
  const [settingsByProvider, setSettingsByProvider] = useState<Record<TtsProvider, TtsVoiceSettings>>({
    local: { ...DEFAULT_TTS_SETTINGS, speed: DEFAULT_LOCAL_TTS_SPEED },
    elevenlabs: { ...DEFAULT_TTS_SETTINGS }
  })
  const [language, setLanguage] = useState<'fr' | 'en'>('fr')
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [voiceSearch, setVoiceSearch] = useState('')
  const selectedModel = engine.providerModels.find((model) => model.id === engine.modelId)
  const maxCharacters = selectedModel?.maxCharacters ?? 2_000
  const aiConfigured = !!engine.aiStatus?.configured
  const enhancer = useTextEnhancer({
    initialText: () => t('tts.defaultText'),
    language,
    provider,
    modelId: engine.modelId,
    maxCharacters,
    aiConfigured,
    busy: engine.busy,
    t,
    setError,
    setNotice
  })
  const { text } = enhancer
  const settings = settingsByProvider[provider]
  const canGenerate = canGenerateSpeech({
    provider,
    providerConfigured: engine.providerConfigured,
    hasIdentity: !!engine.selectedIdentity,
    text,
    maxCharacters,
    consentConfirmed
  })

  const patchSettings = (patch: Partial<TtsVoiceSettings>): void =>
    setSettingsByProvider((current) => ({
      ...current,
      [provider]: { ...current[provider], ...patch }
    }))

  const chooseProvider = (next: TtsProvider): void => {
    engine.selectProvider(next)
    setVoiceSearch('')
    enhancer.dismiss()
    setError('')
    setNotice('')
  }

  const generate = async (): Promise<void> => {
    if (!canGenerate) return
    await engine.generate({ text, settings, language, consentConfirmed })
  }

  return (
    <div className="grid2 tts-screen">
      <section className="card tts-compose-card">
        <ProviderPanel
          status={status}
          provider={provider}
          providerConfigured={engine.providerConfigured}
          loading={engine.loading}
          checkingEngine={engine.checkingEngine}
          onChoose={chooseProvider}
          onRefreshEngine={() => void engine.refreshEngine()}
        />
        {error && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {error}</div>}
        <LiveStatus className="flashline success">{notice && <><i aria-hidden="true" className="ti ti-check" /> {notice}</>}</LiveStatus>

        <TextEnhancer
          enhancer={enhancer}
          aiConfigured={aiConfigured}
          textModel={engine.aiStatus?.textModel}
          maxCharacters={maxCharacters}
        />

        {hasBracketDirections(text) && !supportsAudioTags(provider, engine.modelId) && (
          <div className="flashline warn tts-tag-warning">
            <i aria-hidden="true" className="ti ti-alert-triangle" />
            <span><strong>{t('tts.tagsUnsupported')}</strong>{t('tts.tagsUnsupportedHint')}</span>
          </div>
        )}

        <VoicePicker
          provider={provider}
          samples={engine.samples}
          voices={engine.voices}
          sampleId={engine.sampleId}
          voiceId={engine.voiceId}
          search={voiceSearch}
          loading={engine.loading}
          elevenLabsConfigured={!!status?.elevenLabsConfigured}
          onSearchChange={setVoiceSearch}
          onSelectSample={engine.setSampleId}
          onSelectVoice={engine.setVoiceId}
          onImport={() => void engine.importSamples()}
        />

        {provider === 'local' && (
          <>
            <label className="tts-language">
              <span><i aria-hidden="true" className="ti ti-language" /> {t('tts.language')}</span>
              <select
                value={language}
                onChange={(event) => {
                  setLanguage(event.target.value === 'en' ? 'en' : 'fr')
                  enhancer.dismiss()
                }}
              >
                <option value="fr">{t('tts.lang.fr')}</option>
                <option value="en">{t('tts.lang.en')}</option>
              </select>
            </label>
            <SpeedControl
              value={settings.speed}
              onChange={(speed) => patchSettings({ speed })}
            />
          </>
        )}

        <div className="tts-section-head"><span><i aria-hidden="true" className="ti ti-cpu" /> {t('tts.model')}</span></div>
        <div className="tts-models">
          {engine.providerModels.map((model) => (
            <button
              type="button"
              key={model.id}
              aria-pressed={model.id === engine.modelId}
              className={model.id === engine.modelId ? 'on' : ''}
              onClick={() => {
                engine.setModelId(model.id)
                enhancer.dismiss()
              }}
            >
              <strong>{t(`tts.model.${model.id}.name`)}</strong>
              <small>{t(`tts.model.${model.id}.description`)}</small>
            </button>
          ))}
        </div>

        <AdvancedSettings provider={provider} settings={settings} onPatch={patchSettings} />

        {provider === 'local' && (
          <label className="tts-consent">
            <input
              type="checkbox"
              checked={consentConfirmed}
              onChange={(event) => setConsentConfirmed(event.target.checked)}
            />
            <span>
              <strong>{t('tts.rightsConfirm')}</strong>
              <small>{t('tts.rightsHint')}</small>
            </span>
          </label>
        )}

        <div className="tts-generate-row">
          <p>
            <i aria-hidden="true" className="ti ti-shield-lock" />
            {provider === 'local' ? t('tts.localPrivacy') : t('tts.privacy')}
          </p>
          <button
            type="button"
            className="btn primary"
            disabled={engine.busy || enhancer.enhancing || !canGenerate}
            onClick={() => void generate()}
          >
            <i aria-hidden="true" className={`ti ${engine.busy ? 'ti-loader-2' : 'ti-player-play'}`} />
            {engine.busy
              ? (provider === 'local' ? t('tts.localGenerating') : t('tts.generating'))
              : (provider === 'local' ? t('tts.generateLocal') : t('tts.generate'))}
          </button>
        </div>
      </section>

      <VoiceLibrary
        tab={engine.tab}
        onTabChange={engine.setTab}
        samples={engine.samples}
        history={engine.history}
        sampleId={engine.sampleId}
        importing={engine.importing}
        onImport={() => void engine.importSamples()}
        onUseSample={(sample) => {
          chooseProvider('local')
          engine.setSampleId(sample.id)
        }}
        onRemoveSample={(sample) => void engine.removeSample(sample)}
        onExport={(generation) => void engine.exportGeneration(generation)}
        onRemoveGeneration={(generation) => void engine.removeGeneration(generation)}
      />
    </div>
  )
}
