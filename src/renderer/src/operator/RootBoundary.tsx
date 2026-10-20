import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n'
import { ErrorBoundary } from '@/components/ErrorBoundary'

/** Repli de la console : les fenêtres de sortie restent affichées, seule la régie est rechargée. */
function ConsoleCrash(): JSX.Element {
  const t = useT()
  return (
    <div className="card console-crash" role="alert">
      <p className="empty">{t('app.crashTitle')}</p>
      <p className="hlhint">{t('app.crashHint')}</p>
      <button type="button" className="btn primary" onClick={() => window.location.reload()}>
        <i className="ti ti-refresh" aria-hidden="true" /> {t('app.reload')}
      </button>
    </div>
  )
}

/** Frontière racine de la console opérateur : une erreur de rendu n'affiche plus une régie blanche. */
export function RootBoundary({ children }: { children: ReactNode }): JSX.Element {
  return <ErrorBoundary fallback={<ConsoleCrash />}>{children}</ErrorBoundary>
}
