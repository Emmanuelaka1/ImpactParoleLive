import { describe, expect, it, vi } from 'vitest'
import { createBackgroundUsageTracker, libraryMediaId } from '../src/main/backgroundUsage'

describe('usage des fonds : identifiant de médiathèque', () => {
  it.each([
    ['media://m/12', 12],
    ['media://m/12/', 12],
    ['media://m/12?v=3', 12],
    ['MEDIA://M/7', 7],
    ['media://m/999999999999999', 999_999_999_999_999]
  ])('reads %s', (src, id) => {
    expect(libraryMediaId(src)).toBe(id)
  })

  it.each([
    undefined,
    '',
    'media://m/0',
    'media://m/-4',
    'media://m/abc',
    'media://m/1234567890123456',
    'media://poster/12?v=abcdef',
    'media://tts/3',
    'https://exemple.test/media://m/4',
    'data:image/png;base64,AAAA',
    '/default-backgrounds/bleu-nuit-sphere.png'
  ])('ignores %s', (src) => {
    expect(libraryMediaId(src)).toBeNull()
  })
})

describe('usage des fonds : un compte par changement réel', () => {
  it('ignores the re-sends of the same background, output by output', () => {
    const record = vi.fn(() => true)
    const usage = createBackgroundUsageTracker(record)
    expect(usage.applied('projection', 'media://m/4')).toBe(true)
    // Curseur de voile, réouverture de l'écran Projection, rechargement de la régie : même fond.
    expect(usage.applied('projection', 'media://m/4')).toBe(false)
    expect(usage.applied('projection', 'media://m/4?v=2')).toBe(false)
    expect(record).toHaveBeenCalledTimes(1)
    expect(record).toHaveBeenCalledWith(4)

    // L'écran pasteur suit son propre fond.
    expect(usage.applied('return', 'media://m/7')).toBe(true)
    expect(usage.applied('return', 'media://m/7')).toBe(false)
    expect(record).toHaveBeenCalledTimes(2)

    expect(usage.applied('projection', 'media://m/9')).toBe(true)
    expect(usage.applied('projection', 'media://m/4')).toBe(true)
    expect(record.mock.calls).toEqual([[4], [7], [9], [4]])
  })

  it('counts once the same background sent to both outputs, in either order', () => {
    const record = vi.fn(() => true)
    const usage = createBackgroundUsageTracker(record)
    // Fonds par défaut au démarrage : projection puis écran pasteur.
    expect(usage.applied('projection', 'media://m/4')).toBe(true)
    expect(usage.applied('return', 'media://m/4?v=2')).toBe(false)
    expect(record.mock.calls).toEqual([[4]])

    // Fond d'un élément du déroulé puis retour au fond resté sur l'écran pasteur : deux usages.
    expect(usage.applied('projection', 'media://m/9')).toBe(true)
    expect(usage.applied('projection', 'media://m/4')).toBe(true)
    expect(record.mock.calls).toEqual([[4], [9], [4]])

    // Écran pasteur d'abord, puis la projection.
    expect(usage.applied('return', 'media://m/5')).toBe(true)
    expect(usage.applied('projection', 'media://m/5')).toBe(false)
    expect(record.mock.calls).toEqual([[4], [9], [4], [5]])
  })

  it('counts the other output again once the first one has left the background', () => {
    const record = vi.fn(() => true)
    const usage = createBackgroundUsageTracker(record)
    expect(usage.applied('projection', 'media://m/4')).toBe(true)
    // La projection quitte le fond (aucun fond, fond hors médiathèque) avant que le pasteur le reçoive.
    expect(usage.applied('projection', undefined)).toBe(false)
    expect(usage.applied('return', 'media://m/4')).toBe(true)
    expect(usage.applied('projection', 'data:image/png;base64,AAAA')).toBe(false)
    expect(usage.applied('projection', 'media://m/6')).toBe(true)
    expect(record.mock.calls).toEqual([[4], [4], [6]])
  })

  it('never counts a background without a library identifier, but sees it as a change', () => {
    const record = vi.fn(() => true)
    const usage = createBackgroundUsageTracker(record)
    expect(usage.applied('projection', 'media://m/4')).toBe(true)
    expect(usage.applied('projection', undefined)).toBe(false)
    expect(usage.applied('projection', 'data:image/png;base64,AAAA')).toBe(false)
    expect(usage.applied('projection', 'data:image/png;base64,AAAA')).toBe(false)
    expect(record).toHaveBeenCalledTimes(1)
    // Retour au fond de la médiathèque après un autre fond : nouvel usage.
    expect(usage.applied('projection', 'media://m/4')).toBe(true)
    expect(record).toHaveBeenCalledTimes(2)
  })

  it('reports an unknown medium or a failed write without throwing, and does not retry the same background', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const record = vi.fn<(mediaId: number) => boolean>()
      .mockReturnValueOnce(false)
      .mockImplementationOnce(() => { throw new Error('SQLITE_BUSY') })
      .mockReturnValue(true)
    const usage = createBackgroundUsageTracker(record)
    expect(usage.applied('projection', 'media://m/404')).toBe(false)
    expect(usage.applied('projection', 'media://m/5')).toBe(false)
    expect(warn).toHaveBeenCalledWith('[fonds] usage du fond non enregistré :', expect.any(Error))
    expect(usage.applied('projection', 'media://m/5')).toBe(false)
    expect(record).toHaveBeenCalledTimes(2)
    expect(usage.applied('projection', 'media://m/6')).toBe(true)
    warn.mockRestore()
  })
})
