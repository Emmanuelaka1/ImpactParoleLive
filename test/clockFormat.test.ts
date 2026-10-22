import { describe, expect, it } from 'vitest'
import { formatClockParts, formatClockText } from '@/lib/clockFormat'

const evening = new Date(2026, 9, 21, 21, 5, 3)
const morning = new Date(2026, 9, 21, 9, 5, 3)

describe('format de l’horloge pasteur', () => {
  it('keeps the historic 24-hour time with seconds, two-digit hours, in both languages', () => {
    for (const lang of ['fr', 'en'] as const) {
      expect(formatClockParts(evening, lang, { format: 'hh:mm:ss', hour12: false })).toEqual({ time: '21:05:03' })
      expect(formatClockParts(morning, lang, { format: 'hh:mm:ss', hour12: false })).toEqual({ time: '09:05:03' })
      expect(formatClockText(morning, lang, { format: 'hh:mm:ss', hour12: false })).toBe(morning.toLocaleTimeString(lang === 'en' ? 'en-GB' : 'fr-FR'))
    }
  })

  it('drops the seconds in HH:MM', () => {
    expect(formatClockParts(evening, 'fr', { format: 'hh:mm', hour12: false })).toEqual({ time: '21:05' })
    expect(formatClockText(morning, 'en', { format: 'hh:mm', hour12: false })).toBe('09:05')
  })

  it('separates the localized AM/PM marker in 12-hour time', () => {
    const fr = formatClockParts(evening, 'fr', { format: 'hh:mm:ss', hour12: true })
    expect(fr.time).toBe('9:05:03')
    expect(fr.period).toMatch(/^PM$/i)
    const en = formatClockParts(morning, 'en', { format: 'hh:mm', hour12: true })
    expect(en.time).toBe('9:05')
    expect(en.period).toMatch(/^am$/i)
    expect(formatClockText(evening, 'en', { format: 'hh:mm', hour12: true })).toMatch(/^9:05 pm$/i)
    // Midi et minuit : 12, jamais 0.
    expect(formatClockParts(new Date(2026, 9, 21, 0, 30), 'fr', { format: 'hh:mm', hour12: true }).time).toBe('12:30')
  })
})
