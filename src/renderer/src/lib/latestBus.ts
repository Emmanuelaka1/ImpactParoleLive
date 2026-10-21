/** Dernière valeur publiée + abonnés : bus interne au process renderer opérateur. */
export interface LatestBus<T> {
  /** Publie une nouvelle valeur et notifie les abonnés. */
  publish: (value: T) => void
  /** Dernière valeur connue (pour amorcer un abonné qui arrive après coup). */
  get: () => T
  /** S'abonne ; rappelle aussitôt avec la valeur courante. Renvoie le désabonnement. */
  subscribe: (cb: (value: T) => void) => () => void
}

export function createLatestBus<T>(initial: T): LatestBus<T> {
  let current = initial
  const subs = new Set<(value: T) => void>()
  return {
    publish(value) {
      current = value
      for (const cb of [...subs]) cb(value)
    },
    get: () => current,
    subscribe(cb) {
      subs.add(cb)
      cb(current)
      return () => { subs.delete(cb) }
    }
  }
}
