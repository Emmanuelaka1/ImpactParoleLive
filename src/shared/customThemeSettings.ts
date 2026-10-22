import type { CustomTheme } from './types'

/**
 * Référence d'un thème de l'utilisateur dans `AppSettingsView.theme` : `custom:<id>`. Partagé
 * par le main (réglages enregistrés) et la maquette navigateur, qui appliquent la même règle.
 */
export const CUSTOM_THEME_PREFIX = 'custom:'

/** Thème intégré repris quand le thème actif n'existe plus. */
export const FALLBACK_THEME = 'Studio'

/** `custom:<id>` pour un thème de l'utilisateur. */
export const customThemeRef = (id: string): string => `${CUSTOM_THEME_PREFIX}${id}`

/** Identifiant désigné par `custom:<id>`, ou null (thème intégré, référence absente ou sans id). */
export function customThemeId(theme: string | null | undefined): string | null {
  if (theme == null || !theme.startsWith(CUSTOM_THEME_PREFIX)) return null
  return theme.slice(CUSTOM_THEME_PREFIX.length) || null
}

/**
 * Thème actif une fois la liste des thèmes de l'utilisateur remplacée : un thème intégré, ou un
 * thème de l'utilisateur encore présent, est conservé ; un thème retiré de la liste laisse la
 * place au thème par défaut plutôt qu'à une référence morte.
 */
export function themeAfterCustomThemes(theme: string, themes: readonly CustomTheme[]): string {
  const id = customThemeId(theme)
  return id === null || themes.some((entry) => entry.id === id) ? theme : FALLBACK_THEME
}
