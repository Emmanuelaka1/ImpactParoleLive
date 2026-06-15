import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

// Démonte les composants rendus après chaque test (no-op si rien n'est monté).
afterEach(() => {
  cleanup()
})
