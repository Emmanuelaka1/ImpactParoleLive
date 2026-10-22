import type { ClockDisplayStyle } from '@shared/types'
import type { Lang } from './i18n'

const LOCALES: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB' }

/** Heure découpée pour l'affichage : chiffres, et indicateur AM/PM localisé en 12 h. */
export interface ClockParts {
  time: string
  period?: string
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(lang: Lang, seconds: boolean, hour12: boolean): Intl.DateTimeFormat {
  const key = `${lang}|${seconds}|${hour12}`
  let format = formatters.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat(LOCALES[lang], {
      // 24 h : toujours deux chiffres (« 09:05 ») ; 12 h : l'heure seule (« 9:05 PM »).
      hour: hour12 ? 'numeric' : '2-digit',
      minute: '2-digit',
      ...(seconds ? { second: '2-digit' } : {}),
      hour12
    })
    formatters.set(key, format)
  }
  return format
}

/**
 * Heure locale au format de l'horloge pasteur : « HH:MM:SS » ou « HH:MM », sur 24 h ou sur 12 h
 * avec l'indicateur de la langue (« PM » en français, « pm » en anglais britannique), séparé pour
 * être composé plus petit.
 */
export function formatClockParts(date: Date, lang: Lang, style: Pick<ClockDisplayStyle, 'format' | 'hour12'>): ClockParts {
  const parts = formatter(lang, style.format === 'hh:mm:ss', style.hour12).formatToParts(date)
  const time = parts.filter((part) => part.type !== 'dayPeriod').map((part) => part.value).join('').trim()
  const period = parts.find((part) => part.type === 'dayPeriod')?.value
  return period ? { time, period } : { time }
}

/** Même heure en une seule chaîne (minuteur de type « Horloge » de la régie). */
export function formatClockText(date: Date, lang: Lang, style: Pick<ClockDisplayStyle, 'format' | 'hour12'>): string {
  const { time, period } = formatClockParts(date, lang, style)
  return period ? `${time} ${period}` : time
}
