import { resolve } from 'path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  test: {
    environment: 'node', // par défaut ; les tests de composants déclarent `// @vitest-environment jsdom`
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      // Périmètre du gate : la logique métier pure (les modules extraits, testables sans Electron/DOM).
      include: [
        'src/renderer/src/lib/verses.ts',
        'src/renderer/src/lib/pagination.ts',
        'src/renderer/src/lib/deroule.ts',
        'src/renderer/src/lib/tags.ts',
        'src/renderer/src/lib/polls.ts',
        'src/renderer/src/lib/refdetect.ts',
        'src/renderer/src/lib/audioFragments.ts',
        'src/renderer/src/lib/audioSuggestions.ts',
        'src/renderer/src/lib/realtimeLatency.ts',
        'src/renderer/src/lib/visuals.ts',
        'src/renderer/src/lib/returncontent.ts',
        'src/shared/tts.ts',
        'src/renderer/src/operator/stage.ts',
        'src/main/media.ts',
        'src/main/elevenlabs.ts',
        'src/main/refs.ts',
        'src/main/openlyrics.ts'
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 }
    }
  }
})
