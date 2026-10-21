import { useT } from '@/lib/i18n'
import type { RealtimeLatencySummary } from '@/lib/realtimeLatency'
import { realtimeIssueText, speechErrorText } from './helpers'
import type { AiAudioStatus } from './useAiAudioStatus'
import type { CloudTranscription } from './useCloudTranscription'
import type { RealtimeSession } from './useRealtimeSession'
import type { SpeechRecognition } from './useSpeechRecognition'

/**
 * Sources de transcription (direct Realtime, enregistrement OpenAI, écoute du
 * navigateur), leurs états et erreurs, puis les mesures de latence du direct.
 */
export default function CaptureSources({
  ai,
  speech,
  cloud,
  cloudError,
  realtime,
  latency,
  onStartCloud,
  onStartRealtime
}: {
  ai: AiAudioStatus
  speech: SpeechRecognition
  cloud: CloudTranscription
  /** Dernière erreur OpenAI (statut du service ou enregistrement). */
  cloudError: string
  realtime: RealtimeSession
  latency: RealtimeLatencySummary
  onStartCloud: () => void
  onStartRealtime: () => void
}): JSX.Element {
  const t = useT()
  const { listening, error: speechError } = speech
  const cloudLocked = cloud.recording || cloud.opening || cloud.busy
  return (
    <>
      <div className="audio-capture-actions">
        {ai.configured ? (
          <>
            {realtime.busy
              ? <button className="btn primary" onClick={realtime.stop}><i aria-hidden="true" className="ti ti-player-stop" /> {t('audio.realtimeStop')}</button>
              : (
                <button
                  className="btn primary"
                  onClick={onStartRealtime}
                  disabled={!realtime.supported || cloudLocked}
                  title={!realtime.supported ? t('audio.realtimeUnsupported') : undefined}
                >
                  <i aria-hidden="true" className="ti ti-broadcast" /> {t('audio.realtimeStart')}
                </button>
              )}
            {cloud.recording
              ? <button className="btn" onClick={cloud.stop}><i aria-hidden="true" className="ti ti-player-stop" /> {t('audio.stopOpenAI')}</button>
              : (
                <button className="btn" onClick={onStartCloud} disabled={cloud.opening || cloud.busy || realtime.busy}>
                  <i aria-hidden="true" className="ti ti-cloud-upload" /> {cloud.busy ? t('audio.transcribing') : t('audio.recordOpenAI')}
                </button>
              )}
          </>
        ) : (
          <span className="hint">{t('audio.openaiMissing')}</span>
        )}
        {speech.supported ? (
          listening
            ? <button className="btn primary" onClick={speech.stop}><i aria-hidden="true" className="ti ti-player-stop" /> {t('audio.stop')}</button>
            : <button className="btn" onClick={speech.start} disabled={realtime.busy}><i aria-hidden="true" className="ti ti-microphone" /> {t('audio.listen')}</button>
        ) : (
          <span className="hint">{t('audio.noSpeech')}</span>
        )}
      </div>
      {listening && <div className="flashline"><span className="rec-dot" /> {t('audio.listening')}</div>}
      {/* Le repli automatique sur OpenAI rend l'échec réseau de Web Speech sans objet. */}
      {speechError && !(speechError === 'network' && cloud.recording) && (
        <div className="flashline warn" role="alert">
          <i aria-hidden="true" className="ti ti-alert-circle" /> {t('audio.browserSpeechError')} {speechErrorText(t, speechError)}. {t('audio.browserSpeechFallback')}
        </div>
      )}
      {cloud.recording && <div className="flashline"><span className="rec-dot" /> {t('audio.openaiRecording')} · {ai.transcriptionModel}</div>}
      {cloud.busy && <div className="flashline"><i aria-hidden="true" className="ti ti-loader-2" /> {t('audio.transcribing')} · {ai.transcriptionModel}</div>}
      {cloudError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {cloudError}</div>}
      {realtime.state === 'connecting' && (
        <div className="flashline"><i aria-hidden="true" className="ti ti-loader-2" /> {t('audio.realtimeConnecting')} · {ai.realtimeModel}</div>
      )}
      {realtime.state === 'live' && <div className="flashline success"><span className="rec-dot" /> {t('audio.realtimeLive')} · {ai.realtimeModel}</div>}
      {realtime.error && (
        <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {realtimeIssueText(t, realtime.error)}</div>
      )}
      {(realtime.latency || latency.count > 0) && (
        <div className="realtime-metrics" role="group" aria-label={t('audio.latencyMetrics')}>
          <span>
            <i aria-hidden="true" className="ti ti-wave-sine" /> {t('audio.transcriptionLatency')} <strong>{realtime.latency?.finalMs ?? 0} ms</strong>
          </span>
          <span>
            <i aria-hidden="true" className="ti ti-bolt" /> {t('audio.suggestionP95')} <strong>{latency.count ? `${latency.p95} ms` : '—'}</strong>
          </span>
          <span className={latency.targetMet ? 'target-ok' : 'target-pending'}>
            <i aria-hidden="true" className={latency.targetMet ? 'ti ti-circle-check' : 'ti ti-progress'} />
            {latency.targetMet ? t('audio.targetMet') : t('audio.targetPending')}
          </span>
        </div>
      )}
    </>
  )
}
