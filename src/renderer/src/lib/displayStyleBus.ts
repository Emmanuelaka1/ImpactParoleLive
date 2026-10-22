import { createLatestBus } from './latestBus'

/**
 * Style d'affichage côté régie (référence biblique, horloge et minuteurs). Les moniteurs « Aperçu /
 * En direct » le lisent ici : le main ne renvoie ces styles qu'aux fenêtres de sortie (et le
 * BroadcastChannel du mode navigateur ne se livre pas à lui-même), la régie ne peut donc pas s'y abonner.
 */
export interface DisplayStyleBus<T> {
  /** Style courant (style par défaut tant que les réglages ne sont pas lus). */
  get: () => T
  /** S'abonne au style ; rappelle aussitôt avec le style courant. Renvoie le désabonnement. */
  subscribe: (cb: (style: T) => void) => () => void
  /**
   * Montre aussitôt un style dans les moniteurs, sans le relayer aux sorties (réglage en cours) ;
   * renvoie le style normalisé. Un style identique au courant ne réveille aucun abonné.
   */
  publish: (style: unknown) => T
  /**
   * Applique un style : moniteurs de la régie, puis toutes les sorties (le main le mémorise et le
   * rejoue aux sorties qui s'ouvrent ou se rechargent).
   */
  apply: (style: unknown) => Promise<T>
}

export function createDisplayStyleBus<T>({ normalize, same, relay }: {
  /** Normalisation partagée (src/shared) : toute entrée donne un style complet et valide. */
  normalize: (style: unknown) => T
  /** Même rendu : deux styles normalisés égaux champ par champ. */
  same: (a: T, b: T) => boolean
  /** Relais aux sorties (lu à chaque envoi). */
  relay: (style: T) => Promise<void>
}): DisplayStyleBus<T> {
  const bus = createLatestBus<T>(normalize(null))
  const publish = (style: unknown): T => {
    const next = normalize(style)
    if (!same(next, bus.get())) bus.publish(next)
    return bus.get()
  }
  return {
    get: bus.get,
    subscribe: bus.subscribe,
    publish,
    apply: async (style) => {
      const next = publish(style)
      await relay(next)
      return next
    }
  }
}
