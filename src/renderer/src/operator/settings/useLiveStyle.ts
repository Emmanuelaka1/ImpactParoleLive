import { useCallback, useEffect, useRef, useState } from 'react'

export type LiveStyleStatus = 'idle' | 'saving' | 'saved'

/**
 * Réglage de style appliqué en direct (référence biblique, horloge et minuteurs) : chaque
 * changement est normalisé et montré aussitôt dans la régie (`publish`), puis, après un court
 * anti-rebond (curseur, pipette), relayé aux sorties (`apply`) et enregistré (`save`).
 *
 * Enregistrement immédiat plutôt que via « Enregistrer les paramètres » : un style vu sur les
 * écrans mais perdu à la relance serait trompeur. Quitter l'écran pendant l'anti-rebond n'abandonne
 * pas le dernier réglage ; un échec dépassé par un réglage plus récent n'est plus signalé.
 */
export function useLiveStyle<T extends object>({ initial, normalize, publish, apply, save, formatError, delay }: {
  initial: unknown
  normalize: (value: unknown) => T
  publish: (style: T) => unknown
  apply: (style: T) => Promise<unknown>
  save: (style: T) => Promise<unknown>
  /** Message d'erreur affiché (traduit) à partir du message technique. */
  formatError: (message: string) => string
  delay: number
}): {
  style: T
  status: LiveStyleStatus
  error: string
  /** Applique un style complet ; `immediate` saute l'anti-rebond (« Rétablir »). */
  change: (next: T, immediate?: boolean) => void
} {
  const [style, setStyle] = useState<T>(() => normalize(initial))
  const [status, setStatus] = useState<LiveStyleStatus>('idle')
  const [error, setError] = useState('')
  const pending = useRef<T | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const mounted = useRef(true)
  const revision = useRef(0)
  // Dernières fonctions reçues : l'envoi différé n'est pas recréé à chaque rendu (langue, props).
  const handlers = useRef({ apply, save, formatError })
  handlers.current = { apply, save, formatError }

  // Relais aux sorties puis enregistrement du dernier style demandé.
  const commit = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current)
    timer.current = undefined
    const next = pending.current
    if (!next) return
    pending.current = null
    const current = ++revision.current
    try {
      // Les deux sont tentés : une sortie fermée n'empêche pas d'enregistrer, et inversement.
      const results = await Promise.allSettled([handlers.current.apply(next), handlers.current.save(next)])
      const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (failure) throw failure.reason
      if (mounted.current && current === revision.current) {
        setError('')
        setStatus('saved')
      }
    } catch (reason) {
      // Un échec dépassé par un réglage plus récent n'est plus pertinent.
      if (!mounted.current || current !== revision.current) return
      setStatus('idle')
      setError(handlers.current.formatError(reason instanceof Error ? reason.message : String(reason)))
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      // Quitter l'écran pendant l'anti-rebond n'abandonne pas le dernier réglage.
      if (pending.current) void commit()
    }
  }, [commit])

  const change = (next: T, immediate = false): void => {
    const normalized = normalize(next)
    setStyle(normalized)
    setError('')
    setStatus('saving')
    // Régie aussitôt ; sorties et réglages après l'anti-rebond.
    publish(normalized)
    // Un enregistrement encore en vol est dépassé dès ce réglage : son résultat n'affiche plus rien.
    revision.current++
    pending.current = normalized
    clearTimeout(timer.current)
    if (immediate) void commit()
    else timer.current = setTimeout(() => { void commit() }, delay)
  }

  return { style, status, error, change }
}
