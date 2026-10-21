import { describe, expect, it } from 'vitest'
import type { ReferenceStyle } from '../src/shared/types'
import {
  DEFAULT_REFERENCE_STYLE,
  REFERENCE_COLORS,
  REFERENCE_POSITIONS,
  REFERENCE_PRESETS,
  REFERENCE_PRESET_BACKGROUND,
  REFERENCE_SIZES,
  REFERENCE_TRANSFORMS,
  REFERENCE_VERSIONS,
  effectiveReferencePosition,
  lockedReferencePosition,
  normalizeReferenceStyle,
  referenceBackground,
  sameReferenceStyle
} from '../src/shared/referenceStyle'
import { referenceStyle } from '../src/main/ipc/referenceStyleValidation'

const capsule: ReferenceStyle = {
  preset: 'capsule', position: 'bottom-right', size: 'large', version: 'text', transform: 'none', colors: 'custom',
  accent: '#e8607a', background: 0.4
}

describe('style de la référence : modèle partagé', () => {
  it('reproduces the historic badge by default, with the theme colors and case', () => {
    expect(DEFAULT_REFERENCE_STYLE).toEqual({
      preset: 'badge', position: 'top-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme'
    })
    expect(Object.isFrozen(DEFAULT_REFERENCE_STYLE)).toBe(true)
    expect(REFERENCE_PRESETS).toEqual(['badge', 'capsule', 'minimal', 'bandeau', 'souligne', 'encadre', 'classique'])
    expect(REFERENCE_POSITIONS).toHaveLength(7)
  })

  it('keeps a valid style, as a detached copy with a lower-case accent', () => {
    const input = { ...capsule, accent: '#E8607A' }
    const style = normalizeReferenceStyle(input)
    expect(style).toEqual(capsule)
    expect(style).not.toBe(input)
  })

  it('replaces each unknown field by the default one, without failing', () => {
    for (const value of [null, undefined, 42, 'badge', [], {}]) {
      expect(normalizeReferenceStyle(value), String(value)).toEqual(DEFAULT_REFERENCE_STYLE)
    }
    expect(normalizeReferenceStyle({
      preset: 'néon', position: 'middle', size: 'xl', version: true, transform: 'lowercase', colors: 'rainbow',
      accent: 'red', background: Number.NaN, extra: 1
    })).toEqual(DEFAULT_REFERENCE_STYLE)
    expect(normalizeReferenceStyle({ preset: 'bandeau', accent: '#12345', background: '0.5' })).toEqual({ ...DEFAULT_REFERENCE_STYLE, preset: 'bandeau' })
  })

  it('bounds the background opacity between 0 and 1, rounded to the percent', () => {
    expect(normalizeReferenceStyle({ background: 1.7 }).background).toBe(1)
    expect(normalizeReferenceStyle({ background: -3 }).background).toBe(0)
    expect(normalizeReferenceStyle({ background: 0.333 }).background).toBe(0.33)
    expect(normalizeReferenceStyle({ background: Number.POSITIVE_INFINITY }).background).toBeUndefined()
  })

  it('locks the position of the lower third (bottom) and of the classic style (below the verse)', () => {
    expect(lockedReferencePosition('bandeau')).toBe('bottom-center')
    expect(lockedReferencePosition('classique')).toBe('below-text')
    expect(lockedReferencePosition('capsule')).toBeNull()
    expect(effectiveReferencePosition({ preset: 'bandeau', position: 'top-right' })).toBe('bottom-center')
    expect(effectiveReferencePosition({ preset: 'classique', position: 'top-left' })).toBe('below-text')
    expect(effectiveReferencePosition({ preset: 'encadre', position: 'top-right' })).toBe('top-right')
  })

  it('uses the background chosen by the user, otherwise the one of the style', () => {
    expect(referenceBackground({ preset: 'badge' })).toBe(REFERENCE_PRESET_BACKGROUND.badge)
    expect(referenceBackground({ preset: 'minimal' })).toBe(0)
    expect(referenceBackground({ preset: 'minimal', background: 0.5 })).toBe(0.5)
    expect(referenceBackground({ preset: 'badge', background: 0 })).toBe(0)
  })

  it('compares two styles field by field', () => {
    expect(sameReferenceStyle(capsule, { ...capsule })).toBe(true)
    for (const change of [
      { preset: 'badge' }, { position: 'top-left' }, { size: 'small' }, { version: 'badge' },
      { transform: 'theme' }, { colors: 'theme' }, { accent: '#000000' }, { background: 0.5 }
    ] as Partial<ReferenceStyle>[]) {
      expect(sameReferenceStyle(capsule, { ...capsule, ...change }), JSON.stringify(change)).toBe(false)
    }
  })
})

describe('style de la référence : validation IPC', () => {
  it('accepts a complete style and copies only its fields', () => {
    expect(referenceStyle({ ...capsule, inconnu: true }, 'Style de référence')).toEqual(capsule)
    expect(referenceStyle({ ...DEFAULT_REFERENCE_STYLE }, 'Style de référence')).toEqual(DEFAULT_REFERENCE_STYLE)
  })

  it('accepts every style the settings screen can send (normalized, slider 0–100 %, color picker)', () => {
    let count = 0
    for (const preset of REFERENCE_PRESETS) for (const position of REFERENCE_POSITIONS) for (const size of REFERENCE_SIZES)
      for (const version of REFERENCE_VERSIONS) for (const transform of REFERENCE_TRANSFORMS) for (const colors of REFERENCE_COLORS) {
        const percent = (count * 5) % 105
        const sent = normalizeReferenceStyle({
          preset, position, size, version, transform, colors,
          // « Rétablir » envoie des champs vidés ; la pipette donne #rrggbb, le curseur 0–100 (échantillonné par pas de 5).
          accent: count % 3 === 0 ? undefined : '#A1b2C3',
          background: count % 4 === 0 ? undefined : percent / 100
        })
        expect(referenceStyle(sent, 'Style de référence')).toEqual(sent)
        count += 1
      }
    expect(count).toBe(7 * 7 * 3 * 3 * 3 * 2)
  })

  it.each([
    [{ ...capsule, preset: 'néon' }, 'Style de référence, champ « preset » invalide : une valeur parmi badge, capsule, minimal, bandeau, souligne, encadre, classique.'],
    [{ ...capsule, position: 'middle' }, 'Style de référence, champ « position » invalide'],
    [{ ...capsule, size: 2 }, 'Style de référence, champ « size » invalide'],
    [{ ...capsule, version: 'aucune' }, 'Style de référence, champ « version » invalide'],
    [{ ...capsule, transform: 'lowercase' }, 'Style de référence, champ « transform » invalide'],
    [{ ...capsule, colors: undefined }, 'Style de référence, champ « colors » invalide'],
    [{ ...capsule, accent: 'red' }, 'Style de référence, champ « accent » invalide : couleur #rrggbb attendue.'],
    [{ ...capsule, accent: 'url(evil)' }, 'Style de référence, champ « accent » invalide : 7 caractères au plus.'],
    [{ ...capsule, accent: '#e8607a;}' }, 'Style de référence, champ « accent » invalide'],
    [{ ...capsule, background: 1.5 }, 'Style de référence, champ « background » invalide : nombre attendu.'],
    [{ ...capsule, background: '0.5' }, 'Style de référence, champ « background » invalide'],
    ['badge', 'Style de référence invalide : objet attendu.']
  ])('refuses %j', (value, message) => {
    expect(() => referenceStyle(value, 'Style de référence')).toThrow(message)
  })
})
