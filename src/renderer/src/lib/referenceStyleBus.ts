import { useSyncExternalStore } from 'react'
import type { ReferenceStyle } from '@shared/types'
import { normalizeReferenceStyle, sameReferenceStyle } from '@shared/referenceStyle'
import { api } from './api'
import { createDisplayStyleBus } from './displayStyleBus'

/** Style de la référence biblique côté régie (moniteurs) ; voir createDisplayStyleBus. */
const bus = createDisplayStyleBus<ReferenceStyle>({
  normalize: normalizeReferenceStyle,
  same: sameReferenceStyle,
  relay: (style) => api.projection.setReferenceStyle(style)
})

/** Style courant de la régie (style par défaut tant que les réglages ne sont pas lus). */
export function getReferenceStyle(): ReferenceStyle {
  return bus.get()
}

/** S'abonne au style ; rappelle aussitôt avec le style courant. Renvoie le désabonnement. */
export function subscribeReferenceStyle(cb: (style: ReferenceStyle) => void): () => void {
  return bus.subscribe(cb)
}

/** Style courant pour un composant de la régie, re-rendu à chaque changement. */
export function useReferenceStyle(): ReferenceStyle {
  return useSyncExternalStore(subscribeReferenceStyle, getReferenceStyle)
}

/**
 * Montre aussitôt un style dans les moniteurs, sans le relayer aux sorties (réglage en cours) ;
 * renvoie le style normalisé. Un style identique au courant ne réveille aucun abonné.
 */
export function publishReferenceStyle(style: unknown): ReferenceStyle {
  return bus.publish(style)
}

/**
 * Applique un style : moniteurs de la régie, puis toutes les sorties (le main le mémorise et le
 * rejoue aux sorties qui s'ouvrent ou se rechargent).
 */
export function applyReferenceStyle(style: unknown): Promise<ReferenceStyle> {
  return bus.apply(style)
}
