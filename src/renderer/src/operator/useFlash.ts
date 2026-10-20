import { useCallback, useEffect, useRef, useState } from 'react'
import type { TranslationParams } from '@/lib/i18n'

export type FlashTone = 'ok' | 'error'

/** Message bref de la régie, conservé sous forme de clé i18n (traduit au rendu, dans la langue courante). */
export interface Flash {
  tone: FlashTone
  key: string
  params?: TranslationParams
}

/**
 * Un seul message à la fois : un nouveau message annule l'effacement programmé du précédent.
 * Les erreurs restent affichées plus longtemps ; la minuterie est nettoyée au démontage.
 */
export function useFlash(): {
  flash: Flash | null
  showFlash: (tone: FlashTone, key: string, params?: TranslationParams, ms?: number) => void
} {
  const [flash, setFlash] = useState<Flash | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const showFlash = useCallback((tone: FlashTone, key: string, params?: TranslationParams, ms = tone === 'error' ? 6000 : 1800): void => {
    window.clearTimeout(timer.current)
    setFlash({ tone, key, params })
    timer.current = window.setTimeout(() => setFlash(null), ms)
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return { flash, showFlash }
}
