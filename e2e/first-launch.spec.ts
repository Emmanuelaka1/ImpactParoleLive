import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { BibleImportStatus } from '../src/shared/types'

const ROOT = resolve(__dirname, '..')
const BUNDLED = readdirSync(join(ROOT, 'bibles')).filter((name) => name.endsWith('.json.gz')).map((name) => name.slice(0, -'.json.gz'.length))

async function windowNamed(application: ElectronApplication, title: string): Promise<Page> {
  // Avant le worker d'import, la première fenêtre attendait la fin de l'import (≈ 40 s).
  await expect.poll(async () => Promise.all(application.windows().map((page) => page.title())), { timeout: 30_000 }).toContain(title)
  for (const page of application.windows()) if (await page.title() === title) return page
  throw new Error(`Fenêtre manquante : ${title}`)
}
const importStatus = (page: Page): Promise<BibleImportStatus> => page.evaluate(() => window.api.bible.importStatus())

test('premier lancement : la console s’ouvre pendant l’import des Bibles, puis la recherche reprend d’elle-même', async () => {
  test.setTimeout(420_000)
  const root = mkdtempSync(join(tmpdir(), 'ipl-first-launch-e2e-'))
  const profile = join(root, 'profile')
  mkdirSync(profile, { recursive: true })
  const launch = (): Promise<ElectronApplication> => electron.launch({
    args: ['.'], cwd: ROOT,
    env: {
      ...process.env, APPDATA: profile, LOCALAPPDATA: profile,
      // Vide : toutes les Bibles embarquées, comme une vraie première installation.
      IMPACTPAROLELIVE_USER_DATA_DIR: profile, IMPACTPAROLELIVE_BUNDLED_BIBLES: '',
      IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', ELECTRON_RENDERER_URL: '',
      OPENAI_API_KEY: '', ELEVENLABS_API_KEY: '', NODE_ENV: 'test'
    }
  })
  let application: ElectronApplication | null = null
  try {
    application = await launch()
    const operator = await windowNamed(application, 'ImpactParoleLive — Opérateur')
    // La console est là alors que l'import vient de commencer.
    const early = await importStatus(operator)
    expect(early.state).toBe('running')
    expect(early.total).toBe(BUNDLED.length)
    expect(early.done).toBeLessThan(early.total)

    const banner = operator.locator('.content-bible .bible-import')
    await expect(banner.getByRole('status')).toHaveText('Préparation des Bibles…')
    await expect(banner.getByRole('progressbar')).toBeVisible()

    // ASV est importée en dernier : la recherche saisie maintenant ne trouve rien encore…
    await operator.locator('.content-bible .bible-head').getByRole('button', { name: 'ASV', exact: true }).click()
    const search = operator.getByRole('combobox', { name: /Jean 3:16/ })
    await expect(search).toBeEnabled()
    await search.fill('John 3:16')
    await expect(operator.locator('.content-bible .bible-search-card .empty')).toContainText('Aucun résultat')
    expect((await importStatus(operator)).state).toBe('running')

    // … puis se relance d'elle-même à la fin de l'import, sans ressaisie.
    const verse = operator.locator('.content-bible .res').filter({ hasText: 'John 3:16' }).first()
    await expect(verse).toContainText('For God so loved the world', { timeout: 300_000 })
    await expect.poll(async () => (await importStatus(operator)).state, { timeout: 30_000 }).toBe('done')
    expect(await importStatus(operator)).toMatchObject({ state: 'done', done: BUNDLED.length, total: BUNDLED.length, current: null })
    await expect(banner).toHaveCount(0)

    // Chaque Bible embarquée répond par le vrai IPC.
    const unanswered = await operator.evaluate(async (codes) => {
      const versions = await window.api.bible.versions()
      const missing: string[] = []
      for (const code of codes) {
        const version = versions.find((item) => item.code === code)
        const results = version ? await window.api.bible.searchReference(version.language === 'en' ? 'John 3:16' : 'Jean 3:16', version.id) : []
        if (!results[0]?.text) missing.push(code)
      }
      return missing
    }, BUNDLED)
    expect(unanswered).toEqual([])

    await application.close()
    application = null
    // L'index plein texte construit version par version est cohérent avec ses lignes.
    const db = new DatabaseSync(join(profile, 'impactparolelive.db'))
    try {
      expect(() => db.exec("INSERT INTO bible_verses_fts(bible_verses_fts, rank) VALUES ('integrity-check', 1)")).not.toThrow()
      const loaded = db.prepare(`SELECT COUNT(*) AS n FROM bible_versions ver
        WHERE EXISTS (SELECT 1 FROM bible_verses v WHERE v.version_id = ver.id LIMIT 1 OFFSET 999)`).get() as { n: number }
      expect(loaded.n).toBe(BUNDLED.length)
    } finally {
      db.close()
    }

    // Lancement suivant : rien à réimporter, aucun bandeau.
    application = await launch()
    const restarted = await windowNamed(application, 'ImpactParoleLive — Opérateur')
    expect(await importStatus(restarted)).toMatchObject({ state: 'done', done: 0, total: 0 })
    await expect(restarted.locator('.content-bible .bible-head .cp.on')).toBeVisible()
    await expect(restarted.locator('.bible-import')).toHaveCount(0)
  } finally {
    if (application) await application.close()
    rmSync(root, { recursive: true, force: true })
  }
})
