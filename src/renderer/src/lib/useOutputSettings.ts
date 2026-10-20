import { useEffect, useState } from 'react'
import type { ProjectionBackground } from '@shared/types'
import { api } from './api'
import { backgroundFromSettings } from './backgrounds'
import { applyTheme } from './theme'

/** Les événements live (y compris ceux rejoués par le preload) priment sur le chargement initial. */
export function useOutputSettings(target: 'projection' | 'return'): {
  bg: ProjectionBackground
  verseLineBreak: boolean
} {
  const [bg, setBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [verseLineBreak, setVerseLineBreak] = useState(false)

  useEffect(() => {
    let active = true
    let receivedBackground = false
    let receivedTheme = false
    const output = target === 'projection' ? api.projection : api.returnScreen
    const unsubscribeBackground = output.onBackground((next) => {
      receivedBackground = true
      setBg(next)
    })
    const unsubscribeTheme = api.projection.onTheme((next) => {
      receivedTheme = true
      applyTheme(next)
    })
    // Une erreur de bibliothèque ne doit pas empêcher le thème de s'initialiser.
    const media = api.media.list('Tous').catch(() => [])
    void api.settings.get().then(async (settings) => {
      if (!active) return
      if (!receivedTheme) applyTheme(settings.theme)
      setVerseLineBreak(settings.verseLineBreak)
      const items = await media
      if (active && !receivedBackground) setBg(backgroundFromSettings(settings, items, target))
    }).catch(() => {
      // Conserver le fond neutre ou les dernières valeurs live ; les abonnements restent actifs.
    })
    return () => {
      active = false
      unsubscribeBackground()
      unsubscribeTheme()
    }
  }, [target])

  return { bg, verseLineBreak }
}
