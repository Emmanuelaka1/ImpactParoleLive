// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, type RenderHookResult } from '@testing-library/react'
import type { AiTtsEnhanceResult } from '@shared/types'
import { MAX_AI_TTS_TEXT_CHARACTERS } from '@shared/tts'
import { translate } from '@/lib/i18n'

const ai = vi.hoisted(() => ({ enhanceTtsText: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { ai } }))

import { useTextEnhancer, type TextEnhancer, type TextEnhancerOptions } from '@/operator/screens/tts/useTextEnhancer'

type Props = Pick<TextEnhancerOptions, 'language' | 'provider' | 'modelId' | 'busy' | 'aiConfigured'>

const proposal = (text: string): AiTtsEnhanceResult => ({
  text, summary: 'Ponctuation adaptée', tags: [], mode: 'natural_punctuation', model: 'gpt'
})
const t = (key: string): string => translate('fr', key)
const setError = vi.fn<(message: string) => void>()
const setNotice = vi.fn<(message: string) => void>()
const initialProps: Props = { language: 'fr', provider: 'local', modelId: 'chatterbox_multilingual_v3', busy: false, aiConfigured: true }

function setup(props: Partial<Props> = {}): RenderHookResult<TextEnhancer, Props> {
  return renderHook((current: Props) => useTextEnhancer({
    ...current,
    initialText: () => 'Bonjour à tous',
    maxCharacters: 20,
    t,
    setError,
    setNotice
  }), { initialProps: { ...initialProps, ...props } })
}

describe('useTextEnhancer — amélioration IA réversible du texte', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ai.enhanceTtsText.mockResolvedValue(proposal('Bonjour… à tous !'))
  })

  it('propose sans écraser le texte, puis applique et annule', async () => {
    const { result } = setup()
    await act(() => result.current.improve())
    expect(ai.enhanceTtsText).toHaveBeenCalledWith({
      text: 'Bonjour à tous', language: 'fr', provider: 'local', modelId: 'chatterbox_multilingual_v3', maxCharacters: 20
    })
    expect(result.current.enhancement?.text).toBe('Bonjour… à tous !')
    expect(result.current.text).toBe('Bonjour à tous')
    expect(result.current.enhancing).toBe(false)

    act(() => result.current.apply())
    expect(result.current.text).toBe('Bonjour… à tous !')
    expect(result.current.previousText).toBe('Bonjour à tous')
    expect(result.current.enhancement).toBeNull()
    expect(setNotice).toHaveBeenLastCalledWith(t('tts.enhancementApplied'))

    act(() => result.current.undo())
    expect(result.current.text).toBe('Bonjour à tous')
    expect(result.current.previousText).toBeNull()
    expect(setNotice).toHaveBeenLastCalledWith(t('tts.enhancementUndone'))
  })

  it('oublie la proposition et l’annulation dès que l’opérateur retouche le texte', async () => {
    const { result } = setup()
    await act(() => result.current.improve())
    act(() => result.current.apply())
    await act(() => result.current.improve())
    act(() => result.current.editText('Texte retouché'))
    expect(result.current.enhancement).toBeNull()
    expect(result.current.previousText).toBeNull()
    expect(result.current.text).toBe('Texte retouché')
  })

  it('écarte une réponse tardive quand la langue change pendant la requête', async () => {
    let resolve!: (value: AiTtsEnhanceResult) => void
    ai.enhanceTtsText.mockReturnValueOnce(new Promise((done) => { resolve = done }))
    const { result, rerender } = setup()
    let pending!: Promise<void>
    act(() => { pending = result.current.improve() })
    expect(result.current.enhancing).toBe(true)

    rerender({ ...initialProps, language: 'en' })
    expect(result.current.enhancing).toBe(false)
    await act(async () => { resolve(proposal('Obsolète')); await pending })
    expect(result.current.enhancement).toBeNull()
    expect(result.current.enhancing).toBe(false)
  })

  it('n’affiche pas l’erreur d’une requête devenue obsolète', async () => {
    let reject!: (reason: Error) => void
    ai.enhanceTtsText.mockReturnValueOnce(new Promise((_done, fail) => { reject = fail }))
    const { result, rerender } = setup()
    let pending!: Promise<void>
    act(() => { pending = result.current.improve() })
    rerender({ ...initialProps, modelId: 'eleven_v3', provider: 'elevenlabs' })
    await act(async () => { reject(new Error('Requête obsolète')); await pending })
    expect(setError).not.toHaveBeenCalledWith('Requête obsolète')
  })

  it('signale l’échec de la requête courante', async () => {
    ai.enhanceTtsText.mockRejectedValueOnce(new Error('Quota atteint'))
    const { result } = setup()
    await act(() => result.current.improve())
    expect(setError).toHaveBeenLastCalledWith('Quota atteint')
    expect(result.current.enhancing).toBe(false)
  })

  it.each([
    ['IA non configurée', { aiConfigured: false }],
    ['génération en cours', { busy: true }]
  ])('refuse d’améliorer : %s', async (_case, props: Partial<Props>) => {
    const { result } = setup(props)
    expect(result.current.canImprove).toBe(false)
    await act(() => result.current.improve())
    expect(ai.enhanceTtsText).not.toHaveBeenCalled()
  })

  it('refuse d’améliorer un texte vide ou au-delà de la limite de l’IA', async () => {
    const { result } = setup()
    act(() => result.current.editText('   '))
    expect(result.current.canImprove).toBe(false)
    act(() => result.current.editText('x'.repeat(MAX_AI_TTS_TEXT_CHARACTERS + 1)))
    expect(result.current.aiTextTooLong).toBe(true)
    expect(result.current.overLimit).toBe(true)
    await act(() => result.current.improve())
    expect(ai.enhanceTtsText).not.toHaveBeenCalled()
  })

  it('écarte une proposition sans toucher au texte', async () => {
    const { result } = setup()
    await act(() => result.current.improve())
    act(() => result.current.dismiss())
    expect(result.current.enhancement).toBeNull()
    expect(result.current.text).toBe('Bonjour à tous')
  })
})
