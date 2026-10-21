import type { ChurchBrand, ProjectedChurchBrand } from '../../shared/types'
import { CHURCH_BRAND_DISPLAYS, CHURCH_BRAND_POSITIONS, CHURCH_BRAND_SIZES, CHURCH_NAME_MAX_LENGTH } from '../../shared/churchBrand'
import { boolean, invalid, nullable, object, oneOf, optional, positiveId, text, type Fields, type Validator } from './validate'

const brandFields: Fields<ChurchBrand> = {
  // Nom déjà rogné par la régie ; saveSettings le normalise encore (une ligne, 80 caractères).
  name: text(CHURCH_NAME_MAX_LENGTH),
  logoMediaId: nullable(positiveId),
  display: oneOf(CHURCH_BRAND_DISPLAYS),
  position: oneOf(CHURCH_BRAND_POSITIONS),
  size: oneOf(CHURCH_BRAND_SIZES),
  showOnHome: boolean
}

/**
 * Identité de l'église complète, à l'enregistrement (`settings:save`) : valeurs énumérées, nom
 * borné, logo désigné par l'identifiant de son média. Une identité partielle est refusée : la
 * régie envoie toujours une identité normalisée.
 */
export const churchBrand = object<ChurchBrand>(brandFields)

/** Source du logo relayée aux sorties : fichier de la médiathèque servi par `media://`, jamais un chemin disque. */
const MEDIA_SOURCE_PATTERN = /^media:\/\/m\/\d+$/
const logoSource: Validator<string> = (value, label) => {
  const src = text(64)(value, label)
  if (!MEDIA_SOURCE_PATTERN.test(src)) invalid(label, 'source media://m/<id> attendue')
  return src
}

/** Identité relayée aux sorties (`projection:churchBrand`) : la même, plus la source résolue du logo. */
export const projectedChurchBrand = object<ProjectedChurchBrand>({
  ...brandFields,
  logoSrc: optional(logoSource)
})
