import { useSyncExternalStore } from 'react'
import type { TimerDisplayStyle } from '@shared/types'
import { normalizeTimerStyle, sameTimerStyle } from '@shared/timerStyle'
import { api } from './api'
import { createDisplayStyleBus } from './displayStyleBus'

/**
 * Styles de l'horloge, du minuteur pasteur et du compte à rebours côté régie : moniteurs, moteur des
 * minuteurs (format de l'horloge) et Paramètres ; voir createDisplayStyleBus.
 */
const bus = createDisplayStyleBus<TimerDisplayStyle>({
  normalize: normalizeTimerStyle,
  same: sameTimerStyle,
  relay: (style) => api.projection.setTimerStyle(style)
})

/** Styles courants de la régie (styles par défaut tant que les réglages ne sont pas lus). */
export function getTimerStyle(): TimerDisplayStyle {
  return bus.get()
}

/** S'abonne aux styles ; rappelle aussitôt avec les styles courants. Renvoie le désabonnement. */
export function subscribeTimerStyle(cb: (style: TimerDisplayStyle) => void): () => void {
  return bus.subscribe(cb)
}

/** Styles courants pour un composant de la régie, re-rendu à chaque changement. */
export function useTimerStyle(): TimerDisplayStyle {
  return useSyncExternalStore(subscribeTimerStyle, getTimerStyle)
}

/** Montre aussitôt des styles dans la régie, sans les relayer aux sorties (réglage en cours). */
export function publishTimerStyle(style: unknown): TimerDisplayStyle {
  return bus.publish(style)
}

/** Applique des styles : régie, puis toutes les sorties (mémorisés et rejoués par le main). */
export function applyTimerStyle(style: unknown): Promise<TimerDisplayStyle> {
  return bus.apply(style)
}
