import type { ReferenceStyle } from '../../shared/types'
import {
  REFERENCE_COLORS,
  REFERENCE_POSITIONS,
  REFERENCE_PRESETS,
  REFERENCE_SIZES,
  REFERENCE_TRANSFORMS,
  REFERENCE_VERSIONS
} from '../../shared/referenceStyle'
import { finite, hexColor, object, oneOf, optional } from './validate'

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
  // Accent : `#rrggbb` seulement, posé tel quel dans une variable CSS.
  accent: optional(hexColor),
  background: optional(finite(0, 1))
})
