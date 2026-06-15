import { describe, it, expect } from 'vitest'
import { refRange } from '@/lib/verses'

describe('refRange', () => {
  it('renvoie une chaîne vide pour aucun verset', () => {
    expect(refRange([])).toBe('')
  })

  it('renvoie le numéro seul pour un unique verset', () => {
    expect(refRange([16])).toBe('16')
  })

  it('condense une plage contiguë en "a-b"', () => {
    expect(refRange([16, 17, 18])).toBe('16-18')
    expect(refRange([5, 6])).toBe('5-6')
  })

  it('trie avant de détecter la contiguïté', () => {
    expect(refRange([18, 16, 17])).toBe('16-18')
  })

  it('liste les versets non contigus séparés par des virgules', () => {
    expect(refRange([16, 18, 20])).toBe('16, 18, 20')
    expect(refRange([3, 4, 7])).toBe('3, 4, 7')
  })
})
