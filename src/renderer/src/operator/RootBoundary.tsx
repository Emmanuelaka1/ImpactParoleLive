import type { ReactNode } from 'react'
import { toLang, translate } from '@/lib/i18n'
import { ErrorBoundary } from '@/components/ErrorBoundary'

/**
 * Repli de la console : les fenêtres de sortie restent affichées, seule la régie est rechargée.
 * La régie (et son LangContext) n'est plus montée : la langue est relue sur `<html lang>`,
 * que la régie tient à jour.
 */
function ConsoleCrash(): JSX.Element {
  const lang = toLang(document.documentElement.lang)
  const t = (key: string): string => translate(lang, key)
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
