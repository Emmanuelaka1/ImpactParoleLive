/**
 * Thèmes d'affichage (§15) : chaque thème est un jeu de variables CSS appliquées sur :root.
 * Studio = thème par défaut (valeurs de studio.css). Les autres restylent l'interface.
 */

export type ThemeVars = Record<string, string>

// Variables de typographie de projection (§15 : police, couleur, alignement, ombre, format de référence).
const STUDIO: ThemeVars = {
  '--bg': '#0a0c11', '--bg2': '#11141d', '--bg3': '#171b26', '--line': '#242a39',
  '--txt': '#e8ecf5', '--muted': '#8a92a6', '--hint': '#565f73',
  '--accent': '#3d8bff', '--accent2': '#22e0ad', '--accent-ink': '#eaf3ff', '--slide': '#06070e',
  '--warn': '#f5c84b', '--danger': '#e24b4a',
  '--p-font': "'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
  '--p-shadow': '0 2px 18px rgba(0,0,0,.6)', '--p-ref-color': '#cfd8ea', '--p-ref-transform': 'uppercase'
}

export const THEMES: Record<string, ThemeVars> = {
  Studio: STUDIO,
  'Studio Vert': {
    '--bg': '#070b11', '--bg2': '#0b1017', '--bg3': '#151b24', '--line': '#222d3a',
    '--txt': '#f4f9ff', '--muted': '#a8bad3', '--hint': '#647891',
    '--accent': '#2ed6ad', '--accent2': '#2ed6ad', '--accent-ink': '#04110e', '--slide': '#102e36',
    '--warn': '#f3bd2f', '--danger': '#ef5350',
    '--p-font': "'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 18px rgba(0,0,0,.62)', '--p-ref-color': '#bcefe2', '--p-ref-transform': 'uppercase'
  },
  Aurora: {
    '--bg': '#0c0a16', '--bg2': '#141027', '--bg3': '#1c1736', '--line': '#2c2548',
    '--txt': '#ece8fb', '--muted': '#9a90c0', '--hint': '#665d8c',
    '--accent': '#8b5cf6', '--accent2': '#22d3ee', '--accent-ink': '#f5f0ff', '--slide': '#080612',
    '--warn': '#fbbf24', '--danger': '#fb7185',
    '--p-font': "'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 0 28px rgba(139,92,246,.55)', '--p-ref-color': '#d8c9ff', '--p-ref-transform': 'uppercase'
  },
  Daylight: {
    '--bg': '#f4f6fb', '--bg2': '#ffffff', '--bg3': '#eaeef6', '--line': '#d6dded',
    '--txt': '#1a2030', '--muted': '#5a6478', '--hint': '#94a0b6',
    '--accent': '#2563eb', '--accent2': '#0d9488', '--accent-ink': '#ffffff', '--slide': '#0e1019',
    '--warn': '#b45309', '--danger': '#dc2626',
    '--p-font': "'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 14px rgba(0,0,0,.7)', '--p-ref-color': '#9fb4d8', '--p-ref-transform': 'none'
  },
  Sanctuary: {
    '--bg': '#0f0b07', '--bg2': '#181109', '--bg3': '#22180d', '--line': '#36281a',
    '--txt': '#f3ece1', '--muted': '#b3a48c', '--hint': '#7c6a4f',
    '--accent': '#d8a24a', '--accent2': '#c98b5a', '--accent-ink': '#1a1206', '--slide': '#0a0703',
    '--warn': '#e0b34a', '--danger': '#d9694f',
    '--p-font': "Georgia, 'Times New Roman', serif", '--p-color': '#f7efe2', '--p-align': 'center',
    '--p-shadow': '0 2px 16px rgba(0,0,0,.7)', '--p-ref-color': '#e0b063', '--p-ref-transform': 'uppercase'
  },
  // Contraste : console sombre, accents broadcast rouge / cyan / jaune.
  Contraste: {
    '--bg': '#070a0f', '--bg2': '#0b1017', '--bg3': '#171c25', '--line': '#26313d',
    '--txt': '#f7fbff', '--muted': '#9fb2cc', '--hint': '#64748b',
    '--accent': '#ffc229', '--accent2': '#28d4e8', '--accent-ink': '#071015', '--slide': '#183f52',
    '--warn': '#ffc229', '--danger': '#ff5b52',
    '--p-font': "'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 18px rgba(0,0,0,.7)', '--p-ref-color': '#c7edf7', '--p-ref-transform': 'uppercase'
  },
  // Brume : clair sobre, gris-bleu doux — alternative reposante au Daylight plus tranché.
  Brume: {
    '--bg': '#eef1f6', '--bg2': '#f8fafc', '--bg3': '#e4e9f1', '--line': '#cfd6e4',
    '--txt': '#26303f', '--muted': '#64708a', '--hint': '#9aa6bd',
    '--accent': '#4f6bed', '--accent2': '#2aa897', '--accent-ink': '#ffffff', '--slide': '#0c0e16',
    '--warn': '#a86a00', '--danger': '#d64545',
    '--p-font': "'Archivo', system-ui, sans-serif", '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 14px rgba(0,0,0,.7)', '--p-ref-color': '#a9b6d2', '--p-ref-transform': 'none'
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
