import type { ReturnTimer } from '@shared/types'

/**
 * Bus interne au process renderer opérateur pour le décompteur « écran de retour pasteur ».
 *
 * MinuteursScreen publie l'état courant du décompteur ; le moniteur (App) s'y abonne pour
 * afficher l'« Aperçu / En Direct Pasteur » fidèlement. On ne peut pas s'appuyer sur
 * `api.returnScreen.onTimer` côté opérateur : en Electron le main ne renvoie `return:timer`
 * qu'à la fenêtre de retour, et en mock le `BroadcastChannel` ne se livre pas à lui-même.
 */
type Timer = ReturnTimer | null

let current: Timer = null
const subs = new Set<(t: Timer) => void>()

/** Publie l'état courant du décompteur pasteur (null = rien à afficher). */
export function publishReturnTimer(t: Timer): void {
  current = t
  for (const cb of subs) cb(t)
}

/** Dernier état connu (pour amorcer un abonné qui arrive après coup). */
export function getReturnTimer(): Timer {
  return current
}

/** S'abonne au décompteur pasteur ; rappelle aussitôt avec l'état courant. Renvoie le désabonnement. */
export function subscribeReturnTimer(cb: (t: Timer) => void): () => void {
  subs.add(cb)
  cb(current)
  return () => { subs.delete(cb) }
}
