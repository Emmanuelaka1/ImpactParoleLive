import type {
  ReferenceColors,
  ReferencePosition,
  ReferencePreset,
  ReferenceSize,
  ReferenceStyle,
  ReferenceTransform,
  ReferenceVersionDisplay
} from './types'
import { HEX_COLOR_PATTERN, enumValues as values, hexColorOrUndefined, isPlainRecord as isRecord, opacityOrUndefined, pickValue as pick } from './styleValues'

/**
 * Style de la référence biblique : valeurs permises, valeur par défaut et normalisation,
 * partagées par le main (réglages SQLite, relais aux sorties) et le renderer (maquette,
 * sorties, régie). Les enregistrements reconnaissent ainsi exactement les mêmes valeurs.
 */

export const REFERENCE_PRESETS = values<ReferencePreset>({
  badge: true, capsule: true, minimal: true, bandeau: true, souligne: true, encadre: true, classique: true
})
export const REFERENCE_POSITIONS = values<ReferencePosition>({
  'top-left': true, 'top-center': true, 'top-right': true,
  'bottom-left': true, 'bottom-center': true, 'bottom-right': true,
  'below-text': true
})
export const REFERENCE_SIZES = values<ReferenceSize>({ small: true, medium: true, large: true })
export const REFERENCE_VERSIONS = values<ReferenceVersionDisplay>({ badge: true, text: true, hidden: true })
export const REFERENCE_TRANSFORMS = values<ReferenceTransform>({ theme: true, uppercase: true, none: true })
export const REFERENCE_COLORS = values<ReferenceColors>({ theme: true, custom: true })

/** Couleur d'accent personnalisée : `#rrggbb`. */
export const REFERENCE_ACCENT_PATTERN = HEX_COLOR_PATTERN

/**
 * Rendu historique (badge en haut à gauche, version en pastille), mais aux couleurs et à la
 * casse du thème au lieu des valeurs codées en dur.
 */
export const DEFAULT_REFERENCE_STYLE: Readonly<ReferenceStyle> = Object.freeze({
  preset: 'badge',
  position: 'top-left',
  size: 'medium',
  version: 'badge',
  transform: 'theme',
  colors: 'theme'
})

/** Opacité du fond propre à chaque style, quand l'utilisateur ne l'a pas réglée. */
export const REFERENCE_PRESET_BACKGROUND: Readonly<Record<ReferencePreset, number>> = Object.freeze({
  badge: 0.92,
  capsule: 0.55,
  minimal: 0,
  bandeau: 0.86,
  souligne: 0,
  encadre: 0,
  classique: 0
})

/** Place imposée par le style : le bandeau occupe le bas de l'écran, le classique suit le verset. */
const LOCKED_POSITION: Partial<Record<ReferencePreset, ReferencePosition>> = {
  bandeau: 'bottom-center',
  classique: 'below-text'
}

/** Position imposée par le style, ou null quand l'utilisateur la choisit. */
export function lockedReferencePosition(preset: ReferencePreset): ReferencePosition | null {
  return LOCKED_POSITION[preset] ?? null
}

/** Position réellement appliquée sur la projection assemblée. */
export function effectiveReferencePosition(style: Pick<ReferenceStyle, 'preset' | 'position'>): ReferencePosition {
  return lockedReferencePosition(style.preset) ?? style.position
}

/** Opacité du fond réellement appliquée (réglage de l'utilisateur, sinon celle du style). */
export function referenceBackground(style: Pick<ReferenceStyle, 'preset' | 'background'>): number {
  return style.background ?? REFERENCE_PRESET_BACKGROUND[style.preset]
}

/**
 * Style lisible quelle que soit l'entrée (réglage relu, JSON endommagé, version ultérieure) :
 * chaque champ inconnu reprend la valeur par défaut, l'accent n'est gardé que s'il est
 * `#rrggbb` (en minuscules), l'opacité est bornée entre 0 et 1. Toujours une copie détachée.
 */
export function normalizeReferenceStyle(value: unknown): ReferenceStyle {
  const input = isRecord(value) ? value : {}
  const style: ReferenceStyle = {
    preset: pick(REFERENCE_PRESETS, input.preset, DEFAULT_REFERENCE_STYLE.preset),
    position: pick(REFERENCE_POSITIONS, input.position, DEFAULT_REFERENCE_STYLE.position),
    size: pick(REFERENCE_SIZES, input.size, DEFAULT_REFERENCE_STYLE.size),
    version: pick(REFERENCE_VERSIONS, input.version, DEFAULT_REFERENCE_STYLE.version),
    transform: pick(REFERENCE_TRANSFORMS, input.transform, DEFAULT_REFERENCE_STYLE.transform),
    colors: pick(REFERENCE_COLORS, input.colors, DEFAULT_REFERENCE_STYLE.colors)
  }
  const accent = hexColorOrUndefined(input.accent)
  if (accent) style.accent = accent
  const background = opacityOrUndefined(input.background)
  if (background !== undefined) style.background = background
  return style
}

/** Même rendu : comparaison champ par champ de deux styles normalisés. */
export function sameReferenceStyle(a: ReferenceStyle, b: ReferenceStyle): boolean {
  return a.preset === b.preset && a.position === b.position && a.size === b.size && a.version === b.version
    && a.transform === b.transform && a.colors === b.colors && a.accent === b.accent && a.background === b.background
}
