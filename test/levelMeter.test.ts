// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLevelMeter, levelFromTimeDomain, throttleLevel } from '@/lib/levelMeter'

describe('levelFromTimeDomain', () => {
  it('convertit un buffer 8 bits en RMS et niveau borné à 100', () => {
    expect(levelFromTimeDomain(new Uint8Array([160, 160]))).toEqual({ rms: 0.25, level: 40 })
    expect(levelFromTimeDomain(new Uint8Array([128, 128])).level).toBe(0)
    expect(levelFromTimeDomain(new Uint8Array([255, 0])).level).toBe(100)
    expect(levelFromTimeDomain(new Uint8Array([])).level).toBe(0)
  })
})

describe('throttleLevel', () => {
  let now = 0
  beforeEach(() => {
    now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
  })
  afterEach(() => vi.restoreAllMocks())

  it('publie le premier niveau tout de suite puis au plus toutes les 80 ms un écart d’au moins 2 points', () => {
    const onLevel = vi.fn()
    const publish = throttleLevel(onLevel)
    publish(40)
    now = 16
    publish(60)
    now = 100
    publish(41)
    now = 200
    publish(60)
    now = 220
    publish(10)
    expect(onLevel.mock.calls.map(([level]) => level)).toEqual([40, 60])
  })
})

describe('createLevelMeter', () => {
  let frame: FrameRequestCallback | null = null
  const close = vi.fn(() => Promise.resolve())
  beforeEach(() => {
    frame = null
    close.mockClear()
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 7 })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class {
        createAnalyser(): object {
          return { fftSize: 0, frequencyBinCount: 2, getByteTimeDomainData: (data: Uint8Array) => data.fill(160) }
        }
        createMediaStreamSource(): object { return { connect: vi.fn() } }
        close = close
      }
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('mesure le flux, puis libère la boucle et l’AudioContext à l’arrêt', () => {
    const onLevel = vi.fn()
    const meter = createLevelMeter({} as MediaStream, onLevel)
    expect(onLevel).toHaveBeenCalledWith(40)
    expect(frame).not.toBeNull()
    meter?.stop()
    meter?.stop()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7)
    expect(close).toHaveBeenCalledOnce()
  })

  it('ferme l’AudioContext si le branchement du flux échoue', () => {
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: class {
        createAnalyser(): object { return {} }
        createMediaStreamSource(): object { throw new Error('flux invalide') }
        close = close
      }
    })
    expect(() => createLevelMeter({} as MediaStream, vi.fn())).toThrow('flux invalide')
    expect(close).toHaveBeenCalledOnce()
  })

  it('renvoie null sans Web Audio', () => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined })
    expect(createLevelMeter({} as MediaStream, vi.fn())).toBeNull()
  })
})
