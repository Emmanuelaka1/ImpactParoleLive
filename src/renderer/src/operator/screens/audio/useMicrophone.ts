import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import { createLevelMeter, type LevelMeter } from '@/lib/levelMeter'
import { micConstraints, useMicPreferences, type MicPreferences } from '@/lib/micPreferences'
import type { MicStatus } from './helpers'

export interface AudioInputDevice {
  deviceId: string
  label: string
}

export interface Microphone {
  /** Micro choisi et traitements (persistés en localStorage). */
  prefs: MicPreferences
  updatePrefs: (patch: Partial<MicPreferences>) => void
  inputs: AudioInputDevice[]
  status: MicStatus
  error: string
  testing: boolean
  /** Niveau affiché (0–100), alimenté par le test, l'enregistrement ou le direct. */
  level: number
  setLevel: (level: number) => void
  /** Relit la liste des micros, après une demande d'autorisation si `requestPermission`. */
  refresh: (requestPermission: boolean) => Promise<void>
  /** Un flux de capture vient d'être accordé : micro prêt, liste relue (libellés visibles). */
  granted: () => void
  startTest: () => Promise<void>
  stopTest: () => void
  /** Vumètre d'une capture en cours (accessoire : son échec n'arrête pas la capture). */
  startRecordingMeter: (stream: MediaStream) => void
  stopRecordingMeter: () => void
}

/**
 * Micro de l'écran IA Audio : périphériques disponibles, autorisation, test avec
 * vumètre et niveau partagé par les captures. Le test est arrêté à la fermeture.
 */
export function useMicrophone(): Microphone {
  const t = useT()
  const [inputs, setInputs] = useState<AudioInputDevice[]>([])
  const [prefs, updatePrefs] = useMicPreferences()
  const [status, setStatus] = useState<MicStatus>('unknown')
  const [error, setError] = useState('')
  const [testing, setTesting] = useState(false)
  const [level, setLevel] = useState(0)
  const selectedMicRef = useRef(prefs.deviceId)
  const meterStream = useRef<MediaStream | null>(null)
  const testMeter = useRef<LevelMeter | null>(null)
  const recordingMeter = useRef<LevelMeter | null>(null)
  const testAttempt = useRef(0)
  const mounted = useRef(true)

  useEffect(() => { selectedMicRef.current = prefs.deviceId }, [prefs.deviceId])

  useEffect(() => {
    void refresh(false)
    const devices = navigator.mediaDevices
    const onDeviceChange = (): void => { void refresh(false) }
    devices?.addEventListener?.('devicechange', onDeviceChange)
    return () => devices?.removeEventListener?.('devicechange', onDeviceChange)
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopTest()
    }
  }, [])

  async function refresh(requestPermission: boolean): Promise<void> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setStatus('unsupported')
      setError(t('audio.micUnsupported'))
      return
    }
    setError('')
    try {
      if (requestPermission) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        stream.getTracks().forEach((track) => track.stop())
      }
      const devices = await navigator.mediaDevices.enumerateDevices()
      const audioDevices = devices.filter((device) => device.kind === 'audioinput')
      // Sans autorisation, le navigateur masque les libellés : le statut se déduit des
      // libellés bruts, pas des noms de repli traduits affichés ci-dessous.
      const labelled = audioDevices.some((device) => device.label.trim() !== '')
      const nextInputs = audioDevices.map((device, i) => ({
        deviceId: device.deviceId,
        label: device.label || `${t('audio.microphone')} ${i + 1}`
      }))
      setInputs(nextInputs)
      const currentSelected = selectedMicRef.current
      if (currentSelected && !nextInputs.some((device) => device.deviceId === currentSelected)) updatePrefs({ deviceId: '' })
      if (!nextInputs.length) {
        setStatus('blocked')
        setError(t('audio.micNoInput'))
      } else {
        setStatus(labelled ? 'ready' : 'unknown')
      }
    } catch (e) {
      setStatus('blocked')
      setError((e as Error).message || t('audio.micBlocked'))
    }
  }

  const granted = (): void => {
    setStatus('ready')
    void refresh(false)
  }

  function stopRecordingMeter(): void {
    recordingMeter.current?.stop()
    recordingMeter.current = null
    setLevel(0)
  }

  function startRecordingMeter(stream: MediaStream): void {
    stopRecordingMeter()
    try {
      recordingMeter.current = createLevelMeter(stream, setLevel)
    } catch {
      // Le vumètre est accessoire : l'enregistrement continue sans lui.
      recordingMeter.current = null
    }
  }

  function stopTest(): void {
    testAttempt.current += 1
    testMeter.current?.stop()
    testMeter.current = null
    meterStream.current?.getTracks().forEach((track) => track.stop())
    meterStream.current = null
    setTesting(false)
    setLevel(0)
  }

  const startTest = async (): Promise<void> => {
    if (!mounted.current) return
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unsupported')
      setError(t('audio.micUnsupported'))
      return
    }
    stopTest()
    const attempt = testAttempt.current
    setError('')
    let stream: MediaStream | null = null
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(prefs) })
      if (!mounted.current || attempt !== testAttempt.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      // Le flux est enregistré avant la construction du vumètre : un échec le ferme aussi
      // (createLevelMeter ferme lui-même son AudioContext partiellement initialisé).
      meterStream.current = stream
      setStatus('ready')
      setTesting(true)
      const meter = createLevelMeter(stream, setLevel)
      if (!meter) throw new Error(t('audio.micUnsupported'))
      testMeter.current = meter
      void refresh(false)
    } catch (e) {
      if (!mounted.current || attempt !== testAttempt.current) {
        stream?.getTracks().forEach((track) => track.stop())
        return
      }
      setStatus('blocked')
      setError((e as Error).message || t('audio.micBlocked'))
      stopTest()
    }
  }

  return {
    prefs,
    updatePrefs,
    inputs,
    status,
    error,
    testing,
    level,
    setLevel,
    refresh,
    granted,
    startTest,
    stopTest,
    startRecordingMeter,
    stopRecordingMeter
  }
}
