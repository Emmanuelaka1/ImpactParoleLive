// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import type { CustomTheme } from '@shared/types'
import {
  applyStoredTheme, applyTheme, completeThemeVars, customThemeId, customThemeRef, getCustomThemes, isKnownTheme, isLightTheme,
  resolveTheme, resolveThemeRef, setCustomThemes, storedTheme, storedThemePayload, subscribeCustomThemes, THEME_KEYS,
  THEME_STORAGE_KEY, THEME_VARS_STORAGE_KEY, themeLabel, themeOverrides, THEMES
} from '@/lib/theme'
import { themeConformanceFailures } from './themeConformance'

/** Modèles accordés aux fonds intégrés de la médiathèque. */
const BACKGROUND_MODELS = ['Bordeaux', 'Océan', 'Ambre', 'Émeraude', 'Nuit Royale', 'Lumière']
/** Modèles à empattements (police système Georgia) ; les autres visent Archivo embarquée. */
const SERIF_THEMES = ['Sanctuary', 'Bordeaux']
/** --slide coloré : valeurs historiques conservées pour les jetons de projection. */
const COLORED_SLIDE = ['Contraste', 'Studio Vert']

describe('resolveTheme', () => {
  it('renvoie les variables du thème demandé', () => {
    expect(resolveTheme('Aurora')['--accent']).toBe('#a07af8')
    expect(resolveTheme('Daylight')['--bg']).toBe('#f4f6fb')
    expect(resolveTheme('Studio Vert')['--accent']).toBe('#2ed6ad')
    expect(resolveTheme('Contraste')['--danger']).toBe('#ff5b52')
    expect(resolveTheme('Lumière')['--color-scheme']).toBe('light')
  })
  it('retombe sur Studio pour un thème inconnu ou absent', () => {
    expect(resolveTheme('Inexistant')).toBe(THEMES.Studio)
    expect(resolveTheme(undefined)).toBe(THEMES.Studio)
    expect(resolveTheme('constructor')).toBe(THEMES.Studio)
    expect(resolveTheme('custom:absent')).toBe(THEMES.Studio)
  })
})

describe('THEMES', () => {
  it('chaque thème définit les mêmes clés de variables', () => {
    const keys = Object.keys(THEMES.Studio).sort()
    expect([...THEME_KEYS].sort()).toEqual(keys)
    for (const [name, vars] of Object.entries(THEMES)) {
      expect(Object.keys(vars).sort(), `clés du thème ${name}`).toEqual(keys)
    }
  })

  it('la police de projection vise la face embarquée par @fontsource-variable', () => {
    // Le paquet déclare « Archivo Variable » : « Archivo » seul retombait sur la police système.
    for (const [name, vars] of Object.entries(THEMES)) {
      if (SERIF_THEMES.includes(name)) expect(vars['--p-font'], `police du thème ${name}`).toMatch(/^Georgia, /)
      else expect(vars['--p-font'], `police du thème ${name}`).toMatch(/^'Archivo Variable', /)
    }
  })

  it('propose des modèles aux noms français accordés aux fonds intégrés, dont un clair', () => {
    for (const name of BACKGROUND_MODELS) expect(THEMES, name).toHaveProperty([name])
    expect(BACKGROUND_MODELS.filter((name) => isLightTheme(name))).toEqual(['Lumière'])
    // Chaque modèle se distingue des autres par son fond et son accent.
    const signatures = Object.values(THEMES).map((vars) => `${vars['--bg']} ${vars['--accent']}`)
    expect(new Set(signatures).size).toBe(signatures.length)
    // Variation de la typographie de projection : casse de la référence.
    expect(new Set(BACKGROUND_MODELS.map((name) => THEMES[name]['--p-ref-transform']))).toEqual(new Set(['uppercase', 'none']))
  })
})

describe('jetons de contraste', () => {
  it('chaque thème intégré respecte les contrastes exigés (textes, alertes, encres, projection)', () => {
    for (const [name, vars] of Object.entries(THEMES)) {
      expect(themeConformanceFailures(name, vars, { skipSlide: COLORED_SLIDE.includes(name), builtIn: true })).toEqual([])
    }
  })

  it('les modèles accordés aux fonds passent aussi les exigences complètes des thèmes générés', () => {
    for (const name of BACKGROUND_MODELS) expect(themeConformanceFailures(name, THEMES[name], { strict: true, builtIn: true })).toEqual([])
  })

  it('signale un jeton illisible (garde-fou des exigences elles-mêmes)', () => {
    const broken = { ...THEMES.Daylight, '--hint': '#f0f0f0' }
    expect(themeConformanceFailures('Daylight cassé', broken).join('\n')).toContain('--hint sur --bg')
    expect(themeConformanceFailures('Studio', { ...THEMES.Studio, '--danger-ink': '#e24b4a' }).join('\n')).toContain('--danger-ink')
    expect(themeConformanceFailures('Studio', { ...THEMES.Studio, '--txt': 'white' }, { strict: true }).join('\n')).toContain('#rrggbb')
  })

  it('exige l’accent lisible en texte sur --bg2 et --bg3 dans les thèmes intégrés (ancien violet d’Aurora)', () => {
    const failures = themeConformanceFailures('Aurora', { ...THEMES.Aurora, '--accent': '#8b5cf6' }, { builtIn: true }).join('\n')
    expect(failures).toContain('--accent sur --bg2 : 4.38')
    expect(failures).toContain('--accent sur --bg3 : 4.05')
    // Même teinte, plus claire : lisible sur les deux fonds, avec l'encre sombre posée sur l'accent.
    expect(themeConformanceFailures('Aurora', THEMES.Aurora, { strict: true, builtIn: true })).toEqual([])
  })

  it('garde lisible la durée d’une prise en cours dans les thèmes intégrés, clairs compris', () => {
    // Un rouge trop pâle pour un fond clair ne passe pas, même rapproché du texte.
    const pale = themeConformanceFailures('Daylight', { ...THEMES.Daylight, '--danger': '#ffd0d0' }, { builtIn: true }).join('\n')
    expect(pale).toContain('durée de captation')
    for (const name of ['Daylight', 'Brume', 'Lumière']) {
      expect(themeConformanceFailures(name, THEMES[name], { builtIn: true }).filter((line) => line.includes('captation')), name).toEqual([])
    }
  })
})

const custom = (overrides: Partial<CustomTheme> = {}): CustomTheme => ({
  id: 'a1', name: 'Bordeaux du dimanche', base: 'Studio', vars: { '--accent': '#c2185b', '--bg': '#1a0a10' }, ...overrides
})

describe('thèmes de l’utilisateur', () => {
  beforeEach(() => setCustomThemes([]))

  it('résout `custom:<id>` : la base complétée des variables du thème', () => {
    setCustomThemes([custom(), custom({ id: 'clair', name: 'Clair', base: 'Daylight', vars: { '--accent': '#114488' } })])
    const vars = resolveTheme('custom:a1')
    expect(vars['--accent']).toBe('#c2185b')
    expect(vars['--bg']).toBe('#1a0a10')
    expect(vars['--txt']).toBe(THEMES.Studio['--txt'])
    expect(Object.keys(vars).sort()).toEqual([...THEME_KEYS].sort())
    expect(resolveTheme('custom:clair')['--bg']).toBe(THEMES.Daylight['--bg'])
    expect(isLightTheme('custom:clair')).toBe(true)
  })

  it('garde l’habillage d’un thème intégré pour une copie qui ne modifie pas ses surfaces de console', () => {
    setCustomThemes([
      custom({ id: 'copie', name: 'Copie', base: 'Studio Vert', vars: { '--accent': '#22ccaa' } }),
      custom({ id: 'fonds', name: 'Fonds', base: 'Contraste', vars: { '--bg': '#101010' } })
    ])
    applyTheme('Contraste')
    expect(document.documentElement.dataset.themeSkin).toBe('Contraste')
    applyTheme('custom:copie')
    expect(document.documentElement.dataset.theme).toBe('custom:copie')
    expect(document.documentElement.dataset.themeSkin).toBe('Studio Vert')
    // Surfaces de console modifiées : l'habillage, qui les code en dur, n'est pas repris.
    applyTheme('custom:fonds')
    expect(document.documentElement.dataset.themeSkin).toBeUndefined()
  })

  it('retombe sur Studio pour un thème supprimé, et sur la base Studio pour une base inconnue', () => {
    setCustomThemes([custom({ base: 'Disparu' })])
    expect(resolveTheme('custom:a1')['--txt']).toBe(THEMES.Studio['--txt'])
    expect(resolveTheme('custom:autre')).toBe(THEMES.Studio)
    expect(resolveTheme('custom:')).toBe(THEMES.Studio)
  })

  it('écarte les variables inconnues et les valeurs vides d’un thème personnalisé', () => {
    setCustomThemes([custom({ vars: { '--radius': '0px', '--accent': '  ', '--txt': '#ffffff' } })])
    const vars = resolveTheme('custom:a1')
    expect(vars).not.toHaveProperty('--radius')
    expect(vars['--accent']).toBe(THEMES.Studio['--accent'])
    expect(vars['--txt']).toBe('#ffffff')
  })

  it('distingue références, libellés et thèmes connus', () => {
    setCustomThemes([custom(), custom({ id: 'b2', name: '   ' })])
    expect(customThemeRef('a1')).toBe('custom:a1')
    expect(customThemeId('custom:a1')).toBe('a1')
    expect(customThemeId('Studio')).toBeNull()
    expect(customThemeId(undefined)).toBeNull()
    expect(themeLabel('Océan')).toBe('Océan')
    expect(themeLabel('custom:a1')).toBe('Bordeaux du dimanche')
    expect(themeLabel('custom:b2', 'Thème sans nom')).toBe('Thème sans nom')
    expect(themeLabel('custom:supprimé')).toBe('Studio')
    expect(isKnownTheme('custom:a1')).toBe(true)
    expect(isKnownTheme('custom:zz')).toBe(false)
    expect(isKnownTheme('toString')).toBe(false)
    expect(resolveThemeRef('custom:a1')).toBe('custom:a1')
    expect(resolveThemeRef('custom:zz')).toBe('Studio')
    expect(resolveThemeRef(null)).toBe('Studio')
  })

  it('prévient ses abonnés à chaque remplacement de la liste, avec une nouvelle référence', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeCustomThemes(listener)
    const before = getCustomThemes()
    setCustomThemes([custom()])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(getCustomThemes()).not.toBe(before)
    expect(getCustomThemes()).toBe(getCustomThemes())
    unsubscribe()
    setCustomThemes([])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('complète un jeu partiel depuis sa base et réduit un jeu complet à ses surcharges', () => {
    const light = completeThemeVars({ '--color-scheme': 'light', '--accent': '#114488' })
    expect(light['--bg']).toBe(THEMES.Daylight['--bg'])
    expect(completeThemeVars({ '--accent': '#114488' })['--bg']).toBe(THEMES.Studio['--bg'])
    expect(themeOverrides({ ...THEMES.Studio, '--accent': '#114488', '--radius': '0px' }, 'Studio')).toEqual({ '--accent': '#114488' })
    expect(themeOverrides(THEMES['Lumière'], 'Lumière')).toEqual({})
    expect(themeOverrides({ '--bg': THEMES.Studio['--bg'] }, 'Inconnu')).toEqual({})
  })
})

describe('applyTheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
    setCustomThemes([])
    document.documentElement.removeAttribute('style')
    document.documentElement.removeAttribute('data-scheme')
    document.documentElement.className = ''
  })

  it('pose les variables, data-theme et le schéma de couleurs des contrôles natifs', () => {
    applyTheme('Brume')
    const root = document.documentElement
    expect(root.dataset.theme).toBe('Brume')
    expect(root.dataset.scheme).toBe('light')
    expect(root.style.getPropertyValue('--color-scheme')).toBe('light')
    expect(root.style.getPropertyValue('--danger-ink')).toBe('#ffffff')
    expect(isLightTheme('Brume')).toBe(true)
    expect(isLightTheme('Studio')).toBe(false)
    applyTheme('Studio')
    expect(root.dataset.scheme).toBe('dark')
  })

  it('applique un thème personnalisé clair : variables résolues et schéma clair pour la feuille de style', () => {
    setCustomThemes([custom({ base: 'Lumière', vars: { '--accent': '#114488' } })])
    applyTheme('custom:a1')
    const root = document.documentElement
    expect(root.dataset.theme).toBe('custom:a1')
    expect(root.dataset.scheme).toBe('light')
    expect(root.style.getPropertyValue('--accent')).toBe('#114488')
    expect(root.style.getPropertyValue('--bg')).toBe(THEMES['Lumière']['--bg'])
  })

  it('accepte des variables explicites (thème relayé), complétées depuis leur base', () => {
    applyTheme('custom:relaye', { '--accent': '#ff00aa', '--radius': '0px' })
    const root = document.documentElement
    expect(root.style.getPropertyValue('--accent')).toBe('#ff00aa')
    expect(root.style.getPropertyValue('--txt')).toBe(THEMES.Studio['--txt'])
    expect(root.style.getPropertyValue('--radius')).toBe('')
    expect(root.dataset.scheme).toBe('dark')
  })

  it('suspend les transitions pendant un rendu puis les rétablit', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
    applyTheme('Daylight')
    const root = document.documentElement
    expect(root.classList.contains('theme-switching')).toBe(true)
    frames.shift()?.(0)
    expect(root.classList.contains('theme-switching')).toBe(true)
    frames.shift()?.(16)
    expect(root.classList.contains('theme-switching')).toBe(false)
  })

  it('rétablit immédiatement sans requestAnimationFrame', () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    applyTheme('Studio')
    expect(document.documentElement.classList.contains('theme-switching')).toBe(false)
  })
})

describe('thème mémorisé (démarrage sans flash Studio)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
    setCustomThemes([])
    document.documentElement.removeAttribute('style')
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.className = ''
  })

  it('mémorise le dernier thème appliqué, Studio pour un nom inconnu', () => {
    applyTheme('Daylight')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('Daylight')
    expect(storedTheme()).toBe('Daylight')
    applyTheme('Inexistant')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('Studio')
    applyTheme('custom:inconnu')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('Studio')
  })

  it('ignore un thème mémorisé inconnu ou hérité d’Object', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'constructor')
    expect(storedTheme()).toBeNull()
    window.localStorage.setItem(THEME_STORAGE_KEY, 'Thème supprimé')
    expect(storedTheme()).toBeNull()
  })

  it('applique avant le premier rendu le thème mémorisé, sinon Studio', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'Contraste')
    expect(applyStoredTheme()).toBe('Contraste')
    expect(document.documentElement.dataset.theme).toBe('Contraste')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe(THEMES.Contraste['--accent'])

    window.localStorage.clear()
    expect(applyStoredTheme()).toBe('Studio')
    expect(document.documentElement.dataset.theme).toBe('Studio')
  })

  it('mémorise la référence et les variables résolues d’un thème personnalisé, avec son nom', () => {
    setCustomThemes([custom()])
    applyTheme('custom:a1')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('custom:a1')
    const stored = JSON.parse(window.localStorage.getItem(THEME_VARS_STORAGE_KEY) ?? 'null') as { name: string; label: string; vars: Record<string, string> }
    expect(stored.name).toBe('custom:a1')
    expect(stored.label).toBe('Bordeaux du dimanche')
    expect(stored.vars).toEqual(resolveTheme('custom:a1'))
    expect(storedThemePayload()).toEqual({ name: 'custom:a1', vars: resolveTheme('custom:a1') })
  })

  it('une sortie qui applique un thème relayé garde le nom déjà mémorisé', () => {
    setCustomThemes([custom()])
    applyTheme('custom:a1')
    setCustomThemes([]) // registre d'une fenêtre de sortie : le nom n'est pas relayé
    applyTheme('custom:a1', { '--accent': '#00ff00' })
    const stored = JSON.parse(window.localStorage.getItem(THEME_VARS_STORAGE_KEY) ?? 'null') as { label?: string; vars: Record<string, string> }
    expect(stored.label).toBe('Bordeaux du dimanche')
    expect(stored.vars['--accent']).toBe('#00ff00')
    applyTheme('custom:autre', { '--accent': '#0000ff' })
    expect(JSON.parse(window.localStorage.getItem(THEME_VARS_STORAGE_KEY) ?? 'null')).not.toHaveProperty('label')
  })

  it('après la lecture des réglages, un thème personnalisé supprimé n’est plus restauré', () => {
    setCustomThemes([custom()])
    applyTheme('custom:a1')
    setCustomThemes([])
    expect(storedTheme()).toBeNull()
    expect(applyStoredTheme()).toBe('Studio')
  })

  it('reste utilisable quand le stockage local est bloqué', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('QuotaExceededError') }
    })
    expect(storedTheme()).toBeNull()
    expect(applyStoredTheme()).toBe('Studio')
    expect(() => applyTheme('Brume')).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('Brume')
  })
})

describe('thème personnalisé mémorisé, avant toute lecture des réglages', () => {
  // Registre neuf : module rechargé, comme au lancement d'une fenêtre.
  const freshTheme = async (): Promise<typeof import('@/lib/theme')> => {
    vi.resetModules()
    return import('@/lib/theme')
  }
  afterEach(() => {
    window.localStorage.clear()
    document.documentElement.removeAttribute('style')
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-scheme')
  })

  it('s’affiche dès le premier rendu et rejoint provisoirement le registre sous son nom', async () => {
    const vars = { ...THEMES['Lumière'], '--accent': '#114488' }
    window.localStorage.setItem(THEME_STORAGE_KEY, 'custom:a1')
    window.localStorage.setItem(THEME_VARS_STORAGE_KEY, JSON.stringify({ name: 'custom:a1', label: 'Matin clair', vars }))
    const theme = await freshTheme()
    const listener = vi.fn()
    theme.subscribeCustomThemes(listener)
    expect(theme.applyStoredTheme()).toBe('custom:a1')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#114488')
    expect(document.documentElement.dataset.scheme).toBe('light')
    expect(theme.getCustomThemes()).toEqual([{ id: 'a1', name: 'Matin clair', base: 'Daylight', vars }])
    expect(theme.themeLabel('custom:a1')).toBe('Matin clair')
    // Second appel (la régie après main.tsx) : pas de doublon.
    expect(theme.storedTheme()).toBe('custom:a1')
    expect(theme.getCustomThemes()).toHaveLength(1)
    // Les réglages lus font foi.
    theme.setCustomThemes([])
    expect(theme.resolveTheme('custom:a1')).toBe(theme.THEMES.Studio)
  })

  it('ignore des variables mémorisées absentes, illisibles ou d’un autre thème', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'custom:a1')
    expect((await freshTheme()).storedTheme()).toBeNull()
    const invalid = [
      '{pas du json', 'null', '"texte"',
      JSON.stringify({ name: 'custom:b2', vars: {} }),
      JSON.stringify({ name: 'custom:a1', vars: { '--bg': 3 } }),
      JSON.stringify({ name: 4, vars: {} })
    ]
    for (const raw of invalid) {
      window.localStorage.setItem(THEME_VARS_STORAGE_KEY, raw)
      expect((await freshTheme()).storedTheme(), raw).toBeNull()
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, 'custom:')
    expect((await freshTheme()).storedTheme()).toBeNull()
  })

  it('sans nom mémorisé, le thème provisoire reste sans nom', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'custom:a1')
    window.localStorage.setItem(THEME_VARS_STORAGE_KEY, JSON.stringify({ name: 'custom:a1', vars: { '--accent': '#114488' } }))
    const theme = await freshTheme()
    expect(theme.storedTheme()).toBe('custom:a1')
    expect(theme.getCustomThemes()[0]).toMatchObject({ id: 'a1', name: '', base: 'Studio' })
    expect(theme.themeLabel('custom:a1', 'Thème sans nom')).toBe('Thème sans nom')
  })
})
