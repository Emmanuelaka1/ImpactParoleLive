import { describe, it, expect } from 'vitest'
import { parseTags, formatTags } from '@/lib/tags'

describe('parseTags', () => {
  it('découpe sur les virgules et nettoie les espaces', () => {
    expect(parseTags('louange, prière , fête')).toEqual(['louange', 'prière', 'fête'])
  })
  it('ignore les fragments vides', () => {
    expect(parseTags('a,,b, ,c')).toEqual(['a', 'b', 'c'])
  })
  it('déduplique sans tenir compte de la casse (garde la 1ʳᵉ forme)', () => {
    expect(parseTags('Noël, noel, NOËL')).toEqual(['Noël', 'noel'])
    expect(parseTags('Paix, paix')).toEqual(['Paix'])
  })
  it('renvoie un tableau vide pour une saisie vide', () => {
    expect(parseTags('   ')).toEqual([])
    expect(parseTags('')).toEqual([])
  })
})

describe('formatTags', () => {
  it('joint les tags par « , »', () => {
    expect(formatTags(['a', 'b', 'c'])).toBe('a, b, c')
  })
  it('gère l’absence de tags', () => {
    expect(formatTags(undefined)).toBe('')
    expect(formatTags([])).toBe('')
  })
})
