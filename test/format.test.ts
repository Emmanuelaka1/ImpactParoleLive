import { describe, it, expect } from 'vitest'
import { formatDuration, stageReference, stageReferenceDetails } from '@/lib/format'

describe('formatDuration', () => {
  it('formate les durées positives en MM:SS', () => {
    expect(formatDuration(0)).toBe('00:00')
    expect(formatDuration(65)).toBe('01:05')
    expect(formatDuration(600)).toBe('10:00')
    expect(formatDuration(5400)).toBe('1:30:00')
  })
  it('formate le dépassement (négatif) en -MM:SS', () => {
    expect(formatDuration(-1)).toBe('-00:01')
    expect(formatDuration(-112)).toBe('-01:52')
    expect(formatDuration(-600)).toBe('-10:00')
    expect(formatDuration(-5400)).toBe('-1:30:00')
  })
})

describe('stageReference', () => {
  it('garde uniquement la reference biblique pour la scene', () => {
    expect(stageReference('Jean 3:10-11 · LSG · 2/4')).toBe('Jean 3:10-11')
    expect(stageReference('Jean 3:10-11')).toBe('Jean 3:10-11')
  })
})

describe('stageReferenceDetails', () => {
  it.each([
    ['Jean 3:10-11 · LSG · 2/4', 'Jean 3:10-11', 'LSG'],
    ['Proverbes 20:20 · S21', 'Proverbes 20:20', 'S21'],
    ['  Jean 3:16  Â·  KJV  Â·  1/2  ', 'Jean 3:16', 'KJV'],
    ['Jean 3:16', 'Jean 3:16', null],
    ['Jean 3:16 · 2/4', 'Jean 3:16', null],
    ['Jean 3:16 Â· 2 / 4', 'Jean 3:16', null],
    ['Jean 3:16 ·   · 2/4', 'Jean 3:16', null],
    ['', '', null]
  ])('sépare la référence et la version de « %s »', (input, reference, version) => {
    expect(stageReferenceDetails(input)).toEqual({ reference, version })
  })
})
