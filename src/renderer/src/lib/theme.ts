/**
 * Thèmes d'affichage (§15) : chaque thème est un jeu de variables CSS appliquées sur :root.
 * Studio = thème par défaut (valeurs de studio.css). Les autres restylent l'interface.
 */
import { readStored, writeStored } from './safeStorage'

import type { ThemeVars } from '@shared/types'

export type { ThemeVars }

/**
 * Dernier thème appliqué sur ce poste, partagé par la régie et les sorties (même origine).
 * Il n'est qu'un cache d'affichage : les réglages SQLite restent la source de vérité une fois lus.
 */
export const THEME_STORAGE_KEY = 'ipl.theme'

// Variables de typographie de projection (§15 : police, couleur, alignement, ombre, format de référence).
// Jetons d'encre : --danger-ink (texte posé sur --danger), --pastor / --highlight (envoi pasteur, surlignage),
// --color-scheme (contrôles natifs clairs ou sombres). Les --p-accent / --p-warn / --p-danger restent lisibles
// sur le fond --slide, toujours sombre, des sorties : les thèmes clairs peuvent ainsi assombrir leurs jetons console.
const STUDIO: ThemeVars = {
  '--bg': '#0a0c11', '--bg2': '#11141d', '--bg3': '#171b26', '--line': '#242a39',
  '--txt': '#e8ecf5', '--muted': '#9aa4b8', '--hint': '#7a849a',
  '--accent': '#3d8bff', '--accent2': '#22e0ad', '--accent-ink': '#071426', '--slide': '#06070e',
  '--warn': '#f5c84b', '--danger': '#e24b4a',
  '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
  '--p-font': "'Archivo Variable', 'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
  '--p-shadow': '0 2px 18px rgba(0,0,0,.6)', '--p-ref-color': '#cfd8ea', '--p-ref-transform': 'uppercase',
  '--p-accent': '#22e0ad', '--p-warn': '#f5c84b', '--p-danger': '#e24b4a'
}

export const THEMES: Record<string, ThemeVars> = {
  Studio: STUDIO,
  'Studio Vert': {
    '--bg': '#070b11', '--bg2': '#0b1017', '--bg3': '#151b24', '--line': '#222d3a',
    '--txt': '#f4f9ff', '--muted': '#a8bad3', '--hint': '#8193aa',
    '--accent': '#2ed6ad', '--accent2': '#2ed6ad', '--accent-ink': '#04110e', '--slide': '#102e36',
    '--warn': '#f3bd2f', '--danger': '#ef5350',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': "'Archivo Variable', 'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 18px rgba(0,0,0,.62)', '--p-ref-color': '#bcefe2', '--p-ref-transform': 'uppercase',
    '--p-accent': '#2ed6ad', '--p-warn': '#f3bd2f', '--p-danger': '#ef5350'
  },
  Aurora: {
    '--bg': '#0c0a16', '--bg2': '#141027', '--bg3': '#1c1736', '--line': '#2c2548',
    '--txt': '#ece8fb', '--muted': '#aaa0cf', '--hint': '#9187ba',
    '--accent': '#8b5cf6', '--accent2': '#22d3ee', '--accent-ink': '#120a27', '--slide': '#080612',
    '--warn': '#fbbf24', '--danger': '#fb7185',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': "'Archivo Variable', 'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 0 28px rgba(139,92,246,.55)', '--p-ref-color': '#d8c9ff', '--p-ref-transform': 'uppercase',
    '--p-accent': '#22d3ee', '--p-warn': '#fbbf24', '--p-danger': '#fb7185'
  },
  Daylight: {
    '--bg': '#f4f6fb', '--bg2': '#ffffff', '--bg3': '#eaeef6', '--line': '#d6dded',
    '--txt': '#1a2030', '--muted': '#5a6478', '--hint': '#5d687c',
    '--accent': '#2158d4', '--accent2': '#0d6e66', '--accent-ink': '#ffffff', '--slide': '#0e1019',
    '--warn': '#b45309', '--danger': '#d42222',
    '--danger-ink': '#ffffff', '--pastor': '#1d5fd1', '--highlight': '#7d5200', '--color-scheme': 'light',
    '--p-font': "'Archivo Variable', 'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 14px rgba(0,0,0,.7)', '--p-ref-color': '#9fb4d8', '--p-ref-transform': 'none',
    '--p-accent': '#0d9488', '--p-warn': '#f5c84b', '--p-danger': '#ff6b6a'
  },
  Sanctuary: {
    '--bg': '#0f0b07', '--bg2': '#181109', '--bg3': '#22180d', '--line': '#36281a',
    '--txt': '#f3ece1', '--muted': '#b3a48c', '--hint': '#9b886a',
    '--accent': '#d8a24a', '--accent2': '#c98b5a', '--accent-ink': '#1a1206', '--slide': '#0a0703',
    '--warn': '#e0b34a', '--danger': '#d9694f',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': "Georgia, 'Times New Roman', serif", '--p-color': '#f7efe2', '--p-align': 'center',
    '--p-shadow': '0 2px 16px rgba(0,0,0,.7)', '--p-ref-color': '#e0b063', '--p-ref-transform': 'uppercase',
    '--p-accent': '#c98b5a', '--p-warn': '#e0b34a', '--p-danger': '#d9694f'
  },
  // Contraste : console sombre, accents broadcast rouge / cyan / jaune.
  Contraste: {
    '--bg': '#070a0f', '--bg2': '#0b1017', '--bg3': '#171c25', '--line': '#26313d',
    '--txt': '#f7fbff', '--muted': '#aebfd5', '--hint': '#8293a9',
    '--accent': '#ffc229', '--accent2': '#28d4e8', '--accent-ink': '#071015', '--slide': '#183f52',
    '--warn': '#ffc229', '--danger': '#ff5b52',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#ffc229', '--color-scheme': 'dark',
    '--p-font': "'Archivo Variable', 'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 18px rgba(0,0,0,.7)', '--p-ref-color': '#c7edf7', '--p-ref-transform': 'uppercase',
    '--p-accent': '#28d4e8', '--p-warn': '#ffc229', '--p-danger': '#ff5b52'
  },
  // Brume : clair sobre, gris-bleu doux — alternative reposante au Daylight plus tranché.
  Brume: {
    '--bg': '#eef1f6', '--bg2': '#f8fafc', '--bg3': '#e4e9f1', '--line': '#cfd6e4',
    '--txt': '#26303f', '--muted': '#56627a', '--hint': '#58647c',
    '--accent': '#3b55d0', '--accent2': '#0d6e66', '--accent-ink': '#ffffff', '--slide': '#0c0e16',
    '--warn': '#995a00', '--danger': '#c53030',
    '--danger-ink': '#ffffff', '--pastor': '#1d5fd1', '--highlight': '#7d5200', '--color-scheme': 'light',
    '--p-font': "'Archivo Variable', 'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 14px rgba(0,0,0,.7)', '--p-ref-color': '#a9b6d2', '--p-ref-transform': 'none',
    '--p-accent': '#2aa897', '--p-warn': '#f5c84b', '--p-danger': '#ff6b6a'
  }
}

/** Renvoie le jeu de variables d'un thème (repli sur Studio si inconnu). Pur, testable. */
export function resolveTheme(name: string | undefined): ThemeVars {
  return THEMES[name ?? 'Studio'] ?? STUDIO
}

/** Thème clair ? (contrôles natifs clairs via --color-scheme). */
export function isLightTheme(name: string | undefined): boolean {
  return resolveTheme(name)['--color-scheme'] === 'light'
}

/** Nom d'un thème connu (et non d'une propriété héritée d'Object). */
const isKnownTheme = (name: string | null | undefined): name is string =>
  name != null && Object.prototype.hasOwnProperty.call(THEMES, name)

/** Dernier thème mémorisé, ou null (absent, inconnu ou stockage indisponible). */
export function storedTheme(): string | null {
  const name = readStored(THEME_STORAGE_KEY)
  return isKnownTheme(name) ? name : null
}

/**
 * À appeler avant le premier rendu d'une fenêtre : applique le dernier thème connu (Studio sinon)
 * pour que la console n'affiche plus Studio le temps de lire les réglages. Renvoie le nom appliqué.
 */
export function applyStoredTheme(): string {
  const name = storedTheme() ?? 'Studio'
  applyTheme(name)
  return name
}

/** Applique un thème en posant ses variables CSS sur :root (idempotent) et le mémorise localement. */
export function applyTheme(name: string | undefined): void {
  if (typeof document === 'undefined') return
  const vars = resolveTheme(name)
  writeStored(THEME_STORAGE_KEY, isKnownTheme(name) ? name : 'Studio')
  const root = document.documentElement
  // Les transitions sont coupées le temps d'un rendu (cf. .theme-switching dans studio.css) :
  // sinon les centaines de versets, numéros et livres de la Bible animent chacun leur couleur.
  root.classList.add('theme-switching')
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  root.dataset.theme = name ?? 'Studio'
  const release = (): void => { root.classList.remove('theme-switching') }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(release))
  else release()
}
