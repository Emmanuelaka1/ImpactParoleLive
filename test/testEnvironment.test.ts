// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

// Garde-fous de l'outillage de test (vitest.config.mts + test/setup.ts).
describe('environnement jsdom des tests', () => {
  it('expose le Storage du DOM, pas le localStorage natif de Node ≥ 25', () => {
    // Sans --no-experimental-webstorage, Node 25 laisse un objet vide sans méthodes.
    expect(window.localStorage).toBeInstanceOf(Storage)
    window.localStorage.setItem('ipl.test.storage', 'ok')
    expect(window.localStorage.getItem('ipl.test.storage')).toBe('ok')
    window.localStorage.removeItem('ipl.test.storage')
    expect(window.localStorage.getItem('ipl.test.storage')).toBeNull()
  })

  it('neutralise la lecture média que jsdom n’implémente pas', async () => {
    const video = document.createElement('video')
    await expect(video.play()).resolves.toBeUndefined()
    expect(() => video.pause()).not.toThrow()
  })
})
