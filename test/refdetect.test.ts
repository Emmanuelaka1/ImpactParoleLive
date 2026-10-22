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
  it('garde la majuscule accentuée des livres (Ésaïe, Éphésiens, Ézéchiel)', () => {
    expect(detectReferences('Ésaïe 53:5')[0]).toMatchObject({ reference: 'Ésaïe 53:5', book: 'Ésaïe', chapter: 53, verse: 5 })
    expect(detectReferences('Lisons Éphésiens 2:8 ensemble')[0]).toMatchObject({ reference: 'Éphésiens 2:8' })
    expect(detectReferences('Ézéchiel 37')[0]).toMatchObject({ reference: 'Ézéchiel 37', chapter: 37 })
    expect(detectReferences('Ésaïe chapitre 53 verset 5')[0]).toMatchObject({ reference: 'Ésaïe 53:5' })
  })
  it('ne commence pas une référence au milieu d’un mot', () => {
    expect(detectReferences('xJean 3:16').map((r) => r.reference)).not.toContain('Jean 3:16')
  })
  it('ne double pas « Romains 8 verset 28 » par le chapitre entier', () => {
    expect(detectReferences('Romains 8 verset 28').map((r) => r.reference)).toEqual(['Romains 8:28'])
    expect(detectReferences('Jean 3:16 puis Romains 8 verset 28').map((r) => r.reference)).toEqual(['Romains 8:28', 'Jean 3:16'])
  })

  it('donne la position de la dernière mention pour retrouver les références citées en dernier', () => {
    // Les formes parlées sont listées en tête : seul l'index rend l'ordre du texte.
    const text = 'Pendant 40 jours, avec 5 pains, il en resta 12 paniers, après 3 jours, ses 11 disciples, renié 3 fois, depuis 25 ans, dimanche 14. Ouvrons nos Bibles dans Jean chapitre 3 verset 16'
    const refs = detectReferences(text)
    expect(refs[0].reference).toBe('Jean 3:16')
    const latest = [...refs].sort((a, b) => a.index - b.index).slice(-8).map((r) => r.reference)
    expect(latest).toContain('Jean 3:16')
    expect(latest[latest.length - 1]).toBe('Jean 3:16')
    const repeated = detectReferences('Jean 3:16 puis Romains 8:28 et encore Jean 3:16')
    expect(repeated.find((r) => r.reference === 'Jean 3:16')!.index).toBeGreaterThan(repeated.find((r) => r.reference === 'Romains 8:28')!.index)
  })
  it('garde une référence chiffrée qui suit une forme parlée non reconnue', () => {
    // La forme parlée avale « vingt trois puis Jean » sans former de nombre : elle ne doit pas masquer Jean 3:16.
    expect(detectReferences('Psaume chapitre vingt trois puis Jean 3:16').map((r) => r.reference)).toContain('Jean 3:16')
  })
})
