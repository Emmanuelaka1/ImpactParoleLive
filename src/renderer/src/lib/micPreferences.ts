import { useCallback, useEffect, useState } from 'react'

/**
 * Préférences micro choisies dans IA Audio et réutilisées par la Captation.
 * Persistées en localStorage (`ipl.audio.*`) ; un stockage indisponible ne bloque rien.
 */
export interface MicPreferences {
  /** '' = micro par défaut du système. */
  deviceId: string
  echoCancellation: boolean
  noiseSuppression: boolean
  autoGainControl: boolean
}

export const MIC_STORAGE_KEYS = {
  deviceId: 'ipl.audio.inputDeviceId',
  echoCancellation: 'ipl.audio.echoCancellation',
  noiseSuppression: 'ipl.audio.noiseSuppression',
  autoGainControl: 'ipl.audio.autoGainControl'
} as const

function storedString(key: string): string {
  try { return localStorage.getItem(key) ?? '' } catch { return '' }
}

function storedBool(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key)
    return value == null ? fallback : value === '1'
  } catch {
    return fallback
  }
}

export function readMicPreferences(): MicPreferences {
  return {
    deviceId: storedString(MIC_STORAGE_KEYS.deviceId),
    echoCancellation: storedBool(MIC_STORAGE_KEYS.echoCancellation, true),
    noiseSuppression: storedBool(MIC_STORAGE_KEYS.noiseSuppression, true),
    autoGainControl: storedBool(MIC_STORAGE_KEYS.autoGainControl, true)
  }
}

export function writeMicPreferences(preferences: MicPreferences): void {
  try {
    localStorage.setItem(MIC_STORAGE_KEYS.deviceId, preferences.deviceId)
    localStorage.setItem(MIC_STORAGE_KEYS.echoCancellation, preferences.echoCancellation ? '1' : '0')
    localStorage.setItem(MIC_STORAGE_KEYS.noiseSuppression, preferences.noiseSuppression ? '1' : '0')
    localStorage.setItem(MIC_STORAGE_KEYS.autoGainControl, preferences.autoGainControl ? '1' : '0')
  } catch { /* ignore */ }
}

/** Contraintes de transcription : le micro choisi est exigé, avec ses traitements. */
export function micConstraints(preferences: MicPreferences): MediaTrackConstraints {
  return {
    ...(preferences.deviceId ? { deviceId: { exact: preferences.deviceId } } : {}),
    echoCancellation: preferences.echoCancellation,
    noiseSuppression: preferences.noiseSuppression,
    autoGainControl: preferences.autoGainControl
  }
}

/**
 * Contraintes d'enregistrement brut : le micro choisi est seulement préféré
 * (repli sur le micro par défaut s'il a disparu), sans traitement imposé.
 */
export function preferredMicConstraints(preferences = readMicPreferences()): MediaTrackConstraints | true {
  return preferences.deviceId ? { deviceId: { ideal: preferences.deviceId } } : true
}

/** État React des préférences micro, enregistré à chaque modification. */
export function useMicPreferences(): [MicPreferences, (patch: Partial<MicPreferences>) => void] {
  const [preferences, setPreferences] = useState(readMicPreferences)
  useEffect(() => { writeMicPreferences(preferences) }, [preferences])
  const update = useCallback((patch: Partial<MicPreferences>): void => {
    setPreferences((current) => ({ ...current, ...patch }))
  }, [])
  return [preferences, update]
}
