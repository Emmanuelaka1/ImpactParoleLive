// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { translate } from '@/lib/i18n'
import { MIC_STORAGE_KEYS } from '@/lib/micPreferences'
import { useMicrophone } from '@/operator/screens/audio/useMicrophone'

const h = vi.hoisted(() => ({ getUserMedia: vi.fn(), enumerateDevices: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }))
const trackStop = vi.fn()
const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream

function installAudioContext(): void {
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    value: class {
      createAnalyser(): object {
        return { fftSize: 0, frequencyBinCount: 2, getByteTimeDomainData: (data: Uint8Array) => data.fill(160) }
      }
      createMediaStreamSource(): object { return { connect: vi.fn() } }
      close(): Promise<void> { return Promise.resolve() }
    }
  })
}

describe('useMicrophone — micro de l’écran IA Audio', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    h.getUserMedia.mockResolvedValue(stream)
    h.enumerateDevices.mockResolvedValue([
      { kind: 'audioinput', deviceId: 'usb', label: 'Micro USB' },
      { kind: 'videoinput', deviceId: 'cam', label: 'Caméra' }
    ])
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { ...h } })
    installAudioContext()
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)
  })

  it('liste les micros à l’ouverture et suit les branchements', async () => {
    const { result, unmount } = renderHook(() => useMicrophone())
    await waitFor(() => expect(result.current.inputs).toEqual([{ deviceId: 'usb', label: 'Micro USB' }]))
    expect(result.current.status).toBe('ready')
    expect(h.addEventListener).toHaveBeenCalledWith('devicechange', expect.any(Function))
    unmount()
    expect(h.removeEventListener).toHaveBeenCalledWith('devicechange', h.addEventListener.mock.calls[0][1])
  })

  it('nomme les micros masqués et attend l’autorisation', async () => {
    h.enumerateDevices.mockResolvedValue([{ kind: 'audioinput', deviceId: 'a', label: '' }])
    const { result } = renderHook(() => useMicrophone())
    await waitFor(() => expect(result.current.inputs).toHaveLength(1))
    expect(result.current.inputs[0].label).toBe(`${translate('fr', 'audio.microphone')} 1`)
    expect(result.current.status).toBe('unknown')

    await act(() => result.current.refresh(true))
    expect(h.getUserMedia).toHaveBeenCalledWith({ audio: true })
    expect(trackStop).toHaveBeenCalledOnce()
  })

  it('revient au micro par défaut quand le micro choisi a disparu', async () => {
    localStorage.setItem(MIC_STORAGE_KEYS.deviceId, 'debranche')
    const { result } = renderHook(() => useMicrophone())
    expect(result.current.prefs.deviceId).toBe('debranche')
    await waitFor(() => expect(result.current.prefs.deviceId).toBe(''))
  })

  it('signale l’absence de micro, un refus et un navigateur sans accès aux périphériques', async () => {
    h.enumerateDevices.mockResolvedValueOnce([])
    const { result } = renderHook(() => useMicrophone())
    await waitFor(() => expect(result.current.status).toBe('blocked'))
    expect(result.current.error).toBe(translate('fr', 'audio.micNoInput'))

    h.getUserMedia.mockRejectedValueOnce(new Error('Permission refusée'))
    await act(() => result.current.refresh(true))
    expect(result.current.error).toBe('Permission refusée')

    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
    await act(() => result.current.refresh(false))
    expect(result.current.status).toBe('unsupported')
    expect(result.current.error).toBe(translate('fr', 'audio.micUnsupported'))
  })

  it('teste le micro avec son vumètre puis libère le flux', async () => {
    const { result } = renderHook(() => useMicrophone())
    await act(() => result.current.startTest())
    expect(h.getUserMedia).toHaveBeenCalledWith({ audio: expect.objectContaining({ echoCancellation: true }) })
    expect(result.current.testing).toBe(true)
    expect(result.current.level).toBe(40)
    act(() => result.current.stopTest())
    expect(result.current.testing).toBe(false)
    expect(result.current.level).toBe(0)
    expect(trackStop).toHaveBeenCalledOnce()
  })

  it('libère le flux si le vumètre ne peut pas être construit', async () => {
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class { constructor() { throw new Error('AudioContext indisponible') } }
    })
    const { result } = renderHook(() => useMicrophone())
    await act(() => result.current.startTest())
    expect(result.current.status).toBe('blocked')
    expect(result.current.error).toBe('AudioContext indisponible')
    expect(result.current.testing).toBe(false)
    expect(trackStop).toHaveBeenCalledOnce()
  })

  it('referme un micro accordé après la fermeture de l’écran', async () => {
    let grant!: (value: MediaStream) => void
    h.getUserMedia.mockReturnValueOnce(new Promise((done) => { grant = done }))
    const { result, unmount } = renderHook(() => useMicrophone())
    let pending!: Promise<void>
    act(() => { pending = result.current.startTest() })
    unmount()
    await act(async () => { grant(stream); await pending })
    expect(trackStop).toHaveBeenCalledOnce()
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
  })

  it('gère le vumètre d’une capture sans bloquer si Web Audio échoue', () => {
    const { result } = renderHook(() => useMicrophone())
    act(() => result.current.startRecordingMeter(stream))
    expect(result.current.level).toBe(40)
    act(() => result.current.stopRecordingMeter())
    expect(result.current.level).toBe(0)

    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class { constructor() { throw new Error('AudioContext indisponible') } }
    })
    expect(() => act(() => result.current.startRecordingMeter(stream))).not.toThrow()
  })

  it('marque le micro prêt quand une capture l’obtient', async () => {
    h.enumerateDevices.mockResolvedValue([{ kind: 'audioinput', deviceId: 'a', label: '' }])
    const { result } = renderHook(() => useMicrophone())
    await waitFor(() => expect(result.current.inputs).toHaveLength(1))
    h.enumerateDevices.mockResolvedValue([{ kind: 'audioinput', deviceId: 'a', label: 'Micro autorisé' }])
    act(() => result.current.granted())
    expect(result.current.status).toBe('ready')
    await waitFor(() => expect(result.current.inputs[0].label).toBe('Micro autorisé'))
  })
})
