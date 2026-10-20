import { useEffect, useState } from 'react'
import type { Lang } from './i18n'

/** Heure locale rafraîchie chaque seconde (écran pasteur et ses aperçus), au format de la langue. */
export function useClock(lang: Lang = 'fr'): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return now.toLocaleTimeString(lang === 'en' ? 'en-GB' : 'fr-FR')
}
