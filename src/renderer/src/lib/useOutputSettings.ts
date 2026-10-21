import { useEffect, useState } from 'react'
import type { ProjectedChurchBrand, ProjectionBackground, ReferenceStyle, TimerDisplayStyle } from '@shared/types'
import { normalizeReferenceStyle } from '@shared/referenceStyle'
import { normalizeTimerStyle } from '@shared/timerStyle'
import { normalizeProjectedChurchBrand, projectChurchBrand } from '@shared/churchBrand'
import { api } from './api'
import { backgroundFromSettings } from './backgrounds'
import { toLang, type Lang } from './i18n'
import { applyTheme, resolveThemeRef, setCustomThemes } from './theme'

/** Les événements live (y compris ceux rejoués par le preload) priment sur le chargement initial. */
export function useOutputSettings(target: 'projection' | 'return'): {
  bg: ProjectionBackground
  verseLineBreak: boolean
  lang: Lang
  /** Style de la référence biblique : relais de la régie, sinon réglages enregistrés. */
  referenceStyle: ReferenceStyle
  /** Styles de l'horloge, du minuteur pasteur et du compte à rebours : même règle. */
  timerStyle: TimerDisplayStyle
  /** Identité de l'église (logo résolu) : relais de la régie, sinon réglages et médiathèque relus. */
  churchBrand: ProjectedChurchBrand
} {
  const [bg, setBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [verseLineBreak, setVerseLineBreak] = useState(false)
  const [lang, setLang] = useState<Lang>('fr')
  const [referenceStyle, setReferenceStyle] = useState<ReferenceStyle>(() => normalizeReferenceStyle(null))
  const [timerStyle, setTimerStyle] = useState<TimerDisplayStyle>(() => normalizeTimerStyle(null))
  const [churchBrand, setChurchBrand] = useState<ProjectedChurchBrand>(() => normalizeProjectedChurchBrand(null))

  useEffect(() => {
    let active = true
    let receivedBackground = false
    let receivedTheme = false
    let receivedReferenceStyle = false
    let receivedTimerStyle = false
    let receivedChurchBrand = false
    // Seule la dernière lecture de la langue compte (lecture initiale ou relecture après un thème).
    let langRequest = 0
    const refreshLang = (): void => {
      const request = ++langRequest
      void api.settings.get().then((settings) => {
        if (active && request === langRequest) setLang(toLang(settings.appLanguage))
      }).catch(() => {
        // Garder la langue courante : le prochain thème relancera la lecture.
      })
    }
    const output = target === 'projection' ? api.projection : api.returnScreen
    const unsubscribeBackground = output.onBackground((next) => {
      receivedBackground = true
      setBg(next)
    })
    // Thème relayé par la régie : référence et variables déjà résolues (thèmes personnalisés compris).
    const unsubscribeTheme = api.projection.onTheme((next) => {
      receivedTheme = true
      applyTheme(next.name, next.vars)
      // La régie renvoie le thème quand sa langue change : relire la langue enregistrée.
      // Un thème rejoué à l'abonnement précède la lecture initiale, qui suffit alors.
      if (langRequest > 0) refreshLang()
    })
    // Style de la référence relayé par la régie (ou rejoué par le main) : prime sur les réglages lus.
    const unsubscribeReferenceStyle = api.projection.onReferenceStyle((next) => {
      receivedReferenceStyle = true
      setReferenceStyle(normalizeReferenceStyle(next))
    })
    // Styles de l'horloge et des minuteurs relayés par la régie (ou rejoués) : priment de même.
    const unsubscribeTimerStyle = api.projection.onTimerStyle((next) => {
      receivedTimerStyle = true
      setTimerStyle(normalizeTimerStyle(next))
    })
    // Identité de l'église relayée par la régie (logo déjà résolu) : prime de même.
    const unsubscribeChurchBrand = api.projection.onChurchBrand((next) => {
      receivedChurchBrand = true
      setChurchBrand(normalizeProjectedChurchBrand(next))
    })
    // Une erreur de bibliothèque ne doit pas empêcher le thème de s'initialiser.
    const media = api.media.list('Tous').catch(() => [])
    const initialRequest = ++langRequest
    void api.settings.get().then(async (settings) => {
      if (!active) return
      // Les thèmes de l'utilisateur permettent de résoudre settings.theme (`custom:<id>`) sans la régie.
      setCustomThemes(settings.customThemes ?? [])
      if (!receivedTheme) applyTheme(resolveThemeRef(settings.theme))
      if (initialRequest === langRequest) setLang(toLang(settings.appLanguage))
      setVerseLineBreak(settings.verseLineBreak)
      if (!receivedReferenceStyle) setReferenceStyle(normalizeReferenceStyle(settings.referenceStyle))
      if (!receivedTimerStyle) setTimerStyle(normalizeTimerStyle(settings.timerStyle))
      const items = await media
      if (active && !receivedBackground) setBg(backgroundFromSettings(settings, items, target))
      // Logo résolu dans la médiathèque relue : un média supprimé ou introuvable ne donne pas de logo.
      if (active && !receivedChurchBrand) setChurchBrand(projectChurchBrand(settings.churchBrand, items))
    }).catch(() => {
      // Conserver le fond neutre ou les dernières valeurs live ; les abonnements restent actifs.
    })
    return () => {
      active = false
      unsubscribeBackground()
      unsubscribeTheme()
      unsubscribeReferenceStyle()
      unsubscribeTimerStyle()
      unsubscribeChurchBrand()
    }
  }, [target])

  return { bg, verseLineBreak, lang, referenceStyle, timerStyle, churchBrand }
}
