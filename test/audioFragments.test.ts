import { describe, expect, it } from 'vitest'
import { candidateAudioSearches, recentTranscriptWindow } from '@/lib/audioFragments'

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

describe('recentTranscriptWindow', () => {
  it('garde une transcription courte entière, premier mot compris', () => {
    expect(recentTranscriptWindow('  Jean 3:16  ')).toBe('Jean 3:16')
  })

  it('ne relit que la fin d’une longue transcription sans mot coupé', () => {
    const recent = recentTranscriptWindow(`${'parole '.repeat(200)}Ésaïe 53:5`, 40)
    expect(recent.endsWith('Ésaïe 53:5')).toBe(true)
    expect(recent.length).toBeLessThanOrEqual(40)
    expect(recent.split(' ').every((word) => word === 'parole' || word === 'Ésaïe' || word === '53:5')).toBe(true)
  })
})
