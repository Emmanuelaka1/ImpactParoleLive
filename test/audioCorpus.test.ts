import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { detectReferences } from '@/lib/refdetect'

interface CorpusCase {
  id: string
  category: 'explicit_reference' | 'exact_fragment' | 'ambiguous_fragment' | 'paraphrase' | 'negative'
  language: 'fr' | 'en'
  input: string
  expectedReferences: string[]
  mustSuggest: boolean
}

const corpus = JSON.parse(readFileSync('test/fixtures/audio-corpus-v2.json', 'utf8')) as CorpusCase[]

describe('corpus IA Audio V2', () => {
  it('couvre les références, fragments, ambiguïtés, paraphrases et cas négatifs', () => {
    expect(corpus).toHaveLength(16)
    expect(new Set(corpus.map((item) => item.category))).toEqual(new Set([
      'explicit_reference',
      'exact_fragment',
      'ambiguous_fragment',
      'paraphrase',
      'negative'
    ]))
    expect(corpus.some((item) => item.language === 'en')).toBe(true)
  })

  it('détecte toutes les références explicites attendues sans faux positif négatif', () => {
    for (const item of corpus.filter((entry) => entry.category === 'explicit_reference')) {
      const references = detectReferences(item.input).map((reference) => reference.reference)
      expect(references, item.id).toEqual(expect.arrayContaining(item.expectedReferences))
    }
    for (const item of corpus.filter((entry) => entry.category === 'negative')) {
      expect(detectReferences(item.input), item.id).toEqual([])
    }
  })
})
