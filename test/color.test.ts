import { describe, expect, it } from 'vitest'
import {
  adjustLightness, contrastRatio, ensureContrast, hueDistance, mixHex, oklchToHex, oklchToRgb, parseHex, relativeLuminance,
  rgbToOklab, rgbToOklch, toHex
} from '@/lib/color'
import { contrast, luminance, mix } from './themeConformance'

describe('couleurs hexadécimales', () => {
  it('lit #rgb et #rrggbb, refuse le reste', () => {
    expect(parseHex('#abc')).toEqual({ r: 0xaa, g: 0xbb, b: 0xcc })
    expect(parseHex(' #0A0c11 ')).toEqual({ r: 10, g: 12, b: 17 })
    for (const value of ['red', '#abcd', 'rgba(0,0,0,.5)', 'var(--accent)', '#gggggg', '']) expect(parseHex(value), value).toBeNull()
  })

  it('écrit #rrggbb en minuscules, composantes bornées et arrondies', () => {
    expect(toHex({ r: 255.4, g: -3, b: 16 })).toBe('#ff0010')
    expect(toHex({ r: 300, g: 0.6, b: 9.5 })).toBe('#ff010a')
  })
})

describe('luminance et contraste WCAG', () => {
  it('suit les formules de référence (mêmes valeurs que l’oracle des tests de thèmes)', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
    expect(contrastRatio('#3d8bff', '#0a0c11')).toBeCloseTo(contrast('#3d8bff', '#0a0c11'), 10)
    for (const hex of ['#0a0c11', '#e8ecf5', '#f1c875', '#2158d4']) expect(relativeLuminance(hex)).toBeCloseTo(luminance(hex), 12)
    // Une valeur non hexadécimale compte pour du noir.
    expect(relativeLuminance('var(--bg)')).toBe(0)
  })

  it('mélange comme color-mix(in srgb …)', () => {
    expect(mixHex('#f1c875', '#f4f6fb', 0.14)).toBe(mix('#f1c875', '#f4f6fb', 0.14))
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixHex('#123456', '#abcdef', 2)).toBe('#123456')
  })
})

describe('OKLCH', () => {
  it('fait l’aller-retour sRGB → OKLCH → sRGB sans dérive', () => {
    for (const hex of ['#000000', '#ffffff', '#0a0c11', '#3d8bff', '#e24b4a', '#22e0ad', '#f1c875', '#8b5cf6', '#7f7f7f']) {
      expect(oklchToHex(rgbToOklch(hex)), hex).toBe(hex)
    }
  })

  it('donne des valeurs de référence (blanc, noir, gris, rouge)', () => {
    expect(rgbToOklch('#ffffff').l).toBeCloseTo(1, 3)
    expect(rgbToOklch('#000000').l).toBeCloseTo(0, 5)
    expect(rgbToOklch('#808080')).toMatchObject({ h: 0 })
    expect(rgbToOklch('#808080').c).toBeLessThan(1e-3)
    const red = rgbToOklch('#ff0000')
    expect(red.l).toBeCloseTo(0.628, 2)
    expect(red.c).toBeCloseTo(0.258, 2)
    expect(red.h).toBeCloseTo(29.2, 0)
    expect(rgbToOklab(255, 255, 255)[0]).toBeCloseTo(1, 3)
  })

  it('ramène une couleur hors gamut en réduisant sa chroma, teinte conservée', () => {
    const rgb = oklchToRgb({ l: 0.7, c: 0.4, h: 145 })
    for (const value of [rgb.r, rgb.g, rgb.b]) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(255)
    }
    const back = rgbToOklch(toHex(rgb))
    expect(back.l).toBeCloseTo(0.7, 2)
    expect(hueDistance(back.h, 145)).toBeLessThan(3)
    expect(oklchToHex({ l: 1.4, c: 0.1, h: 20 })).toBe('#ffffff')
    expect(oklchToHex({ l: -1, c: 0.1, h: 20 })).toBe('#000000')
  })

  it('mesure l’écart entre deux teintes sur le cercle', () => {
    expect(hueDistance(350, 10)).toBe(20)
    expect(hueDistance(10, 350)).toBe(20)
    expect(hueDistance(0, 180)).toBe(180)
    expect(hueDistance(720, 30)).toBe(30)
  })
})

describe('ajustement de clarté', () => {
  it('rend la couleur d’origine (normalisée) si elle convient déjà', () => {
    expect(adjustLightness('#ABC', 'lighter', () => true)).toBe('#aabbcc')
  })

  it('éclaircit ou assombrit en gardant la teinte jusqu’au contraste demandé', () => {
    const lighter = ensureContrast('#3d4f8a', ['#0a0c11'], 7, 'lighter')
    expect(contrastRatio(lighter, '#0a0c11')).toBeGreaterThanOrEqual(7)
    expect(hueDistance(rgbToOklch(lighter).h, rgbToOklch('#3d4f8a').h)).toBeLessThan(8)
    const darker = ensureContrast('#f1c875', ['#ffffff', '#f4f6fb'], 4.5, 'darker')
    expect(Math.min(contrastRatio(darker, '#ffffff'), contrastRatio(darker, '#f4f6fb'))).toBeGreaterThanOrEqual(4.5)
    expect(rgbToOklch(darker).l).toBeLessThan(rgbToOklch('#f1c875').l)
  })

  it('finit sur le blanc ou le noir pur quand aucune clarté intermédiaire ne convient', () => {
    expect(adjustLightness('#808080', 'lighter', (c) => c === '#ffffff')).toBe('#ffffff')
    expect(adjustLightness('#808080', 'darker', () => false)).toBe('#000000')
    expect(adjustLightness('#ffffff', 'lighter', () => false)).toBe('#ffffff')
  })
})
