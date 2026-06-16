import { describe, it, expect } from 'vitest'
import { detectReferences } from '@/lib/refdetect'

describe('detectReferences', () => {
  it('détecte une référence verset', () => {
    const r = detectReferences('Ouvrons nos Bibles à Jean 3:16 ce matin')
    expect(r[0]).toMatchObject({ reference: 'Jean 3:16', book: 'Jean', chapter: 3, verse: 16 })
  })
  it('détecte une référence chapitre seul', () => {
    const r = detectReferences('Lisons Romains 8 ensemble')
    expect(r[0]).toMatchObject({ reference: 'Romains 8', book: 'Romains', chapter: 8 })
    expect(r[0].verse).toBeUndefined()
  })
  it('gère les livres numérotés', () => {
    expect(detectReferences('1 Jean 4:8')[0]).toMatchObject({ book: '1 Jean', chapter: 4, verse: 8 })
  })
  it('accepte le format « chapitre verset » sans deux-points', () => {
    expect(detectReferences('1 Jean 4 8')[0]).toMatchObject({ book: '1 Jean', chapter: 4, verse: 8 })
  })
  it('détecte le format parlé « chapitre ... verset ... » produit par la transcription audio', () => {
    const r = detectReferences('Jean chapitre 3 verset 16')
    expect(r[0]).toMatchObject({ reference: 'Jean 3:16', book: 'Jean', chapter: 3, verse: 16 })
  })
  it('détecte les nombres prononcés en toutes lettres', () => {
    const r = detectReferences('Lisons Jean chapitre trois verset seize')
    expect(r[0]).toMatchObject({ reference: 'Jean 3:16', book: 'Jean', chapter: 3, verse: 16 })
  })
  it('normalise les livres numérotés prononcés', () => {
    const r = detectReferences('Première Jean chapitre quatre verset huit')
    expect(r[0]).toMatchObject({ reference: '1 Jean 4:8', book: '1 Jean', chapter: 4, verse: 8 })
  })
  it('détecte un chapitre prononcé sans verset', () => {
    const r = detectReferences('Psaume chapitre vingt trois')
    expect(r[0]).toMatchObject({ reference: 'Psaume 23', book: 'Psaume', chapter: 23 })
    expect(r[0].verse).toBeUndefined()
  })
  it('ignore le fragment oral sans livre biblique', () => {
    expect(detectReferences('chapitre 3 verset 16')).toEqual([])
  })
  it('déduplique les références répétées', () => {
    const r = detectReferences('Jean 3:16 ... puis encore Jean 3:16')
    expect(r).toHaveLength(1)
  })
  it('renvoie une liste vide sans référence', () => {
    expect(detectReferences('bonjour à tous')).toEqual([])
  })
})
