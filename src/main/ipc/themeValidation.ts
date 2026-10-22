import type { CustomTheme, ThemePayload, ThemeVars } from '../../shared/types'
import { invalid, list, object, optional, positiveId, record, text, type Validator } from './validate'

/** Nom de variable CSS de thème : `--bg`, `--p-ref-color`… */
const THEME_VAR_NAME = /^--[a-z0-9]+(?:-[a-z0-9]+)*$/
/** Nombre de variables d'un thème (les thèmes intégrés en comptent une trentaine). */
const MAX_THEME_VARS = 80
const MAX_THEME_VALUE = 200

/**
 * Variables CSS d'un thème, posées telles quelles sur :root par les trois fenêtres : noms de
 * variables personnalisées seulement, valeurs courtes sans ressource externe ni rupture de
 * déclaration (couleurs, polices, ombres, mots-clés).
 */
export const themeVars: Validator<ThemeVars> = (value, label) => {
  const input = record(value, label)
  const entries = Object.entries(input)
  if (entries.length > MAX_THEME_VARS) invalid(label, `${MAX_THEME_VARS} variables au plus`)
  const output: ThemeVars = {}
  for (const [name, raw] of entries) {
    if (!THEME_VAR_NAME.test(name)) invalid(`${label}, variable « ${name.slice(0, 40)} »`, 'nom de variable CSS (--nom) attendu')
    const css = text(MAX_THEME_VALUE)(raw, `${label}, variable « ${name} »`)
    if (/[;{}<>\\]|url\s*\(|@import|expression\s*\(/i.test(css)) invalid(`${label}, variable « ${name} »`, 'valeur CSS simple attendue')
    output[name] = css
  }
  return output
}

/** Thème de l'utilisateur, enregistré dans les réglages. */
export const customTheme = object<CustomTheme>({
  id: text(64, 1),
  name: text(80, 1),
  base: text(100, 1),
  vars: themeVars,
  source: optional(object<{ mediaId: number; title: string }>({ mediaId: positiveId, title: text(500) }))
})

const customThemeList = list(customTheme, 50)

/**
 * Liste complète des thèmes de l'utilisateur (remplace la liste enregistrée). Les identifiants
 * sont uniques : `custom:<id>` ne désignerait sinon que le premier des thèmes homonymes.
 */
export const customThemes: Validator<CustomTheme[]> = (value, label) => {
  const themes = customThemeList(value, label)
  const seen = new Set<string>()
  for (const theme of themes) {
    if (seen.has(theme.id)) invalid(`${label}, identifiant « ${theme.id} »`, 'identifiant unique attendu')
    seen.add(theme.id)
  }
  return themes
}

/** Thème relayé aux sorties : référence et variables résolues par la régie. */
export const themePayload = object<ThemePayload>({
  name: text(100, 1),
  vars: themeVars
})
