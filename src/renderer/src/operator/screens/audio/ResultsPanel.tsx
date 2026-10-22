import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { tabListKeyDown } from '@/lib/ariaTabs'
import EmptyState from '../../EmptyState'
import AudioHitCard from './AudioHitCard'
import type { AudioSuggestions } from './useAudioSuggestions'

const RESULT_VIEWS = ['suggestions', 'history'] as const
type ResultView = typeof RESULT_VIEWS[number]

/** Suggestions de la session : chacune peut être prévisualisée, ajoutée au déroulé, ignorée ou projetée. */
function SuggestionsPanel({ suggestions }: { suggestions: AudioSuggestions }): JSX.Element {
  const t = useT()
  if (suggestions.hits.length === 0) {
    return <EmptyState icon="ti-book-2" title={t('audio.noneTitle')} description={t('audio.noneHint')} fill />
  }
  return (
    <div className="audio-result-list">
      {suggestions.hits.map((h) => (
        <AudioHitCard
          key={h.id}
          hit={h}
          variant="suggestion"
          onPreview={suggestions.preview}
          onQueue={(hit) => void suggestions.queue(hit)}
          onIgnore={(hit) => void suggestions.ignore(hit)}
          onProject={suggestions.project}
        />
      ))}
    </div>
  )
}

/** Historique enregistré (100 dernières suggestions), avec la transcription d'origine. */
function HistoryPanel({ suggestions }: { suggestions: AudioSuggestions }): JSX.Element {
  const t = useT()
  if (suggestions.historyBusy) {
    return <div className="audio-history-loading"><i aria-hidden="true" className="ti ti-loader-2" /> {t('audio.historyLoading')}</div>
  }
  if (suggestions.history.length === 0) {
    return <EmptyState icon="ti-history" title={t('audio.historyEmptyTitle')} description={t('audio.historyEmpty')} fill />
  }
  return (
    <div className="audio-result-list audio-history-list">
      {suggestions.history.map((h) => (
        <AudioHitCard
          key={h.id}
          hit={h}
          variant="history"
          onPreview={suggestions.preview}
          onQueue={(hit) => void suggestions.queue(hit)}
          onProject={suggestions.project}
        />
      ))}
    </div>
  )
}

/** Carte des résultats : onglets ARIA Suggestions / Historique et effacement de l'historique. */
export default function ResultsPanel({ suggestions }: { suggestions: AudioSuggestions }): JSX.Element {
  const t = useT()
  const [resultView, setResultView] = useState<ResultView>('suggestions')
  const { hits, history, historyError } = suggestions
  const onResultTabKeyDown = tabListKeyDown(RESULT_VIEWS, resultView, setResultView, (view) => `audio-tab-${view}`)

  return (
    <div className="card audio-results-card">
      <div className="ch audio-results-head">
        <span><i aria-hidden="true" className="ti ti-list-search" /> {t('audio.results')}</span>
        <span className="ch-r">
          <span className="seg audio-result-tabs" role="tablist" aria-label={t('audio.results')} onKeyDown={onResultTabKeyDown}>
            {RESULT_VIEWS.map((view) => (
              <button
                key={view}
                type="button"
                role="tab"
                id={`audio-tab-${view}`}
                aria-controls={`audio-panel-${view}`}
                aria-selected={resultView === view}
                tabIndex={resultView === view ? 0 : -1}
                className={resultView === view ? 'on' : ''}
                onClick={() => setResultView(view)}
              >
                <i aria-hidden="true" className={view === 'suggestions' ? 'ti ti-sparkles' : 'ti ti-history'} />
                {' '}{t(view === 'suggestions' ? 'audio.suggestions' : 'audio.history')}
                {' '}<span className="audio-tab-count">{view === 'suggestions' ? hits.length : history.length}</span>
              </button>
            ))}
          </span>
          {resultView === 'history' && history.length > 0 && (
            <button
              type="button"
              className="btn danger icon-only"
              title={t('audio.clearHistory')}
              aria-label={t('audio.clearHistory')}
              onClick={() => void suggestions.clear()}
            >
              <i aria-hidden="true" className="ti ti-trash" />
            </button>
          )}
        </span>
      </div>

      {historyError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {historyError}</div>}

      <div className="audio-result-panel" role="tabpanel" id={`audio-panel-${resultView}`} aria-labelledby={`audio-tab-${resultView}`}>
        {resultView === 'suggestions' && <SuggestionsPanel suggestions={suggestions} />}
        {resultView === 'history' && <HistoryPanel suggestions={suggestions} />}
      </div>
    </div>
  )
}
