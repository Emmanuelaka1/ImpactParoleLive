import { defineConfig } from '@playwright/test'

/** Parcours de bout en bout sur le vrai processus Electron et son API IPC. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/electron' }]],
  outputDir: 'test-results/electron',
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  }
})
