/**
 * Thèmes d'affichage (§15) : chaque thème est un jeu de variables CSS appliquées sur :root.
 * Studio = thème par défaut (valeurs de studio.css). Les autres restylent l'interface.
 */

export type ThemeVars = Record<string, string>

const STUDIO: ThemeVars = {
  '--bg': '#0a0c11', '--bg2': '#11141d', '--bg3': '#171b26', '--line': '#242a39',
  '--txt': '#e8ecf5', '--muted': '#8a92a6', '--hint': '#565f73',
  '--accent': '#3d8bff', '--accent2': '#22e0ad', '--accent-ink': '#eaf3ff', '--slide': '#06070e'
}

export const THEMES: Record<string, ThemeVars> = {
  Studio: STUDIO,
  Aurora: {
    '--bg': '#0c0a16', '--bg2': '#141027', '--bg3': '#1c1736', '--line': '#2c2548',
    '--txt': '#ece8fb', '--muted': '#9a90c0', '--hint': '#665d8c',
    '--accent': '#8b5cf6', '--accent2': '#22d3ee', '--accent-ink': '#f5f0ff', '--slide': '#080612'
  },
  Daylight: {
    '--bg': '#f4f6fb', '--bg2': '#ffffff', '--bg3': '#eaeef6', '--line': '#d6dded',
    '--txt': '#1a2030', '--muted': '#5a6478', '--hint': '#94a0b6',
    '--accent': '#2563eb', '--accent2': '#0d9488', '--accent-ink': '#ffffff', '--slide': '#0e1019'
  },
  Sanctuary: {
    '--bg': '#0f0b07', '--bg2': '#181109', '--bg3': '#22180d', '--line': '#36281a',
    '--txt': '#f3ece1', '--muted': '#b3a48c', '--hint': '#7c6a4f',
    '--accent': '#d8a24a', '--accent2': '#c98b5a', '--accent-ink': '#1a1206', '--slide': '#0a0703'
  }
}

/** Renvoie le jeu de variables d'un thème (repli sur Studio si inconnu). Pur, testable. */
export function resolveTheme(name: string | undefined): ThemeVars {
  return THEMES[name ?? 'Studio'] ?? STUDIO
}

/** Applique un thème en posant ses variables CSS sur :root (idempotent). */
export function applyTheme(name: string | undefined): void {
  if (typeof document === 'undefined') return
  const vars = resolveTheme(name)
  const root = document.documentElement
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  root.dataset.theme = name ?? 'Studio'
}
