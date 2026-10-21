/**
 * Validation légère des arguments IPC, sans dépendance : tout ce que le renderer envoie est
 * `unknown` tant qu'un validateur ne l'a pas vérifié. Une entrée invalide lève une erreur en
 * français, renvoyée telle quelle à l'appelant, avant d'atteindre SQLite ou le disque.
 *
 * Les validateurs sont des fonctions `(valeur, libellé) => valeur typée` composables :
 * `object<SongDetail>({ id: positiveId, title: text(1_000), … })`.
 */
import { HEX_COLOR_PATTERN } from '../../shared/styleValues'

/** Vérifie une valeur reçue du renderer et la renvoie typée ; lève une Error en français sinon. */
export type Validator<T> = (value: unknown, label: string) => T

/** Lève l'erreur commune : « <libellé> invalide : <attendu>. » */
export function invalid(label: string, expected: string): never {
  throw new Error(`${label} invalide : ${expected}.`)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const formatCount = (value: number): string => value.toLocaleString('fr-FR')

/** Identifiant SQLite : entier strictement positif. */
export function positiveId(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) invalid(label, 'entier positif attendu')
  return value
}

/** Entier borné (identifiant d'écran, écart de votes…). */
export function integer(min: number, max: number): Validator<number> {
  return (value, label) => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
      invalid(label, `entier entre ${formatCount(min)} et ${formatCount(max)} attendu`)
    }
    return value
  }
}

/** Nombre fini, éventuellement borné. */
export function finite(min = -Number.MAX_VALUE, max = Number.MAX_VALUE): Validator<number> {
  return (value, label) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) invalid(label, 'nombre attendu')
    return value
  }
}

/** Nombre quelconque (NaN compris) : pour les réglages que le service borne lui-même. */
export function anyNumber(value: unknown, label: string): number {
  if (typeof value !== 'number') invalid(label, 'nombre attendu')
  return value
}

/** Chaîne de longueur bornée (vide permise sauf `min`). */
export function text(max: number, min = 0): Validator<string> {
  return (value, label) => {
    if (typeof value !== 'string') invalid(label, 'texte attendu')
    if (value.length > max) invalid(label, `${formatCount(max)} caractères au plus`)
    if (value.trim().length < min) invalid(label, 'texte non vide attendu')
    return value
  }
}

const shortText = text(7)

/**
 * Couleur CSS `#rrggbb` seulement (posée telle quelle dans une variable CSS des sorties) : même
 * motif que la normalisation partagée des styles.
 */
export function hexColor(value: unknown, label: string): string {
  const color = shortText(value, label)
  if (!HEX_COLOR_PATTERN.test(color)) invalid(label, 'couleur #rrggbb attendue')
  return color
}

export function boolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') invalid(label, 'booléen attendu')
  return value
}

/** Une valeur parmi une liste fermée. */
export function oneOf<const T extends readonly (string | number)[]>(values: T): Validator<T[number]> {
  return (value, label) => {
    const found = values.find((candidate) => candidate === value)
    if (found === undefined) invalid(label, `une valeur parmi ${values.join(', ')}`)
    return found
  }
}

/** Champ ou argument facultatif : seul `undefined` signifie « absent » (null reste une valeur). */
export function optional<T>(check: Validator<T>): Validator<T | undefined> {
  return (value, label) => (value === undefined ? undefined : check(value, label))
}

/** `null` permis en plus de la valeur attendue. */
export function nullable<T>(check: Validator<T>): Validator<T | null> {
  return (value, label) => (value === null ? null : check(value, label))
}

/** Argument facultatif où `undefined` et `null` signifient tous deux « absent ». */
export function omittable<T>(check: Validator<T>): Validator<T | undefined> {
  return (value, label) => (value === undefined || value === null ? undefined : check(value, label))
}

/** Tableau de longueur bornée, chaque élément validé. */
export function list<T>(check: Validator<T>, max: number): Validator<T[]> {
  return (value, label) => {
    if (!Array.isArray(value)) invalid(label, 'liste attendue')
    if (value.length > max) invalid(label, `${formatCount(max)} éléments au plus`)
    return value.map((item: unknown, index) => check(item, `${label}, élément ${index + 1}`))
  }
}

/** Objet simple (ni null ni tableau), sans vérifier ses champs. */
export function record(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) invalid(label, 'objet attendu')
  return value
}

/** Objet dont seuls les champs `T` sont vérifiés et recopiés. */
export type Fields<T> = { [K in keyof T]-?: Validator<T[K]> }

/**
 * Objet aux champs typés. Le résultat est une copie détachée de l'appelant : les champs
 * inconnus sont ignorés, et un champ absent le reste (un correctif partiel ne remplace donc
 * jamais une valeur enregistrée par `undefined`).
 */
export function object<T extends object>(fields: Fields<T>): Validator<T> {
  return (value, label) => {
    const input = record(value, label)
    const output: Partial<T> = {}
    for (const key of Object.keys(fields) as (keyof T & string)[]) {
      const present = Object.prototype.hasOwnProperty.call(input, key)
      const checked = fields[key](present ? input[key] : undefined, `${label}, champ « ${key} »`)
      if (present || checked !== undefined) output[key] = checked
    }
    return output as T
  }
}
