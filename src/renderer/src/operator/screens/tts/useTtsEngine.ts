import { useEffect, useState } from 'react'
import type {
  ActionResult,
  AiStatus,
  TtsGeneration,
  TtsModelId,
  TtsModelOption,
  TtsProvider,
  TtsStatus,
  TtsVoice,
  TtsVoiceSample,
  TtsVoiceSettings
} from '@shared/types'
import { DEFAULT_LOCAL_TTS_MODEL } from '@shared/tts'
import { api } from '@/lib/api'
import type { Translator } from '@/lib/i18n'
import { isProviderConfigured, type LibraryTab } from './helpers'

export interface TtsEngineOptions {
  t: Translator
  setError: (message: string) => void
  setNotice: (message: string) => void
}

/** Paramètres de synthèse choisis dans l'écran (la voix vient de la sélection du moteur). */
export interface TtsSpeechRequest {
  text: string
  settings: TtsVoiceSettings
  language: 'fr' | 'en'
  consentConfirmed: boolean
}

export interface TtsEngine {
  status: TtsStatus | null
  aiStatus: AiStatus | null
  voices: TtsVoice[]
  samples: TtsVoiceSample[]
  history: TtsGeneration[]
  loading: boolean
  checkingEngine: boolean
  /** Génération audio en cours. */
  busy: boolean
  importing: boolean
  provider: TtsProvider
  providerConfigured: boolean
  providerModels: TtsModelOption[]
  modelId: TtsModelId
  setModelId: (modelId: TtsModelId) => void
  voiceId: string
  setVoiceId: (voiceId: string) => void
  sampleId: number | null
  setSampleId: (sampleId: number | null) => void
  /** Voix ElevenLabs ou aperçu local qui prêtera sa voix, selon le fournisseur. */
  selectedIdentity: TtsVoice | TtsVoiceSample | null
  tab: LibraryTab
  setTab: (tab: LibraryTab) => void
  /** Change de fournisseur et retient son premier modèle. */
  selectProvider: (provider: TtsProvider) => void
  refreshEngine: () => Promise<void>
  generate: (request: TtsSpeechRequest) => Promise<void>
  importSamples: () => Promise<void>
  removeSample: (sample: TtsVoiceSample) => Promise<void>
  removeGeneration: (generation: TtsGeneration) => Promise<void>
  exportGeneration: (generation: TtsGeneration) => Promise<void>
}

/**
 * Moteur de l'écran Synthèse vocale : statut des fournisseurs, catalogue (voix,
 * aperçus, historique), sélection courante et actions. Les réponses arrivées
 * après la fermeture de l'écran sont ignorées.
 */
export function useTtsEngine({ t, setError, setNotice }: TtsEngineOptions): TtsEngine {
  const [status, setStatus] = useState<TtsStatus | null>(null)
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null)
  const [voices, setVoices] = useState<TtsVoice[]>([])
  const [samples, setSamples] = useState<TtsVoiceSample[]>([])
  const [history, setHistory] = useState<TtsGeneration[]>([])
  const [provider, setProvider] = useState<TtsProvider>('local')
  const [voiceId, setVoiceId] = useState('')
  const [sampleId, setSampleId] = useState<number | null>(null)
  const [modelId, setModelId] = useState<TtsModelId>(DEFAULT_LOCAL_TTS_MODEL)
  const [tab, setTab] = useState<LibraryTab>('samples')
  const [loading, setLoading] = useState(true)
  const [checkingEngine, setCheckingEngine] = useState(false)
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)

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
  const selectedIdentity = provider === 'local' ? selectedSample : selectedVoice

  const selectProvider = (next: TtsProvider): void => {
    setProvider(next)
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

  const generate = async ({ text, settings, language, consentConfirmed }: TtsSpeechRequest): Promise<void> => {
    if (!selectedIdentity) return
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

  return {
    status,
    aiStatus,
    voices,
    samples,
    history,
    loading,
    checkingEngine,
    busy,
    importing,
    provider,
    providerConfigured: isProviderConfigured(status, provider),
    providerModels: status?.models.filter((model) => model.provider === provider) ?? [],
    modelId,
    setModelId,
    voiceId,
    setVoiceId,
    sampleId,
    setSampleId,
    selectedIdentity,
    tab,
    setTab,
    selectProvider,
    refreshEngine,
    generate,
    importSamples,
    removeSample,
    removeGeneration,
    exportGeneration
  }
}
