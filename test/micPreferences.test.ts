// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import {
  MIC_STORAGE_KEYS,
  micConstraints,
  preferredMicConstraints,
  readMicPreferences,
  useMicPreferences
} from '@/lib/micPreferences'

/** Stockage en mémoire : le localStorage global de Node n'est pas utilisable ici. */
function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, String(value)) },
    removeItem: (key: string) => { values.delete(key) },
    clear: () => values.clear()
  }
}

describe('préférences micro', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()) })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lit les valeurs par défaut puis les valeurs enregistrées', () => {
    expect(readMicPreferences()).toEqual({ deviceId: '', echoCancellation: true, noiseSuppression: true, autoGainControl: true })
    localStorage.setItem(MIC_STORAGE_KEYS.deviceId, 'usb-1')
    localStorage.setItem(MIC_STORAGE_KEYS.noiseSuppression, '0')
    expect(readMicPreferences()).toMatchObject({ deviceId: 'usb-1', noiseSuppression: false, echoCancellation: true })
  })

  it('résiste à un stockage indisponible', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('bloqué') } })
    expect(readMicPreferences()).toMatchObject({ deviceId: '', echoCancellation: true })
  })

  it('exige le micro choisi pour la transcription mais le préfère seulement pour l’enregistrement', () => {
    const preferences = { deviceId: 'usb-1', echoCancellation: false, noiseSuppression: true, autoGainControl: true }
    expect(micConstraints(preferences)).toEqual({
      deviceId: { exact: 'usb-1' },
      echoCancellation: false,
      noiseSuppression: true,
      autoGainControl: true
    })
    expect(micConstraints({ ...preferences, deviceId: '' })).not.toHaveProperty('deviceId')
    expect(preferredMicConstraints(preferences)).toEqual({ deviceId: { ideal: 'usb-1' } })
    expect(preferredMicConstraints({ ...preferences, deviceId: '' })).toBe(true)
  })

  it('enregistre chaque modification faite via le hook', () => {
    const { result } = renderHook(() => useMicPreferences())
    act(() => result.current[1]({ deviceId: 'usb-2', autoGainControl: false }))
    expect(result.current[0]).toMatchObject({ deviceId: 'usb-2', autoGainControl: false })
    expect(localStorage.getItem(MIC_STORAGE_KEYS.deviceId)).toBe('usb-2')
    expect(localStorage.getItem(MIC_STORAGE_KEYS.autoGainControl)).toBe('0')
  })
})
