import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ActionResult,
  AiStatus,
  AiTtsEnhanceResult,
  TtsGeneration,
  TtsModelId,
  TtsProvider,
  TtsStatus,
  TtsVoice,
  TtsVoiceSample,
  TtsVoiceSettings
} from '@shared/types'
import {
  DEFAULT_LOCAL_TTS_MODEL,
  DEFAULT_LOCAL_TTS_SPEED,
  DEFAULT_TTS_SETTINGS,
  MAX_AI_TTS_TEXT_CHARACTERS
} from '@shared/tts'
import { api } from '@/lib/api'
import { LangContext, useT } from '@/lib/i18n'
import { formatDateTime } from '@/lib/dateTime'
import { tabListKeyDown } from '@/lib/ariaTabs'
import EmptyState from '../EmptyState'

const LIBRARY_TABS = ['samples', 'history'] as const
type LibraryTab = typeof LIBRARY_TABS[number]

const LOCAL_SPEED_PRESETS = [
  { value: 0.7, key: 'tts.speedSlow' },
  { value: DEFAULT_LOCAL_TTS_SPEED, key: 'tts.speedCalm' },
  { value: 1, key: 'tts.speedNormal' },
  { value: 1.1, key: 'tts.speedFast' }
] as const

function normalized(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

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

function SpeechSpeedControl({
  value,
  onChange
}: {
  value: number
  onChange: (value: number) => void
}): JSX.Element {
  const t = useT()
  const durationDelta = Math.round(Math.abs((1 / value - 1) * 100))
  const durationLabel = Math.abs(value - 1) < 0.005
    ? t('tts.speedOriginalDuration')
    : `${durationDelta} % ${value < 1 ? t('tts.speedLonger') : t('tts.speedShorter')}`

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
            className={Math.abs(value - preset.value) < 0.005 ? 'on' : ''}
            aria-pressed={Math.abs(value - preset.value) < 0.005}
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

/** Proposition d'amélioration IA, à appliquer ou écarter par l'opérateur. */
function TtsEnhancementPreview({
  enhancement,
  onCancel,
  onApply
}: {
  enhancement: AiTtsEnhanceResult
  onCancel: () => void
  onApply: () => void
}): JSX.Element {
  const t = useT()
  return (
    <section className="tts-enhancement-panel" aria-live="polite">
      <div className="tts-enhancement-head">
        <span>
          <i aria-hidden="true" className="ti ti-sparkles" />
          <span>
            <strong>{t('tts.enhancementPreview')}</strong>
            <small>{enhancement.summary}</small>
          </span>
        </span>
        <span className={`tts-enhancement-mode ${enhancement.mode}`}>
          {enhancement.mode === 'audio_tags' ? t('tts.audioTagsMode') : t('tts.localProsodyMode')}
        </span>
      </div>
      {enhancement.tags.length > 0 && (
        <div className="tts-enhancement-tags" role="group" aria-label={t('tts.addedTags')}>
          {enhancement.tags.map((tag, index) => <code key={`${tag}-${index}`}>{tag}</code>)}
        </div>
      )}
      <pre>{enhancement.text}</pre>
      <p><i aria-hidden="true" className="ti ti-shield-lock" /> {t('tts.enhancePrivacy')}</p>
      <div className="tts-enhancement-actions">
        <button type="button" className="btn" onClick={onCancel}>
          {t('tts.cancelEnhancement')}
        </button>
        <button type="button" className="btn primary" onClick={onApply}>
          <i aria-hidden="true" className="ti ti-check" /> {t('tts.applyEnhancement')}
        </button>
      </div>
    </section>
  )
}

/** Réglages avancés : mêmes curseurs, libellés propres au moteur local ou à ElevenLabs. */
function TtsAdvancedSettings({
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

/** Bibliothèque vocale : aperçus importés et discours générés, en onglets ARIA. */
function TtsLibrary({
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
                      <button className="btn danger icon-only" type="button" aria-label={t('tts.removeSample')} title={t('tts.removeSample')} onClick={() => onRemoveSample(sample)}>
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
                    <button className="btn icon-only" type="button" aria-label={t('tts.export')} title={t('tts.export')} onClick={() => onExport(generation)}>
                      <i aria-hidden="true" className="ti ti-download" />
                    </button>
                    <button className="btn danger icon-only" type="button" aria-label={t('tts.removeGeneration')} title={t('tts.removeGeneration')} onClick={() => onRemoveGeneration(generation)}>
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

export default function TTSScreen(): JSX.Element {
  const t = useT()
  const [status, setStatus] = useState<TtsStatus | null>(null)
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null)
  const [voices, setVoices] = useState<TtsVoice[]>([])
  const [samples, setSamples] = useState<TtsVoiceSample[]>([])
  const [history, setHistory] = useState<TtsGeneration[]>([])
  const [provider, setProvider] = useState<TtsProvider>('local')
  const [voiceId, setVoiceId] = useState('')
  const [sampleId, setSampleId] = useState<number | null>(null)
  const [modelId, setModelId] = useState<TtsModelId>(DEFAULT_LOCAL_TTS_MODEL)
  const [settingsByProvider, setSettingsByProvider] = useState<Record<TtsProvider, TtsVoiceSettings>>({
    local: { ...DEFAULT_TTS_SETTINGS, speed: DEFAULT_LOCAL_TTS_SPEED },
    elevenlabs: { ...DEFAULT_TTS_SETTINGS }
  })
  const [language, setLanguage] = useState<'fr' | 'en'>('fr')
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [text, setText] = useState(() => t('tts.defaultText'))
  const [voiceSearch, setVoiceSearch] = useState('')
  const [tab, setTab] = useState<LibraryTab>('samples')
  const [loading, setLoading] = useState(true)
  const [checkingEngine, setCheckingEngine] = useState(false)
  const [busy, setBusy] = useState(false)
  const [enhancing, setEnhancing] = useState(false)
  const [enhancement, setEnhancement] = useState<AiTtsEnhanceResult | null>(null)
  const [previousText, setPreviousText] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const enhancementAttempt = useRef(0)

  // A response belongs to the exact text and synthesis settings it improved.
  // Editing while it runs also releases the UI for a new request.
  useEffect(() => {
    enhancementAttempt.current += 1
    setEnhancement(null)
    setEnhancing(false)
    return () => { enhancementAttempt.current += 1 }
  }, [text, language, provider, modelId])

  useEffect(() => {
    let active = true
    void api.ai.status()
      .then((nextAiStatus) => { if (active) setAiStatus(nextAiStatus) })
      .catch(() => { if (active) setAiStatus(null) })
    void (async () => {
      try {
        const [nextStatus, nextSamples, nextHistory] = await Promise.all([
          api.tts.status(),
          api.tts.samples(),
          api.tts.history(100)
        ])
        if (!active) return
        setStatus(nextStatus)
        setProvider(nextStatus.defaultProvider)
        setModelId(nextStatus.defaultModel)
        setSamples(nextSamples)
        setSampleId(nextSamples[0]?.id ?? null)
        setHistory(nextHistory)
        if (nextStatus.elevenLabsConfigured) {
          const nextVoices = await api.tts.voices()
          if (!active) return
          setVoices(nextVoices)
          setVoiceId(nextVoices[0]?.id ?? '')
        }
      } catch (caught) {
        if (active) setError((caught as Error).message)
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [])

  const selectedVoice = voices.find((voice) => voice.id === voiceId) ?? null
  const selectedSample = samples.find((sample) => sample.id === sampleId) ?? null
  const query = normalized(voiceSearch.trim())
  const filteredVoices = useMemo(() => {
    if (!query) return voices
    return voices.filter((voice) => {
      const labels = Object.values(voice.labels).join(' ')
      return normalized(`${voice.name} ${voice.description ?? ''} ${labels}`).includes(query)
    })
  }, [query, voices])
  const filteredSamples = useMemo(() => {
    if (!query) return samples
    return samples.filter((sample) => normalized(`${sample.name} ${sample.fileName}`).includes(query))
  }, [query, samples])
  const providerModels = status?.models.filter((model) => model.provider === provider) ?? []
  const selectedModel = providerModels.find((model) => model.id === modelId)
  const settings = settingsByProvider[provider]
  const maxCharacters = selectedModel?.maxCharacters ?? 2_000
  const overLimit = text.length > maxCharacters
  const aiTextTooLong = text.length > MAX_AI_TTS_TEXT_CHARACTERS
  const aiConfigured = !!aiStatus?.configured
  const modelSupportsAudioTags = provider === 'elevenlabs' && modelId === 'eleven_v3'
  const hasBracketDirections = /\[[^\]\r\n]{2,40}\]/.test(text)
  const providerConfigured = provider === 'local'
    ? !!status?.local.configured
    : !!status?.elevenLabsConfigured
  const selectedIdentity = provider === 'local' ? selectedSample : selectedVoice
  const canGenerate = providerConfigured
    && !!selectedIdentity
    && !!text.trim()
    && !overLimit
    && (provider !== 'local' || consentConfirmed)

  const patchSettings = (patch: Partial<TtsVoiceSettings>): void =>
    setSettingsByProvider((current) => ({
      ...current,
      [provider]: { ...current[provider], ...patch }
    }))

  const chooseProvider = (next: TtsProvider): void => {
    setProvider(next)
    setVoiceSearch('')
    setEnhancement(null)
    setError('')
    setNotice('')
    const firstModel = status?.models.find((model) => model.provider === next)
    if (firstModel) setModelId(firstModel.id)
  }

  const refreshEngine = async (): Promise<void> => {
    setCheckingEngine(true)
    setError('')
    try {
      // Actualisation explicite : ignore le statut du moteur local mis en cache par le main.
      const next = await api.tts.status(true)
      setStatus(next)
      setNotice(next.local.configured ? t('tts.localDetected') : next.local.message)
    } catch (caught) {
      setError((caught as Error).message)
    } finally {
      setCheckingEngine(false)
    }
  }

  const generate = async (): Promise<void> => {
    if (!selectedIdentity || !canGenerate) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const item = await api.tts.generate({
        provider,
        text,
        voiceId: provider === 'local' ? `local:${selectedSample?.id ?? ''}` : selectedVoice?.id ?? '',
        voiceName: selectedIdentity.name,
        modelId,
        settings,
        sampleId: selectedSample?.id,
        language,
        consentConfirmed
      })
      setHistory((current) => [item, ...current.filter((candidate) => candidate.id !== item.id)])
      setTab('history')
      setNotice(t('tts.generated'))
    } catch (caught) {
      setError((caught as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const improveText = async (): Promise<void> => {
    if (!aiConfigured || !text.trim() || aiTextTooLong || enhancing || busy) return
    const attempt = ++enhancementAttempt.current
    setEnhancing(true)
    setEnhancement(null)
    setError('')
    setNotice('')
    try {
      const result = await api.ai.enhanceTtsText({
        text,
        language,
        provider,
        modelId,
        maxCharacters
      })
      if (attempt === enhancementAttempt.current) setEnhancement(result)
    } catch (caught) {
      if (attempt === enhancementAttempt.current) setError((caught as Error).message)
    } finally {
      if (attempt === enhancementAttempt.current) setEnhancing(false)
    }
  }

  const applyEnhancement = (): void => {
    if (!enhancement) return
    setPreviousText(text)
    setText(enhancement.text)
    setEnhancement(null)
    setNotice(t('tts.enhancementApplied'))
  }

  const undoEnhancement = (): void => {
    if (previousText == null) return
    setText(previousText)
    setPreviousText(null)
    setNotice(t('tts.enhancementUndone'))
  }

  const importSamples = async (): Promise<void> => {
    setImporting(true)
    setError('')
    try {
      const added = await api.tts.importSamples()
      if (added.length) {
        setSamples((current) => [...added, ...current])
        setSampleId((current) => current ?? added[0]?.id ?? null)
        setTab('samples')
        setNotice(t('tts.samplesImported'))
      }
    } catch (caught) {
      setError((caught as Error).message)
    } finally {
      setImporting(false)
    }
  }

  const removeSample = async (sample: TtsVoiceSample): Promise<void> => {
    if (!window.confirm(t('tts.removeSampleConfirm'))) return
    setError('')
    setNotice('')
    try {
      if (await api.tts.removeSample(sample.id)) {
        setSamples((current) => current.filter((candidate) => candidate.id !== sample.id))
        setSampleId((current) => current === sample.id ? null : current)
      }
    } catch (caught) {
      setError((caught as Error).message)
    }
  }

  const removeGeneration = async (generation: TtsGeneration): Promise<void> => {
    if (!window.confirm(t('tts.removeGenerationConfirm'))) return
    setError('')
    setNotice('')
    try {
      if (await api.tts.remove(generation.id)) {
        setHistory((current) => current.filter((candidate) => candidate.id !== generation.id))
      }
    } catch (caught) {
      setError((caught as Error).message)
    }
  }

  const exportGeneration = async (generation: TtsGeneration): Promise<void> => {
    setError('')
    setNotice('')
    try {
      // Un échec n'est pas un succès ; une boîte de dialogue annulée (`canceled`) ne dit rien.
      const result: ActionResult = await api.tts.export(generation.id)
      if (result.ok) setNotice(result.message)
      else if (!result.canceled) setError(result.message)
    } catch (caught) {
      setError((caught as Error).message)
    }
  }

  return (
    <div className="grid2 tts-screen">
      <section className="card tts-compose-card">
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
          <button type="button" aria-pressed={provider === 'local'} className={provider === 'local' ? 'on' : ''} onClick={() => chooseProvider('local')}>
            <i aria-hidden="true" className="ti ti-cpu" /> {t('tts.providerLocal')}
          </button>
          <button type="button" aria-pressed={provider === 'elevenlabs'} className={provider === 'elevenlabs' ? 'on' : ''} onClick={() => chooseProvider('elevenlabs')}>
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
            <button type="button" className="btn" disabled={checkingEngine} onClick={() => void refreshEngine()}>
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
        {error && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {error}</div>}
        {notice && <div className="flashline success" role="status"><i aria-hidden="true" className="ti ti-check" /> {notice}</div>}

        <div className="tts-field">
          <div className="tts-text-head">
            <label htmlFor="tts-source-text">{t('tts.text')}</label>
            <div className="tts-text-actions">
              {previousText != null && (
                <button type="button" className="btn" onClick={undoEnhancement}>
                  <i aria-hidden="true" className="ti ti-arrow-back-up" /> {t('tts.undoEnhancement')}
                </button>
              )}
              <button
                type="button"
                className="btn tts-enhance-button"
                disabled={busy || enhancing || !aiConfigured || !text.trim() || aiTextTooLong}
                title={!aiConfigured ? t('tts.aiMissingHint') : t('tts.enhancePrivacy')}
                onClick={() => void improveText()}
              >
                <i aria-hidden="true" className={`ti ${enhancing ? 'ti-loader-2' : 'ti-sparkles'}`} />
                {enhancing ? t('tts.enhancing') : t('tts.enhanceText')}
              </button>
            </div>
          </div>
          <textarea
            id="tts-source-text"
            className="ftext tts-text"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setEnhancement(null)
              setPreviousText(null)
            }}
            placeholder={t('tts.textPlaceholder')}
          />
          <div className="tts-text-meta">
            <span className={`tts-ai-state ${aiConfigured ? 'ready' : 'missing'}`}>
              <i aria-hidden="true" className={`ti ${aiConfigured ? 'ti-sparkles' : 'ti-plug-off'}`} />
              {aiConfigured ? `${t('tts.aiReady')} · ${aiStatus?.textModel}` : t('tts.aiMissing')}
            </span>
            <small className={overLimit ? 'over' : ''}>
              {text.length.toLocaleString()} / {maxCharacters.toLocaleString()} {t('tts.characters')}
            </small>
          </div>
          {aiTextTooLong && <p className="tts-ai-limit">{t('tts.aiTextLimit')}</p>}
        </div>

        {enhancement && (
          <TtsEnhancementPreview
            enhancement={enhancement}
            onCancel={() => setEnhancement(null)}
            onApply={applyEnhancement}
          />
        )}

        {hasBracketDirections && !modelSupportsAudioTags && (
          <div className="flashline warn tts-tag-warning">
            <i aria-hidden="true" className="ti ti-alert-triangle" />
            <span><strong>{t('tts.tagsUnsupported')}</strong>{t('tts.tagsUnsupportedHint')}</span>
          </div>
        )}

        <div className="tts-section-head">
          <span><i aria-hidden="true" className="ti ti-user-sound" /> {provider === 'local' ? t('tts.referenceVoice') : t('tts.voice')}</span>
          <span>{provider === 'local' ? samples.length : voices.length} {t('tts.available')}</span>
        </div>
        <label className="search tts-search">
          <i aria-hidden="true" className="ti ti-search" />
          <input
            value={voiceSearch}
            onChange={(event) => setVoiceSearch(event.target.value)}
            placeholder={provider === 'local' ? t('tts.searchLocalVoice') : t('tts.searchVoice')}
            aria-label={provider === 'local' ? t('tts.searchLocalVoice') : t('tts.searchVoice')}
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
              onClick={() => setSampleId(sample.id)}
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
              onClick={() => setVoiceId(voice.id)}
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
              <button type="button" className="btn" onClick={() => void importSamples()}>{t('tts.importSamples')}</button>
            </div>
          )}
          {!loading && provider === 'elevenlabs' && status?.elevenLabsConfigured && filteredVoices.length === 0 && (
            <div className="empty compact">{t('tts.noVoice')}</div>
          )}
        </div>

        {provider === 'local' && (
          <>
            <label className="tts-language">
              <span><i aria-hidden="true" className="ti ti-language" /> {t('tts.language')}</span>
              <select
                value={language}
                onChange={(event) => {
                  setLanguage(event.target.value === 'en' ? 'en' : 'fr')
                  setEnhancement(null)
                }}
              >
                <option value="fr">{t('tts.lang.fr')}</option>
                <option value="en">{t('tts.lang.en')}</option>
              </select>
            </label>
            <SpeechSpeedControl
              value={settings.speed}
              onChange={(speed) => patchSettings({ speed })}
            />
          </>
        )}

        <div className="tts-section-head"><span><i aria-hidden="true" className="ti ti-cpu" /> {t('tts.model')}</span></div>
        <div className="tts-models">
          {providerModels.map((model) => (
            <button
              type="button"
              key={model.id}
              aria-pressed={model.id === modelId}
              className={model.id === modelId ? 'on' : ''}
              onClick={() => {
                setModelId(model.id)
                setEnhancement(null)
              }}
            >
              <strong>{t(`tts.model.${model.id}.name`)}</strong>
              <small>{t(`tts.model.${model.id}.description`)}</small>
            </button>
          ))}
        </div>

        <TtsAdvancedSettings provider={provider} settings={settings} onPatch={patchSettings} />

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
            disabled={busy || enhancing || !canGenerate}
            onClick={() => void generate()}
          >
            <i aria-hidden="true" className={`ti ${busy ? 'ti-loader-2' : 'ti-player-play'}`} />
            {busy
              ? (provider === 'local' ? t('tts.localGenerating') : t('tts.generating'))
              : (provider === 'local' ? t('tts.generateLocal') : t('tts.generate'))}
          </button>
        </div>
      </section>

      <TtsLibrary
        tab={tab}
        onTabChange={setTab}
        samples={samples}
        history={history}
        sampleId={sampleId}
        importing={importing}
        onImport={() => void importSamples()}
        onUseSample={(sample) => {
          chooseProvider('local')
          setSampleId(sample.id)
        }}
        onRemoveSample={(sample) => void removeSample(sample)}
        onExport={(generation) => void exportGeneration(generation)}
        onRemoveGeneration={(generation) => void removeGeneration(generation)}
      />
    </div>
  )
}
