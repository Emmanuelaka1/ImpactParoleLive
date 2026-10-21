import { useContext } from 'react'
import type { AiImageResult } from '@shared/types'
import { LangContext, useT } from '@/lib/i18n'
import { formatDateTime } from '@/lib/dateTime'
import { styleLabel } from './helpers'

/** Historique des visuels générés ou composés ; un clic sélectionne le visuel. */
export default function VisualHistory({
  gallery,
  loading,
  selectedId,
  busy,
  onSelect
}: {
  gallery: AiImageResult[]
  loading: boolean
  selectedId: string | undefined
  busy: boolean
  onSelect: (visual: AiImageResult) => void
}): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  return (
    <>
      <div className="visual-history-head"><h3>{t('visual.history')}</h3><span className="badge">{gallery.length}</span></div>
      {loading ? <p role="status" className="empty">{t('visual.loading')}</p>
        : gallery.length === 0 ? <p className="empty">{t('visual.noHistory')}</p>
          : (
            <div className="visual-history" role="group" aria-label={t('visual.history')}>
              {gallery.map((visual) => (
                <button
                  key={visual.id ?? visual.src}
                  className={`visual-history-item${selectedId === visual.id ? ' on' : ''}`}
                  aria-pressed={selectedId === visual.id}
                  onClick={() => onSelect(visual)}
                  disabled={busy}
                >
                  {visual.missing ? <i aria-hidden="true" className="ti ti-photo-off" /> : <img src={visual.src} alt="" />}
                  <span>
                    <strong>{visual.prompt}</strong>
                    <small>{styleLabel(t, visual.style)} · {visual.ratio} · {visual.model}</small>
                    <small>
                      {visual.createdAt ? formatDateTime(visual.createdAt, lang) : ''}{visual.missing ? ` · ${t('visual.missing')}` : ''}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          )}
    </>
  )
}
