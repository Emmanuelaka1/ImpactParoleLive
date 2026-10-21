import { useContext } from 'react'
import type { AiImageResult } from '@shared/types'
import { LangContext, useT } from '@/lib/i18n'
import { formatDateTime } from '@/lib/dateTime'

/**
 * Visuel sélectionné hors composition : origine (modèle, copie, images sources et
 * leurs droits), actions (composer, retoucher, aperçu, déroulé, projection) et
 * archivage soumis à confirmation.
 */
export default function VisualActions({
  selected,
  busy,
  configured,
  confirmingArchive,
  onCompose,
  onRetouch,
  onShow,
  onAddToPlan,
  onAskArchive,
  onCancelArchive,
  onArchive
}: {
  selected: AiImageResult
  busy: boolean
  /** OpenAI est configuré : la retouche IA est proposée. */
  configured: boolean
  confirmingArchive: boolean
  onCompose: () => void
  onRetouch: () => void
  /** Aperçu (false) ou projection directe (true). */
  onShow: (project: boolean) => void
  onAddToPlan: () => void
  onAskArchive: () => void
  onCancelArchive: () => void
  onArchive: () => void
}): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  return (
    <>
      <p className="pcap">
        {selected.createdAt ? formatDateTime(selected.createdAt, lang) : ''} · {selected.model}{selected.parentId ? ` · ${t('visual.copy')}` : ''}
      </p>
      {!!selected.inputs?.length && (
        <div className="hintline visual-source-list">
          <strong>{t('visual.sources')}</strong>
          {selected.inputs.map((input, index) => (
            <div key={`${input.mediaId}-${input.role}-${index}`}>
              {input.title} ({t(`visual.role.${input.role}`)}) · {input.usageRights || t('visual.unspecifiedRights')}
            </div>
          ))}
        </div>
      )}
      <div className="acts visual-actions">
        <button className="btn" disabled={busy || selected.missing} onClick={onCompose}>
          <i aria-hidden="true" className="ti ti-adjustments" />{t('visual.compose')}
        </button>
        {configured && (
          <button className="btn" disabled={busy || selected.missing || !selected.mediaId} onClick={onRetouch}>
            <i aria-hidden="true" className="ti ti-wand" />{t('visual.retouch')}
          </button>
        )}
        <button
          className="btn icon-only"
          title={t('core.preview')}
          aria-label={t('core.preview')}
          disabled={busy || selected.missing}
          onClick={() => onShow(false)}
        >
          <i aria-hidden="true" className="ti ti-eye" />
        </button>
        <button
          className="btn icon-only"
          title={t('core.addToPlan')}
          aria-label={t('core.addToPlan')}
          disabled={busy || selected.missing}
          onClick={onAddToPlan}
        >
          <i aria-hidden="true" className="ti ti-list-check" />
        </button>
        <button
          className="btn primary icon-only"
          title={t('core.project')}
          aria-label={t('core.project')}
          disabled={busy || selected.missing}
          onClick={() => onShow(true)}
        >
          <i aria-hidden="true" className="ti ti-device-tv" />
        </button>
        <button className="btn" disabled={busy || !selected.id} onClick={onAskArchive}>{t('visual.archive')}</button>
      </div>
      {confirmingArchive && (
        <div className="visual-confirm" role="group" aria-label={t('visual.archiveConfirm')}>
          <p>{t('visual.archiveHint')}</p>
          <button className="btn" disabled={busy} onClick={onCancelArchive}>{t('core.cancel')}</button>
          <button className="btn" disabled={busy} onClick={onArchive}>{t('visual.confirmArchive')}</button>
        </div>
      )}
    </>
  )
}
