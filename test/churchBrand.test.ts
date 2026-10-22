import { describe, expect, it } from 'vitest'
import type { ChurchBrand, MediaItem, MonthTheme, ProjectedChurchBrand } from '../src/shared/types'
import {
  CHURCH_BRAND_DISPLAYS,
  CHURCH_BRAND_POSITIONS,
  CHURCH_BRAND_SIZES,
  CHURCH_NAME_MAX_LENGTH,
  DEFAULT_CHURCH_BRAND,
  DEFAULT_MONTH_THEME,
  MONTH_THEME_DISPLAYS,
  MONTH_THEME_HOME_MODES,
  MONTH_THEME_TITLE_MAX_LENGTH,
  churchBrandLayout,
  churchBrandMarks,
  churchBrandParts,
  churchBrandPlacement,
  churchBrandShownOn,
  churchBrandWithoutMedia,
  findChurchLogo,
  isChurchLogoCandidate,
  monthThemeMode,
  normalizeChurchBrand,
  normalizeChurchName,
  normalizeMonthTheme,
  normalizeProjectedChurchBrand,
  projectChurchBrand,
  sameChurchBrand
} from '../src/shared/churchBrand'
import { DEFAULT_REFERENCE_STYLE } from '../src/shared/referenceStyle'
import { churchBrand, projectedChurchBrand } from '../src/main/ipc/churchBrandValidation'

const grace: ChurchBrand = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'top-left', size: 'large', showOnHome: true, monthTheme: DEFAULT_MONTH_THEME }
const media: MediaItem[] = [
  { id: 5, type: 'video', title: 'Clip', category: 'Fonds', color: '#000', src: 'media://m/5' },
  { id: 6, type: 'logo', title: 'Logo église', category: 'Logos', color: '#000', src: 'media://m/6' },
  { id: 7, type: 'image', title: 'Photo', category: 'Fonds', color: '#000', src: 'media://m/7' },
  { id: 8, type: 'image', title: 'Fichier déplacé', category: 'Fonds', color: '#000' }
]

describe('identité de l’église : modèle partagé', () => {
  it('shows nothing by default, at the historic bottom-right corner, never on the home screen', () => {
    expect(DEFAULT_CHURCH_BRAND).toEqual({
      name: '', logoMediaId: null, display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false, monthTheme: DEFAULT_MONTH_THEME
    })
    // Thème du mois : sans image, rien ; une image choisie s'affiche en haut à droite, pas à l'accueil.
    expect(DEFAULT_MONTH_THEME).toEqual({ mediaId: null, display: 'shown', position: 'top-right', size: 'medium', home: 'hidden' })
    expect(Object.isFrozen(DEFAULT_CHURCH_BRAND)).toBe(true)
    expect(Object.isFrozen(DEFAULT_MONTH_THEME)).toBe(true)
    expect(MONTH_THEME_DISPLAYS).toEqual(['shown', 'hidden'])
    expect(MONTH_THEME_HOME_MODES).toEqual(['hidden', 'corner', 'featured'])
    expect(CHURCH_BRAND_DISPLAYS).toEqual(['both', 'name', 'logo', 'hidden'])
    expect(CHURCH_BRAND_POSITIONS).toEqual(['bottom-right', 'bottom-left', 'top-right', 'top-left'])
    expect(CHURCH_BRAND_SIZES).toEqual(['small', 'medium', 'large'])
  })

  it('keeps a valid identity as a detached copy, and replaces each unknown field by the default one', () => {
    const brand = normalizeChurchBrand(grace)
    expect(brand).toEqual(grace)
    expect(brand).not.toBe(grace)
    for (const value of [null, undefined, 42, 'Église', [], {}]) expect(normalizeChurchBrand(value), String(value)).toEqual(DEFAULT_CHURCH_BRAND)
    expect(normalizeChurchBrand({
      name: 12, logoMediaId: 'C:/logo.png', display: 'banner', position: 'center', size: 'xl', showOnHome: 'oui', futur: true
    })).toEqual(DEFAULT_CHURCH_BRAND)
    for (const logoMediaId of [0, -3, 1.5, Number.NaN, Number.MAX_VALUE]) expect(normalizeChurchBrand({ logoMediaId }).logoMediaId).toBeNull()
  })

  it('keeps the name on one trimmed line of 80 characters at most', () => {
    expect(normalizeChurchName('  Église de la Grâce \n')).toBe('Église de la Grâce')
    expect(normalizeChurchName('Église\nde la\tGrâce')).toBe('Église de la Grâce')
    expect(normalizeChurchName(null)).toBe('')
    const long = normalizeChurchName(`${'a'.repeat(79)}  ${'b'.repeat(10)}`)
    expect(long).toBe('a'.repeat(79))
    expect(normalizeChurchName('é'.repeat(120))).toHaveLength(CHURCH_NAME_MAX_LENGTH)
  })

  it('keeps the relayed logo source only with a chosen logo, and compares identities field by field', () => {
    const projected: ProjectedChurchBrand = { ...grace, logoSrc: 'media://m/6' }
    expect(normalizeProjectedChurchBrand(projected)).toEqual(projected)
    expect(normalizeProjectedChurchBrand({ ...projected, logoMediaId: null })).toEqual({ ...grace, logoMediaId: null })
    expect(normalizeProjectedChurchBrand({ ...grace, logoSrc: '  ' })).toEqual(grace)
    expect(normalizeProjectedChurchBrand({ ...grace, logoSrc: 42 })).toEqual(grace)
    expect(normalizeProjectedChurchBrand(null)).toEqual(DEFAULT_CHURCH_BRAND)
    expect(sameChurchBrand(projected, { ...projected })).toBe(true)
    expect(sameChurchBrand(projected, grace)).toBe(false)
    expect(sameChurchBrand(grace, { ...grace, size: 'small' })).toBe(false)
  })

  it('resolves the logo in the media library: images and logos with a readable file, never a video', () => {
    expect(media.filter(isChurchLogoCandidate).map((item) => item.id)).toEqual([6, 7, 8])
    expect(findChurchLogo(media, 6)?.title).toBe('Logo église')
    expect(findChurchLogo(media, 5)).toBeUndefined()
    expect(findChurchLogo(media, null)).toBeUndefined()
    expect(projectChurchBrand(grace, media)).toEqual({ ...grace, logoSrc: 'media://m/6' })
    expect(projectChurchBrand({ ...grace, logoMediaId: 7 }, media).logoSrc).toBe('media://m/7')
    // Vidéo, fichier introuvable, média supprimé : pas de logo, sans erreur.
    for (const logoMediaId of [5, 8, 99]) expect(projectChurchBrand({ ...grace, logoMediaId }, media)).toEqual({ ...grace, logoMediaId })
    expect(projectChurchBrand(undefined, media)).toEqual(DEFAULT_CHURCH_BRAND)
  })

  it('shows only what the display mode asks for and what is filled in', () => {
    const projected = { ...grace, logoSrc: 'media://m/6' }
    expect(churchBrandParts(projected)).toEqual({ logo: true, name: true })
    expect(churchBrandParts({ ...projected, display: 'name' })).toEqual({ logo: false, name: true })
    expect(churchBrandParts({ ...projected, display: 'logo' })).toEqual({ logo: true, name: false })
    expect(churchBrandParts({ ...projected, display: 'hidden' })).toEqual({ logo: false, name: false })
    expect(churchBrandParts({ ...grace, name: '' })).toEqual({ logo: false, name: false })
    expect(churchBrandParts({ ...grace, display: 'logo' })).toEqual({ logo: false, name: false })
  })

  it('stays off the black, blank and shared-window screens, and off the home screen unless asked', () => {
    for (const screen of ['welcome', 'clear', 'verse', 'song', 'text', 'image', 'timer', 'poll'] as const) expect(churchBrandShownOn(screen, false), screen).toBe(true)
    for (const screen of ['black', 'blank', 'liveCapture'] as const) expect(churchBrandShownOn(screen, true), screen).toBe(false)
    expect(churchBrandShownOn('home', false)).toBe(false)
    expect(churchBrandShownOn('home', true)).toBe(true)
  })

  it('moves to the opposite vertical corner when the reference holds the same edge or the lower third holds the bottom', () => {
    expect(churchBrandPlacement('top-left', null)).toBe('top-left')
    expect(churchBrandPlacement('top-left', DEFAULT_REFERENCE_STYLE)).toBe('bottom-left')
    expect(churchBrandPlacement('bottom-right', DEFAULT_REFERENCE_STYLE)).toBe('bottom-right')
    expect(churchBrandPlacement('bottom-right', { preset: 'capsule', position: 'bottom-right' })).toBe('top-right')
    expect(churchBrandPlacement('top-right', { preset: 'minimal', position: 'top-right' })).toBe('bottom-right')
    // Même bord : une référence centrée, ou longue au coin opposé, s'étend jusqu'à l'identité.
    expect(churchBrandPlacement('top-right', { preset: 'badge', position: 'top-center' })).toBe('bottom-right')
    expect(churchBrandPlacement('bottom-left', { preset: 'capsule', position: 'bottom-center' })).toBe('top-left')
    expect(churchBrandPlacement('bottom-right', { preset: 'capsule', position: 'bottom-center' })).toBe('top-right')
    expect(churchBrandPlacement('top-right', DEFAULT_REFERENCE_STYLE)).toBe('bottom-right')
    expect(churchBrandPlacement('bottom-left', { preset: 'encadre', position: 'top-center' })).toBe('bottom-left')
    // « Sous le verset » n'occupe aucun bord.
    expect(churchBrandPlacement('bottom-left', { preset: 'classique', position: 'bottom-left' })).toBe('bottom-left')
    expect(churchBrandPlacement('top-right', { preset: 'classique', position: 'top-right' })).toBe('top-right')
    // Le bandeau occupe tout le bas, quelle que soit la position enregistrée.
    expect(churchBrandPlacement('bottom-left', { preset: 'bandeau', position: 'top-left' })).toBe('top-left')
    expect(churchBrandPlacement('bottom-right', { preset: 'bandeau', position: 'top-left' })).toBe('top-right')
    expect(churchBrandPlacement('top-right', { preset: 'bandeau', position: 'top-right' })).toBe('top-right')
  })

  it('describes the room the fitted text leaves to the shown identity, and nothing when it is not shown', () => {
    const shown: ProjectedChurchBrand = { ...grace, position: 'bottom-right', size: 'medium', showOnHome: false, logoSrc: 'media://m/6' }
    expect(churchBrandLayout(shown, 'verse', null)).toBe('bottom-right:medium:logo')
    expect(churchBrandLayout({ ...shown, display: 'name' }, 'text')).toBe('bottom-right:medium:name')
    expect(churchBrandLayout({ ...shown, logoSrc: undefined }, 'song')).toBe('bottom-right:medium:name')
    // Le coin évité suit la référence : le bandeau renvoie l'identité en haut.
    expect(churchBrandLayout({ ...shown, size: 'large' }, 'verse', { preset: 'bandeau', position: 'top-left' })).toBe('top-right:large:logo')
    expect(churchBrandLayout(shown, 'black')).toBe('')
    expect(churchBrandLayout(shown, 'home')).toBe('')
    expect(churchBrandLayout({ ...shown, display: 'hidden' }, 'verse')).toBe('')
    expect(churchBrandLayout({ ...shown, name: '', logoSrc: undefined }, 'verse')).toBe('')
  })
})

// Thème du mois : la photo (7) choisie, grande, en haut à droite et grande au centre de l'accueil.
const theme: MonthTheme = { mediaId: 7, display: 'shown', position: 'top-right', size: 'large', home: 'featured' }
const withTheme: ChurchBrand = { ...grace, monthTheme: theme }
// Logo et nom en bas à droite, thème moyen en haut à droite : les réglages par défaut d'une église.
const both: ProjectedChurchBrand = {
  ...grace, position: 'bottom-right', size: 'medium', showOnHome: false, logoSrc: 'media://m/6',
  monthTheme: { ...theme, size: 'medium', home: 'hidden' }, monthThemeSrc: 'media://m/7', monthThemeTitle: 'Photo'
}

describe('thème du mois : modèle partagé', () => {
  it('gives an identity saved before the theme of the month the default theme, and normalizes each theme field', () => {
    const saved = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'top-left', size: 'large', showOnHome: true }
    expect(normalizeChurchBrand(JSON.parse(JSON.stringify(saved)))).toEqual({ ...saved, monthTheme: DEFAULT_MONTH_THEME })
    const brand = normalizeChurchBrand(withTheme)
    expect(brand).toEqual(withTheme)
    expect(brand.monthTheme).not.toBe(theme)
    expect(normalizeChurchBrand(saved).monthTheme).not.toBe(DEFAULT_MONTH_THEME)
    for (const value of [null, 42, 'thème', []]) expect(normalizeChurchBrand({ ...grace, monthTheme: value }).monthTheme, String(value)).toEqual(DEFAULT_MONTH_THEME)
    expect(normalizeMonthTheme({ mediaId: 'C:/theme.png', display: 'flash', position: 'center', size: 'xl', home: 'partout', futur: true })).toEqual(DEFAULT_MONTH_THEME)
    expect(normalizeMonthTheme({ ...theme, display: 'hidden', home: 'corner' })).toEqual({ ...theme, display: 'hidden', home: 'corner' })
    for (const mediaId of [0, -1, 2.5, Number.NaN]) expect(normalizeMonthTheme({ ...theme, mediaId }).mediaId).toBeNull()
  })

  it('resolves the theme image like the logo, relays its title, and compares the theme field by field', () => {
    expect(projectChurchBrand(withTheme, media)).toEqual({ ...withTheme, logoSrc: 'media://m/6', monthThemeSrc: 'media://m/7', monthThemeTitle: 'Photo' })
    // Vidéo, fichier introuvable, média supprimé : pas de thème, le logo reste.
    for (const mediaId of [5, 8, 99]) {
      const projected = projectChurchBrand({ ...withTheme, monthTheme: { ...theme, mediaId } }, media)
      expect(projected, String(mediaId)).toEqual({ ...withTheme, monthTheme: { ...theme, mediaId }, logoSrc: 'media://m/6' })
    }
    const projected: ProjectedChurchBrand = { ...withTheme, monthThemeSrc: 'media://m/7', monthThemeTitle: 'Photo' }
    expect(normalizeProjectedChurchBrand(projected)).toEqual(projected)
    expect(normalizeProjectedChurchBrand({ ...projected, monthTheme: { ...theme, mediaId: null } })).toEqual({ ...withTheme, monthTheme: { ...theme, mediaId: null } })
    expect(normalizeProjectedChurchBrand({ ...projected, monthThemeSrc: '  ' })).toEqual(withTheme)
    expect(normalizeProjectedChurchBrand({ ...projected, monthThemeTitle: 42 })).toEqual({ ...withTheme, monthThemeSrc: 'media://m/7' })
    expect(normalizeProjectedChurchBrand({ ...projected, monthThemeTitle: 'é'.repeat(300) }).monthThemeTitle).toHaveLength(MONTH_THEME_TITLE_MAX_LENGTH)
    expect(sameChurchBrand(projected, { ...projected, monthTheme: { ...theme } })).toBe(true)
    expect(sameChurchBrand(projected, { ...projected, monthTheme: { ...theme, size: 'small' } })).toBe(false)
    expect(sameChurchBrand(projected, { ...projected, monthThemeTitle: 'Autre' })).toBe(false)
    expect(sameChurchBrand(withTheme, projected)).toBe(false)
  })

  it('shows the theme only with an image, never on the bare screens, and on the home screens as asked', () => {
    const shown = { monthTheme: theme, monthThemeSrc: 'media://m/7' }
    for (const screen of ['verse', 'song', 'text', 'image', 'timer', 'poll'] as const) expect(monthThemeMode(shown, screen), screen).toBe('corner')
    for (const screen of ['black', 'blank', 'liveCapture'] as const) expect(monthThemeMode(shown, screen), screen).toBe('hidden')
    // Accueil (H), « Bienvenue » au lancement et après un effacement : le réglage de l'accueil.
    for (const home of MONTH_THEME_HOME_MODES) {
      for (const screen of ['home', 'welcome', 'clear'] as const) expect(monthThemeMode({ ...shown, monthTheme: { ...theme, home } }, screen), `${home} ${screen}`).toBe(home)
    }
    expect(monthThemeMode({ monthTheme: theme }, 'verse')).toBe('hidden')
    expect(monthThemeMode({ ...shown, monthTheme: { ...theme, display: 'hidden' } }, 'verse')).toBe('hidden')
    expect(monthThemeMode({ ...shown, monthTheme: { ...theme, display: 'hidden' } }, 'home')).toBe('hidden')
  })

  it('stacks the theme on the logo of the same corner, each image moving away from the reference on its own', () => {
    const logoAndName = { position: 'bottom-right', size: 'medium', logo: true, name: true }
    // Sans référence : chacun son coin.
    expect(churchBrandMarks(both, 'text')).toEqual({ brand: logoAndName, theme: { mode: 'corner', position: 'top-right', size: 'medium', stacked: false } })
    // Référence par défaut en haut à gauche : le thème descend en bas à droite et s'empile sur le logo, resté en bas.
    expect(churchBrandMarks(both, 'verse', DEFAULT_REFERENCE_STYLE)).toEqual({
      brand: logoAndName, theme: { mode: 'corner', position: 'bottom-right', size: 'medium', stacked: true }
    })
    // Bandeau (tout le bas) : le logo monte en haut à droite, le thème y reste, empilé.
    expect(churchBrandMarks(both, 'verse', { preset: 'bandeau', position: 'top-left' })).toMatchObject({
      brand: { position: 'top-right' }, theme: { position: 'top-right', stacked: true }
    })
    // Référence en bas à droite : le logo monte, le thème reste en haut ; empilés.
    expect(churchBrandMarks(both, 'verse', { preset: 'capsule', position: 'bottom-right' })).toMatchObject({
      brand: { position: 'top-right' }, theme: { position: 'top-right', stacked: true }
    })
    // Coins différents d'un même bord : côte à côte, sans empilement.
    expect(churchBrandMarks({ ...both, position: 'top-left' }, 'text').theme).toMatchObject({ position: 'top-right', stacked: false })
    // Logo et nom absents de l'écran (accueil sans identité, identité masquée) : rien sur quoi s'empiler.
    const sameCorner: ProjectedChurchBrand = { ...both, monthTheme: { ...both.monthTheme, position: 'bottom-right', home: 'corner' } }
    expect(churchBrandMarks(sameCorner, 'home')).toEqual({ brand: null, theme: { mode: 'corner', position: 'bottom-right', size: 'medium', stacked: false } })
    expect(churchBrandMarks({ ...sameCorner, display: 'hidden' }, 'text').theme).toMatchObject({ stacked: false })
    expect(churchBrandMarks(sameCorner, 'text').theme).toMatchObject({ stacked: true })
    // Grand au centre de l'accueil, identité comprise : jamais empilé.
    const featured: ProjectedChurchBrand = { ...both, showOnHome: true, monthTheme: { ...both.monthTheme, home: 'featured' } }
    expect(churchBrandMarks(featured, 'home')).toEqual({ brand: logoAndName, theme: { mode: 'featured' } })
    expect(churchBrandMarks(featured, 'welcome').theme).toEqual({ mode: 'featured' })
    expect(churchBrandMarks(featured, 'verse', DEFAULT_REFERENCE_STYLE).theme).toMatchObject({ mode: 'corner', position: 'bottom-right' })
    expect(churchBrandMarks(both, 'home')).toEqual({ brand: null, theme: null })
    expect(churchBrandMarks(both, 'black')).toEqual({ brand: null, theme: null })
  })

  it('restarts the text fit when the theme takes, leaves or stacks on an edge', () => {
    expect(churchBrandLayout(both, 'text')).toBe('bottom-right:medium:logo|theme:top-right:medium')
    expect(churchBrandLayout(both, 'verse', DEFAULT_REFERENCE_STYLE)).toBe('bottom-right:medium:logo|theme:bottom-right:medium:stacked')
    expect(churchBrandLayout({ ...both, monthTheme: { ...both.monthTheme, size: 'large' } }, 'text')).toBe('bottom-right:medium:logo|theme:top-right:large')
    expect(churchBrandLayout({ ...both, display: 'hidden' }, 'text')).toBe('|theme:top-right:medium')
    expect(churchBrandLayout({ ...both, monthThemeSrc: undefined }, 'text')).toBe('bottom-right:medium:logo')
    expect(churchBrandLayout({ ...both, monthTheme: { ...both.monthTheme, display: 'hidden' } }, 'text')).toBe('bottom-right:medium:logo')
    // Grand au centre de l'accueil : aucun texte ajusté à écarter.
    expect(churchBrandLayout({ ...both, monthTheme: { ...both.monthTheme, home: 'featured' } }, 'home')).toBe('')
  })

  it('forgets only a removed media: its image leaves, the other one stays resolved', () => {
    const projected = projectChurchBrand(withTheme, media)
    expect(churchBrandWithoutMedia(projected, 7)).toEqual({ ...withTheme, logoSrc: 'media://m/6', monthTheme: { ...theme, mediaId: null } })
    expect(churchBrandWithoutMedia(projected, 6)).toEqual({ ...withTheme, logoMediaId: null, monthThemeSrc: 'media://m/7', monthThemeTitle: 'Photo' })
    const shared = projectChurchBrand({ ...withTheme, logoMediaId: 7 }, media)
    expect(churchBrandWithoutMedia(shared, 7)).toEqual({ ...withTheme, logoMediaId: null, monthTheme: { ...theme, mediaId: null } })
    expect(churchBrandWithoutMedia(projected, 99)).toEqual(projected)
    // Copie détachée : l'identité courante n'est pas modifiée.
    expect(projected.monthTheme.mediaId).toBe(7)
    expect(projected.monthThemeSrc).toBe('media://m/7')
  })
})

describe('identité de l’église : validation IPC', () => {
  it('accepts a complete identity as a detached copy without unknown fields', () => {
    expect(churchBrand({ ...grace, futur: 1 }, 'Identité')).toEqual(grace)
    expect(churchBrand({ ...grace, logoMediaId: null }, 'Identité')).toEqual({ ...grace, logoMediaId: null })
  })

  it('refuses a partial identity, an unknown value, a long name or a path instead of a media id', () => {
    expect(() => churchBrand({ name: 'Église' }, 'Identité')).toThrow('Identité, champ « logoMediaId » invalide')
    expect(() => churchBrand({ ...grace, position: 'center' }, 'Identité')).toThrow('Identité, champ « position » invalide')
    expect(() => churchBrand({ ...grace, name: 'a'.repeat(81) }, 'Identité')).toThrow('80 caractères au plus')
    expect(() => churchBrand({ ...grace, logoMediaId: 'C:/logo.png' }, 'Identité')).toThrow('entier positif attendu')
    expect(() => churchBrand({ ...grace, showOnHome: 1 }, 'Identité')).toThrow('booléen attendu')
  })

  it('relays only a media:// logo source to the outputs', () => {
    expect(projectedChurchBrand({ ...grace, logoSrc: 'media://m/6' }, 'Identité')).toEqual({ ...grace, logoSrc: 'media://m/6' })
    expect(projectedChurchBrand(grace, 'Identité')).toEqual(grace)
    for (const logoSrc of ['C:\\logos\\eglise.png', 'file:///C:/eglise.png', 'media://m/', 'media://poster/6', 'data:image/png;base64,AAAA', 6]) {
      expect(() => projectedChurchBrand({ ...grace, logoSrc }, 'Identité'), String(logoSrc)).toThrow('Identité, champ « logoSrc » invalide')
    }
  })

  it('requires the complete theme of the month, designated by its media id', () => {
    expect(churchBrand({ ...withTheme, monthTheme: { ...theme, futur: 1 } }, 'Identité')).toEqual(withTheme)
    expect(churchBrand({ ...withTheme, monthTheme: { ...theme, mediaId: null } }, 'Identité')).toEqual({ ...withTheme, monthTheme: { ...theme, mediaId: null } })
    // Identité de l'ancienne forme : la régie envoie toujours une identité normalisée, donc complète.
    const saved = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'top-left', size: 'large', showOnHome: true }
    expect(() => churchBrand(saved, 'Identité')).toThrow('Identité, champ « monthTheme » invalide : objet attendu')
    expect(() => churchBrand({ ...withTheme, monthTheme: { mediaId: 7 } }, 'Identité')).toThrow('Identité, champ « monthTheme », champ « display » invalide')
    expect(() => churchBrand({ ...withTheme, monthTheme: { ...theme, home: 'partout' } }, 'Identité')).toThrow('Identité, champ « monthTheme », champ « home » invalide')
    expect(() => churchBrand({ ...withTheme, monthTheme: { ...theme, position: 'center' } }, 'Identité')).toThrow('champ « position » invalide')
    expect(() => churchBrand({ ...withTheme, monthTheme: { ...theme, mediaId: 'C:/theme.png' } }, 'Identité')).toThrow('entier positif attendu')
  })

  it('relays only a media:// theme source to the outputs, with a bounded title', () => {
    const projected = { ...withTheme, logoSrc: 'media://m/6', monthThemeSrc: 'media://m/7', monthThemeTitle: 'Thème du mois' }
    expect(projectedChurchBrand(projected, 'Identité')).toEqual(projected)
    for (const monthThemeSrc of ['C:\\themes\\mois.png', 'file:///C:/mois.png', 'media://m/', 'media://poster/7', 'https://exemple.org/mois.png', 'data:image/png;base64,AAAA', 7]) {
      expect(() => projectedChurchBrand({ ...projected, monthThemeSrc }, 'Identité'), String(monthThemeSrc)).toThrow('Identité, champ « monthThemeSrc » invalide')
    }
    expect(() => projectedChurchBrand({ ...projected, monthThemeTitle: 'a'.repeat(MONTH_THEME_TITLE_MAX_LENGTH + 1) }, 'Identité')).toThrow('Identité, champ « monthThemeTitle » invalide')
  })
})
