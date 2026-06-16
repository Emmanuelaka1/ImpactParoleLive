import { describe, expect, it } from 'vitest'
import { candidateAudioSearches } from '@/lib/audioFragments'

describe('candidateAudioSearches', () => {
  it('accepte un fragment court de deux mots utiles', () => {
    expect(candidateAudioSearches('car dieu')).toEqual(['car dieu'])
  })

  it('ignore un seul mot isole', () => {
    expect(candidateAudioSearches('dieu')).toEqual([])
  })

  it('conserve les derniers fragments et la fenetre courte pour les phrases longues', () => {
    expect(candidateAudioSearches('Nous lisons maintenant car Dieu a tant aime le monde')).toEqual([
      'maintenant car Dieu a tant aime le monde',
      'a tant aime le monde'
    ])
  })
})
