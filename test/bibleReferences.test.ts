import { describe, expect, it } from 'vitest'
import { bibleBookMatchesReference, normalizeBibleBookLookup } from '@shared/bibleReferences'

describe('bible reference book lookup', () => {
  it('normalise les accents des noms de livres', () => {
    expect(normalizeBibleBookLookup('Ésaïe')).toBe('esaie')
    expect(normalizeBibleBookLookup('Éphésiens')).toBe('ephesiens')
    expect(normalizeBibleBookLookup('Néhémie')).toBe('nehemie')
  })

  it('retrouve un livre accentué avec une saisie sans accent', () => {
    expect(bibleBookMatchesReference({ name: 'Ésaïe' }, normalizeBibleBookLookup('Esaie'))).toBe(true)
    expect(bibleBookMatchesReference({ name: 'Éphésiens' }, normalizeBibleBookLookup('Ephesiens'))).toBe(true)
  })

  it('retrouve un livre accentué avec une saisie accentuée', () => {
    expect(bibleBookMatchesReference({ name: 'Jérémie' }, normalizeBibleBookLookup('Jérémie'))).toBe(true)
    expect(bibleBookMatchesReference({ name: '1 Timothée' }, normalizeBibleBookLookup('1 Timothée'))).toBe(true)
  })
})
