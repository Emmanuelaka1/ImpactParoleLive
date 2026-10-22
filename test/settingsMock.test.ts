import { describe, expect, it, vi } from 'vitest'
import type { AppSettingsView, CustomTheme, MediaItem } from '@shared/types'
import { createMockSettings, mockMostUsedBackground, MOCK_CHURCH_BRAND_KEY, MOCK_CUSTOM_THEMES_KEY, MOCK_REFERENCE_STYLE_KEY, MOCK_TIMER_STYLE_KEY } from '@/lib/settingsMock'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { DEFAULT_CHURCH_BRAND, DEFAULT_MONTH_THEME, projectChurchBrand } from '@shared/churchBrand'
import { customThemeId, customThemeRef, themeAfterCustomThemes } from '@shared/customThemeSettings'

const bordeaux: CustomTheme = { id: 'a1', name: 'Bordeaux', base: 'Studio', vars: { '--accent': '#c2185b' }, source: { mediaId: 3, title: 'Bordeaux' } }
const nuit: CustomTheme = { id: 'b2', name: 'Nuit', base: 'Daylight', vars: { '--bg': '#0b1020' } }

const baseSettings = (): AppSettingsView => ({
  appLanguage: 'Français',
  bibleLanguage: 'Français',
  defaultVersion: 'LSG',
  theme: 'Studio',
  projectionScreen: '2',
  returnScreen: null,
  defaultProjectionBackgroundId: null,
  defaultProjectionScrim: 0.45,
  defaultReturnBackgroundId: null,
  defaultReturnScrim: 0.45,
  verseLineBreak: false,
  mediaFolder: '…/ImpactParoleLive/medias'
})

/** Stockage du navigateur en mémoire, prérempli avec la liste enregistrée `initial`. */
function memoryStorage(initial?: string) {
  const values = new Map<string, string>()
  if (initial !== undefined) values.set(MOCK_CUSTOM_THEMES_KEY, initial)
  return {
    values,
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) })
  }
}

describe('références des thèmes de l’utilisateur', () => {
  it('builds and reads custom:<id> references', () => {
    expect(customThemeRef('a1')).toBe('custom:a1')
    expect(customThemeId('custom:a1')).toBe('a1')
    expect(customThemeId('Studio')).toBeNull()
  })

  it('keeps a built-in or still listed theme, and falls back to Studio otherwise', () => {
    expect(themeAfterCustomThemes('Daylight', [])).toBe('Daylight')
    expect(themeAfterCustomThemes('custom:a1', [bordeaux])).toBe('custom:a1')
    expect(themeAfterCustomThemes('custom:a1', [nuit])).toBe('Studio')
  })
})

describe('réglages du mode navigateur', () => {
  it('restores the saved themes, keeping only well-formed ones without duplicates', async () => {
    const storage = memoryStorage(JSON.stringify([bordeaux, { id: 'x' }, { ...nuit, vars: { '--bg': 3 } }, { ...bordeaux, name: 'Doublon' }, nuit, null]))
    const settings = createMockSettings(baseSettings(), storage)
    expect((await settings.get()).customThemes).toEqual([bordeaux, nuit])
  })

  it.each([
    ['JSON endommagé', memoryStorage('{oops')],
    ['autre forme', memoryStorage('{"id":"a1"}')],
    ['stockage bloqué', { getItem: () => { throw new DOMException('bloqué', 'SecurityError') }, setItem: () => {} }],
    ['sans stockage', undefined]
  ])('starts with no theme: %s', async (_label, storage) => {
    const settings = createMockSettings(baseSettings(), storage)
    expect((await settings.get()).customThemes).toEqual([])
  })

  it('replaces and stores the list only when the patch carries it', async () => {
    const storage = memoryStorage()
    const view = baseSettings()
    const settings = createMockSettings(view, storage)
    const saved = await settings.save({ customThemes: [bordeaux, nuit], theme: 'custom:a1' })
    // Même objet que les lectures, comme avant.
    expect(saved).toBe(view)
    expect(await settings.get()).toBe(view)
    expect(saved).toMatchObject({ theme: 'custom:a1', customThemes: [bordeaux, nuit] })
    expect(JSON.parse(storage.values.get(MOCK_CUSTOM_THEMES_KEY) ?? '[]')).toEqual([bordeaux, nuit])
    // Copies détachées : modifier l'objet envoyé ne modifie pas la liste enregistrée.
    const sent = [{ ...nuit, vars: { ...nuit.vars } }]
    await settings.save({ customThemes: sent, theme: 'custom:b2' })
    sent[0].vars['--bg'] = '#ffffff'
    expect((await settings.get()).customThemes).toEqual([nuit])

    storage.setItem.mockClear()
    expect(await settings.save({ verseLineBreak: true })).toMatchObject({ verseLineBreak: true, customThemes: [nuit], theme: 'custom:b2' })
    expect(storage.setItem).not.toHaveBeenCalled()

    // Rechargement de la page : la liste revient du stockage, le reste repart des valeurs initiales.
    const reloaded = createMockSettings(baseSettings(), storage)
    expect(await reloaded.get()).toMatchObject({ theme: 'Studio', verseLineBreak: false, customThemes: [nuit] })
  })

  it('falls back to Studio when the active theme leaves the list', async () => {
    const settings = createMockSettings(baseSettings(), memoryStorage())
    await settings.save({ customThemes: [bordeaux, nuit], theme: 'custom:a1' })
    expect(await settings.save({ customThemes: [nuit] })).toMatchObject({ theme: 'Studio', customThemes: [nuit] })
    await settings.save({ theme: 'Daylight' })
    expect((await settings.save({ customThemes: [] })).theme).toBe('Daylight')
  })

  it('never keeps a reference to a theme missing from the list, as SQLite does', async () => {
    const settings = createMockSettings(baseSettings(), memoryStorage(JSON.stringify([nuit])))
    expect((await settings.save({ theme: 'custom:b2' })).theme).toBe('custom:b2')
    expect(await settings.save({ theme: 'custom:a1', verseLineBreak: true })).toMatchObject({ theme: 'Studio', verseLineBreak: true })
    expect((await settings.save({ customThemes: [nuit], theme: 'custom:a1' })).theme).toBe('Studio')
    // Réglages initiaux désignant un thème que le stockage ne contient pas.
    const initial = createMockSettings({ ...baseSettings(), theme: 'custom:a1' }, memoryStorage())
    expect((await initial.get()).theme).toBe('Studio')
  })

  it('keeps the new list for the session when the browser refuses to store it', async () => {
    const storage = memoryStorage()
    storage.setItem.mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError') })
    const settings = createMockSettings(baseSettings(), storage)
    await expect(settings.save({ customThemes: [bordeaux] })).resolves.toMatchObject({ customThemes: [bordeaux] })
  })
})

describe('style de la référence du mode navigateur', () => {
  const encadre = { preset: 'encadre', position: 'top-right', size: 'small', version: 'hidden', transform: 'none', colors: 'custom', accent: '#e8607a' } as const

  it('reads the default style, or the one stored by another tab (normalized)', async () => {
    expect((await createMockSettings(baseSettings(), memoryStorage()).get()).referenceStyle).toEqual(DEFAULT_REFERENCE_STYLE)
    const storage = memoryStorage()
    storage.values.set(MOCK_REFERENCE_STYLE_KEY, JSON.stringify({ ...encadre, size: 'géant' }))
    expect((await createMockSettings(baseSettings(), storage).get()).referenceStyle).toEqual({ ...encadre, size: 'medium' })
    storage.values.set(MOCK_REFERENCE_STYLE_KEY, '{oops')
    expect((await createMockSettings({ ...baseSettings(), referenceStyle: encadre }, storage).get()).referenceStyle).toEqual(encadre)
  })

  it('stores the style only when the patch carries it, and survives a blocked storage', async () => {
    const storage = memoryStorage()
    const settings = createMockSettings(baseSettings(), storage)
    expect((await settings.save({ referenceStyle: { ...encadre, accent: '#E8607A' } })).referenceStyle).toEqual(encadre)
    expect(JSON.parse(storage.values.get(MOCK_REFERENCE_STYLE_KEY) ?? 'null')).toEqual(encadre)
    storage.setItem.mockClear()
    expect((await settings.save({ verseLineBreak: true })).referenceStyle).toEqual(encadre)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect((await createMockSettings(baseSettings(), storage).get()).referenceStyle).toEqual(encadre)

    storage.setItem.mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError') })
    await expect(settings.save({ referenceStyle: DEFAULT_REFERENCE_STYLE })).resolves.toMatchObject({ referenceStyle: DEFAULT_REFERENCE_STYLE })
  })
})

describe('styles de l’horloge et des minuteurs du mode navigateur', () => {
  const neon = { ...DEFAULT_TIMER_STYLE, timer: { ...DEFAULT_TIMER_STYLE.timer, preset: 'neon', progress: true, colors: 'custom', warn: '#ff8800' } } as const

  it('reads the default styles, or the ones stored by another tab (normalized)', async () => {
    expect((await createMockSettings(baseSettings(), memoryStorage()).get()).timerStyle).toEqual(DEFAULT_TIMER_STYLE)
    const storage = memoryStorage()
    storage.values.set(MOCK_TIMER_STYLE_KEY, JSON.stringify({ ...neon, clock: { size: 'géant' } }))
    expect((await createMockSettings(baseSettings(), storage).get()).timerStyle).toEqual(neon)
    storage.values.set(MOCK_TIMER_STYLE_KEY, '{oops')
    expect((await createMockSettings({ ...baseSettings(), timerStyle: neon }, storage).get()).timerStyle).toEqual(neon)
  })

  it('stores the styles only when the patch carries them, and survives a blocked storage', async () => {
    const storage = memoryStorage()
    const settings = createMockSettings(baseSettings(), storage)
    expect((await settings.save({ timerStyle: { ...neon, timer: { ...neon.timer, warn: '#FF8800' } } })).timerStyle).toEqual(neon)
    expect(JSON.parse(storage.values.get(MOCK_TIMER_STYLE_KEY) ?? 'null')).toEqual(neon)
    storage.setItem.mockClear()
    expect((await settings.save({ referenceStyle: DEFAULT_REFERENCE_STYLE })).timerStyle).toEqual(neon)
    expect(storage.setItem).not.toHaveBeenCalledWith(MOCK_TIMER_STYLE_KEY, expect.anything())
    expect((await createMockSettings(baseSettings(), storage).get()).timerStyle).toEqual(neon)

    storage.setItem.mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError') })
    await expect(settings.save({ timerStyle: DEFAULT_TIMER_STYLE })).resolves.toMatchObject({ timerStyle: DEFAULT_TIMER_STYLE })
  })
})

describe('identité de l’église du mode navigateur', () => {
  const grace = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'top-left', size: 'large', showOnHome: true, monthTheme: DEFAULT_MONTH_THEME } as const

  it('reads an empty identity, or the one stored by another tab (normalized)', async () => {
    expect((await createMockSettings(baseSettings(), memoryStorage()).get()).churchBrand).toEqual(DEFAULT_CHURCH_BRAND)
    const storage = memoryStorage()
    storage.values.set(MOCK_CHURCH_BRAND_KEY, JSON.stringify({ ...grace, name: ' Église de la Grâce ', size: 'géant' }))
    expect((await createMockSettings(baseSettings(), storage).get()).churchBrand).toEqual({ ...grace, size: 'medium' })
    storage.values.set(MOCK_CHURCH_BRAND_KEY, '{oops')
    expect((await createMockSettings({ ...baseSettings(), churchBrand: grace }, storage).get()).churchBrand).toEqual(grace)
  })

  it('stores the identity only when the patch carries it, and survives a blocked storage', async () => {
    const storage = memoryStorage()
    const settings = createMockSettings(baseSettings(), storage)
    expect((await settings.save({ churchBrand: { ...grace, name: 'Église de la Grâce\n' } })).churchBrand).toEqual(grace)
    expect(JSON.parse(storage.values.get(MOCK_CHURCH_BRAND_KEY) ?? 'null')).toEqual(grace)
    storage.setItem.mockClear()
    expect((await settings.save({ referenceStyle: DEFAULT_REFERENCE_STYLE })).churchBrand).toEqual(grace)
    expect(storage.setItem).not.toHaveBeenCalledWith(MOCK_CHURCH_BRAND_KEY, expect.anything())
    expect((await createMockSettings(baseSettings(), storage).get()).churchBrand).toEqual(grace)

    storage.setItem.mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError') })
    await expect(settings.save({ churchBrand: DEFAULT_CHURCH_BRAND })).resolves.toMatchObject({ churchBrand: DEFAULT_CHURCH_BRAND })
  })

  it('is wired into the browser API: empty identity, demo logo, relay channel', async () => {
    const { api } = await import('@/lib/api')
    expect((await api.settings.get()).churchBrand).toEqual(DEFAULT_CHURCH_BRAND)
    // Le logo de démonstration de la médiathèque se résout en source affichable (data: SVG).
    const logo = (await api.media.list('Logos')).find((item) => item.title === 'Logo église')
    expect(logo?.type).toBe('logo')
    expect(projectChurchBrand({ ...grace, logoMediaId: logo?.id }, await api.media.list('Tous')).logoSrc).toMatch(/^data:image\/svg\+xml,/)
    // Thème du mois de démonstration : image (jamais un logo ni une vidéo), typographie sur fond turquoise.
    const theme = (await api.media.list('Annonces')).find((item) => item.title === 'Thème du mois')
    expect(theme?.type).toBe('image')
    expect(decodeURIComponent(theme?.src ?? '')).toContain('CONSACRÉ')
    expect(projectChurchBrand({ ...grace, monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: theme?.id ?? null } }, await api.media.list('Tous')))
      .toMatchObject({ monthThemeSrc: theme?.src, monthThemeTitle: 'Thème du mois' })
    // Sans BroadcastChannel (Node), le relais et l'abonnement restent sans effet et sans erreur.
    await expect(api.projection.setChurchBrand({ ...grace })).resolves.toBeUndefined()
    const unsubscribe = api.projection.onChurchBrand(() => {})
    expect(typeof unsubscribe).toBe('function')
    unsubscribe()
  }, 30_000)
})

describe('fond le plus utilisé du mode navigateur', () => {
  const media: MediaItem[] = [
    { id: 1, type: 'logo', title: 'Logo', category: 'Logos', color: '#000', src: 'data:image/svg+xml,logo' },
    { id: 2, type: 'video', title: 'Boucle', category: 'Fonds', color: '#000', src: 'data:video', poster: 'data:image/svg+xml,boucle' },
    { id: 3, type: 'video', title: 'Sans vignette', category: 'Fonds', color: '#000', src: 'data:video' },
    { id: 4, type: 'image', title: 'Sans fichier', category: 'Fonds', color: '#000' },
    { id: 5, type: 'image', title: 'Aube', category: 'Fonds', color: '#000', src: 'data:image/svg+xml,aube' },
    { id: 6, type: 'image', title: 'Accueil', category: 'Fonds', color: '#000', src: 'data:image/svg+xml,accueil' }
  ]

  it('prefers the projection default, then the home default, then the first image', () => {
    const settings = baseSettings()
    expect(mockMostUsedBackground(media, settings)?.id).toBe(5)
    settings.defaultHomeBackgroundId = 6
    expect(mockMostUsedBackground(media, settings)?.id).toBe(6)
    settings.defaultProjectionBackgroundId = 2
    expect(mockMostUsedBackground(media, settings)?.id).toBe(2)
    // Défaut sans couleurs lisibles (vidéo sans vignette, image absente, inconnu) : repli suivant.
    for (const id of [3, 4, 99]) {
      settings.defaultProjectionBackgroundId = id
      expect(mockMostUsedBackground(media, settings)?.id).toBe(6)
    }
    expect(mockMostUsedBackground(media.slice(0, 4), baseSettings())).toBeNull()
  })

  it('is wired into the browser API, with the custom themes of the settings', async () => {
    const { api } = await import('@/lib/api')
    const background = await api.media.mostUsedBackground()
    expect(background).toMatchObject({ type: 'image' })
    expect(background?.src).toBeTruthy()
    expect((await api.media.list('Tous'))[0].id).toBe(background?.id)
    expect((await api.settings.get()).customThemes).toEqual([])
    expect(await api.settings.save({ customThemes: [bordeaux], theme: 'custom:a1' })).toMatchObject({ theme: 'custom:a1', customThemes: [bordeaux] })
    expect(await api.settings.save({ customThemes: [] })).toMatchObject({ theme: 'Studio', customThemes: [] })
  }, 30_000) // première transformation du module api (gros mock) pendant la suite complète, en parallèle
})
