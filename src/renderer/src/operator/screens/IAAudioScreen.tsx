import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { summarizeRealtimeLatencies } from '@/lib/realtimeLatency'
import { micConstraints } from '@/lib/micPreferences'
import type { Stage } from '../stage'
import CaptureSources from './audio/CaptureSources'
import MicPanel from './audio/MicPanel'
import ResultsPanel from './audio/ResultsPanel'
import TranscriptPanel from './audio/TranscriptPanel'
import { normalizeSpaces } from './audio/helpers'
import { useAiAudioStatus } from './audio/useAiAudioStatus'
import { useAudioSuggestions } from './audio/useAudioSuggestions'
import { useCloudTranscription } from './audio/useCloudTranscription'
import { useMicrophone } from './audio/useMicrophone'
import { useRealtimeSession } from './audio/useRealtimeSession'
import { useSpeechRecognition } from './audio/useSpeechRecognition'

/**
 * Module IA audio (§7) — transcription en direct (Web Speech API si disponible, sinon saisie manuelle)
 * + détection de références bibliques. Le texte projeté provient **toujours** de la Bible embarquée
 * (récupéré par la recherche), jamais inventé (§7.6), et requiert une **validation humaine** (§7.5).
 */
export default function IAAudioScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [transcript, setTranscript] = useState('')
  // Ligne d'erreur OpenAI : statut du service ou enregistrement (effacée à chaque nouvel essai).
  const [cloudError, setCloudError] = useState('')
  const ai = useAiAudioStatus(setCloudError)
  const suggestions = useAudioSuggestions(transcript, stage)
  const mic = useMicrophone()
  const constraints = micConstraints(mic.prefs)

  const appendTranscript = (text: string): void => {
    const clean = normalizeSpaces(text)
    if (!clean) return
    setTranscript((prev) => normalizeSpaces(`${prev} ${clean}`))
  }

  const realtime = useRealtimeSession({
    aiConfigured: ai.configured,
    micConstraints: constraints,
    onMicGranted: mic.granted,
    onLevel: mic.setLevel,
    onText: appendTranscript,
    onSpeechEnd: suggestions.markSpeechEnd
  })
  const cloud = useCloudTranscription({
    aiConfigured: ai.configured,
    micConstraints: constraints,
    onMicGranted: mic.granted,
    startMeter: mic.startRecordingMeter,
    stopMeter: mic.stopRecordingMeter,
    onText: appendTranscript,
    setError: setCloudError
  })

  // Une seule capture tient le micro : enregistrement OpenAI, direct Realtime et test
  // s'excluent (le verrou de l'enregistrement couvre aussi la demande d'autorisation).
  const startCloudRecording = async (): Promise<void> => {
    if (realtime.busy) return
    await cloud.start()
  }
  const startRealtime = async (): Promise<void> => {
    if (cloud.isCapturing()) return
    await realtime.start()
  }
  const startMicTest = async (): Promise<void> => {
    if (cloud.isCapturing()) return
    await mic.startTest()
  }

  const speech = useSpeechRecognition({
    onText: (text) => setTranscript((prev) => `${prev} ${text}`.trim()),
    // Electron peut exposer Web Speech sans service réseau utilisable : bascule sur OpenAI.
    onNetworkError: () => {
      if (ai.configured && !cloud.recording && !cloud.busy) void startCloudRecording()
    }
  })

  return (
    <div className="grid2 audio-screen">
      <div className="card audio-input-card">
        <div className="ch audio-input-head"><span><i aria-hidden="true" className="ti ti-microphone" /> {t('audio.title')}</span></div>
        <CaptureSources
          ai={ai}
          speech={speech}
          cloud={cloud}
          cloudError={cloudError}
          realtime={realtime}
          latency={summarizeRealtimeLatencies(suggestions.latencies)}
          onStartCloud={() => void startCloudRecording()}
          onStartRealtime={() => void startRealtime()}
        />
        <MicPanel
          mic={mic}
          captureBusy={cloud.recording || cloud.opening || realtime.busy}
          onStartTest={() => void startMicTest()}
        />
        <p className="pcap"><i aria-hidden="true" className="ti ti-info-circle" /> {t('audio.micScope')}</p>
        <TranscriptPanel transcript={transcript} partial={realtime.partial} onChange={setTranscript} />
        <p className="pcap"><i aria-hidden="true" className="ti ti-shield-check" /> {t('audio.safety')}</p>
      </div>

      <ResultsPanel suggestions={suggestions} />
    </div>
  )
}
