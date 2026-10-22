import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

// Vite 5 ne reconnaît pas le module intégré node:sqlite (« Failed to load url sqlite ») : on le
// délègue à Node pour tous les fichiers. La fabrique ne s'exécute qu'à la première importation,
// et renvoie le vrai module : un fichier qui n'importe pas la base n'en voit rien.
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})

// jsdom n'implémente pas la lecture média (« Not implemented: HTMLMediaElement's play() ») :
// play() résout sans rien lire et pause() ne fait rien. Garde : ce fichier tourne aussi
// dans les tests en environnement node, sans DOM. Un test peut toujours les espionner.
if (typeof HTMLMediaElement !== 'undefined') {
  HTMLMediaElement.prototype.play = function play() { return Promise.resolve() }
  HTMLMediaElement.prototype.pause = function pause() {}
}

// Démonte les composants rendus après chaque test (no-op si rien n'est monté).
afterEach(() => {
  cleanup()
})
