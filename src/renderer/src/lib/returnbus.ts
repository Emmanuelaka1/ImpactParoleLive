import type { ReturnTimer } from '@shared/types'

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

/**
 * Bus interne au process renderer opérateur pour le décompteur « écran de retour pasteur ».
 *
 * MinuteursScreen publie l'état courant du décompteur ; le moniteur (App) s'y abonne pour
 * afficher l'« Aperçu / En Direct Pasteur » fidèlement. On ne peut pas s'appuyer sur
 * `api.returnScreen.onTimer` côté opérateur : en Electron le main ne renvoie `return:timer`
 * qu'à la fenêtre de retour, et en mock le `BroadcastChannel` ne se livre pas à lui-même.
 */
type Timer = ReturnTimer | null

const timerBus = createLatestBus<Timer>(null)

/** Publie l'état courant du décompteur pasteur (null = rien à afficher). */
export function publishReturnTimer(t: Timer): void {
  timerBus.publish(t)
}

/** Dernier état connu (pour amorcer un abonné qui arrive après coup). */
export function getReturnTimer(): Timer {
  return timerBus.get()
}

/** S'abonne au décompteur pasteur ; rappelle aussitôt avec l'état courant. Renvoie le désabonnement. */
export function subscribeReturnTimer(cb: (t: Timer) => void): () => void {
  return timerBus.subscribe(cb)
}
