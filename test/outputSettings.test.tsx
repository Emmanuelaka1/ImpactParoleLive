// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import type { AppSettingsView, MediaItem, ProjectionBackground } from '@shared/types'
import Projection from '@/projection/Projection'
import ReturnView from '@/return/ReturnView'

const h = vi.hoisted(() => ({
  settings: vi.fn<() => Promise<AppSettingsView>>(),
  media: vi.fn<() => Promise<MediaItem[]>>(),
  background: null as ((bg: ProjectionBackground) => void) | null,
  theme: null as ((theme: string) => void) | null,
  replay: null as ProjectionBackground | null,
  replayTheme: null as string | null,
  unsubscribeBackground: vi.fn(),
  unsubscribeTheme: vi.fn()
}))
vi.mock('@/lib/api', () => {
  const onBackground = (cb: (bg: ProjectionBackground) => void): (() => void) => {
    h.background = cb
    if (h.replay) cb(h.replay)
    return h.unsubscribeBackground
  }
  return { api: {
    settings: { get: h.settings }, media: { list: h.media },
    projection: {
      onUpdate: () => () => {}, onControl: () => () => {}, onBackground,
      onTheme: (cb: (theme: string) => void) => {
        h.theme = cb
        if (h.replayTheme) cb(h.replayTheme)
        return h.unsubscribeTheme
      }
    },
    returnScreen: { onContent: () => () => {}, onTimer: () => () => {}, onBackground }
  } }
})

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const settings = {
  theme: 'Studio', verseLineBreak: true,
  defaultProjectionBackgroundId: 1, defaultReturnBackgroundId: 1,
  defaultProjectionScrim: 0.7, defaultReturnScrim: 0.7
} as AppSettingsView
const media = [{ id: 1, type: 'image', src: 'media://saved', title: 'Saved' }] as MediaItem[]

describe.each([
  ['Projection', Projection, '.pmedia'],
  ['Retour', ReturnView, '.rbg']
] as const)('%s — initialisation des sorties', (_, Component, selector) => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.replay = null
    h.replayTheme = null
    h.settings.mockResolvedValue(settings)
    h.media.mockResolvedValue(media)
    document.documentElement.removeAttribute('data-theme')
  })

  it('charge le fond enregistré en absence de message live', async () => {
    const view = render(<Component />)
    await waitFor(() => expect(view.container.querySelector(selector)).toHaveAttribute('src', 'media://saved'))
    expect(document.documentElement.dataset.theme).toBe('Studio')
  })

  it('garde le fond et le thème reçus pendant le chargement', async () => {
    const pending = deferred<AppSettingsView>()
    h.settings.mockReturnValueOnce(pending.promise)
    const view = render(<Component />)
    act(() => {
      h.background?.({ src: 'media://live', mediaType: 'image', scrim: 0.2 })
      h.theme?.('Aurora')
    })
    await act(async () => { pending.resolve(settings) })
    expect(view.container.querySelector(selector)).toHaveAttribute('src', 'media://live')
    expect(document.documentElement.dataset.theme).toBe('Aurora')
  })

  it('respecte aussi un état rejoué immédiatement avant les requêtes', async () => {
    h.replay = { src: 'media://cached', mediaType: 'image', scrim: 0.2 }
    h.replayTheme = 'Sanctuary'
    const view = render(<Component />)
    await act(async () => {})
    expect(view.container.querySelector(selector)).toHaveAttribute('src', 'media://cached')
    expect(document.documentElement.dataset.theme).toBe('Sanctuary')
  })

  it('ne rétablit pas le fond si l’opérateur l’efface avant la réponse médias', async () => {
    const pending = deferred<MediaItem[]>()
    h.media.mockReturnValueOnce(pending.promise)
    const view = render(<Component />)
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('Studio'))
    act(() => { h.background?.({ scrim: 0.45 }) })
    await act(async () => { pending.resolve(media) })
    expect(view.container.querySelector(selector)).toBeNull()
  })

  it('initialise le thème même si la bibliothèque médias échoue', async () => {
    h.media.mockRejectedValueOnce(new Error('Media unavailable'))
    const view = render(<Component />)
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('Studio'))
    expect(view.container.querySelector(selector)).toBeNull()
  })

  it('continue de recevoir le direct après une erreur de paramètres', async () => {
    h.settings.mockRejectedValueOnce(new Error('Settings unavailable'))
    const view = render(<Component />)
    await act(async () => {})
    act(() => {
      h.background?.({ src: 'media://recovered', mediaType: 'image', scrim: 0.5 })
      h.theme?.('Aurora')
    })
    expect(view.container.querySelector(selector)).toHaveAttribute('src', 'media://recovered')
    expect(document.documentElement.dataset.theme).toBe('Aurora')
  })

  it('ignore le chargement tardif après fermeture et retire les abonnements', async () => {
    const pending = deferred<AppSettingsView>()
    h.settings.mockReturnValueOnce(pending.promise)
    const view = render(<Component />)
    view.unmount()
    await act(async () => { pending.resolve(settings) })
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect(h.unsubscribeBackground).toHaveBeenCalledTimes(1)
    expect(h.unsubscribeTheme).toHaveBeenCalledTimes(1)
  })
})
