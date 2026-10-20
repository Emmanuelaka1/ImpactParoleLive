import { describe, expect, it } from 'vitest'
import { formatDateTime } from '@/lib/dateTime'

describe('formatDateTime', () => {
  it('affiche l’heure du fuseau local et non l’heure UTC brute', () => {
    expect(formatDateTime('2026-07-25T10:05:00.000Z', 'fr', 'Europe/Paris')).toBe('25/07 12:05')
    expect(formatDateTime('2026-07-25T10:05:00.000Z', 'fr', 'UTC')).toBe('25/07 10:05')
  })

  it('suit la langue de l’application', () => {
    expect(formatDateTime('2026-12-01T21:30:00.000Z', 'en', 'UTC')).toBe('01/12, 21:30')
  })

  it('rend une valeur invalide telle quelle', () => {
    expect(formatDateTime('pas une date', 'fr')).toBe('pas une date')
    expect(formatDateTime('', 'en')).toBe('')
  })
})
