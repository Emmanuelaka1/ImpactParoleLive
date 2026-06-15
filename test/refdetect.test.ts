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
  it('déduplique les références répétées', () => {
    const r = detectReferences('Jean 3:16 ... puis encore Jean 3:16')
    expect(r).toHaveLength(1)
  })
  it('renvoie une liste vide sans référence', () => {
    expect(detectReferences('bonjour à tous')).toEqual([])
  })
})
