// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { AppSettingsView, CustomTheme, MediaItem } from '@shared/types'
import { LangContext } from '@/lib/i18n'

const mocks = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), versions: vi.fn(), screens: vi.fn(), media: vi.fn(), mostUsed: vi.fn(),
  setProjection: vi.fn(), setReturn: vi.fn(), themeFromBackground: vi.fn()
}))
vi.mock('@/lib/api', () => ({
  api: {
    settings: { get: mocks.get, save: mocks.save },
    bible: { versions: mocks.versions, import: vi.fn() },
    screens: { list: mocks.screens, setProjection: mocks.setProjection, setReturn: mocks.setReturn },
    media: { list: mocks.media, mostUsedBackground: mocks.mostUsed },
    backup: { create: vi.fn(), restore: vi.fn() }
  }
}))
// Génération depuis un fond simulée : la lecture des pixels (canvas) est couverte par themeBuilder.test.ts.
vi.mock('@/lib/themeBuilder', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/themeBuilder')>(),
  themeFromBackground: mocks.themeFromBackground
}))

import { getCustomThemes, setCustomThemes, THEMES, themeOverrides } from '@/lib/theme'
import ParametresScreen from '@/operator/screens/ParametresScreen'
import { getActiveStatus } from './liveRegion'

const baseSettings: AppSettingsView = {
  appLanguage: 'fr', bibleLanguage: 'fr', defaultVersion: 'LSG', theme: 'Studio',
  projectionScreen: '2', returnScreen: null, mediaFolder: 'media',
  defaultProjectionBackgroundId: null, defaultProjectionScrim: 0.45,
  defaultReturnBackgroundId: null, defaultReturnScrim: 0.45, verseLineBreak: false, customThemes: []
}
const dawn: MediaItem = { id: 7, type: 'image', title: 'Aube Dorée.webp', category: 'Fonds', color: '#000', src: 'media://m/7' }
const loop: MediaItem = { id: 8, type: 'video', title: 'Boucle louange', category: 'Fonds', color: '#000', src: 'media://m/8', poster: 'media://poster/8?v=1' }
const rawVideo: MediaItem = { id: 9, type: 'video', title: 'Sans vignette', category: 'Fonds', color: '#000', src: 'media://m/9' }
const mine = (id: string, name: string, extra: Partial<CustomTheme> = {}): CustomTheme => ({ id, name, base: 'Studio', vars: {}, ...extra })
/** Variables générées simulées : Daylight avec un accent propre. */
const generatedVars = { ...THEMES.Daylight, '--accent': '#1f5fbf' }

let current: AppSettingsView

function setup(settings: Partial<AppSettingsView> = {}): void {
  current = { ...baseSettings, ...settings }
  mocks.get.mockImplementation(async () => current)
  // Comme le main : le correctif est fusionné, un thème actif retiré de la liste repasse à Studio.
  mocks.save.mockImplementation(async (patch: Partial<AppSettingsView>) => {
    const next = { ...current, ...patch }
    const id = next.theme.startsWith('custom:') ? next.theme.slice(7) : null
    if (id && !(next.customThemes ?? []).some((theme) => theme.id === id)) next.theme = 'Studio'
    current = next
    return next
  })
}

const renderScreen = (props: Partial<Parameters<typeof ParametresScreen>[0]> = {}, lang: 'fr' | 'en' = 'fr') =>
  render(<LangContext.Provider value={lang}><ParametresScreen {...props} /></LangContext.Provider>)

const card = (name: string): HTMLElement => screen.getByRole('button', { name })
const swatchOf = (button: HTMLElement): HTMLElement => button.querySelector('.theme-swatch') as HTMLElement

beforeEach(() => {
  vi.resetAllMocks()
  setCustomThemes([])
  document.documentElement.removeAttribute('style')
  setup()
  mocks.versions.mockResolvedValue([{ id: 1, code: 'LSG', name: 'Louis Segond', language: 'fr' }])
  mocks.screens.mockResolvedValue([{ id: 2, label: 'Projection', width: 1920, height: 1080, primary: false }])
  mocks.media.mockResolvedValue([dawn, loop, rawVideo])
  mocks.mostUsed.mockResolvedValue(dawn)
  mocks.setProjection.mockResolvedValue(undefined)
  mocks.setReturn.mockResolvedValue(undefined)
  mocks.themeFromBackground.mockResolvedValue({ palette: { colors: [], dominant: '#000000', vivid: '#000000', luminance: 0, busyness: 0 }, vars: generatedVars })
})
afterEach(() => { vi.restoreAllMocks() })

describe('Paramètres › Thèmes : galerie', () => {
  it('montre les 13 thèmes intégrés puis les miens, aperçus posés sur chaque carte et jamais sur :root', async () => {
    setup({ customThemes: [mine('a1', 'Mon thème', { base: 'Daylight', vars: { '--accent': '#aa0000' }, source: { mediaId: 7, title: 'Aube Dorée.webp' } })] })
    renderScreen()
    await screen.findByRole('heading', { name: 'Mes thèmes 1' })
    const builtin = screen.getByRole('list', { name: 'Thèmes intégrés' })
    expect(within(builtin).getAllByRole('listitem')).toHaveLength(13)
    expect(within(screen.getByRole('list', { name: 'Mes thèmes 1' })).getAllByRole('listitem')).toHaveLength(1)

    expect(swatchOf(card('Océan')).style.getPropertyValue('--bg')).toBe(THEMES['Océan']['--bg'])
    expect(swatchOf(card('Océan')).style.getPropertyValue('--slide')).toBe(THEMES['Océan']['--slide'])
    // Thème personnel : sa base complétée de ses surcharges.
    const custom = swatchOf(card('Mon thème'))
    expect(custom.style.getPropertyValue('--accent')).toBe('#aa0000')
    expect(custom.style.getPropertyValue('--bg')).toBe(THEMES.Daylight['--bg'])
    expect(card('Mon thème')).toHaveAccessibleDescription(/Clair.*D’après « Aube Dorée »/)
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe('')
    expect(screen.getByRole('button', { name: 'Modifier Mon thème' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier Océan' })).not.toBeInTheDocument()
  })

  it('marque le thème actif et applique celui qu’on clique, comme le sélecteur de l’entête', async () => {
    const onThemeChange = vi.fn()
    renderScreen({ onThemeChange })
    await screen.findByRole('list', { name: 'Thèmes intégrés' })
    expect(card('Studio')).toHaveAttribute('aria-pressed', 'true')
    expect(card('Studio')).toHaveAccessibleDescription(/Actif/)
    expect(card('Océan')).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(card('Océan'))
    expect(onThemeChange).toHaveBeenCalledWith('Océan')
    expect(mocks.save).toHaveBeenCalledWith({ theme: 'Océan' })
    expect(card('Océan')).toHaveAttribute('aria-pressed', 'true')
    // Le thème déjà actif n'est ni réappliqué ni réenregistré.
    fireEvent.click(card('Océan'))
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })

  it('suit le thème appliqué par la régie quand il change depuis l’entête', async () => {
    const view = renderScreen({ activeTheme: 'Studio' })
    await screen.findByRole('list', { name: 'Thèmes intégrés' })
    view.rerender(<LangContext.Provider value="fr"><ParametresScreen activeTheme="Ambre" /></LangContext.Provider>)
    expect(card('Ambre')).toHaveAttribute('aria-pressed', 'true')
    expect(card('Studio')).toHaveAttribute('aria-pressed', 'false')
  })

  it('se parcourt au clavier : un seul arrêt de tabulation, flèches, Début et Fin', async () => {
    setup({ theme: 'Aurora', customThemes: [mine('a1', 'Mon thème')] })
    renderScreen()
    await screen.findByRole('list', { name: 'Thèmes intégrés' })
    const applies = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-theme-ref]'))
    expect(applies).toHaveLength(14)
    // Le thème actif porte l'arrêt de tabulation, avec ses propres actions.
    expect(applies.filter((button) => button.tabIndex === 0).map((button) => button.dataset.themeRef)).toEqual(['Aurora'])
    expect(screen.getByRole('button', { name: 'Dupliquer Aurora' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('button', { name: 'Dupliquer Studio' })).toHaveAttribute('tabindex', '-1')
    card('Aurora').focus()
    fireEvent.keyDown(card('Aurora'), { key: 'ArrowRight' })
    expect(card('Daylight')).toHaveFocus()
    expect(card('Daylight')).toHaveAttribute('tabindex', '0')
    fireEvent.keyDown(card('Daylight'), { key: 'ArrowLeft' })
    expect(card('Aurora')).toHaveFocus()
    fireEvent.keyDown(card('Aurora'), { key: 'End' })
    expect(card('Mon thème')).toHaveFocus()
    fireEvent.keyDown(card('Mon thème'), { key: 'ArrowRight' })
    expect(card('Mon thème')).toHaveFocus()
    fireEvent.keyDown(card('Mon thème'), { key: 'Home' })
    expect(card('Studio')).toHaveFocus()
    fireEvent.keyDown(card('Studio'), { key: 'ArrowUp' })
    expect(card('Studio')).toHaveFocus()
    fireEvent.keyDown(card('Studio'), { key: 'Enter' })
    expect(mocks.save).not.toHaveBeenCalled()
  })
})

describe('Paramètres › Thèmes : création depuis un fond', () => {
  it('génère un brouillon depuis le fond le plus utilisé, sans rien enregistrer ni appliquer', async () => {
    setup({ customThemes: [mine('a1', 'Thème Aube Dorée')] })
    const onThemeChange = vi.fn()
    renderScreen({ onThemeChange })
    expect(await screen.findByText('Aube Dorée')).toBeInTheDocument()
    expect(screen.getByText('Votre fond le plus utilisé')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Clair' }))
    fireEvent.click(screen.getByRole('button', { name: 'Créer depuis mon fond le plus utilisé' }))
    expect(await screen.findByRole('heading', { name: 'Nouveau thème' })).toHaveFocus()
    expect(mocks.themeFromBackground).toHaveBeenCalledWith(dawn, { mode: 'light' })
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Thème Aube Dorée (2)')
    expect(screen.getByRole('combobox', { name: 'Thème de base' })).toHaveValue('Daylight')
    expect(screen.getByText('Modifications non enregistrées')).toBeInTheDocument()
    // Aperçu posé sur le fond d'origine, variables sur l'aperçu seulement.
    const projection = screen.getByRole('img', { name: 'Aperçu en direct — Projection' })
    expect(projection.querySelector('img')).toHaveAttribute('src', 'media://m/7')
    expect(projection.style.getPropertyValue('--accent')).toBe('#1f5fbf')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('')
    expect(mocks.save).not.toHaveBeenCalled()
    expect(getCustomThemes()).toEqual([])
    expect(onThemeChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Thème enregistré.')
    const saved = mocks.save.mock.calls[0][0] as Partial<AppSettingsView>
    expect(Object.keys(saved)).toEqual(['customThemes'])
    expect(saved.customThemes).toHaveLength(2)
    expect(saved.customThemes?.[0]).toEqual(mine('a1', 'Thème Aube Dorée'))
    expect(saved.customThemes?.[1]).toEqual({
      id: expect.stringMatching(/^th-[0-9a-z]+-[0-9a-z]{4}$/),
      name: 'Thème Aube Dorée (2)',
      base: 'Daylight',
      vars: themeOverrides(generatedVars, 'Daylight'),
      source: { mediaId: 7, title: 'Aube Dorée.webp' }
    })
    // La liste renvoyée rejoint le moteur ; le thème actif n'a pas changé.
    expect(getCustomThemes()).toEqual(saved.customThemes)
    expect(onThemeChange).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Modifier « Thème Aube Dorée (2) »' })).toBeInTheDocument()
    expect(screen.queryByText('Modifications non enregistrées')).not.toBeInTheDocument()
  })

  it('signale un fond illisible, une vidéo sans vignette lisible et une médiathèque sans image', async () => {
    mocks.themeFromBackground.mockResolvedValueOnce(null)
    const view = renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Créer depuis mon fond le plus utilisé' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de lire les couleurs de ce fond')
    expect(screen.queryByRole('heading', { name: 'Nouveau thème' })).not.toBeInTheDocument()
    view.unmount()

    mocks.mostUsed.mockResolvedValue(loop)
    mocks.themeFromBackground.mockResolvedValueOnce(null)
    const video = renderScreen()
    expect(await screen.findByText('Boucle louange')).toBeInTheDocument()
    expect(screen.getByText('vidéo')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Créer depuis mon fond le plus utilisé' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette vidéo n’a pas de vignette lisible')
    video.unmount()

    mocks.mostUsed.mockResolvedValue(null)
    renderScreen()
    expect(await screen.findByText(/Aucune image dans la médiathèque/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Créer depuis mon fond le plus utilisé' })).toBeDisabled()
  })

  it('propose un autre fond parmi les images et les vidéos à vignette', async () => {
    renderScreen()
    await screen.findByText('Aube Dorée')
    const other = screen.getByRole('button', { name: 'Depuis un autre fond…' })
    expect(other).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(other)
    const picker = screen.getByRole('group', { name: 'Choisir un fond' })
    // Sous le h3 « Créer un thème… » (lui-même sous le h2 « Thèmes ») : un h4, sans saut de niveau.
    expect(within(picker).getByRole('heading', { level: 4, name: 'Choisir un fond' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Créer un thème accordé à un fond' })).toBeInTheDocument()
    expect(within(picker).getByRole('button', { name: 'Aube Dorée' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(picker).queryByRole('button', { name: /Sans vignette/ })).not.toBeInTheDocument()
    fireEvent.click(within(picker).getByRole('button', { name: 'Boucle louange · vidéo' }))
    expect(screen.queryByRole('group', { name: 'Choisir un fond' })).not.toBeInTheDocument()
    expect(screen.getByText('Fond choisi')).toBeInTheDocument()
    const create = screen.getByRole('button', { name: 'Créer depuis ce fond' })
    expect(create).toHaveFocus()
    fireEvent.click(create)
    await screen.findByRole('heading', { name: 'Nouveau thème' })
    expect(mocks.themeFromBackground).toHaveBeenCalledWith(loop, { mode: 'dark' })
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Thème Boucle louange')
    expect(screen.getByRole('img', { name: 'Aperçu en direct — Projection' }).querySelector('img')).toHaveAttribute('src', 'media://poster/8?v=1')
  })

  it('refuse de créer au-delà de 50 thèmes personnels', async () => {
    setup({ customThemes: Array.from({ length: 50 }, (_, i) => mine(`t${i}`, `Thème ${i}`)) })
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Dupliquer Océan' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Limite de 50 thèmes personnels atteinte')
    expect(screen.queryByRole('heading', { name: 'Nouveau thème' })).not.toBeInTheDocument()
  })
})

describe('Paramètres › Thèmes : éditeur', () => {
  it('synchronise sélecteur de couleur et code hexadécimal, et met l’aperçu à jour localement', async () => {
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Dupliquer Océan' }))
    expect(await screen.findByRole('heading', { name: 'Nouveau thème' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Océan (copie)')
    expect(screen.getByRole('combobox', { name: 'Thème de base' })).toHaveValue('Océan')
    const picker = screen.getByLabelText('Accent', { exact: true })
    const hex = screen.getByRole('textbox', { name: 'Accent — code hexadécimal' })
    expect(picker).toHaveValue(THEMES['Océan']['--accent'])
    expect(hex).toHaveValue(THEMES['Océan']['--accent'])

    fireEvent.change(hex, { target: { value: '#AbC' } })
    expect(picker).toHaveValue('#aabbcc')
    expect(hex).toHaveValue('#AbC')
    fireEvent.change(picker, { target: { value: '#123456' } })
    expect(hex).toHaveValue('#123456')
    const consolePreview = screen.getByRole('img', { name: 'Aperçu en direct — Console' })
    expect(consolePreview.style.getPropertyValue('--accent')).toBe('#123456')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('')

    // Saisie invalide : signalée, l'aperçu garde la dernière couleur valide, puis le champ la reprend.
    fireEvent.change(hex, { target: { value: '#12' } })
    expect(hex).toHaveAttribute('aria-invalid', 'true')
    expect(hex).toHaveAccessibleDescription('Code attendu : #rrggbb')
    expect(consolePreview.style.getPropertyValue('--accent')).toBe('#123456')
    fireEvent.blur(hex)
    expect(hex).toHaveValue('#123456')
    expect(hex).toHaveAttribute('aria-invalid', 'false')

    // Typographie : police, majuscules, alignement et ombre de la projection.
    const projection = screen.getByRole('img', { name: 'Aperçu en direct — Projection' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Police' }), { target: { value: 'georgia' } })
    expect(projection.style.getPropertyValue('--p-font')).toBe("Georgia, 'Times New Roman', serif")
    const uppercase = screen.getByRole('switch', { name: 'Référence en majuscules' })
    expect(uppercase).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(uppercase)
    expect(projection.style.getPropertyValue('--p-ref-transform')).toBe('none')
    fireEvent.click(screen.getByRole('radio', { name: 'Gauche' }))
    expect(projection.style.getPropertyValue('--p-align')).toBe('left')
    const shadow = screen.getByRole('slider', { name: 'Intensité de l’ombre' })
    fireEvent.change(shadow, { target: { value: '0' } })
    expect(projection.style.getPropertyValue('--p-shadow')).toBe('none')
    expect(shadow).toHaveAttribute('aria-valuetext', 'aucune')

    // Annuler les modifications : retour au brouillon de départ.
    fireEvent.click(screen.getByRole('button', { name: 'Annuler les modifications' }))
    expect(hex).toHaveValue(THEMES['Océan']['--accent'])
    expect(projection.style.getPropertyValue('--p-align')).toBe('center')
    expect(screen.getByRole('button', { name: 'Annuler les modifications' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('laisse taper un code à six chiffres caractère par caractère, sans réécrire « #abc » en cours de frappe', async () => {
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Dupliquer Océan' }))
    await screen.findByRole('heading', { name: 'Nouveau thème' })
    const picker = screen.getByLabelText('Accent', { exact: true })
    const hex = screen.getByRole('textbox', { name: 'Accent — code hexadécimal' })
    for (const typed of ['#', '#a', '#ab', '#abc']) fireEvent.change(hex, { target: { value: typed } })
    // « #abc » est déjà une couleur valide : appliquée à l'aperçu, mais la saisie n'est pas réécrite.
    expect(picker).toHaveValue('#aabbcc')
    expect(hex).toHaveValue('#abc')
    for (const typed of ['#abcd', '#abcde', '#abcdef']) fireEvent.change(hex, { target: { value: typed } })
    expect(hex).toHaveValue('#abcdef')
    expect(picker).toHaveValue('#abcdef')
    // En quittant le champ, une forme courte est écrite en entier.
    fireEvent.change(hex, { target: { value: '#fed' } })
    fireEvent.blur(hex)
    expect(hex).toHaveValue('#ffeedd')
  })

  it('audite les contrastes en direct et les corrige', async () => {
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Dupliquer Studio' }))
    await screen.findByRole('heading', { name: 'Nouveau thème' })
    expect(screen.getByText('Tous les textes sont lisibles (WCAG AA).')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Texte secondaire — code hexadécimal' }), { target: { value: '#3a4a50' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Encre sur accent — code hexadécimal' }), { target: { value: '#3d8bff' } })
    const audit = screen.getByRole('region', { name: 'Contrastes' })
    expect(within(audit).getByText(/^Contrastes insuffisants : \d+$/)).toBeInTheDocument()
    expect(within(audit).getByText(/^Texte secondaire sur fond : \d(,\d)?:1, 4,5:1 attendu$/)).toBeInTheDocument()
    expect(within(audit).getByText(/^Texte secondaire sur panneau : \d(,\d)?:1, 4,5:1 attendu$/)).toBeInTheDocument()
    expect(within(audit).getByText('Encre sur accent : 1:1, 4,5:1 attendu')).toBeInTheDocument()
    const fix = within(audit).getByRole('button', { name: 'Corriger les contrastes' })
    fix.focus()
    fireEvent.click(fix)
    expect(within(audit).getByText('Tous les textes sont lisibles (WCAG AA).')).toBeInTheDocument()
    // Le bouton a disparu avec les écarts : le focus clavier passe au titre du bilan, pas au document.
    expect(within(audit).getByRole('heading', { name: 'Contrastes' })).toHaveFocus()
    expect(getActiveStatus()).toHaveTextContent('Contrastes corrigés')
    expect(screen.getByRole('textbox', { name: 'Texte secondaire — code hexadécimal' })).not.toHaveValue('#3a4a50')
  })

  it('enregistre la liste complète, puis enregistre et applique le thème modifié', async () => {
    const a = mine('a1', 'Premier', { vars: { '--accent': '#225588' } })
    const b = mine('b2', 'Second', { base: 'Ambre' })
    setup({ customThemes: [a, b] })
    const onThemeChange = vi.fn()
    renderScreen({ onThemeChange })
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Second' }))
    expect(await screen.findByRole('heading', { name: 'Modifier « Second »' })).toBeInTheDocument()
    expect(screen.queryByText('Modifications non enregistrées')).not.toBeInTheDocument()
    const name = screen.getByRole('textbox', { name: 'Nom' })

    // Nom requis, puis unique parmi mes thèmes.
    fireEvent.change(name, { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(name).toHaveAccessibleDescription('Donnez un nom au thème.')
    expect(name).toHaveFocus()
    fireEvent.change(name, { target: { value: 'premier' } })
    expect(name).toHaveAccessibleDescription('Un autre de vos thèmes porte déjà ce nom.')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(mocks.save).not.toHaveBeenCalled()

    fireEvent.change(name, { target: { value: '  Second soir ' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Fond de diapositive — code hexadécimal' }), { target: { value: '#101010' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Thème enregistré.')
    expect(mocks.save).toHaveBeenLastCalledWith({ customThemes: [a, { ...b, name: 'Second soir', vars: { '--slide': '#101010' } }] })
    expect(getCustomThemes().map((theme) => theme.name)).toEqual(['Premier', 'Second soir'])
    expect(onThemeChange).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Modifier « Second soir »' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et appliquer' }))
    await screen.findByText('Thème enregistré et appliqué.')
    expect(mocks.save).toHaveBeenLastCalledWith({
      customThemes: [a, { ...b, name: 'Second soir', vars: { '--slide': '#101010' } }],
      theme: 'custom:b2'
    })
    expect(onThemeChange).toHaveBeenCalledWith('custom:b2')

    // Retour à la galerie : la carte du thème édité reprend le focus, il est actif.
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux thèmes' }))
    expect(card('Second soir')).toHaveFocus()
    expect(card('Second soir')).toHaveAttribute('aria-pressed', 'true')
  })

  it('supprime le thème actif après confirmation et reflète le retour à Studio', async () => {
    const a = mine('a1', 'Premier')
    const b = mine('b2', 'Second', { base: 'Ambre' })
    setup({ theme: 'custom:b2', customThemes: [a, b] })
    setCustomThemes([a, b])
    const onThemeChange = vi.fn()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    renderScreen({ onThemeChange })
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Second' }))
    const remove = await screen.findByRole('button', { name: 'Supprimer' })
    fireEvent.click(remove)
    expect(confirm).toHaveBeenCalledWith('Supprimer le thème « Second » ? Cette action est définitive.')
    expect(mocks.save).not.toHaveBeenCalled()

    fireEvent.click(remove)
    expect(await screen.findByText('Thème « Second » supprimé : Studio est appliqué à la place.')).toHaveAttribute('role', 'status')
    expect(mocks.save).toHaveBeenCalledWith({ customThemes: [a] })
    expect(onThemeChange).toHaveBeenCalledWith('Studio')
    expect(getCustomThemes()).toEqual([a])
    expect(screen.queryByRole('heading', { name: /Modifier « Second »/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Second' })).not.toBeInTheDocument()
    expect(card('Studio')).toHaveAttribute('aria-pressed', 'true')
    expect(card('Studio')).toHaveFocus()
  })

  it('supprime un thème inactif sans changer le thème appliqué', async () => {
    const a = mine('a1', 'Premier')
    setup({ theme: 'Ambre', customThemes: [a] })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onThemeChange = vi.fn()
    renderScreen({ onThemeChange })
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Premier' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByText('Thème « Premier » supprimé.')).toHaveAttribute('role', 'status')
    expect(onThemeChange).not.toHaveBeenCalled()
    expect(screen.getByText(/Aucun thème personnel pour l’instant/)).toBeInTheDocument()
  })

  it('affiche les échecs d’enregistrement et de suppression sans fermer l’éditeur', async () => {
    setup({ customThemes: [mine('a1', 'Premier')] })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Premier' }))
    await screen.findByRole('heading', { name: 'Modifier « Premier »' })
    mocks.save.mockRejectedValueOnce(new Error('Disque plein'))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Le thème n’a pas pu être enregistré : Disque plein')
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveAttribute('aria-disabled', 'false')
    mocks.save.mockRejectedValueOnce(new Error('Base verrouillée'))
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Le thème n’a pas pu être supprimé : Base verrouillée')
    expect(screen.getByRole('heading', { name: 'Modifier « Premier »' })).toBeInTheDocument()
    expect(getCustomThemes()).toEqual([])
  })

  it('demande confirmation avant d’abandonner un brouillon non enregistré', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Dupliquer Bordeaux' }))
    await screen.findByRole('heading', { name: 'Nouveau thème' })
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux thèmes' }))
    expect(confirm).toHaveBeenCalledWith('Abandonner les modifications non enregistrées de ce thème ?')
    expect(screen.getByRole('heading', { name: 'Nouveau thème' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux thèmes' }))
    expect(screen.queryByRole('heading', { name: 'Nouveau thème' })).not.toBeInTheDocument()
    // Le focus revient sur la carte dupliquée.
    expect(card('Bordeaux')).toHaveFocus()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('garde les modifications faites pendant un enregistrement', async () => {
    setup({ customThemes: [mine('a1', 'Premier')] })
    let resolve!: (value: AppSettingsView) => void
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Premier' }))
    await screen.findByRole('heading', { name: 'Modifier « Premier »' })
    mocks.save.mockImplementationOnce((patch: Partial<AppSettingsView>) => new Promise<AppSettingsView>((done) => {
      resolve = (value) => done({ ...value, ...patch })
    }))
    const save = screen.getByRole('button', { name: 'Enregistrer' })
    save.focus()
    fireEvent.click(save)
    // Indisponible sans être disabled : le bouton activé au clavier garde le focus.
    expect(save).toHaveAttribute('aria-disabled', 'true')
    expect(save).toBeEnabled()
    expect(save).toHaveFocus()
    expect(getActiveStatus()).toHaveTextContent('Enregistrement du thème…')
    // Pendant l'enregistrement, un nouveau clic et le retour à la galerie sont sans effet.
    fireEvent.click(save)
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux thèmes' }))
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Modifier « Premier »' })).toBeInTheDocument()
    const hex = screen.getByRole('textbox', { name: 'Texte — code hexadécimal' })
    fireEvent.change(hex, { target: { value: '#fafafa' } })
    await act(async () => { resolve(current) })
    expect(hex).toHaveValue('#fafafa')
    expect(screen.getByText('Modifications non enregistrées')).toBeInTheDocument()
  })
})

describe('Paramètres › Thèmes : courses', () => {
  it('n’envoie qu’un enregistrement pour deux clics traités avant le rendu suivant', async () => {
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Dupliquer Océan' }))
    await screen.findByRole('heading', { name: 'Nouveau thème' })
    const save = screen.getByRole('button', { name: 'Enregistrer' })
    await act(async () => {
      save.click()
      save.click()
    })
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0][0].customThemes).toHaveLength(1)
  })

  it('relaie un enregistrement et applique le thème même si Paramètres est quitté pendant l’enregistrement', async () => {
    const a = mine('a1', 'Premier')
    setup({ customThemes: [a] })
    setCustomThemes([a])
    const onThemeChange = vi.fn()
    const view = renderScreen({ onThemeChange })
    fireEvent.click(await screen.findByRole('button', { name: 'Dupliquer Océan' }))
    await screen.findByRole('heading', { name: 'Nouveau thème' })
    let resolve!: () => void
    mocks.save.mockImplementationOnce((patch: Partial<AppSettingsView>) => new Promise<AppSettingsView>((done) => {
      resolve = () => { current = { ...current, ...patch }; done(current) }
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et appliquer' }))
    const sent = mocks.save.mock.calls[0][0] as Partial<AppSettingsView>
    const created = sent.customThemes?.[1] as CustomTheme
    // L'opérateur change d'onglet avant la réponse du main.
    view.unmount()
    await act(async () => { resolve() })
    // La régie connaît la nouvelle liste et applique le thème enregistré comme actif.
    expect(getCustomThemes().map((theme) => theme.id)).toEqual(['a1', created.id])
    expect(onThemeChange).toHaveBeenCalledWith(`custom:${created.id}`)
  })

  it('relaie une suppression même si Paramètres est quitté pendant la suppression : rien ne ressuscite', async () => {
    const a = mine('a1', 'Premier')
    const b = mine('b2', 'Second')
    setup({ theme: 'custom:b2', customThemes: [a, b] })
    setCustomThemes([a, b])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onThemeChange = vi.fn()
    const view = renderScreen({ onThemeChange, activeTheme: 'custom:b2' })
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Second' }))
    await screen.findByRole('heading', { name: 'Modifier « Second »' })
    let resolve!: () => void
    mocks.save.mockImplementationOnce((patch: Partial<AppSettingsView>) => new Promise<AppSettingsView>((done) => {
      resolve = () => { current = { ...current, ...patch, theme: 'Studio' }; done(current) }
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }))
    view.unmount()
    await act(async () => { resolve() })
    expect(getCustomThemes()).toEqual([a])
    expect(onThemeChange).toHaveBeenCalledWith('Studio')
  })

  it('n’écrase pas un brouillon ouvert pendant une génération lente', async () => {
    let finish!: (value: unknown) => void
    mocks.themeFromBackground.mockImplementationOnce(() => new Promise((done) => { finish = done }))
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Créer depuis mon fond le plus utilisé' }))
    expect(getActiveStatus()).toHaveTextContent('Analyse des couleurs du fond…')
    // Pendant l'analyse, l'opérateur duplique un modèle et commence à le modifier.
    fireEvent.click(screen.getByRole('button', { name: 'Dupliquer Océan' }))
    const name = await screen.findByRole('textbox', { name: 'Nom' })
    fireEvent.change(name, { target: { value: 'Océan du soir' } })
    await act(async () => { finish({ palette: { colors: [], dominant: '#000000', vivid: '#000000', luminance: 0, busyness: 0 }, vars: generatedVars }) })
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Océan du soir')
    expect(screen.getByRole('combobox', { name: 'Thème de base' })).toHaveValue('Océan')
    // Revenu à la galerie, la création est de nouveau possible.
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux thèmes' }))
    expect(screen.getByRole('button', { name: 'Créer depuis mon fond le plus utilisé' })).toHaveAttribute('aria-disabled', 'false')
  })
})

describe('Paramètres › Thèmes en anglais', () => {
  it('traduit la galerie, la création, l’éditeur et l’audit', async () => {
    renderScreen({}, 'en')
    expect(await screen.findByRole('heading', { name: 'Built-in themes' })).toBeInTheDocument()
    expect(screen.getByText('Themes')).toBeInTheDocument()
    expect(screen.getByText('Your most used background')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'From another background…' })).toBeInTheDocument()
    expect(card('Studio')).toHaveAccessibleDescription(/Active/)
    fireEvent.click(screen.getByRole('button', { name: 'Create from my most used background' }))
    const editor = (await screen.findByRole('heading', { name: 'New theme' })).closest('section') as HTMLElement
    expect(within(editor).getByRole('textbox', { name: 'Name' })).toHaveValue('Aube Dorée theme')
    for (const label of ['Save', 'Save and apply', 'Undo changes', 'Back to themes']) {
      expect(within(editor).getByRole('button', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByRole('group', { name: 'Console colours' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Projection typography' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Secondary text — hex code' }), { target: { value: '#c0c4cc' } })
    expect(screen.getByText(/^Secondary text on background: \d(\.\d)?:1, 4\.5:1 expected$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fix contrast' })).toBeInTheDocument()
  })
})
