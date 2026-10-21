import type { ReturnTimer } from '@shared/types'
import { createLatestBus } from './latestBus'

// Bus générique, dans son propre module (les styles d'affichage s'en servent aussi).
export { createLatestBus, type LatestBus } from './latestBus'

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
