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
    // Node ≥ 25 expose un `localStorage` natif, vide sans --localstorage-file, que Vitest
    // ne remplace pas par celui de jsdom : on le désactive pour que les tests jsdom
    // utilisent le vrai Storage du DOM, quelle que soit la version de Node.
    poolOptions: { forks: { execArgv: ['--no-experimental-webstorage'] } },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      // Périmètre explicite : logique extraite, dépôts injectables et composition avec canvas simulé.
      include: [
        'src/renderer/src/lib/verses.ts',
        'src/renderer/src/lib/format.ts',
        'src/renderer/src/lib/bibleVersions.ts',
        'src/renderer/src/components/VerseReference.tsx',
        'src/renderer/src/lib/pagination.ts',
        'src/renderer/src/lib/songText.ts',
        'src/renderer/src/lib/songPagination.ts',
        'src/renderer/src/lib/songDraftSession.ts',
        'src/renderer/src/lib/useOutputTextFit.ts',
        'src/renderer/src/lib/deroule.ts',
        'src/renderer/src/lib/derouleMock.ts',
        'src/shared/deroule.ts',
        'src/main/derouleRepository.ts',
        'src/main/imageStudio.ts',
        'src/shared/imageStudio.ts',
        'src/main/mediaPosters.ts',
        'src/renderer/src/lib/imageComposition.ts',
        'src/renderer/src/lib/tags.ts',
        'src/renderer/src/lib/polls.ts',
        'src/renderer/src/lib/refdetect.ts',
        'src/renderer/src/lib/audioFragments.ts',
        'src/renderer/src/lib/audioSuggestions.ts',
        'src/renderer/src/lib/realtimeLatency.ts',
        'src/renderer/src/lib/visuals.ts',
        'src/renderer/src/lib/returncontent.ts',
        'src/renderer/src/lib/returnbus.ts',
        'src/renderer/src/lib/timer.tsx',
        'src/renderer/src/lib/useOutputSettings.ts',
        'src/renderer/src/lib/useLivePollProjection.ts',
        'src/shared/tts.ts',
        'src/shared/defaultBackgrounds.ts',
        'src/renderer/src/operator/stage.ts',
        'src/renderer/src/operator/DeferredScreen.tsx',
        'src/preload/subscribeLatest.ts',
        'src/main/media.ts',
        'src/main/elevenlabs.ts',
        'src/main/refs.ts',
        'src/main/openlyrics.ts'
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 }
    }
  }
})
