import type { ChurchBrand, MonthTheme, ProjectedChurchBrand } from '../../shared/types'
import {
  CHURCH_BRAND_DISPLAYS,
  CHURCH_BRAND_POSITIONS,
  CHURCH_BRAND_SIZES,
  CHURCH_NAME_MAX_LENGTH,
  MONTH_THEME_DISPLAYS,
  MONTH_THEME_HOME_MODES,
  MONTH_THEME_TITLE_MAX_LENGTH
} from '../../shared/churchBrand'
import { boolean, invalid, nullable, object, oneOf, optional, positiveId, text, type Fields, type Validator } from './validate'

/** Thème du mois complet : image désignée par l'identifiant de son média, valeurs énumérées. */
const monthTheme = object<MonthTheme>({
  mediaId: nullable(positiveId),
  display: oneOf(MONTH_THEME_DISPLAYS),
  position: oneOf(CHURCH_BRAND_POSITIONS),
  size: oneOf(CHURCH_BRAND_SIZES),
  home: oneOf(MONTH_THEME_HOME_MODES)
})

const brandFields: Fields<ChurchBrand> = {
  // Nom déjà rogné par la régie ; saveSettings le normalise encore (une ligne, 80 caractères).
  name: text(CHURCH_NAME_MAX_LENGTH),
  logoMediaId: nullable(positiveId),
  display: oneOf(CHURCH_BRAND_DISPLAYS),
  position: oneOf(CHURCH_BRAND_POSITIONS),
  size: oneOf(CHURCH_BRAND_SIZES),
  showOnHome: boolean,
  monthTheme
}

/**
 * Identité de l'église complète, à l'enregistrement (`settings:save`) : valeurs énumérées, nom
 * borné, logo et thème du mois désignés par l'identifiant de leur média. Une identité partielle
 * (thème du mois compris) est refusée : la régie envoie toujours une identité normalisée.
 */
export const churchBrand = object<ChurchBrand>(brandFields)

/** Source d'une image relayée aux sorties : fichier de la médiathèque servi par `media://`, jamais un chemin disque. */
const MEDIA_SOURCE_PATTERN = /^media:\/\/m\/\d+$/
const mediaSource: Validator<string> = (value, label) => {
  const src = text(64)(value, label)
  if (!MEDIA_SOURCE_PATTERN.test(src)) invalid(label, 'source media://m/<id> attendue')
  return src
}

/** Identité relayée aux sorties (`projection:churchBrand`) : la même, plus les sources résolues du logo et du thème. */
export const projectedChurchBrand = object<ProjectedChurchBrand>({
  ...brandFields,
  logoSrc: optional(mediaSource),
  monthThemeSrc: optional(mediaSource),
  monthThemeTitle: optional(text(MONTH_THEME_TITLE_MAX_LENGTH))
})
