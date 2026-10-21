/**
 * Thème généré depuis un fond : palette d'une image (quantification déterministe, médiane puis
 * k-moyennes en OKLab), puis jeu complet de variables accordé à ses teintes. Les contrastes WCAG
 * exigés par les thèmes intégrés sont garantis par `repairThemeContrast`, utilisable aussi pour
 * corriger un thème édité à la main. Logique pure, hors `loadImagePixels` (Image + canvas) et
 * `themeFromMedia` (lecture du média par le main).
 */
import type { MediaItem, ThemeVars } from '@shared/types'
import { api } from './api'
import {
  adjustLightness, contrastRatio, ensureContrast, hueDistance, mixHex, oklchToHex, parseHex,
  relativeLuminance, rgbToOklab, rgbToOklch, toHex, type Oklch
} from './color'
import { completeThemeVars, THEME_KEYS, THEMES } from './theme'

/** Couleur de la palette et part des pixels opaques qu'elle représente (0…1). */
export interface PaletteColor { hex: string; weight: number }

export interface ImagePalette {
  /** Couleurs représentatives, de la plus présente à la moins présente. */
  colors: PaletteColor[]
  /** Couleur la plus présente. */
  dominant: string
  /** Couleur la plus vive (chroma) parmi celles qui pèsent dans l'image. */
  vivid: string
  /** Luminance relative moyenne (0 = noir, 1 = blanc). */
  luminance: number
  /** Contraste et agitation de l'image (0 = aplat, 1 = damier noir et blanc). */
  busyness: number
}

/** Pixels RGBA d'une image réduite. */
export interface ImagePixels { pixels: Uint8ClampedArray; width: number; height: number }

export type ThemeMode = 'dark' | 'light'
export interface BuildThemeOptions { mode?: ThemeMode }

/** Thème intégré de base d'un thème généré, selon son mode (variables absentes reprises de lui). */
export const GENERATED_THEME_BASE: Record<ThemeMode, string> = { dark: 'Studio', light: 'Daylight' }

const EMPTY_PALETTE: ImagePalette = { colors: [], dominant: '#000000', vivid: '#000000', luminance: 0, busyness: 0 }
/** En dessous, un pixel est considéré transparent et ignoré. */
const OPAQUE_ALPHA = 128
const MAX_COLORS = 8
/** Échantillons au plus pour le regroupement (les mesures de luminance portent sur tous les pixels). */
const MAX_SAMPLES = 16_384
const KMEANS_ROUNDS = 8
/** Deux groupes plus proches que cet écart OKLab sont fusionnés. */
const MERGE_DISTANCE = 0.035
/** Part minimale d'une couleur pour être retenue comme « la plus vive » ou comme seconde teinte. */
const SIGNIFICANT_WEIGHT = 0.03

/** Borne une valeur ; NaN (palette altérée) donne le minimum plutôt qu'une valeur CSS invalide. */
const clamp = (value: number, min: number, max: number): number => (Number.isNaN(value) ? min : Math.min(max, Math.max(min, value)))
const round = (value: number, digits = 4): number => Math.round(value * 10 ** digits) / 10 ** digits

interface Cluster { count: number; lab: [number, number, number]; rgb: [number, number, number] }

/**
 * Palette d'une image RGBA : déterministe (même entrée, même résultat), pixels transparents
 * ignorés. Les couleurs sont regroupées par coupe médiane puis affinées par k-moyennes en OKLab.
 */
export function extractPalette(pixels: Uint8ClampedArray, width: number, height: number, maxColors = MAX_COLORS): ImagePalette {
  const w = Math.max(0, Math.floor(width))
  const h = Math.max(0, Math.floor(height))
  const total = Math.min(w * h, Math.floor(pixels.length / 4))
  const lum = new Float64Array(total).fill(Number.NaN)
  let opaque = 0
  let lumSum = 0
  let lumSquares = 0
  for (let i = 0; i < total; i++) {
    if (pixels[i * 4 + 3] < OPAQUE_ALPHA) continue
    const y = relativeLuminance({ r: pixels[i * 4], g: pixels[i * 4 + 1], b: pixels[i * 4 + 2] })
    lum[i] = y
    opaque++
    lumSum += y
    lumSquares += y * y
  }
  if (opaque === 0) return { ...EMPTY_PALETTE, colors: [] }

  // Agitation : dispersion des luminances et écart moyen entre pixels voisins.
  let edgeSum = 0
  let pairs = 0
  for (let i = 0; i < total; i++) {
    if (Number.isNaN(lum[i])) continue
    // Données incomplètes : au-delà de `total`, lum[i + 1] vaut undefined (et non NaN).
    const right = (i % w) + 1 < w && i + 1 < total ? lum[i + 1] : Number.NaN
    const below = i + w < total ? lum[i + w] : Number.NaN
    if (!Number.isNaN(right)) { edgeSum += Math.abs(lum[i] - right); pairs++ }
    if (!Number.isNaN(below)) { edgeSum += Math.abs(lum[i] - below); pairs++ }
  }
  const mean = lumSum / opaque
  const spread = Math.sqrt(Math.max(0, lumSquares / opaque - mean * mean))
  const busyness = 0.5 * Math.min(1, spread / 0.25) + 0.5 * (pairs ? Math.min(1, edgeSum / pairs / 0.08) : 0)

  // Échantillons opaques (pas régulier au-delà de MAX_SAMPLES) : OKLab + sRGB.
  const stride = Math.max(1, Math.ceil(opaque / MAX_SAMPLES))
  const labs: number[] = []
  const rgbs: number[] = []
  for (let i = 0, seen = 0; i < total; i++) {
    if (Number.isNaN(lum[i])) continue
    if (seen++ % stride !== 0) continue
    const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]
    labs.push(...rgbToOklab(r, g, b))
    rgbs.push(r, g, b)
  }
  const clusters = mergeClusters(kMeans(labs, rgbs, medianCut(labs, Math.max(1, Math.floor(maxColors)))))
  const samples = labs.length / 3
  const colors = clusters
    .map((cluster) => ({
      hex: toHex({ r: cluster.rgb[0] / cluster.count, g: cluster.rgb[1] / cluster.count, b: cluster.rgb[2] / cluster.count }),
      weight: round(cluster.count / samples)
    }))
    .sort((a, b) => b.weight - a.weight || a.hex.localeCompare(b.hex))
  return {
    colors,
    dominant: colors[0].hex,
    vivid: mostVivid(colors),
    luminance: round(mean),
    busyness: round(busyness)
  }
}

/** Centres initiaux : coupe médiane le long de l'axe OKLab le plus étendu de la boîte la plus chargée. */
function medianCut(labs: number[], boxes: number): Array<[number, number, number]> {
  const count = labs.length / 3
  const order = Array.from({ length: count }, (_, i) => i)
  const ranges: Array<{ start: number; end: number }> = [{ start: 0, end: count }]
  const widest = ({ start, end }: { start: number; end: number }): { axis: number; range: number } => {
    let best = { axis: 0, range: 0 }
    for (let axis = 0; axis < 3; axis++) {
      let min = Infinity
      let max = -Infinity
      for (let k = start; k < end; k++) {
        const value = labs[order[k] * 3 + axis]
        if (value < min) min = value
        if (value > max) max = value
      }
      if (max - min > best.range) best = { axis, range: max - min }
    }
    return best
  }
  while (ranges.length < boxes) {
    let pick = -1
    let pickAxis = 0
    let pickScore = 0
    ranges.forEach((box, index) => {
      if (box.end - box.start < 2) return
      const { axis, range } = widest(box)
      const score = range * (box.end - box.start)
      if (score > pickScore) { pick = index; pickAxis = axis; pickScore = score }
    })
    if (pick < 0) break
    const box = ranges[pick]
    const sorted = order.slice(box.start, box.end)
      .sort((p, q) => labs[p * 3 + pickAxis] - labs[q * 3 + pickAxis] || p - q)
    for (let k = 0; k < sorted.length; k++) order[box.start + k] = sorted[k]
    const middle = box.start + Math.floor((box.end - box.start) / 2)
    ranges.splice(pick, 1, { start: box.start, end: middle }, { start: middle, end: box.end })
  }
  return ranges.map(({ start, end }) => {
    const sum: [number, number, number] = [0, 0, 0]
    for (let k = start; k < end; k++) for (let axis = 0; axis < 3; axis++) sum[axis] += labs[order[k] * 3 + axis]
    return sum.map((value) => value / (end - start)) as [number, number, number]
  })
}

/** K-moyennes à centres fixés : affectation au centre le plus proche (le premier à égalité). */
function kMeans(labs: number[], rgbs: number[], seeds: Array<[number, number, number]>): Cluster[] {
  const count = labs.length / 3
  let centers = seeds
  const assignment = new Int32Array(count).fill(-1)
  let clusters: Cluster[] = []
  for (let pass = 0; pass < KMEANS_ROUNDS; pass++) {
    let changed = false
    for (let i = 0; i < count; i++) {
      let best = 0
      let bestDistance = Infinity
      centers.forEach((center, index) => {
        const d = (labs[i * 3] - center[0]) ** 2 + (labs[i * 3 + 1] - center[1]) ** 2 + (labs[i * 3 + 2] - center[2]) ** 2
        if (d < bestDistance) { bestDistance = d; best = index }
      })
      if (assignment[i] !== best) { assignment[i] = best; changed = true }
    }
    const filled: Cluster[] = centers.map(() => ({ count: 0, lab: [0, 0, 0], rgb: [0, 0, 0] }))
    for (let i = 0; i < count; i++) {
      const cluster = filled[assignment[i]]
      cluster.count++
      for (let axis = 0; axis < 3; axis++) {
        cluster.lab[axis] += labs[i * 3 + axis]
        cluster.rgb[axis] += rgbs[i * 3 + axis]
      }
    }
    clusters = filled.filter((cluster) => cluster.count > 0)
    const shrunk = clusters.length !== filled.length
    if (!changed && !shrunk) break
    centers = clusters.map((cluster) => cluster.lab.map((value) => value / cluster.count) as [number, number, number])
    // Groupes vides retirés : les indices changent, toute affectation est à refaire.
    if (shrunk) assignment.fill(-1)
  }
  return clusters
}

/** Fusionne les groupes quasi identiques, du plus chargé au moins chargé. */
function mergeClusters(clusters: Cluster[]): Cluster[] {
  const kept: Cluster[] = []
  const center = (cluster: Cluster): number[] => cluster.lab.map((value) => value / cluster.count)
  for (const cluster of [...clusters].sort((a, b) => b.count - a.count)) {
    const c = center(cluster)
    const twin = kept.find((other) => {
      const o = center(other)
      return Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]) < MERGE_DISTANCE
    })
    if (!twin) { kept.push({ count: cluster.count, lab: [...cluster.lab], rgb: [...cluster.rgb] }); continue }
    twin.count += cluster.count
    for (let axis = 0; axis < 3; axis++) {
      twin.lab[axis] += cluster.lab[axis]
      twin.rgb[axis] += cluster.rgb[axis]
    }
  }
  return kept
}

/** Plus forte chroma parmi les couleurs significatives (toutes si aucune ne l'est), la plus présente à égalité. */
function mostVivid(colors: PaletteColor[]): string {
  const significant = colors.filter((color) => color.weight >= SIGNIFICANT_WEIGHT)
  let best = (significant.length ? significant : colors)[0]
  let bestChroma = rgbToOklch(best.hex).c
  for (const color of significant.length ? significant : colors) {
    const chroma = rgbToOklch(color.hex).c
    if (chroma > bestChroma + 1e-6) { best = color; bestChroma = chroma }
  }
  return best.hex
}

/**
 * Pixels d'une image réduite à `maxSide` pixels sur son plus grand côté (navigateur : Image +
 * canvas). Renvoie null, sans lever, si l'image ne se charge pas ou si le canvas est illisible.
 * Une URL `media://` est une autre origine que les fenêtres (file://, http://localhost) : sous
 * Electron, elle « teinte » le canvas et donne null. Passer une data: URL (cf. `themeFromMedia`).
 */
export function loadImagePixels(src: string, maxSide = 64): Promise<ImagePixels | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') { resolve(null); return }
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      try {
        const sourceWidth = image.naturalWidth
        const sourceHeight = image.naturalHeight
        if (!sourceWidth || !sourceHeight) { resolve(null); return }
        const scale = Math.min(1, Math.max(1, Math.floor(maxSide)) / Math.max(sourceWidth, sourceHeight))
        const width = Math.max(1, Math.round(sourceWidth * scale))
        const height = Math.max(1, Math.round(sourceHeight * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) { resolve(null); return }
        context.drawImage(image, 0, 0, width, height)
        resolve({ pixels: context.getImageData(0, 0, width, height).data, width, height })
      } catch {
        // Canvas « teinté » (origine étrangère) ou décodage impossible.
        resolve(null)
      }
    }
    image.onerror = () => resolve(null)
    image.src = src
  })
}

/** Couleur sûre (une valeur non hexadécimale compte pour du noir). */
const safeHex = (value: string): string => {
  const rgb = parseHex(value)
  return rgb ? toHex(rgb) : '#000000'
}

/** Seconde teinte : couleur significative assez éloignée de l'accent, sinon une teinte voisine. */
function secondHue(palette: ImagePalette, accentHue: number): number {
  let best: { hue: number; score: number } | null = null
  for (const color of palette.colors) {
    if (color.weight < SIGNIFICANT_WEIGHT) continue
    const lch = rgbToOklch(safeHex(color.hex))
    if (lch.c < 0.05 || hueDistance(lch.h, accentHue) < 35) continue
    const score = lch.c * Math.sqrt(color.weight)
    if (!best || score > best.score) best = { hue: lch.h, score }
  }
  if (best) return best.hue
  // Bleus et violets → turquoise ; ors et orangés → cuivre ; autres → teinte suivante.
  if (accentHue >= 200 && accentHue <= 320) return (accentHue + 300) % 360
  if (accentHue >= 40 && accentHue <= 120) return (accentHue + 320) % 360
  return (accentHue + 50) % 360
}

/** Ombre du texte projeté : plus marquée sur une image claire ou agitée. */
export function projectionShadow(palette: Pick<ImagePalette, 'luminance' | 'busyness'>): string {
  const light = clamp((palette.luminance - 0.12) / 0.4, 0, 1)
  const strength = Math.max(light, clamp(palette.busyness, 0, 1))
  const alpha = (0.6 + 0.3 * strength).toFixed(2)
  const blur = Math.round(18 + 8 * strength)
  const halo = strength > 0.5 ? `, 0 0 6px rgba(0,0,0,${(0.35 + 0.3 * strength).toFixed(2)})` : ''
  return `0 2px ${blur}px rgba(0,0,0,${alpha})${halo}`
}

/** Voile des sorties (.pscrim : dégradé #040812 sous l'opacité du voile par défaut). */
const VEIL = '#040812'
const VEIL_ALPHA = 0.2
/** Encre du badge de version, posé sur --p-accent (.vbadge). */
export const VERSION_BADGE_INK = '#06140f'

/**
 * Jeu complet de variables (exactement les clés de Studio) accordé à une palette. Console :
 * fonds teintés de la dominante (très sombres, ou très clairs en mode clair), accent tiré de la
 * couleur la plus vive, alertes reprises de la base. Projection : --slide = dominante assombrie,
 * texte et référence éclaircis pour le fond voilé (au mieux : sur une image très claire, seul le
 * blanc et l'ombre renforcée y aident), ombre selon la clarté et l'agitation de l'image.
 * Mode sombre par défaut ; contrastes sur --slide et la console garantis par repairThemeContrast.
 */
export function buildThemeFromPalette(palette: ImagePalette, options: BuildThemeOptions = {}): ThemeVars {
  const mode: ThemeMode = options.mode === 'light' ? 'light' : 'dark'
  const base = THEMES[GENERATED_THEME_BASE[mode]]
  const dominant = rgbToOklch(safeHex(palette.dominant))
  const vivid = rgbToOklch(safeHex(palette.vivid))
  // Teinte des fonds : la dominante si elle est colorée, sinon la plus vive atténuée, sinon neutre.
  const tint = dominant.c >= 0.03 ? { h: dominant.h, c: dominant.c } : vivid.c >= 0.03 ? { h: vivid.h, c: vivid.c / 2 } : { h: dominant.h, c: 0 }
  // Accent : la couleur la plus vive ; image grise → bleu de Studio.
  const accentSource: Oklch = vivid.c >= 0.04 ? vivid : dominant.c >= 0.04 ? dominant : rgbToOklch(THEMES.Studio['--accent'])
  const hue = accentSource.h
  const chroma = clamp(accentSource.c, 0.1, 0.19)
  const hue2 = secondHue(palette, hue)
  const at = (l: number, c: number, h: number): string => oklchToHex({ l, c, h })

  const consoleVars: ThemeVars = mode === 'dark'
    ? (() => {
        const c = Math.min(0.032, tint.c * 0.4)
        return {
          '--bg': at(0.155, c, tint.h), '--bg2': at(0.19, c * 1.05, tint.h), '--bg3': at(0.225, c * 1.1, tint.h),
          '--line': at(0.3, Math.min(0.04, c * 1.2), tint.h),
          '--txt': at(0.95, Math.min(0.012, c * 0.4), tint.h),
          '--muted': at(0.77, Math.min(0.035, c * 0.8 + 0.005), tint.h), '--hint': at(0.67, Math.min(0.035, c * 0.8 + 0.005), tint.h),
          '--accent': at(0.68, chroma, hue), '--accent-ink': at(0.2, Math.min(0.05, chroma * 0.35), hue),
          '--accent2': at(0.8, clamp(chroma, 0.1, 0.15), hue2),
          '--color-scheme': 'dark'
        }
      })()
    : (() => {
        const c = Math.min(0.02, tint.c * 0.25)
        return {
          '--bg': at(0.972, c, tint.h), '--bg2': at(0.995, c * 0.3, tint.h), '--bg3': at(0.94, c * 1.2, tint.h),
          '--line': at(0.885, Math.min(0.03, c * 1.5), tint.h),
          '--txt': at(0.27, Math.min(0.04, c + 0.015), tint.h),
          '--muted': at(0.48, Math.min(0.04, c + 0.01), tint.h), '--hint': at(0.5, Math.min(0.04, c + 0.01), tint.h),
          '--accent': at(0.5, chroma, hue), '--accent-ink': '#ffffff',
          '--accent2': at(0.46, clamp(chroma, 0.1, 0.13), hue2),
          '--color-scheme': 'light'
        }
      })()

  // Projection (toujours sombre) : la dominante assombrie, le texte lisible sur le fond voilé.
  const slide = at(clamp(dominant.l * 0.5, 0.12, 0.2), Math.min(0.05, dominant.c * 0.6), dominant.h)
  const bright = palette.colors.filter((color) => color.weight >= 0.05).map((color) => safeHex(color.hex))
  const brightest = bright.reduce((a, b) => (relativeLuminance(b) > relativeLuminance(a) ? b : a), safeHex(palette.dominant))
  const veiled = mixHex(brightest, VEIL, 1 - VEIL_ALPHA)
  const projectionVars: ThemeVars = {
    '--slide': slide,
    '--p-color': adjustLightness(at(0.985, Math.min(0.012, tint.c * 0.2), tint.h), 'lighter',
      (candidate) => contrastRatio(candidate, slide) >= 7 && contrastRatio(candidate, veiled) >= 4.5),
    '--p-ref-color': adjustLightness(at(0.86, Math.min(0.07, chroma * 0.45), hue), 'lighter',
      (candidate) => contrastRatio(candidate, slide) >= 4.5 && contrastRatio(candidate, veiled) >= 3),
    '--p-accent': at(0.82, clamp(chroma, 0.1, 0.16), hue2),
    '--p-warn': THEMES.Studio['--p-warn'],
    '--p-danger': THEMES.Studio['--p-danger'],
    '--p-shadow': projectionShadow(palette)
  }
  return repairThemeContrast({ ...base, ...consoleVars, ...projectionVars })
}

/** Variables de couleur (valeur hexadécimale dans Studio). */
const COLOR_KEYS = THEME_KEYS.filter((key) => parseHex(THEMES.Studio[key]) != null)

/** Contraste du badge d'alerte du minuteur : encre rapprochée de --txt sur une teinte de 10 % posée sur --bg2. */
const alertBadgeContrast = (token: string, txt: string, bg2: string): number =>
  contrastRatio(mixHex(token, txt, 0.84), mixHex(token, bg2, 0.1))

/** Contraste du bouton « Mettre en valeur » actif : --highlight sur sa propre teinte de 14 %. */
const highlightContrast = (highlight: string, bg: string): number => contrastRatio(highlight, mixHex(highlight, bg, 0.14))

/**
 * Rend un thème lisible : couleurs non hexadécimales reprises de la base (Studio ou Daylight),
 * fonds de console et --slide ramenés dans une plage sombre (ou claire) où chaque seuil reste
 * atteignable, puis chaque jeton éclairci ou assombri — teinte conservée — jusqu'aux seuils de
 * `auditThemeContrast`. Un jeton déjà lisible est conservé (écriture normalisée `#rrggbb`).
 */
export function repairThemeContrast(input: ThemeVars): ThemeVars {
  const light = input['--color-scheme'] === 'light'
  const base = THEMES[GENERATED_THEME_BASE[light ? 'light' : 'dark']]
  const v = completeThemeVars(input, base)
  v['--color-scheme'] = light ? 'light' : 'dark'
  for (const key of COLOR_KEYS) {
    const rgb = parseHex(v[key])
    v[key] = rgb ? toHex(rgb) : base[key]
  }
  const away = light ? 'darker' : 'lighter'
  const toward = light ? 'lighter' : 'darker'
  // Plages sûres : le blanc (ou le noir) y atteint 8:1, chaque jeton peut donc y être ajusté.
  for (const key of ['--bg', '--bg2', '--bg3']) {
    v[key] = light ? ensureContrast(v[key], ['#000000'], 8, 'lighter') : ensureContrast(v[key], ['#ffffff'], 8, 'darker')
  }
  v['--slide'] = ensureContrast(v['--slide'], ['#ffffff'], 8, 'darker')
  const consoleBackgrounds = [v['--bg'], v['--bg2'], v['--bg3']]
  const surfaces = [v['--bg'], v['--bg2']]
  const onSurfaces = (candidate: string): boolean => surfaces.every((bg) => contrastRatio(candidate, bg) >= 4.5)
  v['--txt'] = ensureContrast(v['--txt'], consoleBackgrounds, 7, away)
  v['--muted'] = ensureContrast(v['--muted'], consoleBackgrounds, 4.5, away)
  v['--hint'] = ensureContrast(v['--hint'], consoleBackgrounds, 4.5, away)
  v['--accent'] = ensureContrast(v['--accent'], surfaces, 4.5, away)
  v['--accent-ink'] = ensureContrast(v['--accent-ink'], [v['--accent']], 4.5, toward)
  v['--accent2'] = ensureContrast(v['--accent2'], surfaces, 4.5, away)
  v['--pastor'] = ensureContrast(v['--pastor'], surfaces, 4.5, away)
  v['--highlight'] = adjustLightness(v['--highlight'], away, (c) => onSurfaces(c) && highlightContrast(c, v['--bg']) >= 4.5)
  for (const key of ['--warn', '--danger']) {
    v[key] = adjustLightness(v[key], away, (c) => onSurfaces(c) && alertBadgeContrast(c, v['--txt'], v['--bg2']) >= 4.5)
  }
  v['--danger-ink'] = ensureContrast(v['--danger-ink'], [v['--danger']], 4.5, toward)
  // Projection : jetons lisibles sur --slide, toujours sombre ; badge de version dans l'accent.
  v['--p-accent'] = ensureContrast(v['--p-accent'], [v['--slide'], VERSION_BADGE_INK], 4.5, 'lighter')
  v['--p-warn'] = ensureContrast(v['--p-warn'], [v['--slide']], 4.5, 'lighter')
  v['--p-danger'] = ensureContrast(v['--p-danger'], [v['--slide']], 4.5, 'lighter')
  v['--p-ref-color'] = ensureContrast(v['--p-ref-color'], [v['--slide']], 4.5, 'lighter')
  v['--p-color'] = ensureContrast(v['--p-color'], [v['--slide']], 7, 'lighter')
  return v
}

/** Contraste insuffisant (ou invérifiable : couleur non hexadécimale, `ratio` 0). */
export interface ThemeContrastIssue { token: string; against: string; ratio: number; min: number }

/**
 * Contrôle de lisibilité d'un thème (éditeur, thèmes générés) : textes, accents et alertes sur
 * les fonds de console, encres sur --accent et --danger, badges, jetons de projection sur --slide.
 */
export function auditThemeContrast(vars: ThemeVars): ThemeContrastIssue[] {
  const v = completeThemeVars(vars)
  const issues: ThemeContrastIssue[] = []
  const check = (token: string, fg: string, against: string, bg: string, min: number): void => {
    const ratio = parseHex(fg) && parseHex(bg) ? contrastRatio(fg, bg) : 0
    if (ratio < min) issues.push({ token, against, ratio: round(ratio, 2), min })
  }
  const hex = (key: string): string => v[key]
  for (const bg of ['--bg', '--bg2', '--bg3']) {
    check('--txt', hex('--txt'), bg, hex(bg), 7)
    check('--muted', hex('--muted'), bg, hex(bg), 4.5)
    check('--hint', hex('--hint'), bg, hex(bg), 4.5)
  }
  for (const bg of ['--bg', '--bg2']) {
    for (const token of ['--accent', '--accent2', '--warn', '--danger', '--pastor', '--highlight']) check(token, hex(token), bg, hex(bg), 4.5)
  }
  check('--accent-ink', hex('--accent-ink'), '--accent', hex('--accent'), 4.5)
  check('--danger-ink', hex('--danger-ink'), '--danger', hex('--danger'), 4.5)
  if (parseHex(hex('--highlight')) && parseHex(hex('--bg'))) {
    check('--highlight', hex('--highlight'), '--highlight 14 %', mixHex(hex('--highlight'), hex('--bg'), 0.14), 4.5)
  }
  for (const token of ['--warn', '--danger']) {
    if (!parseHex(hex(token)) || !parseHex(hex('--txt')) || !parseHex(hex('--bg2'))) continue
    check(token, mixHex(hex(token), hex('--txt'), 0.84), `${token} 10 %`, mixHex(hex(token), hex('--bg2'), 0.1), 4.5)
  }
  for (const token of ['--p-accent', '--p-warn', '--p-danger', '--p-ref-color']) check(token, hex(token), '--slide', hex('--slide'), 4.5)
  check('--p-color', hex('--p-color'), '--slide', hex('--slide'), 7)
  check('--p-accent', hex('--p-accent'), 'badge de version', VERSION_BADGE_INK, 4.5)
  return issues
}

export type ThemeFromImageOptions = BuildThemeOptions & { maxSide?: number }
export interface GeneratedTheme { palette: ImagePalette; vars: ThemeVars }

/**
 * Thème généré depuis une image lisible dans un canvas de la fenêtre (data: URL, ou même origine
 * dans la maquette navigateur) : palette et variables, ou null si l'image est illisible ou
 * entièrement transparente. Pour un média de la bibliothèque, passer par `themeFromMedia`.
 */
export async function themeFromImage(src: string, options: ThemeFromImageOptions = {}): Promise<GeneratedTheme | null> {
  const image = await loadImagePixels(src, options.maxSide)
  if (!image) return null
  const palette = extractPalette(image.pixels, image.width, image.height)
  if (!palette.colors.length) return null
  return { palette, vars: buildThemeFromPalette(palette, { mode: options.mode }) }
}

/**
 * Thème généré depuis une image de la médiathèque (fond le plus utilisé, fond choisi). Son
 * `media://` teinterait le canvas sous Electron : l'image est relue en data: URL par le main,
 * par media:imageData (PNG, JPEG, WebP ou GIF de 20 Mo au plus). Null sans lever si
 * le média est introuvable, n'est pas une image (vidéo…) ou reste illisible.
 */
export async function themeFromMedia(mediaId: number, options: ThemeFromImageOptions = {}): Promise<GeneratedTheme | null> {
  let src: string | null
  try {
    src = await api.media.imageData(mediaId)
  } catch {
    return null
  }
  return src ? themeFromImage(src, options) : null
}

/**
 * Thème généré depuis une image déjà relue en data: URL (vignette d'une vidéo…) : une data: URL
 * ne teinte pas le canvas. Null pour toute autre adresse, sans la charger.
 */
export function themeFromDataUrl(dataUrl: string | null | undefined, options: ThemeFromImageOptions = {}): Promise<GeneratedTheme | null> {
  if (typeof dataUrl !== 'string' || !dataUrl.toLowerCase().startsWith('data:image/')) return Promise.resolve(null)
  return themeFromImage(dataUrl, options)
}

/**
 * Thème généré depuis la vignette d'une vidéo de la médiathèque, relue en data: URL par le main.
 * Null sans lever si la vidéo n'a pas (encore) de vignette, ou si celle-ci est illisible.
 */
export async function themeFromPoster(mediaId: number, options: ThemeFromImageOptions = {}): Promise<GeneratedTheme | null> {
  let src: string | null
  try {
    src = await api.media.posterData(mediaId)
  } catch {
    return null
  }
  return themeFromDataUrl(src, options)
}

/** Thème généré depuis un fond de la médiathèque : une image directement, une vidéo par sa vignette. */
export function themeFromBackground(media: Pick<MediaItem, 'id' | 'type'>, options: ThemeFromImageOptions = {}): Promise<GeneratedTheme | null> {
  return media.type === 'video' ? themeFromPoster(media.id, options) : themeFromMedia(media.id, options)
}
