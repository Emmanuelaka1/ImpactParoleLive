import { defineConfig } from '@playwright/test'

/**
 * Les goldens exercent le renderer React dans Chromium via le mock navigateur.
 * Cela garde les captures déterministes sans démarrer Electron ni créer de base locale.
 */
export default defineConfig({
  testDir: './golden',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5180',
    browserName: 'chromium',
    viewport: { width: 1440, height: 1000 },
    colorScheme: 'dark',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    deviceScaleFactor: 1,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      maxDiffPixelRatio: 0.003
    }
  },
  webServer: {
    command: 'npx vite --config vite.browser.config.mjs --host 127.0.0.1',
    url: 'http://127.0.0.1:5180',
    // Hors CI, un serveur déjà ouvert sur 5180 est réutilisé sans prévenir, même s'il sert un autre
    // checkout ou worktree : voir golden/README.md.
    reuseExistingServer: !process.env.CI,
    timeout: 30_000
  }
})
