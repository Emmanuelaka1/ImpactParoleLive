import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({
  api: { projection: { setBackground: vi.fn() }, returnScreen: { setBackground: vi.fn() } }
}))

import { api } from '@/lib/api'
import { projectionBackgroundBus, returnBackgroundBus, setProjectionBackground, setReturnBackground } from '@/lib/outputBackgrounds'

const projectionSet = api.projection.setBackground as ReturnType<typeof vi.fn>
const returnSet = api.returnScreen.setBackground as ReturnType<typeof vi.fn>
beforeEach(() => {
  vi.clearAllMocks()
  projectionBackgroundBus.publish(null)
  returnBackgroundBus.publish(null)
})

describe('fonds envoyés aux sorties', () => {
  it('applique le fond puis prévient les moniteurs de la régie', async () => {
    const seen: unknown[] = []
    projectionBackgroundBus.subscribe((bg) => seen.push(bg))
    const bg = { src: 'media://m/4', mediaType: 'image' as const, scrim: 0.3 }
    await setProjectionBackground(bg)
    expect(projectionSet).toHaveBeenCalledWith(bg)
    expect(seen).toEqual([null, bg])
    await setReturnBackground({ scrim: 0.5 })
    expect(returnSet).toHaveBeenCalledWith({ scrim: 0.5 })
    expect(returnBackgroundBus.get()).toEqual({ scrim: 0.5 })
  })

  it('ne signale pas aux moniteurs un fond que la sortie a refusé', async () => {
    projectionSet.mockRejectedValueOnce(new Error('IPC indisponible'))
    await expect(setProjectionBackground({ scrim: 0.2 })).rejects.toThrow('IPC indisponible')
    expect(projectionBackgroundBus.get()).toBeNull()
  })
})
