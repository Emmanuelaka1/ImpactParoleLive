// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readStored, writeStored } from '@/lib/safeStorage'

afterEach(() => { vi.unstubAllGlobals() })

describe('préférences locales tolérantes', () => {
  it('lit et écrit quand le stockage est disponible', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } })
    writeStored('ipl.dock.collapsed', '1')
    expect(readStored('ipl.dock.collapsed')).toBe('1')
  })

  it('retombe sur null et ignore l’écriture quand le stockage est bloqué', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('QuotaExceededError') }
    })
    expect(readStored('ipl.nav.width')).toBeNull()
    expect(() => writeStored('ipl.nav.width', '200')).not.toThrow()
  })
})
