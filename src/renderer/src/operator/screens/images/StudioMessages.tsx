import { useT } from '@/lib/i18n'
import { LiveStatus } from '../../LiveStatus'

/**
 * Messages du studio (clés de traduction) : erreur annoncée, avec son détail technique
 * repliable et un réessai pour un chargement en échec, ou confirmation d'une action.
 */
export default function StudioMessages({
  error,
  errorDetails,
  notice,
  onRetry
}: {
  error: string
  errorDetails: string
  notice: string
  onRetry: () => void
}): JSX.Element {
  const t = useT()
  return (
    <>
      {error && (
        <div className="visual-error" role="alert">
          <div className="flashline danger">
            <i aria-hidden="true" className="ti ti-alert-triangle" /> {t(error)}
            {error === 'visual.loadError' && <button className="btn" onClick={onRetry}>{t('core.retry')}</button>}
          </div>
          {errorDetails && <details><summary>{t('visual.errorDetails')}</summary><p>{errorDetails}</p></details>}
        </div>
      )}
      <LiveStatus className="flashline success">{notice && <><i aria-hidden="true" className="ti ti-check" /> {t(notice)}</>}</LiveStatus>
    </>
  )
}
