import { useEffect, useRef, useState } from 'react'
import type { AiTtsEnhanceResult, TtsModelId, TtsProvider } from '@shared/types'
import { MAX_AI_TTS_TEXT_CHARACTERS } from '@shared/tts'
import { api } from '@/lib/api'
import type { Translator } from '@/lib/i18n'

export interface TextEnhancerOptions {
  /** Texte proposé à l'ouverture (lu une seule fois). */
  initialText: () => string
  /** Contexte de synthèse auquel une proposition se rapporte. */
  language: 'fr' | 'en'
  provider: TtsProvider
  modelId: TtsModelId
  maxCharacters: number
  aiConfigured: boolean
  /** Une génération audio est en cours : pas d'amélioration en parallèle. */
  busy: boolean
  t: Translator
  setError: (message: string) => void
  setNotice: (message: string) => void
}

export interface TextEnhancer {
  text: string
  /** Saisie de l'opérateur : écarte la proposition affichée et l'annulation possible. */
  editText: (value: string) => void
  enhancement: AiTtsEnhanceResult | null
  enhancing: boolean
  /** Texte d'avant la dernière amélioration appliquée (null = rien à annuler). */
  previousText: string | null
  overLimit: boolean
  aiTextTooLong: boolean
  canImprove: boolean
  improve: () => Promise<void>
  apply: () => void
  undo: () => void
  /** Écarte la proposition affichée sans toucher au texte. */
  dismiss: () => void
}

/**
 * Texte à interpréter et son amélioration IA réversible : la proposition est
 * d'abord montrée, puis appliquée ou écartée ; une application peut être annulée.
 */
export function useTextEnhancer({
  initialText,
  language,
  provider,
  modelId,
  maxCharacters,
  aiConfigured,
  busy,
  t,
  setError,
  setNotice
}: TextEnhancerOptions): TextEnhancer {
  const [text, setText] = useState(initialText)
  const [enhancing, setEnhancing] = useState(false)
  const [enhancement, setEnhancement] = useState<AiTtsEnhanceResult | null>(null)
  const [previousText, setPreviousText] = useState<string | null>(null)
  const attempt = useRef(0)
  const aiTextTooLong = text.length > MAX_AI_TTS_TEXT_CHARACTERS
  const canImprove = aiConfigured && !!text.trim() && !aiTextTooLong && !enhancing && !busy

  // Une proposition vaut pour le texte et les réglages exacts qu'elle améliore : les
  // modifier pendant la requête l'invalide et libère l'interface pour une nouvelle demande.
  useEffect(() => {
    attempt.current += 1
    setEnhancement(null)
    setEnhancing(false)
    return () => { attempt.current += 1 }
  }, [text, language, provider, modelId])

  const improve = async (): Promise<void> => {
    if (!canImprove) return
    const current = ++attempt.current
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
      if (current === attempt.current) setEnhancement(result)
    } catch (caught) {
      if (current === attempt.current) setError((caught as Error).message)
    } finally {
      if (current === attempt.current) setEnhancing(false)
    }
  }

  const apply = (): void => {
    if (!enhancement) return
    setPreviousText(text)
    setText(enhancement.text)
    setEnhancement(null)
    setNotice(t('tts.enhancementApplied'))
  }

  const undo = (): void => {
    if (previousText == null) return
    setText(previousText)
    setPreviousText(null)
    setNotice(t('tts.enhancementUndone'))
  }

  const editText = (value: string): void => {
    setText(value)
    setEnhancement(null)
    setPreviousText(null)
  }

  return {
    text,
    editText,
    enhancement,
    enhancing,
    previousText,
    overLimit: text.length > maxCharacters,
    aiTextTooLong,
    canImprove,
    improve,
    apply,
    undo,
    dismiss: () => setEnhancement(null)
  }
}
