import type { BibleImportStatus } from '@shared/types'
import { bibleImportPercent } from '@/lib/bibleImport'
import { useT } from '@/lib/i18n'

/**
 * Bandeau de l'écran Bible pendant la préparation des Bibles embarquées (premier lancement).
 * Seul le titre est annoncé aux lecteurs d'écran ; l'avancement reste consultable sur la barre.
 */
export default function BibleImportBanner({ status }: { status: BibleImportStatus }): JSX.Element | null {
  const t = useT()
  if (status.state === 'done') return null
  if (status.state === 'error') {
    return (
      <div className="hintline danger bible-import-error" role="alert">
        <i className="ti ti-alert-triangle" aria-hidden="true" /> {t('bible.importError')}
      </div>
    )
  }
  const percent = bibleImportPercent(status)
  return (
    <div className="bible-import">
      <div className="bible-import-head">
        <i className="ti ti-loader-2 spin" aria-hidden="true" />
        <strong role="status">{t('bible.importing')}</strong>
        <span className="bible-import-count">
          {t('bible.importProgress', { done: status.done, total: status.total })}
          {status.current && <> · {t('bible.importCurrent', { code: status.current })}</>}
        </span>
      </div>
      <div
        className="bible-import-bar"
        role="progressbar"
        aria-label={t('bible.importing')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="bible-import-hint">{t('bible.importHint')}</div>
    </div>
  )
}
