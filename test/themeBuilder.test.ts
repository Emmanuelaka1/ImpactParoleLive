// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ThemeVars } from '@shared/types'
import { api } from '@/lib/api'
import { contrastRatio, hueDistance, relativeLuminance, rgbToOklch } from '@/lib/color'
import { THEMES, themeOverrides } from '@/lib/theme'
import {
  auditThemeContrast, buildThemeFromPalette, extractPalette, GENERATED_THEME_BASE, loadImagePixels, projectionShadow,
  repairThemeContrast, themeFromBackground, themeFromDataUrl, themeFromImage, themeFromMedia, themeFromPoster, type ImagePalette
} from '@/lib/themeBuilder'
import { customTheme, themePayload } from '../src/main/ipc/themeValidation'
import { COLOR_TOKENS, themeConformanceFailures } from './themeConformance'

type Rgba = [number, number, number, number?]

/** Image RGBA synthétique. */
function image(width: number, height: number, pixel: (x: number, y: number) => Rgba): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = pixel(x, y)
      pixels.set([r, g, b, a], (y * width + x) * 4)
    }
  }
  return pixels
}
const rgbHex = ([r, g, b]: Rgba): string => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
/** hsl(h, s, l) → sRGB 0…255. */
const hsl = (h: number, s: number, l: number): Rgba => {
  const k = (n: number): number => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number): number => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
  return [f(0), f(8), f(4)]
}
const paletteOf = (width: number, height: number, pixel: (x: number, y: number) => Rgba): ImagePalette =>
  extractPalette(image(width, height, pixel), width, height)
/** Générateur pseudo-aléatoire à graine fixe (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('extractPalette', () => {
  it('est déterministe : même image, même palette', () => {
    const pixels = image(32, 24, (x, y) => hsl((x * 11 + y * 7) % 360, 0.7, 0.3 + ((x + y) % 5) / 10))
    expect(extractPalette(pixels, 32, 24)).toEqual(extractPalette(new Uint8ClampedArray(pixels), 32, 24))
  })

  it('pèse les couleurs, désigne la dominante et la plus vive', () => {
    const palette = paletteOf(8, 8, (x) => (x < 6 ? [255, 0, 0] : [0, 0, 255]))
    expect(palette.colors).toEqual([{ hex: '#ff0000', weight: 0.75 }, { hex: '#0000ff', weight: 0.25 }])
    expect(palette.dominant).toBe('#ff0000')
    expect(palette.vivid).toBe('#0000ff') // chroma OKLCH du bleu pur > rouge pur
  })

  it('ignore les pixels transparents, et rend une palette vide pour une image transparente', () => {
    const half = paletteOf(8, 8, (x) => (x < 4 ? [0, 255, 0, 0] : [255, 0, 0, 255]))
    expect(half.colors).toEqual([{ hex: '#ff0000', weight: 1 }])
    const empty = paletteOf(4, 4, () => [255, 255, 255, 10])
    expect(empty).toEqual({ colors: [], dominant: '#000000', vivid: '#000000', luminance: 0, busyness: 0 })
    expect(extractPalette(new Uint8ClampedArray(0), 0, 0).colors).toEqual([])
  })

  it('mesure la luminance moyenne et l’agitation de l’image', () => {
    expect(paletteOf(4, 4, () => [255, 255, 255])).toMatchObject({ luminance: 1, busyness: 0 })
    expect(paletteOf(4, 4, () => [0, 0, 0])).toMatchObject({ luminance: 0, busyness: 0 })
    const checker = paletteOf(16, 16, (x, y) => ((x + y) % 2 ? [255, 255, 255] : [0, 0, 0]))
    expect(checker.busyness).toBe(1)
    expect(checker.luminance).toBeCloseTo(0.5, 5)
    const gradient = paletteOf(64, 8, (x) => [x * 4, x * 4, x * 4])
    expect(gradient.busyness).toBeGreaterThan(0.3)
    expect(gradient.busyness).toBeLessThan(0.9)
    // Un pixel transparent n'est pas un voisin : pas d'agitation fictive.
    expect(paletteOf(4, 4, (x) => (x % 2 ? [255, 255, 255, 0] : [0, 0, 0])).busyness).toBe(0)
  })

  it('limite le nombre de couleurs et échantillonne les grandes images, poids sommant à 1', () => {
    const random = seeded(7)
    const noise = image(200, 150, () => [Math.floor(random() * 256), Math.floor(random() * 256), Math.floor(random() * 256)])
    const palette = extractPalette(noise, 200, 150)
    expect(palette.colors.length).toBeGreaterThan(1)
    expect(palette.colors.length).toBeLessThanOrEqual(8)
    expect(palette.colors.reduce((sum, color) => sum + color.weight, 0)).toBeCloseTo(1, 2)
    expect(extractPalette(noise, 200, 150)).toEqual(palette)
    expect(extractPalette(noise, 200, 150, 3).colors.length).toBeLessThanOrEqual(3)
    // Données plus courtes que la taille annoncée : seuls les pixels présents comptent.
    expect(extractPalette(image(2, 1, () => [10, 20, 30]), 10, 10).colors).toEqual([{ hex: '#0a141e', weight: 1 }])
  })

  it('mesure l’agitation de données incomplètes sans voisin fictif (ni NaN dans l’ombre projetée)', () => {
    // Dernier pixel présent en milieu de ligne : son voisin de droite n'existe pas.
    expect(extractPalette(image(2, 1, () => [10, 20, 30]), 10, 10).busyness).toBe(0)
    const partial = extractPalette(image(3, 1, (x) => (x ? [255, 255, 255] : [0, 0, 0])), 2, 2)
    expect(Number.isFinite(partial.busyness)).toBe(true)
    expect(buildThemeFromPalette(partial)['--p-shadow']).not.toContain('NaN')
    // Palette altérée (NaN) : ombre par défaut plutôt qu'une valeur CSS invalide.
    expect(projectionShadow({ luminance: Number.NaN, busyness: Number.NaN })).toBe('0 2px 18px rgba(0,0,0,0.60)')
  })

  it('regroupe les nuances proches d’un dégradé en quelques couleurs représentatives', () => {
    const palette = paletteOf(40, 40, (x, y) => hsl(345, 0.7, 0.08 + (Math.hypot(x - 20, y - 20) < 8 ? 0.35 : x / 400)))
    expect(palette.colors.length).toBeLessThanOrEqual(8)
    const dominant = rgbToOklch(palette.dominant)
    expect(dominant.l).toBeLessThan(0.4)
    expect(hueDistance(dominant.h, rgbToOklch(rgbHex(hsl(345, 0.7, 0.3))).h)).toBeLessThan(15)
  })
})

/** Batterie de palettes : aplats, teintes saturées, images claires, sombres, bicolores, agitées. */
function battery(): Array<[string, ImagePalette]> {
  const cases: Array<[string, ImagePalette]> = [
    ['noir', paletteOf(8, 8, () => [0, 0, 0])],
    ['blanc', paletteOf(8, 8, () => [255, 255, 255])],
    ['gris moyen', paletteOf(8, 8, () => [128, 128, 128])],
    ['gris clair', paletteOf(8, 8, () => [205, 205, 205])],
    ['image claire (ciel)', paletteOf(32, 18, (x, y) => [200 + Math.round(x * 1.7), 225 + Math.round(y * 1.6), 250])],
    ['image sombre (nuit et halo)', paletteOf(32, 18, (x, y) => (Math.hypot(x - 16, y - 9) < 4 ? [70, 110, 200] : [4, 12, 34]))],
    ['bicolore rouge / cyan', paletteOf(16, 16, (x) => (x < 8 ? [200, 20, 40] : [20, 220, 230]))],
    ['bicolore noir / jaune', paletteOf(16, 16, (x, y) => ((x + y) % 2 ? [255, 230, 0] : [0, 0, 0]))],
    ['damier noir / blanc', paletteOf(16, 16, (x, y) => ((x + y) % 2 ? [255, 255, 255] : [0, 0, 0]))],
    ['palette vide', extractPalette(new Uint8ClampedArray(0), 0, 0)],
    ['palette illisible', { colors: [{ hex: 'rouge', weight: 1 }], dominant: 'rouge', vivid: '#zzz', luminance: 0.4, busyness: 2 }]
  ]
  for (let hue = 0; hue < 360; hue += 30) {
    cases.push([`saturée ${hue}°`, paletteOf(8, 8, () => hsl(hue, 1, 0.5))])
    cases.push([`profonde ${hue}°`, paletteOf(8, 8, (x) => (x < 7 ? hsl(hue, 0.8, 0.14) : hsl(hue, 0.9, 0.55)))])
    cases.push([`pastel ${hue}°`, paletteOf(8, 8, () => hsl(hue, 0.6, 0.86))])
  }
  return cases
}

describe('buildThemeFromPalette', () => {
  const keys = Object.keys(THEMES.Studio).sort()

  it('produit sur toute la batterie, dans les deux modes, un thème complet et conforme', () => {
    for (const [name, palette] of battery()) {
      for (const mode of ['dark', 'light'] as const) {
        const vars = buildThemeFromPalette(palette, { mode })
        const label = `${name} (${mode})`
        expect(Object.keys(vars).sort(), label).toEqual(keys)
        expect(vars['--color-scheme'], label).toBe(mode)
        expect(themeConformanceFailures(label, vars, { strict: true })).toEqual([])
        expect(auditThemeContrast(vars), label).toEqual([])
      }
    }
  })

  it('produit des variables que le main accepte : relais aux sorties et thème enregistré', () => {
    // rgba() des ombres multiples, polices entre guillemets, mots-clés : tout doit passer la validation IPC.
    const generated = battery().flatMap(([name, palette]) => (['dark', 'light'] as const)
      .map((mode): [string, ThemeVars] => [`${name} (${mode})`, buildThemeFromPalette(palette, { mode })]))
    for (const [name, vars] of [...Object.entries(THEMES), ...generated]) {
      expect(themePayload({ name: 'custom:a1', vars }, 'Thème'), name).toEqual({ name: 'custom:a1', vars })
      const base = GENERATED_THEME_BASE[vars['--color-scheme'] === 'light' ? 'light' : 'dark']
      const saved = { id: 'a1', name, base, vars: themeOverrides(vars, base), source: { mediaId: 3, title: 'Fond' } }
      expect(customTheme(saved, 'Thème'), name).toEqual(saved)
    }
  })

  it('choisit le mode sombre par défaut, le clair seulement sur demande', () => {
    const palette = paletteOf(8, 8, () => [240, 240, 250])
    expect(buildThemeFromPalette(palette)['--color-scheme']).toBe('dark')
    expect(buildThemeFromPalette(palette, { mode: 'light' })['--color-scheme']).toBe('light')
    expect(GENERATED_THEME_BASE).toEqual({ dark: 'Studio', light: 'Daylight' })
  })

  it('teinte la console de la dominante et tire l’accent de la couleur la plus vive', () => {
    // Fond bordeaux, éclat doré.
    const palette = paletteOf(20, 20, (x, y) => (x < 5 && y < 5 ? [240, 190, 40] : [80, 14, 36]))
    const dominant = rgbToOklch(palette.dominant)
    const vivid = rgbToOklch(palette.vivid)
    expect(hueDistance(vivid.h, rgbToOklch('#f0be28').h)).toBeLessThan(5)
    for (const mode of ['dark', 'light'] as const) {
      const vars = buildThemeFromPalette(palette, { mode })
      // En mode clair, --bg2 (cartes) reste presque blanc.
      for (const key of mode === 'dark' ? ['--bg', '--bg2', '--bg3'] : ['--bg', '--bg3']) {
        const bg = rgbToOklch(vars[key])
        expect(bg.c, `${mode} ${key}`).toBeGreaterThan(0.004)
        expect(hueDistance(bg.h, dominant.h), `${mode} ${key}`).toBeLessThan(25)
      }
      expect(hueDistance(rgbToOklch(vars['--accent']).h, vivid.h), mode).toBeLessThan(20)
    }
    const dark = buildThemeFromPalette(palette)
    expect(relativeLuminance(dark['--bg'])).toBeLessThan(0.02)
    expect(relativeLuminance(buildThemeFromPalette(palette, { mode: 'light' })['--bg'])).toBeGreaterThan(0.8)
    // Projection : --slide = la dominante assombrie.
    const slide = rgbToOklch(dark['--slide'])
    expect(hueDistance(slide.h, dominant.h)).toBeLessThan(25)
    expect(relativeLuminance(dark['--slide'])).toBeLessThan(relativeLuminance(palette.dominant))
  })

  it('garde une console neutre pour une image grise, et l’accent bleu de Studio', () => {
    const vars = buildThemeFromPalette(paletteOf(8, 8, () => [90, 90, 90]))
    expect(rgbToOklch(vars['--bg']).c).toBeLessThan(0.004)
    expect(hueDistance(rgbToOklch(vars['--accent']).h, rgbToOklch(THEMES.Studio['--accent']).h)).toBeLessThan(10)
  })

  it('conserve les alertes de la base (teinte) et sa typographie de projection', () => {
    for (const mode of ['dark', 'light'] as const) {
      const base = THEMES[GENERATED_THEME_BASE[mode]]
      const vars = buildThemeFromPalette(paletteOf(8, 8, () => [20, 60, 120]), { mode })
      for (const key of ['--warn', '--danger', '--pastor', '--highlight']) {
        expect(hueDistance(rgbToOklch(vars[key]).h, rgbToOklch(base[key]).h), `${mode} ${key}`).toBeLessThan(12)
      }
      for (const key of ['--p-font', '--p-align', '--p-ref-transform']) expect(vars[key]).toBe(base[key])
    }
  })

  it('renforce l’ombre et blanchit le texte projeté sur une image claire ou agitée', () => {
    const calm = buildThemeFromPalette(paletteOf(16, 16, () => [10, 20, 40]))
    const bright = buildThemeFromPalette(paletteOf(16, 16, (x) => [230, 240, 250 - x]))
    expect(calm['--p-shadow']).toBe('0 2px 18px rgba(0,0,0,0.60)')
    expect(bright['--p-shadow']).toContain(', 0 0 6px rgba(0,0,0,')
    expect(bright['--p-color']).toBe('#ffffff')
    expect(contrastRatio(calm['--p-color'], calm['--slide'])).toBeGreaterThanOrEqual(7)
    expect(projectionShadow({ luminance: 0.05, busyness: 0.4 })).toBe('0 2px 21px rgba(0,0,0,0.72)')
    expect(projectionShadow({ luminance: 0.05, busyness: 1 })).toBe('0 2px 26px rgba(0,0,0,0.90), 0 0 6px rgba(0,0,0,0.65)')
  })
})

describe('repairThemeContrast et auditThemeContrast', () => {
  it('laisse inchangés les thèmes intégrés déjà lisibles', () => {
    for (const name of ['Studio', 'Aurora', 'Daylight', 'Brume', 'Sanctuary', 'Bordeaux', 'Océan', 'Ambre', 'Émeraude', 'Nuit Royale', 'Lumière']) {
      expect(auditThemeContrast(THEMES[name]), name).toEqual([])
      expect(repairThemeContrast(THEMES[name]), name).toEqual(THEMES[name])
    }
  })

  it('signale puis corrige un accent trop sombre (ancien violet d’Aurora sur --bg2)', () => {
    const darkAccent: ThemeVars = { ...THEMES.Aurora, '--accent': '#8b5cf6' }
    expect(auditThemeContrast(darkAccent)).toEqual([{ token: '--accent', against: '--bg2', ratio: 4.38, min: 4.5 }])
    const repaired = repairThemeContrast(darkAccent)
    expect(auditThemeContrast(repaired)).toEqual([])
    expect(hueDistance(rgbToOklch(repaired['--accent']).h, rgbToOklch(darkAccent['--accent']).h)).toBeLessThan(5)
    expect({ ...repaired, '--accent': darkAccent['--accent'], '--accent-ink': darkAccent['--accent-ink'] }).toEqual(darkAccent)
  })

  it('rend lisible n’importe quel thème édité à la main (couleurs tirées au hasard)', () => {
    const random = seeded(2026)
    const hex = (): string => '#' + Math.floor(random() * 0xffffff).toString(16).padStart(6, '0')
    for (let i = 0; i < 150; i++) {
      const vars: ThemeVars = { ...THEMES.Studio, '--color-scheme': random() < 0.5 ? 'light' : 'dark' }
      for (const token of COLOR_TOKENS) vars[token] = hex()
      const repaired = repairThemeContrast(vars)
      expect(themeConformanceFailures(`aléatoire ${i}`, repaired, { strict: true })).toEqual([])
      expect(auditThemeContrast(repaired)).toEqual([])
    }
  })

  it('reprend de la base les couleurs illisibles et normalise l’écriture', () => {
    const repaired = repairThemeContrast({ '--accent': 'red', '--txt': '#FFF', '--color-scheme': 'sombre' })
    expect(repaired['--color-scheme']).toBe('dark')
    expect(repaired['--accent']).toBe(THEMES.Studio['--accent'])
    expect(repaired['--txt']).toBe('#ffffff')
    expect(repairThemeContrast({ '--color-scheme': 'light', '--bg': 'var(--x)' })['--bg']).toBe(THEMES.Daylight['--bg'])
  })

  it('nomme le jeton, le fond et le seuil de chaque manquement ; une couleur illisible ne passe pas', () => {
    const issues = auditThemeContrast({ ...THEMES.Studio, '--txt': THEMES.Studio['--bg3'], '--p-accent': 'vert' })
    expect(issues).toContainEqual({ token: '--txt', against: '--bg3', ratio: 1, min: 7 })
    expect(issues).toContainEqual({ token: '--p-accent', against: '--slide', ratio: 0, min: 4.5 })
    expect(issues).toContainEqual({ token: '--p-accent', against: 'badge de version', ratio: 0, min: 4.5 })
    const badge = auditThemeContrast({ ...THEMES.Studio, '--warn': '#1a1d28' })
    expect(badge.map((issue) => issue.against)).toContain('--warn 10 %')
    expect(auditThemeContrast({ ...THEMES.Daylight, '--highlight': '#f1c875' }).map((issue) => issue.against)).toContain('--highlight 14 %')
  })
})

describe('chargement d’une image', () => {
  const context = { drawImage: vi.fn(), getImageData: vi.fn() }
  /** Adresses chargées par les images simulées. */
  const sources: string[] = []
  const stubImage = (naturalWidth: number, naturalHeight: number): void => {
    vi.stubGlobal('Image', class {
      onload?: () => void
      onerror?: () => void
      decoding = ''
      naturalWidth = naturalWidth
      naturalHeight = naturalHeight
      set src(value: string) {
        sources.push(value)
        if (value === 'introuvable') this.onerror?.()
        else this.onload?.()
      }
    })
  }
  const stubCanvas = (pixel: (x: number, y: number) => Rgba): void => {
    context.getImageData.mockImplementation((_x: number, _y: number, w: number, h: number) => ({ data: image(w, h, pixel) }))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D)
  }
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    context.drawImage.mockReset()
    context.getImageData.mockReset()
    sources.length = 0
  })

  it('réduit l’image à 64 pixels sur son plus grand côté, sans l’agrandir', async () => {
    stubImage(1600, 900)
    stubCanvas(() => [80, 14, 36])
    const loaded = await loadImagePixels('media://m/3')
    expect(loaded).toMatchObject({ width: 64, height: 36 })
    expect(loaded?.pixels).toHaveLength(64 * 36 * 4)
    expect(context.drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 64, 36])
    stubImage(10, 5)
    expect(await loadImagePixels('media://m/4')).toMatchObject({ width: 10, height: 5 })
    stubImage(300, 600)
    expect(await loadImagePixels('media://m/5', 0)).toMatchObject({ width: 1, height: 1 })
  })

  it('renvoie null sans lever : image introuvable, vide, canvas indisponible ou teinté', async () => {
    stubImage(100, 100)
    stubCanvas(() => [0, 0, 0])
    expect(await loadImagePixels('introuvable')).toBeNull()
    stubImage(0, 0)
    expect(await loadImagePixels('media://vide')).toBeNull()
    stubImage(100, 100)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(await loadImagePixels('media://m/1')).toBeNull()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      drawImage: vi.fn(),
      getImageData: () => { throw new DOMException('The canvas has been tainted', 'SecurityError') }
    }) as unknown as CanvasRenderingContext2D)
    expect(await loadImagePixels('https://ailleurs.test/fond.png')).toBeNull()
    vi.stubGlobal('Image', undefined)
    expect(await loadImagePixels('media://m/1')).toBeNull()
  })

  it('génère un thème depuis une image, ou null si elle est illisible ou transparente', async () => {
    stubImage(640, 360)
    stubCanvas((x) => (x < 4 ? [240, 190, 40] : [80, 14, 36]))
    const result = await themeFromImage('media://m/7', { mode: 'light' })
    expect(result?.palette.dominant).toBe('#500e24')
    expect(result?.vars['--color-scheme']).toBe('light')
    expect(themeConformanceFailures('image', result?.vars ?? {}, { strict: true })).toEqual([])
    expect(await themeFromImage('introuvable')).toBeNull()
    stubCanvas(() => [255, 255, 255, 0])
    expect(await themeFromImage('media://transparent')).toBeNull()
  })

  it('génère un thème depuis un média lu en data: URL par le main, jamais depuis media:// (canvas teinté)', async () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo='
    const imageData = vi.spyOn(api.media, 'imageData').mockResolvedValue(dataUrl)
    stubImage(640, 360)
    stubCanvas((x) => (x < 4 ? [240, 190, 40] : [80, 14, 36]))
    const result = await themeFromMedia(7, { mode: 'dark' })
    expect(imageData).toHaveBeenCalledWith(7)
    expect(sources).toEqual([dataUrl])
    expect(result?.palette.dominant).toBe('#500e24')
    expect(result?.vars['--color-scheme']).toBe('dark')
    // Média introuvable, vidéo ou format refusé par le main : null, sans charger d'image.
    imageData.mockRejectedValueOnce(new Error('Une image source est introuvable.'))
    expect(await themeFromMedia(8)).toBeNull()
    // Format non lisible ou image trop lourde : le main répond null, rien n'est chargé.
    imageData.mockResolvedValueOnce(null)
    expect(await themeFromMedia(9)).toBeNull()
    expect(sources).toHaveLength(1)
  })

  it('génère un thème depuis la vignette d’une vidéo relue en data: URL, et seulement depuis une data: URL', async () => {
    const poster = 'data:image/png;base64,iVBORw0KGgo='
    const posterData = vi.spyOn(api.media, 'posterData').mockResolvedValue(poster)
    const imageData = vi.spyOn(api.media, 'imageData')
    stubImage(320, 180)
    stubCanvas((x) => (x < 4 ? [40, 200, 210] : [6, 30, 40]))
    const result = await themeFromBackground({ id: 9, type: 'video' }, { mode: 'light' })
    expect(posterData).toHaveBeenCalledWith(9)
    expect(imageData).not.toHaveBeenCalled()
    expect(sources).toEqual([poster])
    expect(result?.vars['--color-scheme']).toBe('light')
    // Vidéo sans vignette, canal en échec ou adresse qui n'est pas une data: URL : rien n'est chargé.
    posterData.mockResolvedValueOnce(null)
    expect(await themeFromPoster(10)).toBeNull()
    posterData.mockRejectedValueOnce(new Error('Identifiant du média invalide'))
    expect(await themeFromPoster(11)).toBeNull()
    expect(await themeFromDataUrl('media://poster/9')).toBeNull()
    expect(await themeFromDataUrl(undefined)).toBeNull()
    expect(sources).toHaveLength(1)
    // Une image passe, elle, par la lecture du main.
    imageData.mockResolvedValueOnce(poster)
    expect(await themeFromBackground({ id: 12, type: 'image' })).not.toBeNull()
    expect(imageData).toHaveBeenCalledWith(12)
  })
})
