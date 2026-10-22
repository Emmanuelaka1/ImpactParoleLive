/**
 * Briques communes aux styles d'affichage enregistrés dans les réglages (référence biblique,
 * horloge et minuteurs) : listes de valeurs permises et lectures tolérantes. Partagées par le main
 * (SQLite, relais aux sorties) et le renderer (maquette, sorties, régie).
 */

/** Liste figée des valeurs d'une union ; un enregistrement fait signaler tout oubli ou ajout par TypeScript. */
export const enumValues = <T extends string>(record: Record<T, true>): readonly T[] => Object.freeze(Object.keys(record) as T[])

/** Couleur CSS `#rrggbb`, seule forme posée telle quelle dans une variable CSS. */
export const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i

/** Objet simple (ni null ni tableau). */
export const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** La valeur si elle est permise, sinon la valeur de repli. */
export const pickValue = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.find((candidate) => candidate === value) ?? fallback

/** Couleur `#rrggbb` en minuscules ; toute autre valeur : absente. */
export function hexColorOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value) ? value.toLowerCase() : undefined
}

/** Opacité bornée entre 0 et 1, arrondie au centième ; une valeur non numérique ou non finie : absente. */
export function opacityOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(1, Math.max(0, value)) * 100) / 100 : undefined
}

/** Mêmes champs aux mêmes valeurs simples (styles normalisés : un champ facultatif absent compte). */
export function sameFlatRecord(a: object, b: object): boolean {
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && left[key] === right[key])
}
