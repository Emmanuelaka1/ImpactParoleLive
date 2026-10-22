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
    // Sous couverture v8 et machine chargée, les écrans les plus lourds (ThemeSettings,
    // ParametresScreen) dépassaient les 5 s par défaut sans aucune régression : 15 s.
    testTimeout: 15_000,
    // Threads plutôt que forks (défaut) : un processus par fichier coûtait environ 10 s de
    // démarrage chacun et rendait les délais dépassés fréquents ; aucun test n'appelle
    // process.chdir, seule incompatibilité connue des threads.
    pool: 'threads',
    poolOptions: {
      threads: {
        // Node ≥ 25 expose un `localStorage` natif, vide sans --localstorage-file, que Vitest
        // ne remplace pas par celui de jsdom : on le désactive pour que les tests jsdom
        // utilisent le vrai Storage du DOM, quelle que soit la version de Node (garde-fou :
        // test/testEnvironment.test.ts). Les avertissements « SQLite is an experimental
        // feature » de node:sqlite sont tus.
        execArgv: ['--no-experimental-webstorage', '--disable-warning=ExperimentalWarning']
      }
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      // Tout le code de src/ compte : un nouveau fichier entre dans le seuil sans toucher à cette
      // configuration. Restent dehors le mock navigateur de window.api (maquette des goldens),
      // les points d'entrée et les workers d'import (amorçage sans logique), et les déclarations.
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/renderer/src/lib/api.ts',
        'src/renderer/src/main.tsx',
        'src/renderer/src/*-entry.tsx',
        'src/main/bibleImportWorker*.ts',
        '**/*.d.ts'
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 }
    }
  }
})
