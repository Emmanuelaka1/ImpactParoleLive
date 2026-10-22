import { describe, it, expect } from 'vitest'
import { buildVerseSelection, refRange, singleVerseSelection, verseLabel, verseTitle } from '@/lib/verses'

describe('refRange', () => {
  it('renvoie une chaine vide pour aucun verset', () => {
    expect(refRange([])).toBe('')
  })

  it('renvoie le numero seul pour un unique verset', () => {
    expect(refRange([16])).toBe('16')
  })

  it('condense une plage contigue en "a-b"', () => {
    expect(refRange([16, 17, 18])).toBe('16-18')
    expect(refRange([5, 6])).toBe('5-6')
  })

  it('trie avant de detecter les plages', () => {
    expect(refRange([18, 16, 17])).toBe('16-18')
  })

  it('condense chaque plage et separe les blocs par des points-virgules', () => {
    expect(refRange([10, 11, 12, 13, 14, 15, 18])).toBe('10-15;18')
    expect(refRange([1, 2, 3, 6, 7])).toBe('1-3;6-7')
    expect(refRange([16, 18, 20])).toBe('16;18;20')
    expect(refRange([3, 4, 7])).toBe('3-4;7')
  })

  it('dedoublonne les versets', () => {
    expect(refRange([12, 10, 11, 12, 18])).toBe('10-12;18')
  })
})

describe('sélections de versets', () => {
  const v = (verse: number, text: string, versionCode = 'LSG') => ({
    reference: `Jean 3:${verse}`, versionCode, text, book: 'Jean', chapter: 3, verse
  })

  it('titre et libellé de déroulé d’un verset', () => {
    expect(verseTitle(v(16, 'Car Dieu…'))).toBe('Jean 3:16 · LSG')
    expect(verseLabel(v(16, 'Car Dieu…'))).toBe('Jean 3:16 (LSG)')
  })

  it('projette un verset seul en texte brut, sans badge numéroté', () => {
    expect(singleVerseSelection(v(16, 'Car Dieu a tant aimé le monde'))).toEqual({
      slide: { title: 'Jean 3:16 · LSG', text: 'Car Dieu a tant aimé le monde' },
      payload: { kind: 'verse', text: 'Car Dieu a tant aimé le monde', reference: 'Jean 3:16 · LSG' },
      label: 'Jean 3:16 (LSG)'
    })
  })

  it('groupe des versets triés avec numéros en chiffres normaux dans le texte à plat', () => {
    const selection = buildVerseSelection([v(18, 'Celui qui croit'), v(16, 'Car Dieu'), v(17, 'Dieu, en effet')])
    expect(selection).toEqual({
      slide: {
        title: 'Jean 3:16-18 · LSG',
        text: '16 Car Dieu 17 Dieu, en effet 18 Celui qui croit',
        verses: [{ n: 16, text: 'Car Dieu' }, { n: 17, text: 'Dieu, en effet' }, { n: 18, text: 'Celui qui croit' }]
      },
      payload: {
        kind: 'verse',
        text: '16 Car Dieu 17 Dieu, en effet 18 Celui qui croit',
        reference: 'Jean 3:16-18 · LSG',
        verses: [{ n: 16, text: 'Car Dieu' }, { n: 17, text: 'Dieu, en effet' }, { n: 18, text: 'Celui qui croit' }]
      },
      label: 'Jean 3:16-18 (LSG)'
    })
  })

  it('garde le badge pour un verset unique issu d’une plage et ignore une liste vide', () => {
    expect(buildVerseSelection([v(2, 'Deuxième')])).toMatchObject({
      payload: { reference: 'Jean 3:2 · LSG', text: '2 Deuxième', verses: [{ n: 2, text: 'Deuxième' }] },
      label: 'Jean 3:2 (LSG)'
    })
    expect(buildVerseSelection([v(16, 'a'), v(18, 'c')])?.payload).toMatchObject({ reference: 'Jean 3:16;18 · LSG' })
    expect(buildVerseSelection([])).toBeNull()
  })
})
