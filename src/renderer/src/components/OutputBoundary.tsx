import { useEffect, useState, type ReactNode } from 'react'
import { api } from '@/lib/api'
import { ErrorBoundary } from './ErrorBoundary'

/**
 * Frontière d'une fenêtre de sortie (salle, miroirs, retour pasteur) : un contenu inattendu
 * affiche un écran noir sobre au lieu d'éteindre la fenêtre, puis le prochain contenu reçu
 * retente le rendu (le preload rejoue le dernier état au réabonnement).
 */
export function OutputBoundary({ children, target }: { children: ReactNode; target: 'projection' | 'return' }): JSX.Element {
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const next = (): void => setRevision((value) => value + 1)
    const offUpdate = api.projection.onUpdate(next)
    const offContent = target === 'return' ? api.returnScreen.onContent(next) : undefined
    return () => {
      offUpdate()
      offContent?.()
    }
  }, [target])
  const fallback = target === 'return'
    ? <div className="rscreen black" style={{ background: '#000' }} />
    : <div className="pscreen black" />
  return <ErrorBoundary resetKey={revision} fallback={fallback}>{children}</ErrorBoundary>
}
