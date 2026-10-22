import { useT } from '@/lib/i18n'
import { countWords } from './helpers'

/** Transcription éditable (saisie manuelle possible), son nombre de mots et la phrase en cours du direct. */
export default function TranscriptPanel({
  transcript,
  partial,
  onChange
}: {
  transcript: string
  /** Transcription provisoire du direct Realtime ('' = rien en cours). */
  partial: string
  onChange: (transcript: string) => void
}): JSX.Element {
  const t = useT()
  const words = countWords(transcript)
  return (
    <div className="transcript-block">
      <div className="transcript-meta">
        <label htmlFor="audio-transcript"><i aria-hidden="true" className="ti ti-wave-sine" /> {t('audio.transcript')}</label>
        <span className={words ? 'active' : ''}>{words ? `${words} ${t('audio.words')}` : t('audio.waiting')}</span>
      </div>
      <textarea
        id="audio-transcript"
        className="ftext transcript-input"
        value={transcript}
        placeholder={t('audio.placeholder')}
        onChange={(e) => onChange(e.target.value)}
      />
      {partial && <div className="realtime-partial" aria-live="polite"><i aria-hidden="true" className="ti ti-wave-sine" /> {partial}</div>}
    </div>
  )
}
