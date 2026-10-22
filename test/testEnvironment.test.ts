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

  it('charge node:sqlite sans mock propre au fichier de test', async () => {
    // Vite 5 ne reconnaît pas ce module intégré : test/setup.ts le délègue à Node pour tous les fichiers.
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(':memory:')
    try {
      expect(db.prepare('SELECT 1 + 1 AS n').get()).toEqual({ n: 2 })
    } finally {
      db.close()
    }
  })

  it('neutralise la lecture média que jsdom n’implémente pas', async () => {
    const video = document.createElement('video')
    await expect(video.play()).resolves.toBeUndefined()
    expect(() => video.pause()).not.toThrow()
  })
})
