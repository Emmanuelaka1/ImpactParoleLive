import { useContext } from 'react'
import type { AudioSuggestionHistoryItem } from '@shared/types'
import { LangContext, useT } from '@/lib/i18n'
import { formatDateTime } from '@/lib/dateTime'

/** Carte commune aux onglets Suggestions et Historique (mêmes actions Aperçu, Déroulé, Projeter). */
export default function AudioHitCard({
  hit: h,
  variant,
  onPreview,
  onQueue,
  onIgnore,
  onProject
}: {
  hit: AudioSuggestionHistoryItem
  variant: 'suggestion' | 'history'
  onPreview: (hit: AudioSuggestionHistoryItem) => void
  onQueue: (hit: AudioSuggestionHistoryItem) => void
  onIgnore?: (hit: AudioSuggestionHistoryItem) => void
  onProject: (hit: AudioSuggestionHistoryItem) => void
}): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  const status = <span className={`audio-status status-${h.status}`}>{t(`audio.status.${h.status}`)}</span>
  return (
    <article className={`res ${variant === 'suggestion' ? 'audio-suggestion' : 'audio-history-item'} status-${h.status}`}>
      <div className="audio-suggestion-meta">
        <div className="r">{h.reference} — {h.versionCode}</div>
        {variant === 'suggestion' ? (
          <span className={`audio-confidence kind-${h.kind}`}>
            <i aria-hidden="true" className="ti ti-shield-check" /> {h.confidence}%
          </span>
        ) : (
          <time dateTime={h.createdAt}>{formatDateTime(h.createdAt, lang)}</time>
        )}
      </div>
      {variant === 'suggestion' ? (
        <div className="audio-evidence">
          <strong>{t(`audio.kind.${h.kind}`)}</strong>
          <span>{t('audio.matchedQuery')} « {h.matchedQuery} »</span>
        </div>
      ) : (
        <div className="audio-history-summary">
          <span className={`audio-confidence kind-${h.kind}`}>{h.confidence}%</span>
          <strong>{t(`audio.kind.${h.kind}`)}</strong>
          {status}
        </div>
      )}
      <div className="t">{h.text}</div>
      {variant === 'history' && <div className="audio-history-transcript" title={h.transcript}>{h.transcript}</div>}
      <div className="acts">
        {variant === 'suggestion' && status}
        <button className="btn icon-only" title={t('btn.preview')} aria-label={t('btn.preview')} onClick={() => onPreview(h)}>
          <i aria-hidden="true" className="ti ti-eye" />
        </button>
        <button className="btn icon-only" title={t('btn.toDeroule')} aria-label={t('btn.toDeroule')} onClick={() => onQueue(h)}>
          <i aria-hidden="true" className="ti ti-list-check" />
        </button>
        {onIgnore && (
          <button className="btn icon-only" title={t('audio.ignore')} aria-label={t('audio.ignore')} onClick={() => onIgnore(h)}>
            <i aria-hidden="true" className="ti ti-eye-off" />
          </button>
        )}
        <button className="btn primary icon-only" title={t('btn.project')} aria-label={t('btn.project')} onClick={() => onProject(h)}>
          <i aria-hidden="true" className="ti ti-device-tv" />
        </button>
      </div>
    </article>
  )
}
