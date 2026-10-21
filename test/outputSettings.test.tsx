// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, waitFor } from '@testing-library/react'
import type { AppSettingsView, ChurchBrand, MediaItem, ProjectedChurchBrand, ProjectionBackground, ReferenceStyle, ThemePayload, TimerDisplayStyle } from '@shared/types'
import Projection from '@/projection/Projection'
import ReturnView from '@/return/ReturnView'
import { setCustomThemes, THEMES } from '@/lib/theme'
import { useOutputSettings } from '@/lib/useOutputSettings'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { DEFAULT_CHURCH_BRAND, DEFAULT_MONTH_THEME } from '@shared/churchBrand'

const h = vi.hoisted(() => ({
  settings: vi.fn<() => Promise<AppSettingsView>>(),
  media: vi.fn<() => Promise<MediaItem[]>>(),
  background: null as ((bg: ProjectionBackground) => void) | null,
  theme: null as ((theme: ThemePayload) => void) | null,
  replay: null as ProjectionBackground | null,
  replayTheme: null as ThemePayload | null,
  referenceStyle: null as ((style: ReferenceStyle) => void) | null,
  replayReferenceStyle: null as ReferenceStyle | null,
  timerStyle: null as ((style: TimerDisplayStyle) => void) | null,
  replayTimerStyle: null as TimerDisplayStyle | null,
  churchBrand: null as ((brand: ProjectedChurchBrand) => void) | null,
  replayChurchBrand: null as ProjectedChurchBrand | null,
  unsubscribeBackground: vi.fn(),
  unsubscribeTheme: vi.fn(),
  unsubscribeReferenceStyle: vi.fn(),
  unsubscribeTimerStyle: vi.fn(),
  unsubscribeChurchBrand: vi.fn()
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
      onTheme: (cb: (theme: ThemePayload) => void) => {
        h.theme = cb
        if (h.replayTheme) cb(h.replayTheme)
        return h.unsubscribeTheme
      },
      onReferenceStyle: (cb: (style: ReferenceStyle) => void) => {
        h.referenceStyle = cb
        if (h.replayReferenceStyle) cb(h.replayReferenceStyle)
        return h.unsubscribeReferenceStyle
      },
      onTimerStyle: (cb: (style: TimerDisplayStyle) => void) => {
        h.timerStyle = cb
        if (h.replayTimerStyle) cb(h.replayTimerStyle)
        return h.unsubscribeTimerStyle
      },
      onChurchBrand: (cb: (brand: ProjectedChurchBrand) => void) => {
        h.churchBrand = cb
        if (h.replayChurchBrand) cb(h.replayChurchBrand)
        return h.unsubscribeChurchBrand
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
/** Thème tel que la régie le relaie : référence et variables résolues. */
const relayed = (name: string): ThemePayload => ({ name, vars: THEMES[name] })
const rootVar = (name: string): string => document.documentElement.style.getPropertyValue(name)

describe.each([
  ['Projection', Projection, '.pmedia'],
  ['Retour', ReturnView, '.rbg']
] as const)('%s — initialisation des sorties', (_, Component, selector) => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.replay = null
    h.replayTheme = null
    h.replayReferenceStyle = null
    h.replayTimerStyle = null
    h.settings.mockResolvedValue(settings)
    h.media.mockResolvedValue(media)
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('style')
    setCustomThemes([])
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
      h.theme?.(relayed('Aurora'))
    })
    await act(async () => { pending.resolve(settings) })
    expect(view.container.querySelector(selector)).toHaveAttribute('src', 'media://live')
    expect(document.documentElement.dataset.theme).toBe('Aurora')
  })

  it('respecte aussi un état rejoué immédiatement avant les requêtes', async () => {
    h.replay = { src: 'media://cached', mediaType: 'image', scrim: 0.2 }
    h.replayTheme = relayed('Sanctuary')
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
      h.theme?.(relayed('Aurora'))
    })
    expect(view.container.querySelector(selector)).toHaveAttribute('src', 'media://recovered')
    expect(document.documentElement.dataset.theme).toBe('Aurora')
  })

  it('applique les variables relayées d’un thème personnalisé, sans le connaître', async () => {
    const pending = deferred<AppSettingsView>()
    h.settings.mockReturnValueOnce(pending.promise)
    render(<Component />)
    act(() => { h.theme?.({ name: 'custom:a1', vars: { ...THEMES['Lumière'], '--accent': '#114488' } }) })
    expect(document.documentElement.dataset.theme).toBe('custom:a1')
    expect(document.documentElement.dataset.scheme).toBe('light')
    expect(rootVar('--accent')).toBe('#114488')
    // Les réglages lus ensuite (sans ce thème) ne repassent pas par Studio.
    await act(async () => { pending.resolve(settings) })
    expect(rootVar('--accent')).toBe('#114488')
  })

  it('résout au chargement un thème personnalisé des réglages, et Studio s’il a disparu', async () => {
    h.settings.mockResolvedValueOnce({
      ...settings, theme: 'custom:a1',
      customThemes: [{ id: 'a1', name: 'Bordeaux du dimanche', base: 'Bordeaux', vars: { '--slide': '#200010' } }]
    })
    const view = render(<Component />)
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('custom:a1'))
    expect(rootVar('--slide')).toBe('#200010')
    expect(rootVar('--p-font')).toBe(THEMES.Bordeaux['--p-font'])
    view.unmount()

    h.settings.mockResolvedValueOnce({ ...settings, theme: 'custom:supprime' })
    render(<Component />)
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('Studio'))
    expect(rootVar('--slide')).toBe(THEMES.Studio['--slide'])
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
    expect(h.unsubscribeReferenceStyle).toHaveBeenCalledTimes(1)
    expect(h.unsubscribeTimerStyle).toHaveBeenCalledTimes(1)
    expect(h.unsubscribeChurchBrand).toHaveBeenCalledTimes(1)
  })
})

describe('style de la référence des sorties', () => {
  const saved: ReferenceStyle = { preset: 'encadre', position: 'top-right', size: 'small', version: 'text', transform: 'none', colors: 'theme' }
  const live: ReferenceStyle = { preset: 'capsule', position: 'below-text', size: 'large', version: 'badge', transform: 'uppercase', colors: 'custom', accent: '#e8607a' }

  beforeEach(() => {
    vi.clearAllMocks()
    h.replay = null
    h.replayTheme = null
    h.replayReferenceStyle = null
    h.replayTimerStyle = null
    h.media.mockResolvedValue([])
  })

  it('starts from the default style, then reads the saved one (normalized)', async () => {
    h.settings.mockResolvedValue({ ...settings, referenceStyle: { ...saved, accent: 'rouge' } as ReferenceStyle })
    const { result } = renderHook(() => useOutputSettings('projection'))
    expect(result.current.referenceStyle).toEqual(DEFAULT_REFERENCE_STYLE)
    await waitFor(() => expect(result.current.referenceStyle).toEqual(saved))
  })

  it('falls back to the default style for older settings without it', async () => {
    h.settings.mockResolvedValue(settings)
    const { result } = renderHook(() => useOutputSettings('return'))
    await waitFor(() => expect(h.settings).toHaveBeenCalled())
    await act(async () => {})
    expect(result.current.referenceStyle).toEqual(DEFAULT_REFERENCE_STYLE)
  })

  it('keeps the style relayed live (or replayed by the main) over the saved one read later', async () => {
    const pending = deferred<AppSettingsView>()
    h.settings.mockReturnValueOnce(pending.promise)
    const { result } = renderHook(() => useOutputSettings('projection'))
    act(() => { h.referenceStyle?.(live) })
    expect(result.current.referenceStyle).toEqual(live)
    await act(async () => { pending.resolve({ ...settings, referenceStyle: saved }) })
    expect(result.current.referenceStyle).toEqual(live)

    h.replayReferenceStyle = live
    h.settings.mockResolvedValueOnce({ ...settings, referenceStyle: saved })
    const replayed = renderHook(() => useOutputSettings('return'))
    await act(async () => {})
    expect(replayed.result.current.referenceStyle).toEqual(live)
  })
})

describe('styles de l’horloge et des minuteurs des sorties', () => {
  const saved: TimerDisplayStyle = {
    clock: { preset: 'contour', format: 'hh:mm', hour12: true, size: 'large', colors: 'theme' },
    timer: { preset: 'capsule', label: 'above', size: 'small', progress: true, colors: 'custom', warn: '#ff8800' },
    countdown: { preset: 'minimal', size: 'small', showLabel: false }
  }
  const live: TimerDisplayStyle = { ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'neon' } }

  beforeEach(() => {
    vi.clearAllMocks()
    h.replay = null
    h.replayTheme = null
    h.replayReferenceStyle = null
    h.replayTimerStyle = null
    h.media.mockResolvedValue([])
  })

  it('starts from the default styles, then reads the saved ones (normalized)', async () => {
    h.settings.mockResolvedValue({ ...settings, timerStyle: { ...saved, timer: { ...saved.timer, warn: '#FF8800', over: 'rouge' } } as TimerDisplayStyle })
    const { result } = renderHook(() => useOutputSettings('return'))
    expect(result.current.timerStyle).toEqual(DEFAULT_TIMER_STYLE)
    await waitFor(() => expect(result.current.timerStyle).toEqual(saved))
  })

  it('falls back to the default styles for older settings without them', async () => {
    h.settings.mockResolvedValue(settings)
    const { result } = renderHook(() => useOutputSettings('projection'))
    await waitFor(() => expect(h.settings).toHaveBeenCalled())
    await act(async () => {})
    expect(result.current.timerStyle).toEqual(DEFAULT_TIMER_STYLE)
  })

  it('keeps the styles relayed live (or replayed by the main) over the saved ones read later', async () => {
    const pending = deferred<AppSettingsView>()
    h.settings.mockReturnValueOnce(pending.promise)
    const { result } = renderHook(() => useOutputSettings('return'))
    act(() => { h.timerStyle?.(live) })
    expect(result.current.timerStyle).toEqual(live)
    await act(async () => { pending.resolve({ ...settings, timerStyle: saved }) })
    expect(result.current.timerStyle).toEqual(live)

    h.replayTimerStyle = live
    h.settings.mockResolvedValueOnce({ ...settings, timerStyle: saved })
    const replayed = renderHook(() => useOutputSettings('projection'))
    await act(async () => {})
    expect(replayed.result.current.timerStyle).toEqual(live)
  })
})

describe('identité de l’église des sorties', () => {
  const saved: ChurchBrand = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'top-left', size: 'large', showOnHome: true, monthTheme: DEFAULT_MONTH_THEME }
  const logo = { id: 6, type: 'logo', src: 'media://m/6', title: 'Logo' } as MediaItem
  const live: ProjectedChurchBrand = { ...saved, name: 'Église relayée', position: 'bottom-left', logoSrc: 'media://m/7', logoMediaId: 7 }

  beforeEach(() => {
    vi.clearAllMocks()
    h.replay = null
    h.replayTheme = null
    h.replayReferenceStyle = null
    h.replayTimerStyle = null
    h.replayChurchBrand = null
    h.media.mockResolvedValue([logo])
  })

  it('starts empty, then reads the saved identity with its logo resolved in the media library', async () => {
    h.settings.mockResolvedValue({ ...settings, churchBrand: { ...saved, name: '  Église de la Grâce  ' } })
    const { result } = renderHook(() => useOutputSettings('projection'))
    expect(result.current.churchBrand).toEqual(DEFAULT_CHURCH_BRAND)
    await waitFor(() => expect(result.current.churchBrand).toEqual({ ...saved, logoSrc: 'media://m/6' }))
  })

  it('shows no logo for a missing media, and nothing for older settings without an identity', async () => {
    h.settings.mockResolvedValue({ ...settings, churchBrand: { ...saved, logoMediaId: 99 } })
    const { result } = renderHook(() => useOutputSettings('projection'))
    await waitFor(() => expect(result.current.churchBrand.name).toBe('Église de la Grâce'))
    expect(result.current.churchBrand.logoSrc).toBeUndefined()

    h.settings.mockResolvedValue(settings)
    h.media.mockRejectedValue(new Error('médiathèque indisponible'))
    const older = renderHook(() => useOutputSettings('projection'))
    await waitFor(() => expect(h.settings).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(older.result.current.churchBrand).toEqual(DEFAULT_CHURCH_BRAND)
  })

  it('keeps the identity relayed live (or replayed by the main) over the saved one read later', async () => {
    const pending = deferred<AppSettingsView>()
    h.settings.mockReturnValueOnce(pending.promise)
    const { result } = renderHook(() => useOutputSettings('projection'))
    act(() => { h.churchBrand?.({ ...live, size: 'géant' } as unknown as ProjectedChurchBrand) })
    expect(result.current.churchBrand).toEqual({ ...live, size: 'medium' })
    await act(async () => { pending.resolve({ ...settings, churchBrand: saved }) })
    expect(result.current.churchBrand.name).toBe('Église relayée')

    h.replayChurchBrand = live
    h.settings.mockResolvedValueOnce({ ...settings, churchBrand: saved })
    const replayed = renderHook(() => useOutputSettings('projection'))
    await act(async () => {})
    expect(replayed.result.current.churchBrand).toEqual(live)
  })
})
