import { useEffect, useState } from 'react'
import type { ClockDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { formatClockParts, type ClockParts } from './clockFormat'
import type { Lang } from './i18n'

/**
 * Heure locale rafraîchie chaque seconde (écran pasteur et ses aperçus), au format de la langue et
 * de l'horloge choisie (secondes ou non, 24 h ou 12 h).
 */
export function useClock(lang: Lang = 'fr', style: Pick<ClockDisplayStyle, 'format' | 'hour12'> = DEFAULT_TIMER_STYLE.clock): ClockParts {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return formatClockParts(now, lang, style)
}
