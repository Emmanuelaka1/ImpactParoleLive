import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

export interface AiAudioStatus {
  /** Clé OpenAI présente : enregistrement OpenAI et direct Realtime proposés. */
  configured: boolean
  transcriptionModel: string
  realtimeModel: string
}

/** Statut du service IA lu à l'ouverture ; un échec est remonté par `onError`. */
export function useAiAudioStatus(onError: (message: string) => void): AiAudioStatus {
  const [configured, setConfigured] = useState(false)
  const [transcriptionModel, setTranscriptionModel] = useState('browser-only')
  const [realtimeModel, setRealtimeModel] = useState('browser-only')

  useEffect(() => {
    let active = true
    void api.ai.status()
      .then((status) => {
        setConfigured(status.configured)
        setTranscriptionModel(status.transcriptionModel)
        setRealtimeModel(status.realtimeTranscriptionModel)
      })
      .catch((error) => { if (active) onError((error as Error).message) })
    return () => { active = false }
  }, [])

  return { configured, transcriptionModel, realtimeModel }
}
