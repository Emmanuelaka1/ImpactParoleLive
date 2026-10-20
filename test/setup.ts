import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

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
