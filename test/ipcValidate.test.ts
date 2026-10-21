import { describe, expect, it } from 'vitest'
import {
  anyNumber,
  boolean,
  finite,
  integer,
  invalid,
  list,
  nullable,
  object,
  omittable,
  oneOf,
  optional,
  positiveId,
  record,
  text
} from '../src/main/ipc/validate'

describe('validateurs IPC : valeurs simples', () => {
  it('accepts only positive safe integers as identifiers', () => {
    expect(positiveId(42, 'Identifiant du chant')).toBe(42)
    for (const value of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, '42', null, undefined, {}]) {
      expect(() => positiveId(value, 'Identifiant du chant')).toThrow('Identifiant du chant invalide : entier positif attendu.')
    }
  })

  it('bounds integers, including negative display identifiers', () => {
    const delta = integer(-10, 10)
    expect(delta(-10, 'Écart')).toBe(-10)
    expect(delta(10, 'Écart')).toBe(10)
    expect(() => delta(11, 'Écart')).toThrow('Écart invalide : entier entre -10 et 10 attendu.')
    expect(() => delta(0.5, 'Écart')).toThrow('Écart invalide')
    expect(() => delta('1', 'Écart')).toThrow('Écart invalide')
  })

  it('accepts finite numbers within bounds, or any number when the service clamps it', () => {
    expect(finite()(0.25, 'Voile')).toBe(0.25)
    expect(finite(0, 1)(1, 'Voile')).toBe(1)
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 2, '0.5']) {
      expect(() => finite(0, 1)(value, 'Voile')).toThrow('Voile invalide : nombre attendu.')
    }
    expect(anyNumber(Number.NaN, 'Voile')).toBeNaN()
    expect(() => anyNumber('0.5', 'Voile')).toThrow('Voile invalide : nombre attendu.')
  })

  it('bounds strings and can require visible text', () => {
    expect(text(5)('', 'Titre')).toBe('')
    expect(text(5)('Ruth', 'Titre')).toBe('Ruth')
    expect(() => text(5)('Psaume', 'Titre')).toThrow('Titre invalide : 5 caractères au plus.')
    expect(() => text(5)(5, 'Titre')).toThrow('Titre invalide : texte attendu.')
    expect(text(10, 1)(' Jean ', 'Titre')).toBe(' Jean ')
    expect(() => text(10, 1)('   ', 'Titre')).toThrow('Titre invalide : texte non vide attendu.')
    // Séparateur de milliers français dans le message.
    expect(() => text(1_000)('x'.repeat(1_001), 'Titre')).toThrow(`Titre invalide : ${(1_000).toLocaleString('fr-FR')} caractères au plus.`)
  })

  it('checks booleans and closed lists of values', () => {
    expect(boolean(false, 'Relance')).toBe(false)
    expect(() => boolean('true', 'Relance')).toThrow('Relance invalide : booléen attendu.')
    const format = oneOf(['json', 'csv'] as const)
    expect(format('csv', 'Format')).toBe('csv')
    expect(() => format('xml', 'Format')).toThrow('Format invalide : une valeur parmi json, csv.')
    expect(() => format(undefined, 'Format')).toThrow('Format invalide')
  })

  it('raises the common French message', () => {
    expect(() => invalid('Champ', 'texte attendu')).toThrow(new Error('Champ invalide : texte attendu.'))
  })
})

describe('validateurs IPC : valeurs absentes', () => {
  it('keeps null meaningful for optional values and treats both as absent when omittable', () => {
    const optionalId = optional(positiveId)
    expect(optionalId(undefined, 'Culte')).toBeUndefined()
    expect(optionalId(3, 'Culte')).toBe(3)
    expect(() => optionalId(null, 'Culte')).toThrow('Culte invalide')

    const nullableText = nullable(text(10))
    expect(nullableText(null, 'Écran')).toBeNull()
    expect(nullableText('2', 'Écran')).toBe('2')
    expect(() => nullableText(undefined, 'Écran')).toThrow('Écran invalide : texte attendu.')

    const omittableId = omittable(positiveId)
    expect(omittableId(null, 'Version')).toBeUndefined()
    expect(omittableId(undefined, 'Version')).toBeUndefined()
    expect(omittableId(7, 'Version')).toBe(7)
    expect(() => omittableId(0, 'Version')).toThrow('Version invalide')
  })
})

describe('validateurs IPC : listes et objets', () => {
  it('validates every list item and bounds the length', () => {
    const ids = list(positiveId, 3)
    expect(ids([1, 2, 3], 'Recueils')).toEqual([1, 2, 3])
    expect(() => ids([1, 2, 3, 4], 'Recueils')).toThrow('Recueils invalide : 3 éléments au plus.')
    expect(() => ids([1, -2], 'Recueils')).toThrow('Recueils, élément 2 invalide : entier positif attendu.')
    expect(() => ids('1,2', 'Recueils')).toThrow('Recueils invalide : liste attendue.')
  })

  it('accepts only plain objects as records', () => {
    expect(record({ a: 1 }, 'Demande')).toEqual({ a: 1 })
    for (const value of [null, [], 'objet', 3, undefined]) {
      expect(() => record(value, 'Demande')).toThrow('Demande invalide : objet attendu.')
    }
  })

  it('copies only the declared fields and names the faulty one', () => {
    interface Draft { name: string; seconds: number; note?: string }
    const draft = object<Draft>({ name: text(20), seconds: integer(0, 60), note: optional(text(20)) })
    const source = { name: 'Louange', seconds: 30, extra: 'ignoré' }
    const copy = draft(source, 'Minuteur')
    expect(copy).toEqual({ name: 'Louange', seconds: 30 })
    expect(copy).not.toHaveProperty('note')
    expect(copy).not.toBe(source)
    expect(() => draft({ name: 'Louange' }, 'Minuteur')).toThrow('Minuteur, champ « seconds » invalide : entier entre 0 et 60 attendu.')
    expect(() => draft({ name: 4, seconds: 1 }, 'Minuteur')).toThrow('Minuteur, champ « name » invalide : texte attendu.')
    expect(() => draft([], 'Minuteur')).toThrow('Minuteur invalide : objet attendu.')
  })

  it('keeps an explicitly sent undefined field, as the previous unvalidated call did', () => {
    interface Patch { returnScreen?: string | null; theme?: string }
    const patch = object<Patch>({ returnScreen: optional(nullable(text(10))), theme: optional(text(10)) })
    const cleared = patch({ returnScreen: null }, 'Réglages')
    expect(cleared).toEqual({ returnScreen: null })
    expect(Object.keys(cleared)).toEqual(['returnScreen'])
    const explicit = patch({ theme: undefined }, 'Réglages')
    expect(Object.keys(explicit)).toEqual(['theme'])
    expect(Object.keys(patch({}, 'Réglages'))).toEqual([])
  })

  it('does not trust inherited properties', () => {
    const withProto = Object.create({ name: 'hérité' }) as Record<string, unknown>
    expect(() => object<{ name: string }>({ name: text(10) })(withProto, 'Objet')).toThrow('Objet, champ « name » invalide : texte attendu.')
  })
})
