/**
 * Thèmes d'affichage (§15) : chaque thème est un jeu de variables CSS appliquées sur :root.
 * Studio = thème par défaut (valeurs de studio.css). Les autres restylent l'interface.
 * Les thèmes de l'utilisateur (`custom:<id>`, enregistrés dans les réglages) complètent un thème
 * intégré de base ; la régie les résout et relaie leurs variables aux sorties.
 */
import { readStored, writeStored } from './safeStorage'

import type { CustomTheme, ThemePayload, ThemeVars } from '@shared/types'
import { CUSTOM_THEME_PREFIX, customThemeId, customThemeRef } from '@shared/customThemeSettings'

export type { CustomTheme, ThemePayload, ThemeVars }
// Références `custom:<id>` : mêmes règles que le main et la maquette des réglages.
export { CUSTOM_THEME_PREFIX, customThemeId, customThemeRef }

/**
 * Dernier thème appliqué sur ce poste, partagé par la régie et les sorties (même origine).
 * Il n'est qu'un cache d'affichage : les réglages SQLite restent la source de vérité une fois lus.
 */
export const THEME_STORAGE_KEY = 'ipl.theme'
/**
 * Variables résolues du dernier thème personnalisé appliqué (JSON `{ name, label?, vars }`) :
 * il s'affiche ainsi dès le premier rendu, sorties comprises, avant la lecture des réglages.
 */
export const THEME_VARS_STORAGE_KEY = 'ipl.theme.vars'

/** Face embarquée par @fontsource-variable, et police à empattements des modèles solennels. */
const ARCHIVO_FONT = "'Archivo Variable', 'Archivo', system-ui, sans-serif"
const SERIF_FONT = "Georgia, 'Times New Roman', serif"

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
    '--accent': '#a07af8', '--accent2': '#22d3ee', '--accent-ink': '#120a27', '--slide': '#080612',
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
  },
  // Modèles accordés aux fonds intégrés de la médiathèque (src/shared/defaultBackgrounds.ts).
  // Bordeaux : Bordeaux Lueur Sphérique, Bordeaux Texture, Magenta Profond — rose et or, projection à empattements.
  Bordeaux: {
    '--bg': '#150709', '--bg2': '#1e0b10', '--bg3': '#281017', '--line': '#3d1a24',
    '--txt': '#f6e9ec', '--muted': '#c9a6ae', '--hint': '#a8848d',
    '--accent': '#e8607a', '--accent2': '#e9a55a', '--accent-ink': '#1c0509', '--slide': '#16050a',
    '--warn': '#f2c14e', '--danger': '#e24b4a',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': SERIF_FONT, '--p-color': '#fff7f4', '--p-align': 'center',
    '--p-shadow': '0 2px 18px rgba(20,0,6,.7)', '--p-ref-color': '#f2b8c2', '--p-ref-transform': 'uppercase',
    '--p-accent': '#f0b36a', '--p-warn': '#f5c84b', '--p-danger': '#ff7a72'
  },
  // Océan : Onde Turquoise, Aurore Cyan — fonds sarcelle, turquoise et bleu ciel.
  'Océan': {
    '--bg': '#061114', '--bg2': '#0a181c', '--bg3': '#0f2126', '--line': '#1b343a',
    '--txt': '#e6f6f7', '--muted': '#9cc3c6', '--hint': '#7ea4a8',
    '--accent': '#22c3c9', '--accent2': '#5cb8ff', '--accent-ink': '#03181a', '--slide': '#03181c',
    '--warn': '#f5c84b', '--danger': '#ef5f5c',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': ARCHIVO_FONT, '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 20px rgba(0,20,26,.7)', '--p-ref-color': '#a8eef0', '--p-ref-transform': 'uppercase',
    '--p-accent': '#5ee0e6', '--p-warn': '#f5c84b', '--p-danger': '#ff6b6a'
  },
  // Ambre : Ambre Profond, Aube Dorée — orangé chaud et or, référence en casse normale.
  Ambre: {
    '--bg': '#130b04', '--bg2': '#1b1007', '--bg3': '#24170b', '--line': '#3a2814',
    '--txt': '#fbefe2', '--muted': '#cfb08f', '--hint': '#ad8f70',
    '--accent': '#f39a2b', '--accent2': '#ffcf5a', '--accent-ink': '#1d0f02', '--slide': '#170c02',
    '--warn': '#f5c84b', '--danger': '#ef6a52',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': ARCHIVO_FONT, '--p-color': '#fff8ee', '--p-align': 'center',
    '--p-shadow': '0 2px 18px rgba(23,10,0,.72)', '--p-ref-color': '#ffc98a', '--p-ref-transform': 'none',
    '--p-accent': '#8fd6c0', '--p-warn': '#f5c84b', '--p-danger': '#ff6b5a'
  },
  // Émeraude : Émeraude et Or, Émeraude Sombre — vert profond, référence dorée.
  'Émeraude': {
    '--bg': '#050f0a', '--bg2': '#09170f', '--bg3': '#0e2016', '--line': '#1a3426',
    '--txt': '#e9f5ee', '--muted': '#a3c4b1', '--hint': '#83a592',
    '--accent': '#2fc48f', '--accent2': '#e3b75a', '--accent-ink': '#03140c', '--slide': '#04150c',
    '--warn': '#f5c84b', '--danger': '#ef5f57',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': ARCHIVO_FONT, '--p-color': '#f7fff9', '--p-align': 'center',
    '--p-shadow': '0 2px 18px rgba(0,16,8,.7)', '--p-ref-color': '#e9cf8c', '--p-ref-transform': 'uppercase',
    '--p-accent': '#56dca8', '--p-warn': '#f5c84b', '--p-danger': '#ff6b6a'
  },
  // Nuit Royale : Vague Bleu Royal, Bleu Nuit Sphère, Halo Bleu Violet, Nuit Étoilée — marine, bleu roi et or.
  'Nuit Royale': {
    '--bg': '#060a1a', '--bg2': '#0b1024', '--bg3': '#10172f', '--line': '#1e2847',
    '--txt': '#e9edfb', '--muted': '#a3add2', '--hint': '#8590b8',
    '--accent': '#6f8dff', '--accent2': '#5fd4f0', '--accent-ink': '#060b24', '--slide': '#03061a',
    '--warn': '#f5c84b', '--danger': '#ef5a5f',
    '--danger-ink': '#160807', '--pastor': '#5aa6ff', '--highlight': '#f1c875', '--color-scheme': 'dark',
    '--p-font': ARCHIVO_FONT, '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 20px rgba(2,4,24,.7)', '--p-ref-color': '#f0d08a', '--p-ref-transform': 'uppercase',
    '--p-accent': '#7fe0f2', '--p-warn': '#f5c84b', '--p-danger': '#ff6b6a'
  },
  // Lumière (clair) : Ciel Clair, Ciel de Gloire, Aube Dorée — ivoire chaud, bleu ciel et or.
  'Lumière': {
    '--bg': '#f7f4ec', '--bg2': '#fffdf8', '--bg3': '#efe9dc', '--line': '#ddd3c0',
    '--txt': '#2a2418', '--muted': '#62584a', '--hint': '#655b4c',
    '--accent': '#2160c4', '--accent2': '#855600', '--accent-ink': '#ffffff', '--slide': '#13203a',
    '--warn': '#a64b00', '--danger': '#c62828',
    '--danger-ink': '#ffffff', '--pastor': '#1d5fd1', '--highlight': '#7d5200', '--color-scheme': 'light',
    '--p-font': ARCHIVO_FONT, '--p-color': '#ffffff', '--p-align': 'center',
    '--p-shadow': '0 2px 16px rgba(0,0,0,.72)', '--p-ref-color': '#ffd98a', '--p-ref-transform': 'none',
    '--p-accent': '#6cc8ff', '--p-warn': '#f5c84b', '--p-danger': '#ff6b6a'
  }
}

/** Variables attendues d'un thème complet : exactement celles de Studio. */
export const THEME_KEYS: readonly string[] = Object.freeze(Object.keys(STUDIO))

const hasOwn = (object: object, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key)
/** Surfaces de console qu'un habillage de thème intégré code en dur : les modifier rompt l'habillage. */
const SKIN_KEYS = ['--bg', '--bg2', '--bg3', '--line', '--txt', '--muted', '--hint', '--color-scheme']

/** Thème intégré (et non propriété héritée d'Object). */
export const isBuiltinTheme = (name: string | null | undefined): name is string => name != null && hasOwn(THEMES, name)


/** Thème intégré de base d'un jeu de variables : Daylight pour un thème clair, Studio sinon. */
const baseFor = (vars: ThemeVars): ThemeVars => (vars['--color-scheme'] === 'light' ? THEMES.Daylight : STUDIO)

/**
 * Jeu complet : exactement les clés de Studio, valeurs reprises de `fallback` quand elles
 * manquent ou sont vides. Les variables inconnues sont écartées (elles survivraient sinon au
 * thème suivant sur :root).
 */
export function completeThemeVars(vars: ThemeVars, fallback: ThemeVars = baseFor(vars)): ThemeVars {
  const complete: ThemeVars = {}
  for (const key of THEME_KEYS) {
    const value = hasOwn(vars, key) ? vars[key] : undefined
    complete[key] = typeof value === 'string' && value.trim() ? value : fallback[key]
  }
  return complete
}

/**
 * Variables qui diffèrent du thème intégré `base` (Studio s'il est inconnu) : ce qu'un thème
 * personnalisé enregistre dans `CustomTheme.vars`, les autres étant reprises de sa base.
 */
export function themeOverrides(vars: ThemeVars, base: string): ThemeVars {
  const reference = isBuiltinTheme(base) ? THEMES[base] : STUDIO
  const overrides: ThemeVars = {}
  for (const key of THEME_KEYS) {
    if (hasOwn(vars, key) && vars[key] !== reference[key]) overrides[key] = vars[key]
  }
  return overrides
}

// --- Registre des thèmes de l'utilisateur ---

let registry: readonly CustomTheme[] = []
// Faux tant que les réglages n'ont pas été lus : seul le thème mémorisé peut alors y figurer.
let registryLoaded = false
const registryListeners = new Set<() => void>()

const notifyRegistry = (): void => {
  for (const listener of [...registryListeners]) listener()
}

/**
 * Remplace les thèmes de l'utilisateur connus du moteur (liste lue ou enregistrée dans les
 * réglages). La régie y est abonnée : un thème actif modifié est réappliqué et relayé aux sorties.
 */
export function setCustomThemes(list: readonly CustomTheme[]): void {
  registry = Object.freeze([...list])
  registryLoaded = true
  notifyRegistry()
}

/** Thèmes de l'utilisateur connus du moteur (référence stable jusqu'au prochain changement). */
export const getCustomThemes = (): readonly CustomTheme[] => registry

/** Abonnement aux changements du registre (useSyncExternalStore). */
export function subscribeCustomThemes(listener: () => void): () => void {
  registryListeners.add(listener)
  return () => { registryListeners.delete(listener) }
}

const findCustomTheme = (ref: string | null | undefined): CustomTheme | undefined => {
  const id = customThemeId(ref)
  return id == null ? undefined : registry.find((theme) => theme.id === id)
}

/** Thème intégré ou personnalisé connu ? */
export const isKnownTheme = (ref: string | null | undefined): ref is string => isBuiltinTheme(ref) || findCustomTheme(ref) != null

/** Référence réellement affichée : celle demandée si elle est connue, Studio sinon. */
export const resolveThemeRef = (ref: string | null | undefined): string => (isKnownTheme(ref) ? ref : 'Studio')

/**
 * Variables d'un thème : intégré tel quel ; personnalisé = sa base complétée de ses variables ;
 * inconnu, absent ou supprimé = Studio. Pur, testable.
 */
export function resolveTheme(ref: string | null | undefined): ThemeVars {
  if (isBuiltinTheme(ref)) return THEMES[ref]
  const custom = findCustomTheme(ref)
  if (!custom) return STUDIO
  return completeThemeVars(custom.vars, isBuiltinTheme(custom.base) ? THEMES[custom.base] : STUDIO)
}

/**
 * Libellé affichable : nom du thème intégré, nom donné par l'utilisateur (`untitled` s'il est
 * vide) ou « Studio » pour une référence inconnue, puisque c'est Studio qui s'affiche alors.
 */
export function themeLabel(ref: string | null | undefined, untitled = ''): string {
  if (isBuiltinTheme(ref)) return ref
  const custom = findCustomTheme(ref)
  if (!custom) return 'Studio'
  return custom.name.trim() || untitled
}

/** Thème clair ? (contrôles natifs clairs via --color-scheme). */
export function isLightTheme(ref: string | null | undefined): boolean {
  return resolveTheme(ref)['--color-scheme'] === 'light'
}

// --- Mémorisation locale ---

interface StoredThemeVars { name: string; label?: string; vars: ThemeVars }

const isStringRecord = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every((v) => typeof v === 'string')

/** Variables mémorisées du dernier thème personnalisé, ou null (absentes, illisibles ou altérées). */
function readStoredVars(): StoredThemeVars | null {
  const raw = readStored(THEME_VARS_STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { name, label, vars } = parsed as Record<string, unknown>
    if (typeof name !== 'string' || !isStringRecord(vars)) return null
    return { name, label: typeof label === 'string' ? label : undefined, vars }
  } catch {
    return null
  }
}

/** Mémorise la référence appliquée et, pour un thème personnalisé, ses variables résolues. */
function rememberTheme(ref: string, vars: ThemeVars, explicit: boolean): void {
  if (isBuiltinTheme(ref)) {
    writeStored(THEME_STORAGE_KEY, ref)
    return
  }
  if (customThemeId(ref) == null || (!explicit && !findCustomTheme(ref))) {
    writeStored(THEME_STORAGE_KEY, 'Studio')
    return
  }
  // Les sorties ne reçoivent pas le nom donné par l'utilisateur : garder celui déjà mémorisé.
  const previous = readStoredVars()
  const label = findCustomTheme(ref)?.name ?? (previous?.name === ref ? previous.label : undefined)
  const stored: StoredThemeVars = label ? { name: ref, label, vars } : { name: ref, vars }
  writeStored(THEME_VARS_STORAGE_KEY, JSON.stringify(stored))
  writeStored(THEME_STORAGE_KEY, ref)
}

/**
 * Dernier thème mémorisé avec ses variables, ou null (absent, inconnu, stockage indisponible).
 * Avant la lecture des réglages, un thème personnalisé mémorisé rejoint provisoirement le
 * registre : la régie peut ainsi l'afficher et le proposer sans repasser par Studio.
 */
export function storedThemePayload(): ThemePayload | null {
  const ref = readStored(THEME_STORAGE_KEY)
  if (isBuiltinTheme(ref)) return { name: ref, vars: THEMES[ref] }
  const id = customThemeId(ref)
  if (ref == null || id == null) return null
  if (!findCustomTheme(ref)) {
    // Réglages déjà lus : ils font foi, un thème supprimé ne revient pas.
    if (registryLoaded) return null
    const stored = readStoredVars()
    if (!stored || stored.name !== ref) return null
    const vars = completeThemeVars(stored.vars)
    const base = vars['--color-scheme'] === 'light' ? 'Daylight' : 'Studio'
    registry = Object.freeze([...registry, { id, name: stored.label ?? '', base, vars }])
    notifyRegistry()
  }
  return { name: ref, vars: resolveTheme(ref) }
}

/** Référence du dernier thème mémorisé, ou null. */
export function storedTheme(): string | null {
  return storedThemePayload()?.name ?? null
}

/**
 * À appeler avant le premier rendu d'une fenêtre : applique le dernier thème connu (Studio sinon)
 * pour que la console n'affiche plus Studio le temps de lire les réglages. Renvoie la référence appliquée.
 */
export function applyStoredTheme(): string {
  const stored = storedThemePayload()
  const ref = stored?.name ?? 'Studio'
  applyTheme(ref, stored?.vars)
  return ref
}

/**
 * Applique un thème en posant ses variables CSS sur :root (idempotent) et le mémorise localement.
 * Sans `vars`, la référence est résolue (intégré, personnalisé connu, Studio sinon) ; avec `vars`
 * (thème relayé par la régie, aperçu…), ces variables sont appliquées, complétées de leur base.
 */
export function applyTheme(ref: string | undefined, vars?: ThemeVars): void {
  if (typeof document === 'undefined') return
  const name = ref ?? 'Studio'
  const applied = vars ? completeThemeVars(vars) : resolveTheme(name)
  rememberTheme(name, applied, vars != null)
  const root = document.documentElement
  // Les transitions sont coupées le temps d'un rendu (cf. .theme-switching dans studio.css) :
  // sinon les centaines de versets, numéros et livres de la Bible animent chacun leur couleur.
  root.classList.add('theme-switching')
  for (const [k, v] of Object.entries(applied)) root.style.setProperty(k, v)
  root.dataset.theme = name
  // Habillage propre à un thème intégré (règles :root[data-theme-skin="Contraste"]… de studio.css) :
  // repris par une copie personnelle qui ne modifie pas les surfaces de console qu'il code en dur.
  const custom = isBuiltinTheme(name) ? undefined : findCustomTheme(name)
  const skin = isBuiltinTheme(name) ? name
    : custom && isBuiltinTheme(custom.base) && !SKIN_KEYS.some((key) => hasOwn(custom.vars, key)) ? custom.base : ''
  if (skin) root.dataset.themeSkin = skin
  else delete root.dataset.themeSkin
  // Thème clair, intégré ou personnalisé : anneau de focus et libellés posés sur --slide (studio.css).
  root.dataset.scheme = applied['--color-scheme'] === 'light' ? 'light' : 'dark'
  const release = (): void => { root.classList.remove('theme-switching') }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(release))
  else release()
}
