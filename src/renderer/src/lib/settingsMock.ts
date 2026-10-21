import type { AppSettingsView, CustomTheme, MediaItem } from '@shared/types'
import { themeAfterCustomThemes } from '@shared/customThemeSettings'
import { normalizeReferenceStyle } from '@shared/referenceStyle'
import { normalizeTimerStyle } from '@shared/timerStyle'
import { normalizeChurchBrand } from '@shared/churchBrand'

type Storage = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void }

/** Thèmes de l'utilisateur du mode navigateur (les autres réglages simulés restent en mémoire). */
export const MOCK_CUSTOM_THEMES_KEY = 'ipl.settings.customThemes.v1'
/** Style de la référence biblique du mode navigateur : relu par les onglets de sortie au chargement. */
export const MOCK_REFERENCE_STYLE_KEY = 'ipl.settings.referenceStyle.v1'
/** Styles de l'horloge et des minuteurs du mode navigateur : relus de même par les onglets de sortie. */
export const MOCK_TIMER_STYLE_KEY = 'ipl.settings.timerStyle.v1'
/** Identité de l'église du mode navigateur : relue de même par les onglets de sortie. */
export const MOCK_CHURCH_BRAND_KEY = 'ipl.settings.churchBrand.v1'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Forme minimale d'un thème relu du stockage : le main applique, lui, la validation complète. */
function isCustomTheme(value: unknown): value is CustomTheme {
  if (!isRecord(value)) return false
  const { id, name, base, vars, source } = value
  return typeof id === 'string' && !!id.trim() && typeof name === 'string' && typeof base === 'string'
    && isRecord(vars) && Object.values(vars).every((css) => typeof css === 'string')
    && (source === undefined || (isRecord(source) && typeof source.mediaId === 'number' && typeof source.title === 'string'))
}

/** Thèmes bien formés, sans doublon d'identifiant, en copies détachées. */
function cleanThemes(value: unknown): CustomTheme[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.filter((entry): entry is CustomTheme => {
    if (!isCustomTheme(entry) || seen.has(entry.id)) return false
    seen.add(entry.id)
    return true
  }).map((theme) => JSON.parse(JSON.stringify(theme)) as CustomTheme)
}

function readThemes(storage?: Storage): CustomTheme[] {
  try {
    const saved = storage?.getItem(MOCK_CUSTOM_THEMES_KEY)
    return saved ? cleanThemes(JSON.parse(saved) as unknown) : []
  } catch {
    // Stockage indisponible ou JSON endommagé : aucun thème de l'utilisateur.
    return []
  }
}

/** Style enregistré par un autre onglet, sinon celui des réglages initiaux ; toujours normalisé. */
function readStoredStyle<T>(storage: Storage | undefined, key: string, fallback: unknown, normalize: (value: unknown) => T): T {
  try {
    const saved = storage?.getItem(key)
    if (saved) return normalize(JSON.parse(saved) as unknown)
  } catch {
    // Stockage indisponible ou JSON endommagé : style des réglages initiaux.
  }
  return normalize(fallback)
}

/** Mémorise un style pour les onglets de sortie. */
function storeStyle(storage: Storage | undefined, key: string, style: unknown): void {
  try {
    storage?.setItem(key, JSON.stringify(style))
  } catch {
    // Stockage bloqué : le style reste valable pour cette session.
  }
}

export interface MockSettings {
  get: () => Promise<AppSettingsView>
  save: (patch: Partial<AppSettingsView>) => Promise<AppSettingsView>
}

/**
 * Réglages du mode navigateur, même contrat que SQLite : `customThemes` remplace la liste
 * seulement s'il est fourni, et un thème de l'utilisateur absent de la liste (retiré, ou
 * demandé sans y figurer) revient au thème par défaut. `referenceStyle`, `timerStyle` et `churchBrand`
 * sont toujours renseignés, normalisés, et mémorisés dans le navigateur pour les onglets de sortie.
 * L'objet `settings` est modifié sur place (les lectures renvoient toujours le même objet).
 */
export function createMockSettings(settings: AppSettingsView, storage?: Storage): MockSettings {
  let themes = readThemes(storage)
  settings.customThemes = themes
  settings.theme = themeAfterCustomThemes(settings.theme, themes)
  settings.referenceStyle = readStoredStyle(storage, MOCK_REFERENCE_STYLE_KEY, settings.referenceStyle, normalizeReferenceStyle)
  settings.timerStyle = readStoredStyle(storage, MOCK_TIMER_STYLE_KEY, settings.timerStyle, normalizeTimerStyle)
  settings.churchBrand = readStoredStyle(storage, MOCK_CHURCH_BRAND_KEY, settings.churchBrand, normalizeChurchBrand)
  return {
    get: async () => settings,
    save: async (patch) => {
      const { customThemes, referenceStyle, timerStyle, churchBrand, ...rest } = patch
      Object.assign(settings, rest)
      if (referenceStyle !== undefined) {
        settings.referenceStyle = normalizeReferenceStyle(referenceStyle)
        storeStyle(storage, MOCK_REFERENCE_STYLE_KEY, settings.referenceStyle)
      }
      if (timerStyle !== undefined) {
        settings.timerStyle = normalizeTimerStyle(timerStyle)
        storeStyle(storage, MOCK_TIMER_STYLE_KEY, settings.timerStyle)
      }
      if (churchBrand !== undefined) {
        settings.churchBrand = normalizeChurchBrand(churchBrand)
        storeStyle(storage, MOCK_CHURCH_BRAND_KEY, settings.churchBrand)
      }
      if (customThemes !== undefined) {
        themes = cleanThemes(customThemes)
        settings.customThemes = themes
        try {
          storage?.setItem(MOCK_CUSTOM_THEMES_KEY, JSON.stringify(themes))
        } catch {
          // Quota dépassé ou stockage bloqué : la liste reste valable pour cette session.
        }
      }
      // Jamais de référence morte, que le thème demandé vienne avec la liste ou seul.
      settings.theme = themeAfterCustomThemes(settings.theme, themes)
      return settings
    }
  }
}

/**
 * `media.mostUsedBackground` simulé (aucun historique d'usage) : fond par défaut de la
 * projection, puis de l'accueil, s'il a de quoi fournir des couleurs, sinon première image.
 */
export function mockMostUsedBackground(media: readonly MediaItem[], settings: AppSettingsView): MediaItem | null {
  const usable = (id: number | null | undefined): MediaItem | undefined => {
    const item = id == null ? undefined : media.find((entry) => entry.id === id)
    return item && ((item.type === 'image' && item.src) || (item.type === 'video' && item.poster)) ? item : undefined
  }
  return usable(settings.defaultProjectionBackgroundId) ?? usable(settings.defaultHomeBackgroundId)
    ?? media.find((item) => item.type === 'image' && !!item.src) ?? null
}
