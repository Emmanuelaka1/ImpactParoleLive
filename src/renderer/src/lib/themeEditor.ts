/**
 * Logique pure de l'éditeur de thèmes (Paramètres › Thèmes) : brouillons, identifiants et noms
 * uniques, variables surchargées par rapport au thème de base, champs de couleur, typographie de
 * projection et libellés de l'audit de contraste. Sans DOM ni appel au main, testable.
 */
import type { CustomTheme, ThemeVars } from '@shared/types'
import { parseHex, relativeLuminance, toHex } from './color'
import { completeThemeVars, isBuiltinTheme, THEMES, themeOverrides } from './theme'
import { GENERATED_THEME_BASE, VERSION_BADGE_INK, type ThemeContrastIssue, type ThemeMode } from './themeBuilder'

/** Limites appliquées par le main (src/main/ipc/themeValidation.ts, src/main/db.ts). */
export const THEME_NAME_MAX = 80
export const THEME_SOURCE_TITLE_MAX = 500
export const MAX_CUSTOM_THEMES = 50

/** Thème intégré de base d'un thème de l'utilisateur (Studio s'il est inconnu). */
export const themeBase = (base: string): string => (isBuiltinTheme(base) ? base : 'Studio')

/** Jeu complet d'un thème de l'utilisateur : sa base complétée de ses variables. */
export function customThemeVars(theme: Pick<CustomTheme, 'base' | 'vars'>): ThemeVars {
  return completeThemeVars(theme.vars, THEMES[themeBase(theme.base)])
}

/**
 * Identifiant inédit : `th-` + horodatage en base 36 + suffixe aléatoire, vérifié contre les
 * identifiants existants (le main refuse une liste qui en contient deux identiques).
 */
export function newThemeId(existing: Iterable<string>, now: number = Date.now(), random: () => number = Math.random): string {
  const taken = new Set(existing)
  const stamp = Math.max(0, Math.floor(now)).toString(36)
  for (let attempt = 0; ; attempt++) {
    const suffix = Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0')
    const id = attempt < 8 ? `th-${stamp}-${suffix}` : `th-${stamp}-${suffix}-${attempt}`
    if (!taken.has(id)) return id
  }
}

const nameKey = (name: string): string => name.trim().toLocaleLowerCase()

/** Nom déjà porté par un autre thème de l'utilisateur (casse et espaces ignorés) ? */
export function isThemeNameTaken(name: string, themes: readonly Pick<CustomTheme, 'id' | 'name'>[], exceptId?: string): boolean {
  const key = nameKey(name)
  return themes.some((theme) => theme.id !== exceptId && nameKey(theme.name) === key)
}

/** Nom libre : `wanted` s'il n'est pas pris, sinon « wanted (2) », « wanted (3) »… (80 caractères au plus). */
export function uniqueThemeName(wanted: string, themes: readonly Pick<CustomTheme, 'id' | 'name'>[]): string {
  const base = wanted.trim().replace(/\s+/g, ' ').slice(0, THEME_NAME_MAX).trim()
  if (!isThemeNameTaken(base, themes)) return base
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`
    const candidate = `${base.slice(0, THEME_NAME_MAX - suffix.length).trimEnd()}${suffix}`
    if (!isThemeNameTaken(candidate, themes)) return candidate
  }
}

/** Titre d'un média sans son extension de fichier (« Aube.webp » → « Aube »). */
export function mediaDisplayTitle(title: string): string {
  const trimmed = title.trim()
  return trimmed.replace(/\.(?:jpe?g|png|webp|gif|bmp|avif|mp4|webm|mov|m4v|ogv)$/i, '').trim() || trimmed
}

/** Brouillon d'un thème généré depuis un fond : seules les variables qui diffèrent de sa base sont gardées. */
export function generatedThemeDraft(options: {
  id: string
  name: string
  mode: ThemeMode
  vars: ThemeVars
  media: { id: number; title: string }
}): CustomTheme {
  const base = GENERATED_THEME_BASE[options.mode]
  return {
    id: options.id,
    name: options.name,
    base,
    vars: themeOverrides(options.vars, base),
    source: { mediaId: options.media.id, title: options.media.title.slice(0, THEME_SOURCE_TITLE_MAX) }
  }
}

/** Brouillon personnel copié d'un thème intégré (aucune surcharge) ou d'un thème de l'utilisateur. */
export function duplicateThemeDraft(source: string | CustomTheme, id: string, name: string): CustomTheme {
  if (typeof source === 'string') return { id, name, base: themeBase(source), vars: {} }
  const copy: CustomTheme = { id, name, base: themeBase(source.base), vars: { ...source.vars } }
  if (source.source) copy.source = { ...source.source }
  return copy
}

/**
 * Variable modifiée dans l'éditeur : enregistrée comme surcharge, ou retirée des surcharges
 * quand elle revient à la valeur du thème de base.
 */
export function setThemeVar(theme: CustomTheme, key: string, value: string): CustomTheme {
  const vars = { ...theme.vars }
  if (value === THEMES[themeBase(theme.base)][key]) delete vars[key]
  else vars[key] = value
  const next = { ...theme, vars }
  return key === '--bg' ? withDerivedScheme(next) : next
}

/**
 * Schéma clair/sombre déduit du fond (--bg) : il pilote les contrôles natifs, data-scheme et le
 * sens de « Corriger les contrastes ». Enregistré seulement s'il diffère de celui de la base
 * (0,18 = luminance où le noir et le blanc contrastent autant).
 */
function withDerivedScheme(theme: CustomTheme): CustomTheme {
  const vars = { ...theme.vars }
  delete vars['--color-scheme']
  const base = THEMES[themeBase(theme.base)]
  const bg = completeThemeVars(vars, base)['--bg']
  const scheme = parseHex(bg) ? (relativeLuminance(bg) > 0.18 ? 'light' : 'dark') : base['--color-scheme']
  if (scheme !== base['--color-scheme']) vars['--color-scheme'] = scheme
  return { ...theme, vars }
}

/**
 * Change le thème de base : les variables modifiées restent, les autres suivent la nouvelle
 * base. Une surcharge devenue identique à la nouvelle base est retirée.
 */
export function rebaseTheme(theme: CustomTheme, base: string): CustomTheme {
  const next = themeBase(base)
  const reference = THEMES[next]
  const vars: ThemeVars = {}
  for (const [key, value] of Object.entries(theme.vars)) if (reference[key] !== value) vars[key] = value
  return withDerivedScheme({ ...theme, base: next, vars })
}

/** Remplace (ou ajoute à la fin) un thème de la liste complète enregistrée. */
export function upsertTheme(list: readonly CustomTheme[], theme: CustomTheme): CustomTheme[] {
  const index = list.findIndex((entry) => entry.id === theme.id)
  if (index < 0) return [...list, theme]
  return list.map((entry, i) => (i === index ? theme : entry))
}

const sortedEntries = (vars: ThemeVars): string => JSON.stringify(Object.entries(vars).sort(([a], [b]) => a.localeCompare(b)))

/** Même contenu (nom, base, variables, fond d'origine), quel que soit l'ordre des variables ? */
export function sameTheme(a: CustomTheme, b: CustomTheme): boolean {
  return a.id === b.id && a.name === b.name && a.base === b.base && sortedEntries(a.vars) === sortedEntries(b.vars)
    && a.source?.mediaId === b.source?.mediaId && a.source?.title === b.source?.title
}

// --- Couleurs ---

/** Couleurs de la console, puis de la projection, éditables d'emblée. */
export const CONSOLE_COLOR_TOKENS = ['--bg', '--bg2', '--line', '--txt', '--muted', '--accent', '--accent-ink', '--accent2'] as const
export const PROJECTION_COLOR_TOKENS = ['--p-color', '--p-ref-color', '--p-accent', '--slide'] as const
/** Couleurs secondaires (surfaces en relief, alertes, encres…), repliées par défaut. */
export const EXTRA_COLOR_TOKENS = ['--bg3', '--hint', '--warn', '--danger', '--danger-ink', '--pastor', '--highlight', '--p-warn', '--p-danger'] as const

/** Clé de libellé (i18n) d'une variable de thème. */
export const themeTokenLabelKey = (token: string): string => `themes.token.${token.replace(/^--/, '')}`

/** `#abc`, `abc`, `#aabbcc` ou `aabbcc` → `#aabbcc` ; null pour toute autre saisie. */
export function normalizeHex(input: string): string | null {
  const value = input.trim()
  const rgb = parseHex(value.startsWith('#') ? value : `#${value}`)
  return rgb ? toHex(rgb) : null
}

/** Valeur acceptée par `<input type="color">` (`#rrggbb`) ; noir pour une valeur non hexadécimale. */
export const colorInputValue = (css: string | undefined): string => (css ? normalizeHex(css) : null) ?? '#000000'

// --- Typographie de projection ---

export interface ProjectionFont { id: string; labelKey: string; value: string }

/** Polices proposées pour le texte projeté (les deux premières sont celles des thèmes intégrés). */
export const PROJECTION_FONTS: readonly ProjectionFont[] = [
  { id: 'archivo', labelKey: 'themes.font.archivo', value: "'Archivo Variable', 'Archivo', system-ui, sans-serif" },
  { id: 'georgia', labelKey: 'themes.font.georgia', value: "Georgia, 'Times New Roman', serif" },
  { id: 'palatino', labelKey: 'themes.font.palatino', value: "'Palatino Linotype', Palatino, 'Book Antiqua', serif" },
  { id: 'system-sans', labelKey: 'themes.font.systemSans', value: "system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" },
  { id: 'system-serif', labelKey: 'themes.font.systemSerif', value: "ui-serif, Cambria, 'Times New Roman', serif" }
]

/** Police proposée correspondant à une valeur `--p-font`, ou `custom` (valeur d'un autre outil, conservée). */
export function projectionFontId(value: string | undefined): string {
  const normalized = (value ?? '').replace(/\s+/g, ' ').trim()
  return PROJECTION_FONTS.find((font) => font.value === normalized)?.id ?? 'custom'
}

export type ProjectionAlign = 'left' | 'center' | 'right'
export const PROJECTION_ALIGNS: readonly ProjectionAlign[] = ['left', 'center', 'right']
export const projectionAlign = (value: string | undefined): ProjectionAlign =>
  value === 'left' || value === 'right' ? value : 'center'

/** Ombre du texte projeté pour une intensité de 0 (aucune) à 100 (marquée). */
export function shadowFromIntensity(intensity: number): string {
  const k = Math.min(100, Math.max(0, Math.round(Number.isFinite(intensity) ? intensity : 0))) / 100
  if (k === 0) return 'none'
  const blur = Math.round(6 + 22 * k)
  const alpha = (0.25 + 0.6 * k).toFixed(2).replace(/^0/, '')
  return `0 2px ${blur}px rgba(0,0,0,${alpha})`
}

/**
 * Intensité (0…100, par pas de 5) lue dans une ombre : opacité de sa première couleur rgba().
 * `none` → 0 ; une ombre illisible compte pour l'intensité habituelle (60).
 */
export function shadowIntensity(css: string | undefined): number {
  const value = (css ?? '').trim()
  if (value === 'none') return 0
  const match = /rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)/i.exec(value)
  const alpha = match ? Number(match[1]) : Number.NaN
  if (!Number.isFinite(alpha)) return 60
  const k = Math.min(1, Math.max(0, (alpha - 0.25) / 0.6))
  return Math.max(5, Math.round((k * 100) / 5) * 5)
}

// --- Contrastes ---

/** Fonds contrôlés par `auditThemeContrast` → clé de libellé (« sur panneau »…). */
const AGAINST_LABEL_KEYS: Record<string, string> = {
  '--bg': 'themes.on.bg',
  '--bg2': 'themes.on.bg2',
  '--bg3': 'themes.on.bg3',
  '--slide': 'themes.on.slide',
  '--highlight 14 %': 'themes.on.highlightTint',
  '--warn 10 %': 'themes.on.alertTint',
  '--danger 10 %': 'themes.on.alertTint'
}

/** Paires qui se lisent seules (« Encre sur accent : 1,3:1 ») plutôt que « jeton sur fond ». */
const STANDALONE_ISSUES: Record<string, string> = {
  '--accent-ink|--accent': 'themes.token.accent-ink',
  '--danger-ink|--danger': 'themes.token.danger-ink',
  '--p-accent|badge de version': 'themes.issue.badgeInk'
}

/**
 * Clés de libellé d'un écart de contraste : jeton concerné et fond sur lequel il est lu, ou
 * `against: null` quand le libellé du jeton dit déjà sur quoi il se lit.
 */
export function contrastIssueKeys(issue: Pick<ThemeContrastIssue, 'token' | 'against'>): { token: string; against: string | null } {
  const standalone = STANDALONE_ISSUES[`${issue.token}|${issue.against}`]
  if (standalone) return { token: standalone, against: null }
  return { token: themeTokenLabelKey(issue.token), against: AGAINST_LABEL_KEYS[issue.against] ?? 'themes.on.other' }
}

/** Rapport lisible dans la langue de l'interface : 3.94 → « 3,9 » (fr) ou « 3.9 » (en). */
export function formatContrastRatio(ratio: number, lang: 'fr' | 'en'): string {
  return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: 1 }).format(Math.floor(ratio * 10) / 10)
}

/**
 * Variables CSS posées localement sur un aperçu (carte de la galerie, aperçu de l'éditeur) :
 * le thème complet et l'encre du badge de version des sorties. Jamais sur :root.
 */
export function themePreviewVars(vars: ThemeVars): Record<string, string> {
  return { ...vars, '--theme-badge-ink': VERSION_BADGE_INK }
}
