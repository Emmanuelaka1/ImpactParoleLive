import { describe, expect, it } from 'vitest'
import type { VerseResult } from '@shared/types'
import { rankAudioSuggestions } from '@/lib/audioSuggestions'

const verse = (reference: string, text: string, score = 70): VerseResult => ({
  reference,
  versionCode: 'LSG',
  text,
  book: reference.split(' ')[0],
  chapter: 3,
  verse: 16,
  score
})

describe('rankAudioSuggestions', () => {
  it('place une référence explicite en tête avec une confiance maximale', () => {
    const suggestions = rankAudioSuggestions('Lisons Jean chapitre trois verset seize', [
      { source: 'fragment', query: 'chapitre trois verset seize', result: verse('Jean 3:17', 'Dieu, en effet, n’a pas envoyé son Fils', 62) },
      { source: 'reference', query: 'Jean 3:16', result: verse('Jean 3:16', 'Car Dieu a tant aimé le monde', 100) }
    ])

    expect(suggestions[0]).toMatchObject({
      reference: 'Jean 3:16',
      kind: 'explicit_reference',
      confidence: 100,
      matchedQuery: 'Jean 3:16'
    })
  })

  it('distingue un fragment exact d’une correspondance par mots-clés', () => {
    const suggestions = rankAudioSuggestions('Car Dieu a tant aimé', [
      { source: 'fragment', query: 'Dieu a tant aimé', result: verse('Jean 3:16', 'Car Dieu a tant aimé le monde', 92) },
      { source: 'fragment', query: 'amour du monde', result: verse('1 Jean 4:8', 'Dieu est amour', 68) }
    ])

    expect(suggestions.map((item) => item.kind)).toEqual(['exact_fragment', 'keyword_match'])
    expect(suggestions[0].confidence).toBeGreaterThan(suggestions[1].confidence)
  })

  it('déduplique une même référence en conservant la preuve la plus forte', () => {
    const result = verse('Jean 3:16', 'Car Dieu a tant aimé le monde', 75)
    const suggestions = rankAudioSuggestions('Jean 3:16 car Dieu', [
      { source: 'fragment', query: 'car Dieu', result },
      { source: 'reference', query: 'Jean 3:16', result }
    ])

    expect(suggestions).toHaveLength(1)
    expect(suggestions[0].kind).toBe('explicit_reference')
  })
})
