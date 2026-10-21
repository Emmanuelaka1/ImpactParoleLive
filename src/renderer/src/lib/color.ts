/**
 * Couleurs sRGB 8 bits : lecture/écriture hexadécimale, luminance et contraste WCAG, mélange
 * `color-mix(in srgb …)` et espace OKLCH (clarté perceptive, chroma, teinte) pour éclaircir ou
 * assombrir une couleur sans en changer la teinte. Pur, sans DOM, testable.
 */

/** Composantes sRGB entre 0 et 255. */
export interface Rgb { r: number; g: number; b: number }

/** OKLCH : clarté 0…1, chroma ≥ 0 (≈ 0,37 au plus en sRGB), teinte en degrés 0…360. */
export interface Oklch { l: number; c: number; h: number }

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** `#rgb` ou `#rrggbb` → composantes ; null pour toute autre valeur (mot-clé, rgba(), var()…). */
export function parseHex(value: string): Rgb | null {
  const hex = value.trim()
  if (!HEX.test(hex)) return null
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
  return { r: parseInt(full.slice(1, 3), 16), g: parseInt(full.slice(3, 5), 16), b: parseInt(full.slice(5, 7), 16) }
}

const channel = (value: number): string => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')

/** Composantes → `#rrggbb` en minuscules (bornées et arrondies). */
export function toHex({ r, g, b }: Rgb): string {
  return `#${channel(r)}${channel(g)}${channel(b)}`
}

const toRgb = (color: Rgb | string): Rgb => (typeof color === 'string' ? parseHex(color) ?? { r: 0, g: 0, b: 0 } : color)

/** Luminance relative WCAG 2 (0 = noir, 1 = blanc). Une valeur non hexadécimale compte pour du noir. */
export function relativeLuminance(color: Rgb | string): number {
  const { r, g, b } = toRgb(color)
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

/** Rapport de contraste WCAG entre deux couleurs (1 à 21). */
export function contrastRatio(a: Rgb | string, b: Rgb | string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Équivalent de `color-mix(in srgb, a p, b)` : `weightA` de a (0…1), le reste de b. */
export function mixHex(a: string, b: string, weightA: number): string {
  const x = toRgb(a)
  const y = toRgb(b)
  const p = Math.min(1, Math.max(0, weightA))
  return toHex({ r: x.r * p + y.r * (1 - p), g: x.g * p + y.g * (1 - p), b: x.b * p + y.b * (1 - p) })
}

// --- OKLab / OKLCH (B. Ottosson) ---

const toLinear = (v: number): number => {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const fromLinear = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** Composantes linéaires (0…1, éventuellement hors gamut) d'une couleur OKLCH. */
function oklchToLinear({ l, c, h }: Oklch): [number, number, number] {
  const rad = (h * Math.PI) / 180
  const a = c * Math.cos(rad)
  const b = c * Math.sin(rad)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_
  ]
}

const inGamut = (rgb: [number, number, number]): boolean => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)

/** sRGB 0…255 → OKLab `[L, a, b]` (distances perceptives comparables sur les trois axes). */
export function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)]
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
  ]
}

/** sRGB → OKLCH (teinte 0 pour un gris). */
export function rgbToOklch(color: Rgb | string): Oklch {
  const { r, g, b } = toRgb(color)
  const [L, A, B] = rgbToOklab(r, g, b)
  const c = Math.hypot(A, B)
  const h = c < 1e-4 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360
  return { l: L, c, h }
}

/**
 * OKLCH → sRGB, ramené dans le gamut en réduisant la chroma (clarté et teinte conservées),
 * puis borné : une clarté de 1 donne du blanc, 0 du noir.
 */
export function oklchToRgb(color: Oklch): Rgb {
  const l = Math.min(1, Math.max(0, color.l))
  let c = Math.max(0, color.c)
  let rgb = oklchToLinear({ l, c, h: color.h })
  if (!inGamut(rgb)) {
    let lo = 0
    let hi = c
    for (let i = 0; i < 24; i++) {
      c = (lo + hi) / 2
      if (inGamut(oklchToLinear({ l, c, h: color.h }))) lo = c
      else hi = c
    }
    rgb = oklchToLinear({ l, c: lo, h: color.h })
  }
  const [r, g, b] = rgb.map((v) => fromLinear(Math.min(1, Math.max(0, v))))
  return { r, g, b }
}

export const oklchToHex = (color: Oklch): string => toHex(oklchToRgb(color))

/** Écart angulaire entre deux teintes (0…180°). */
export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/**
 * Éclaircit (`lighter`) ou assombrit (`darker`) une couleur par pas de clarté OKLCH, teinte et
 * chroma conservées autant que le gamut le permet, jusqu'à ce que `accept` l'admette. La couleur
 * d'origine est rendue si elle convient déjà ; au bout, le blanc ou le noir pur.
 */
export function adjustLightness(hex: string, direction: 'lighter' | 'darker', accept: (candidate: string) => boolean, step = 0.01): string {
  const start = toHex(toRgb(hex))
  if (accept(start)) return start
  const { l, c, h } = rgbToOklch(start)
  const sign = direction === 'lighter' ? 1 : -1
  for (let next = l + sign * step; next > 0 && next < 1; next += sign * step) {
    const candidate = oklchToHex({ l: next, c, h })
    if (accept(candidate)) return candidate
  }
  return direction === 'lighter' ? '#ffffff' : '#000000'
}

/** Ajuste `hex` jusqu'à un contraste d'au moins `min` contre chacun des fonds donnés. */
export function ensureContrast(hex: string, backgrounds: string[], min: number, direction: 'lighter' | 'darker'): string {
  return adjustLightness(hex, direction, (candidate) => backgrounds.every((bg) => contrastRatio(candidate, bg) >= min))
}
