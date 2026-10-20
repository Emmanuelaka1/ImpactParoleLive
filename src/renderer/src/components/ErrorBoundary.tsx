import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Rendu de repli ; reçoit `reset` pour retenter le rendu des enfants. */
  fallback: ReactNode | ((reset: () => void) => ReactNode)
  /** Une nouvelle valeur après une erreur retente le rendu (ex. prochain contenu reçu). */
  resetKey?: unknown
}

/**
 * Frontière d'erreur générique : une exception de rendu remplace ce sous-arbre par `fallback`
 * au lieu de démonter toute la fenêtre. L'erreur est journalisée avec la pile des composants.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps, prevState: { failed: boolean }): void {
    // Seulement une fois le repli affiché : la valeur qui a provoqué l'erreur ne relance rien.
    if (prevState.failed && this.state.failed && prevProps.resetKey !== this.props.resetKey) this.reset()
  }

  reset = (): void => {
    this.setState({ failed: false })
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    const { fallback } = this.props
    return typeof fallback === 'function' ? fallback(this.reset) : fallback
  }
}
