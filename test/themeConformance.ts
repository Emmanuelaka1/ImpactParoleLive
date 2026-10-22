/**
 * Exigences de lisibilité des thèmes (WCAG AA), partagées par les tests des thèmes intégrés et
 * des thèmes générés. Volontairement indépendant du moteur (src/renderer/src/lib/color.ts) :
 * mêmes formules que les assertions historiques de theme.test.ts, recalculées ici.
 */
import type { ThemeVars } from '@shared/types'

const HEX6 = /^#[0-9a-f]{6}$/i

// Ratio de contraste WCAG entre deux couleurs hexadécimales #rrggbb.
export const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
// color-mix(in srgb, a p, b) : interpolation des composantes sRGB.
export const mix = (a: string, b: string, p: number): string => '#' + [1, 3, 5]
  .map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, '0'))
  .join('')

/** Encre du badge de version (.vbadge), posée sur --p-accent. */
export const VERSION_BADGE_INK = '#06140f'
/** Jetons de couleur d'un thème (valeur #rrggbb attendue). */
export const COLOR_TOKENS = [
  '--bg', '--bg2', '--bg3', '--line', '--txt', '--muted', '--hint', '--accent', '--accent2', '--accent-ink', '--slide',
  '--warn', '--danger', '--danger-ink', '--pastor', '--highlight', '--p-color', '--p-ref-color', '--p-accent', '--p-warn', '--p-danger'
]
/** Jetons secondaires exigés à 4,5:1 sur --bg et --bg2 (thèmes clairs, ou tous en mode strict). */
export const SECONDARY_TOKENS = ['--muted', '--hint', '--accent2', '--warn', '--danger', '--pastor', '--highlight']

export interface ConformanceOptions {
  /**
   * Thèmes générés ou nouveaux modèles : règles des thèmes clairs appliquées à tous, plus le texte
   * (7:1), l'accent et son encre, le texte et la référence projetés, le badge de version.
   */
  strict?: boolean
  /** --slide coloré historique (Contraste, Studio Vert) : jetons de projection non vérifiés. */
  skipSlide?: boolean
  /**
   * Thèmes intégrés : l'accent sert aussi de texte sur --bg3 (compteurs, sorties de curseur, avatars) et la
   * durée d'une prise en cours doit rester lisible. Le moteur des thèmes générés (themeBuilder) ne garantit
   * pas encore ces deux cas : ils ne sont exigés que des thèmes intégrés.
   */
  builtIn?: boolean
}

/** Manquements d'un thème aux exigences de contraste (liste vide = conforme). */
export function themeConformanceFailures(name: string, v: ThemeVars, options: ConformanceOptions = {}): string[] {
  const failures: string[] = []
  const atLeast = (label: string, ratio: number, min: number): void => {
    if (!(ratio >= min)) failures.push(`${name} ${label} : ${ratio.toFixed(2)} < ${min}`)
  }
  const light = v['--color-scheme'] === 'light'
  if (options.strict) {
    for (const token of COLOR_TOKENS) if (!HEX6.test(v[token] ?? '')) failures.push(`${name} ${token} : « ${v[token]} » n'est pas #rrggbb`)
    if (!['dark', 'light'].includes(v['--color-scheme'])) failures.push(`${name} --color-scheme : « ${v['--color-scheme']} »`)
  }

  if (light || options.strict) {
    // Textes secondaires, accent2 et alertes posés sur les fonds de la console.
    for (const token of SECONDARY_TOKENS) {
      for (const bg of ['--bg', '--bg2']) atLeast(`${token} sur ${bg}`, contrast(v[token], v[bg]), 4.5)
    }
    // .hlbtn.on : texte --highlight sur color-mix(--highlight 14 %, transparent) posé sur --bg.
    atLeast('.hlbtn.on', contrast(v['--highlight'], mix(v['--highlight'], v['--bg'], 0.14)), 4.5)
  }
  // .timer-alert-badge : encre --warn / --danger rapprochée de --txt (84 %) sur une teinte de 10 % posée sur --bg2.
  for (const token of ['--warn', '--danger']) {
    atLeast(`badge ${token}`, contrast(mix(v[token], v['--txt'], 0.84), mix(v[token], v['--bg2'], 0.1)), 4.5)
  }
  // Accent employé comme texte sur les surfaces de la console, et encre des aplats d'accent.
  atLeast('--accent sur --bg2', contrast(v['--accent'], v['--bg2']), 4.5)
  atLeast('--accent-ink sur --accent', contrast(v['--accent-ink'], v['--accent']), 4.5)
  if (options.builtIn) {
    atLeast('--accent sur --bg3', contrast(v['--accent'], v['--bg3']), 4.5)
    // Durée d'une prise en cours (.capture-console.recording .big-timer) : --danger rapproché de --txt (72 %)
    // sur la console teintée de 5 % de --danger. Texte de 32 à 72 px, exigé à 4,5:1 pour garder de la marge.
    atLeast('durée de captation', contrast(mix(v['--danger'], v['--txt'], 0.72), mix(v['--danger'], v['--bg3'], 0.05)), 4.5)
  }
  // Bouton d'arrêt : encre posée sur --danger.
  atLeast('--danger-ink sur --danger', contrast(v['--danger-ink'], v['--danger']), 4.5)
  // Jetons de projection lisibles sur le fond --slide des sorties.
  if (!options.skipSlide) {
    for (const token of ['--p-accent', '--p-warn', '--p-danger']) atLeast(`${token} sur --slide`, contrast(v[token], v['--slide']), 4.5)
  }

  if (options.strict) {
    for (const bg of ['--bg', '--bg2', '--bg3']) atLeast(`--txt sur ${bg}`, contrast(v['--txt'], v[bg]), 7)
    for (const token of ['--muted', '--hint']) atLeast(`${token} sur --bg3`, contrast(v[token], v['--bg3']), 4.5)
    atLeast('--accent sur --bg', contrast(v['--accent'], v['--bg']), 4.5)
    atLeast('--p-color sur --slide', contrast(v['--p-color'], v['--slide']), 7)
    atLeast('--p-ref-color sur --slide', contrast(v['--p-ref-color'], v['--slide']), 4.5)
    atLeast('badge de version', contrast(VERSION_BADGE_INK, v['--p-accent']), 4.5)
  }
  return failures
}
