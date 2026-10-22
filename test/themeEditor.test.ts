import { describe, expect, it } from 'vitest'
import type { CustomTheme } from '@shared/types'
import { THEMES, themeOverrides } from '@/lib/theme'
import { auditThemeContrast, VERSION_BADGE_INK } from '@/lib/themeBuilder'
import {
  colorInputValue, CONSOLE_COLOR_TOKENS, contrastIssueKeys, customThemeVars, duplicateThemeDraft, EXTRA_COLOR_TOKENS,
  formatContrastRatio, generatedThemeDraft, isThemeNameTaken, mediaDisplayTitle, newThemeId, normalizeHex,
  PROJECTION_COLOR_TOKENS, PROJECTION_FONTS, projectionAlign, projectionFontId, rebaseTheme, sameTheme, setThemeVar,
  shadowFromIntensity, shadowIntensity, themeBase, themePreviewVars, themeTokenLabelKey, uniqueThemeName, upsertTheme
} from '@/lib/themeEditor'
import { translate } from '@/lib/i18n'
import { scrollToSettingsTop } from '@/operator/screens/settings/ThemeEditor'

const theme = (id: string, name: string, extra: Partial<CustomTheme> = {}): CustomTheme => ({ id, name, base: 'Studio', vars: {}, ...extra })

describe('identifiants et noms des thèmes de l’utilisateur', () => {
  it('forge un identifiant th-<horodatage>-<suffixe> qui n’existe pas encore', () => {
    const id = newThemeId([], Date.UTC(2026, 9, 21), () => 0.5)
    expect(id).toMatch(/^th-[0-9a-z]+-[0-9a-z]{4}$/)
    expect(id.length).toBeLessThanOrEqual(64)
    // Même horodatage, même tirage : l'identifiant pris est évité.
    let calls = 0
    const random = (): number => (calls++ < 3 ? 0.5 : 0.25)
    expect(newThemeId([id], Date.UTC(2026, 9, 21), random)).not.toBe(id)
    // Tirage figé : un compteur départage au-delà de huit essais.
    const frozen = (): number => 0.5
    const taken = [id]
    const next = newThemeId(taken, Date.UTC(2026, 9, 21), frozen)
    expect(next).toBe(`${id}-8`)
  })

  it('dédoublonne un nom sans tenir compte de la casse ni des espaces, en 80 caractères au plus', () => {
    const themes = [theme('a', 'Thème Aube'), theme('b', 'thème aube (2) ')]
    expect(uniqueThemeName('  Thème   Aube ', themes)).toBe('Thème Aube (3)')
    expect(uniqueThemeName('Océan', themes)).toBe('Océan')
    const long = 'x'.repeat(90)
    expect(uniqueThemeName(long, [])).toHaveLength(80)
    const taken = uniqueThemeName(long, [theme('c', 'x'.repeat(80))])
    expect(taken).toHaveLength(80)
    expect(taken.endsWith(' (2)')).toBe(true)
    expect(isThemeNameTaken('THÈME AUBE', themes)).toBe(true)
    expect(isThemeNameTaken('Thème Aube', themes, 'a')).toBe(false)
  })

  it('retire l’extension de fichier d’un titre de média', () => {
    expect(mediaDisplayTitle('Aube Dorée.webp')).toBe('Aube Dorée')
    expect(mediaDisplayTitle(' boucle.MP4 ')).toBe('boucle')
    expect(mediaDisplayTitle('Fond sobre')).toBe('Fond sobre')
    expect(mediaDisplayTitle('.png')).toBe('.png')
  })
})

describe('brouillons', () => {
  it('garde d’un thème généré les seules variables qui diffèrent de sa base, et son fond d’origine', () => {
    const vars = { ...THEMES.Daylight, '--accent': '#123456' }
    const draft = generatedThemeDraft({ id: 'th-1', name: 'Thème Aube', mode: 'light', vars, media: { id: 7, title: 'a'.repeat(600) } })
    expect(draft).toMatchObject({ id: 'th-1', name: 'Thème Aube', base: 'Daylight', vars: { '--accent': '#123456' } })
    expect(Object.keys(draft.vars)).toEqual(['--accent'])
    expect(draft.source).toEqual({ mediaId: 7, title: 'a'.repeat(500) })
    expect(generatedThemeDraft({ id: 'th-2', name: 'n', mode: 'dark', vars, media: { id: 1, title: 't' } }).base).toBe('Studio')
  })

  it('duplique un thème intégré sans surcharge, et un thème de l’utilisateur avec ses variables détachées', () => {
    expect(duplicateThemeDraft('Océan', 'th-1', 'Océan (copie)')).toEqual({ id: 'th-1', name: 'Océan (copie)', base: 'Océan', vars: {} })
    expect(duplicateThemeDraft('inconnu', 'th-1', 'x').base).toBe('Studio')
    const source = theme('a', 'Mon thème', { base: 'Lumière', vars: { '--accent': '#111111' }, source: { mediaId: 3, title: 'Aube' } })
    const copy = duplicateThemeDraft(source, 'th-2', 'Mon thème (copie)')
    expect(copy).toEqual({ id: 'th-2', name: 'Mon thème (copie)', base: 'Lumière', vars: { '--accent': '#111111' }, source: { mediaId: 3, title: 'Aube' } })
    copy.vars['--accent'] = '#222222'
    expect(source.vars['--accent']).toBe('#111111')
    expect(duplicateThemeDraft(theme('b', 'Sans fond'), 'th-3', 'c').source).toBeUndefined()
  })

  it('enregistre une variable modifiée comme surcharge, et la retire quand elle revient à la base', () => {
    const draft = theme('a', 'A', { base: 'Océan' })
    const edited = setThemeVar(draft, '--accent', '#ff0000')
    expect(edited.vars).toEqual({ '--accent': '#ff0000' })
    expect(draft.vars).toEqual({})
    expect(setThemeVar(edited, '--accent', THEMES['Océan']['--accent']).vars).toEqual({})
    expect(customThemeVars(edited)).toEqual({ ...THEMES['Océan'], '--accent': '#ff0000' })
    expect(customThemeVars(theme('b', 'B', { base: 'disparu' }))).toEqual(THEMES.Studio)
    expect(themeBase('disparu')).toBe('Studio')
  })

  it('change de base en gardant les modifications, sauf celles devenues identiques à la nouvelle base', () => {
    const draft = theme('a', 'A', { base: 'Studio', vars: { '--accent': THEMES.Daylight['--accent'], '--txt': '#fefefe' } })
    const rebased = rebaseTheme(draft, 'Daylight')
    expect(rebased.base).toBe('Daylight')
    expect(rebased.vars).toEqual({ '--txt': '#fefefe' })
    expect(rebaseTheme(draft, 'n’existe pas').base).toBe('Studio')
  })

  it('garde un schéma clair/sombre accordé au fond, quelle que soit la base', () => {
    // Fonds sombres posés sur une base claire : le thème reste sombre (contrôles natifs, « Corriger »).
    const dark = theme('a', 'A', { vars: { '--bg': '#0f0918', '--bg2': '#18101f', '--txt': '#f0edf5' } })
    const rebased = rebaseTheme(dark, 'Daylight')
    expect(customThemeVars(rebased)['--color-scheme']).toBe('dark')
    expect(rebased.vars['--color-scheme']).toBe('dark')
    // Fond clair posé sur Studio : le schéma devient clair et n'est enregistré que s'il diffère de la base.
    const light = setThemeVar(theme('b', 'B'), '--bg', '#f4f6fb')
    expect(customThemeVars(light)['--color-scheme']).toBe('light')
    expect(setThemeVar(light, '--bg', THEMES.Studio['--bg']).vars['--color-scheme']).toBeUndefined()
    expect(rebaseTheme(theme('c', 'C'), 'Daylight').vars['--color-scheme']).toBeUndefined()
  })

  it('remplace un thème de la liste complète à sa place, ou l’ajoute à la fin', () => {
    const list = [theme('a', 'A'), theme('b', 'B')]
    expect(upsertTheme(list, theme('a', 'A2')).map((entry) => entry.name)).toEqual(['A2', 'B'])
    expect(upsertTheme(list, theme('c', 'C')).map((entry) => entry.id)).toEqual(['a', 'b', 'c'])
    expect(list.map((entry) => entry.name)).toEqual(['A', 'B'])
  })

  it('compare deux brouillons quel que soit l’ordre des variables', () => {
    const a = theme('a', 'A', { vars: { '--bg': '#000000', '--txt': '#ffffff' }, source: { mediaId: 1, title: 'f' } })
    expect(sameTheme(a, { ...a, vars: { '--txt': '#ffffff', '--bg': '#000000' } })).toBe(true)
    expect(sameTheme(a, { ...a, name: 'B' })).toBe(false)
    expect(sameTheme(a, { ...a, base: 'Daylight' })).toBe(false)
    expect(sameTheme(a, { ...a, vars: { '--bg': '#000000' } })).toBe(false)
    expect(sameTheme(a, { ...a, source: undefined })).toBe(false)
  })
})

describe('champs de couleur', () => {
  it('répartit les couleurs éditables sans doublon, toutes libellées en français et en anglais', () => {
    const tokens = [...CONSOLE_COLOR_TOKENS, ...PROJECTION_COLOR_TOKENS, ...EXTRA_COLOR_TOKENS]
    expect(new Set(tokens).size).toBe(tokens.length)
    for (const token of tokens) {
      expect(THEMES.Studio[token], token).toMatch(/^#[0-9a-f]{6}$/)
      expect(translate('fr', themeTokenLabelKey(token)), token).not.toBe(themeTokenLabelKey(token))
      expect(translate('en', themeTokenLabelKey(token)), token).not.toBe(themeTokenLabelKey(token))
    }
  })

  it('normalise un code hexadécimal saisi et refuse le reste', () => {
    expect(normalizeHex('#AbC')).toBe('#aabbcc')
    expect(normalizeHex(' 12ab34 ')).toBe('#12ab34')
    expect(normalizeHex('#12ab3')).toBeNull()
    expect(normalizeHex('rgb(0,0,0)')).toBeNull()
    expect(colorInputValue('#ABCDEF')).toBe('#abcdef')
    expect(colorInputValue('rgba(0,0,0,.5)')).toBe('#000000')
    expect(colorInputValue(undefined)).toBe('#000000')
  })
})

describe('typographie de projection', () => {
  it('reconnaît les polices des thèmes intégrés et garde une police inconnue', () => {
    expect(projectionFontId(THEMES.Studio['--p-font'])).toBe('archivo')
    expect(projectionFontId(THEMES.Bordeaux['--p-font'])).toBe('georgia')
    expect(projectionFontId("Comic Sans MS, cursive")).toBe('custom')
    expect(projectionFontId(undefined)).toBe('custom')
    expect(new Set(PROJECTION_FONTS.map((font) => font.id)).size).toBe(PROJECTION_FONTS.length)
    for (const font of PROJECTION_FONTS) expect(translate('en', font.labelKey)).not.toBe(font.labelKey)
  })

  it('ramène l’alignement à gauche, centré ou droite', () => {
    expect(projectionAlign('left')).toBe('left')
    expect(projectionAlign('right')).toBe('right')
    expect(projectionAlign('justify')).toBe('center')
    expect(projectionAlign(undefined)).toBe('center')
  })

  it('traduit l’intensité du curseur en ombre et relit l’intensité d’une ombre', () => {
    expect(shadowFromIntensity(0)).toBe('none')
    expect(shadowFromIntensity(Number.NaN)).toBe('none')
    expect(shadowFromIntensity(100)).toBe('0 2px 28px rgba(0,0,0,.85)')
    expect(shadowFromIntensity(150)).toBe(shadowFromIntensity(100))
    for (const intensity of [5, 30, 60, 85, 100]) expect(shadowIntensity(shadowFromIntensity(intensity))).toBe(intensity)
    expect(shadowIntensity('none')).toBe(0)
    expect(shadowIntensity(THEMES.Studio['--p-shadow'])).toBe(60)
    expect(shadowIntensity('0 2px 10px black')).toBe(60)
    expect(shadowIntensity(undefined)).toBe(60)
    // Ombre très légère : jamais confondue avec « aucune ».
    expect(shadowIntensity('0 1px 2px rgba(0,0,0,.1)')).toBe(5)
    expect(shadowFromIntensity(30)).not.toMatch(/[;{}<>\\]|url\(/)
  })
})

describe('libellés de l’audit de contraste', () => {
  it('nomme chaque écart que l’audit peut produire', () => {
    const broken = { ...THEMES.Studio }
    for (const key of Object.keys(broken)) if (/^#/.test(broken[key])) broken[key] = '#777777'
    const issues = auditThemeContrast(broken)
    expect(issues.length).toBeGreaterThan(10)
    for (const issue of issues) {
      const keys = contrastIssueKeys(issue)
      expect(translate('fr', keys.token), keys.token).not.toBe(keys.token)
      if (keys.against) {
        expect(keys.against, `${issue.token} / ${issue.against}`).not.toBe('themes.on.other')
        expect(translate('en', keys.against)).not.toBe(keys.against)
      }
    }
    expect(contrastIssueKeys({ token: '--muted', against: '--bg2' })).toEqual({ token: 'themes.token.muted', against: 'themes.on.bg2' })
    expect(contrastIssueKeys({ token: '--accent-ink', against: '--accent' })).toEqual({ token: 'themes.token.accent-ink', against: null })
    expect(contrastIssueKeys({ token: '--p-accent', against: 'badge de version' })).toEqual({ token: 'themes.issue.badgeInk', against: null })
    expect(contrastIssueKeys({ token: '--txt', against: 'ailleurs' }).against).toBe('themes.on.other')
  })

  it('écrit le rapport dans la langue de l’interface, sans l’arrondir au-dessus du seuil', () => {
    expect(formatContrastRatio(3.94, 'fr')).toBe('3,9')
    expect(formatContrastRatio(3.94, 'en')).toBe('3.9')
    expect(formatContrastRatio(4.49, 'fr')).toBe('4,4')
    expect(formatContrastRatio(7, 'fr')).toBe('7')
  })

  it('pose le thème et l’encre du badge des sorties sur un aperçu', () => {
    expect(themePreviewVars(THEMES['Océan'])).toEqual({ ...THEMES['Océan'], '--theme-badge-ink': VERSION_BADGE_INK })
    expect(themeOverrides(themePreviewVars(THEMES.Studio), 'Studio')).toEqual({})
  })
})

describe('ouverture de l’éditeur dans la liste des réglages', () => {
  /** Élément factice : position verticale à l'écran et liste des réglages qui défile (ou aucune). */
  const fake = (top: number, scroller: { scrollTop: number, getBoundingClientRect: () => { top: number } } | null) => ({
    getBoundingClientRect: () => ({ top }) as DOMRect,
    closest: (selector: string) => (selector === '.settings-sections' ? scroller : null)
  }) as unknown as HTMLElement

  it('fait défiler la seule liste des réglages pour amener l’éditeur en haut', () => {
    // Liste à 140 px du haut de la fenêtre, déjà défilée de 50 px ; éditeur 400 px plus bas qu'elle.
    const list = { scrollTop: 50, getBoundingClientRect: () => ({ top: 140 }) }
    scrollToSettingsTop(fake(540, list))
    expect(list.scrollTop).toBe(450)
  })

  it('ne fait rien hors de la liste des réglages, ni sans élément (pas de scrollIntoView sur la racine)', () => {
    expect(() => scrollToSettingsTop(fake(540, null))).not.toThrow()
    expect(() => scrollToSettingsTop(null)).not.toThrow()
  })
})
