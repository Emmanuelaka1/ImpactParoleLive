/**
 * Générateur de visuels « mock » (§10, V2) — produit une image SVG déterministe à partir d'un
 * prompt et d'un style, en attendant le branchement d'une vraie API de génération d'images.
 * Permet de démontrer tout le flux (génération → bibliothèque → validation → projection) hors-ligne.
 */
import { escapeXml } from '@shared/xml'
import type { VisualRatio } from '@shared/types'

export type Ratio = VisualRatio

export const VISUAL_STYLES = ['Sobre', 'Lumineux', 'Nature', 'Abstrait', 'Calligraphie'] as const
export type VisualStyle = (typeof VISUAL_STYLES)[number]

/**
 * Style de la variante locale n° `index` (0 = style choisi) : les variantes suivantes
 * font tourner la palette dans l'ordre de VISUAL_STYLES. Un style inconnu part du premier.
 */
export function variantStyle(style: string, index: number): VisualStyle {
  const start = Math.max(0, VISUAL_STYLES.indexOf(style as VisualStyle))
  return VISUAL_STYLES[(start + index) % VISUAL_STYLES.length]
}

const PALETTES: Record<string, [string, string]> = {
  Sobre: ['#243049', '#0a0c11'],
  Lumineux: ['#ffce6b', '#ff7a6b'],
  Nature: ['#2a8a5b', '#0c3b26'],
  Abstrait: ['#7b5cf6', '#22d3ee'],
  Calligraphie: ['#4a3a55', '#0a0c11']
}

/** Découpe un texte en lignes d'environ `width` caractères (sans couper les mots). */
function wrap(text: string, width: number, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > width) { lines.push(cur); cur = w } else cur = cur ? `${cur} ${w}` : w
    if (lines.length >= max) break
  }
  if (cur && lines.length < max) lines.push(cur)
  return lines
}

export interface GeneratedVisual {
  src: string
  prompt: string
  style: string
  ratio: Ratio
}

export function buildMockVisual(opts: { prompt: string; style: string; ratio?: Ratio }): GeneratedVisual {
  const ratio: Ratio = opts.ratio ?? '16:9'
  const [w, h] = ratio === '9:16' ? [720, 1280] : ratio === '1:1' ? [1000, 1000] : [1280, 720]
  const [c1, c2] = PALETTES[opts.style] ?? PALETTES.Sobre
  const lines = wrap(opts.prompt || 'Visuel', 24, 4)
  const lh = Math.round(h * 0.09)
  const startY = h / 2 - ((lines.length - 1) * lh) / 2
  const texts = lines
    .map((l, i) => `<text x='${w / 2}' y='${startY + i * lh}' fill='#fff' font-family='sans-serif' font-size='${Math.round(h * 0.07)}' font-weight='700' text-anchor='middle'>${escapeXml(l)}</text>`)
    .join('')
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>` +
    `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${c1}'/><stop offset='1' stop-color='${c2}'/></linearGradient></defs>` +
    `<rect width='${w}' height='${h}' fill='url(#g)'/>` +
    `<circle cx='${w * 0.82}' cy='${h * 0.2}' r='${h * 0.14}' fill='rgba(255,255,255,.06)'/>` +
    texts +
    `<text x='${w / 2}' y='${h - h * 0.07}' fill='rgba(255,255,255,.5)' font-family='sans-serif' font-size='${Math.round(h * 0.03)}' text-anchor='middle'>${escapeXml(opts.style)}</text>` +
    `</svg>`
  return { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, prompt: opts.prompt, style: opts.style, ratio }
}
