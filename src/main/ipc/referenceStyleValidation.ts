import type { ReferenceStyle } from '../../shared/types'
import {
  REFERENCE_ACCENT_PATTERN,
  REFERENCE_COLORS,
  REFERENCE_POSITIONS,
  REFERENCE_PRESETS,
  REFERENCE_SIZES,
  REFERENCE_TRANSFORMS,
  REFERENCE_VERSIONS
} from '../../shared/referenceStyle'
import { finite, invalid, object, oneOf, optional, text, type Validator } from './validate'

/** Couleur d'accent de la référence : `#rrggbb` seulement, posée telle quelle dans une variable CSS. */
const referenceAccent: Validator<string> = (value, label) => {
  const color = text(7)(value, label)
  if (!REFERENCE_ACCENT_PATTERN.test(color)) invalid(label, 'couleur #rrggbb attendue')
  return color
}

/**
 * Style complet de la référence biblique, à l'enregistrement (`settings:save`) comme au relais
 * vers les sorties (`projection:referenceStyle`) : valeurs énumérées, accent `#rrggbb`, opacité du
 * fond entre 0 et 1. Un style partiel est refusé : la régie envoie toujours un style normalisé.
 */
export const referenceStyle = object<ReferenceStyle>({
  preset: oneOf(REFERENCE_PRESETS),
  position: oneOf(REFERENCE_POSITIONS),
  size: oneOf(REFERENCE_SIZES),
  version: oneOf(REFERENCE_VERSIONS),
  transform: oneOf(REFERENCE_TRANSFORMS),
  colors: oneOf(REFERENCE_COLORS),
  accent: optional(referenceAccent),
  background: optional(finite(0, 1))
})
