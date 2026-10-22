// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, type RenderHookResult } from '@testing-library/react'
import { translate } from '@/lib/i18n'

// Web Speech est lu au chargement du module : la reconnaissance simulée doit exister avant l'import.
const speech = vi.hoisted(() => {
  class FakeRecognition {
    static instances: FakeRecognition[] = []
    static failStart: Error | null = null
    lang = ''
    continuous = false
    interimResults = true
    onresult: ((event: { resultIndex: number; results: Array<Array<{ transcript: string }>> }) => void) | null = null
    onend: (() => void) | null = null
    onerror: ((event: { error?: string; message?: string }) => void) | null = null
    stop = vi.fn()
    constructor() { FakeRecognition.instances.push(this) }
    start(): void { if (FakeRecognition.failStart) throw FakeRecognition.failStart }
  }
  Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: FakeRecognition })
  return { FakeRecognition }
})

import { useSpeechRecognition, type SpeechRecognition, type SpeechRecognitionOptions } from '@/operator/screens/audio/useSpeechRecognition'

function setup(): RenderHookResult<SpeechRecognition, unknown> & SpeechRecognitionOptions {
  const options: SpeechRecognitionOptions = { onText: vi.fn(), onNetworkError: vi.fn() }
  return { ...renderHook(() => useSpeechRecognition(options)), ...options }
}

const lastRecognition = (): InstanceType<typeof speech.FakeRecognition> => speech.FakeRecognition.instances.at(-1)!

describe('useSpeechRecognition — écoute Web Speech', () => {
  beforeEach(() => {
    speech.FakeRecognition.instances = []
    speech.FakeRecognition.failStart = null
  })

  it('écoute en continu en français et transmet les segments finals', () => {
    const view = setup()
    expect(view.result.current.supported).toBe(true)
    act(() => view.result.current.start())
    const recognition = lastRecognition()
    expect(recognition).toMatchObject({ lang: 'fr-FR', continuous: true, interimResults: false })
    expect(view.result.current.listening).toBe(true)

    act(() => recognition.onresult?.({ resultIndex: 1, results: [[{ transcript: 'déjà lu' }], [{ transcript: 'Jean 3' }], [{ transcript: ':16' }]] }))
    expect(view.onText).toHaveBeenCalledWith('Jean 3:16')
    act(() => recognition.onend?.())
    expect(view.result.current.listening).toBe(false)
  })

  it('garde le code d’erreur et propose le repli seulement pour « network »', () => {
    const view = setup()
    act(() => view.result.current.start())
    act(() => lastRecognition().onerror?.({ error: 'not-allowed' }))
    expect(view.result.current.error).toBe('not-allowed')
    expect(view.result.current.listening).toBe(false)
    expect(view.onNetworkError).not.toHaveBeenCalled()

    act(() => view.result.current.start())
    expect(view.result.current.error).toBe('')
    act(() => lastRecognition().onerror?.({ error: 'network' }))
    expect(view.result.current.error).toBe('network')
    expect(view.onNetworkError).toHaveBeenCalledOnce()
  })

  it('appelle les rappels du dernier rendu, pas ceux du rendu où l’écoute a démarré', () => {
    const before: SpeechRecognitionOptions = { onText: vi.fn(), onNetworkError: vi.fn() }
    const after: SpeechRecognitionOptions = { onText: vi.fn(), onNetworkError: vi.fn() }
    const view = renderHook((options: SpeechRecognitionOptions) => useSpeechRecognition(options), { initialProps: before })
    act(() => view.result.current.start())
    // Nouveau rendu pendant l'écoute (par exemple le statut IA arrivé après le clic).
    view.rerender(after)
    act(() => lastRecognition().onresult?.({ resultIndex: 0, results: [[{ transcript: 'Psaume 23' }]] }))
    act(() => lastRecognition().onerror?.({ error: 'network' }))
    expect(after.onText).toHaveBeenCalledWith('Psaume 23')
    expect(after.onNetworkError).toHaveBeenCalledOnce()
    expect(before.onText).not.toHaveBeenCalled()
    expect(before.onNetworkError).not.toHaveBeenCalled()
  })

  it('affiche un message générique pour une erreur sans code', () => {
    const view = setup()
    act(() => view.result.current.start())
    act(() => lastRecognition().onerror?.({}))
    expect(view.result.current.error).toBe(translate('fr', 'audio.browserSpeechUnknown'))
  })

  it('signale un démarrage refusé sans passer en écoute', () => {
    speech.FakeRecognition.failStart = new Error('Déjà démarrée')
    const view = setup()
    act(() => view.result.current.start())
    expect(view.result.current.listening).toBe(false)
    expect(view.result.current.error).toBe('Déjà démarrée')
  })

  it('arrête l’écoute à la demande et à la fermeture de l’écran', () => {
    const view = setup()
    act(() => view.result.current.start())
    act(() => lastRecognition().onerror?.({ error: 'no-speech' }))
    act(() => view.result.current.start())
    act(() => view.result.current.stop())
    expect(lastRecognition().stop).toHaveBeenCalledOnce()
    expect(view.result.current.listening).toBe(false)
    expect(view.result.current.error).toBe('')

    act(() => view.result.current.start())
    view.unmount()
    expect(lastRecognition().stop).toHaveBeenCalledOnce()
  })
})
