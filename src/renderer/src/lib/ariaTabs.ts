import type { KeyboardEvent } from 'react'

/** Onglet visé par une touche dans un tablist horizontal (flèches, Début, Fin), sinon null. */
export function tabFromKey<T extends string>(key: string, tabs: readonly T[], current: T): T | null {
  if (!tabs.length) return null
  const index = Math.max(0, tabs.indexOf(current))
  if (key === 'ArrowRight') return tabs[(index + 1) % tabs.length]
  if (key === 'ArrowLeft') return tabs[(index - 1 + tabs.length) % tabs.length]
  if (key === 'Home') return tabs[0]
  if (key === 'End') return tabs[tabs.length - 1]
  return null
}

/**
 * Gestionnaire onKeyDown d'un role="tablist" : active l'onglet visé et lui donne
 * le focus (motif ARIA « activation automatique », un seul onglet tabulable).
 */
export function tabListKeyDown<T extends string>(
  tabs: readonly T[],
  current: T,
  select: (tab: T) => void,
  idOf: (tab: T) => string
): (event: KeyboardEvent<HTMLElement>) => void {
  return (event) => {
    const next = tabFromKey(event.key, tabs, current)
    if (!next || next === current) return
    event.preventDefault()
    select(next)
    document.getElementById(idOf(next))?.focus()
  }
}
