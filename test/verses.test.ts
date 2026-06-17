import { describe, it, expect } from 'vitest'
import { refRange } from '@/lib/verses'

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
