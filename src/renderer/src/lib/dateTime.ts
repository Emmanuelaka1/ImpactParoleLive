import type { Lang } from './i18n'

const LOCALES: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB' }

/**
 * Horodatage court (jour, mois, heure, minute) dans la langue de l'application et
 * le fuseau local. Les dates ISO stockées sont en UTC : les découper telles quelles
 * afficherait l'heure UTC comme une heure locale. Une valeur invalide est rendue brute.
 */
export function formatDateTime(value: string, lang: Lang, timeZone?: string): string {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(LOCALES[lang], {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {})
  }).format(date)
}
