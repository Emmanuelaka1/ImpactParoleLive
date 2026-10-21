import { useEffect, useState } from 'react'
import type { BibleImportStatus } from '@shared/types'
import { api } from './api'

/** Rien à préparer : état supposé tant que le processus principal n'a pas répondu. */
export const BIBLES_READY: BibleImportStatus = { state: 'done', done: 0, total: 0, current: null, revision: 0 }

/** Avancement affiché, en pourcentage entier borné à 0–100. */
export function bibleImportPercent(status: BibleImportStatus): number {
  if (status.total <= 0) return status.state === 'running' ? 0 : 100
  return Math.round(Math.min(1, Math.max(0, status.done / status.total)) * 100)
}

/**
 * Suit la préparation des Bibles embarquées (import en tâche de fond du premier lancement) :
 * lecture de l'état courant, puis événements du processus principal. La révision la plus
 * haute l'emporte, quel que soit l'ordre d'arrivée de la lecture et des événements.
 */
export function useBibleImportStatus(): BibleImportStatus {
  const [status, setStatus] = useState<BibleImportStatus>(BIBLES_READY)
  useEffect(() => {
    const bible: Partial<Pick<typeof api.bible, 'importStatus' | 'onImportStatus'>> = api.bible
    // API sans suivi d'import (maquette partielle) : les Bibles sont considérées prêtes.
    if (!bible.importStatus || !bible.onImportStatus) return undefined
    let active = true
    let latest = -1
    const apply = (next: BibleImportStatus): void => {
      if (!active || next.revision < latest) return
      latest = next.revision
      setStatus(next)
    }
    const unsubscribe = bible.onImportStatus(apply)
    bible.importStatus().then(apply).catch(() => undefined)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return status
}
