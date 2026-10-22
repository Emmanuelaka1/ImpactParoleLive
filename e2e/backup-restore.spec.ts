import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')
async function windowNamed(application: ElectronApplication, title: string): Promise<Page> {
  await expect.poll(async () => Promise.all(application.windows().map((page) => page.title())), { timeout: 30_000 }).toContain(title)
  for (const page of application.windows()) if (await page.title() === title) return page
  throw new Error(`Fenêtre manquante : ${title}`)
}

test('sauvegarde puis restauration réelles : base fermée avant remplacement, copie de sécurité, redémarrage', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ipl-backup-e2e-'))
  const profile = join(root, 'profile')
  mkdirSync(profile, { recursive: true })
  const backup = join(root, 'sauvegarde culte.db')
  const launch = (): Promise<ElectronApplication> => electron.launch({
    args: ['.'], cwd: ROOT,
    env: {
      ...process.env, APPDATA: profile, LOCALAPPDATA: profile,
      IMPACTPAROLELIVE_USER_DATA_DIR: profile, IMPACTPAROLELIVE_BUNDLED_BIBLES: 'LSG',
      IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', ELECTRON_RENDERER_URL: '',
      OPENAI_API_KEY: '', ELEVENLABS_API_KEY: '', NODE_ENV: 'test'
    }
  })
  let application: ElectronApplication | null = null
  try {
    application = await launch()
    const operator = await windowNamed(application, 'ImpactParoleLive — Opérateur')
    await operator.evaluate(() => window.api.songs.create('Chant de la sauvegarde E2E'))
    await application.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
    }, backup)
    expect(await operator.evaluate(() => window.api.backup.create())).toMatchObject({ ok: true })
    // Écrit après la sauvegarde : reste dans le WAL de la connexion ouverte.
    await operator.evaluate(() => window.api.songs.create('Chant postérieur E2E'))

    // La relance réelle échapperait à Playwright : on vérifie la sortie, puis on relance nous-mêmes.
    await application.evaluate(({ app, dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
      app.relaunch = () => {}
    }, backup)
    const closed = application.waitForEvent('close', { timeout: 30_000 })
    void operator.evaluate(() => window.api.backup.restore()).catch(() => undefined)
    await closed
    application = null

    expect(existsSync(join(profile, 'impactparolelive.db-wal'))).toBe(false)
    expect(existsSync(join(profile, 'impactparolelive.db.restauration'))).toBe(false)
    expect(readdirSync(profile).filter((name) => name.startsWith('impactparolelive.avant-restauration-'))).toHaveLength(1)
    const restored = new DatabaseSync(join(profile, 'impactparolelive.db'), { readOnly: true })
    try {
      expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
      expect(restored.prepare("SELECT title FROM songs WHERE title LIKE '%E2E' ORDER BY title").all())
        .toEqual([{ title: 'Chant de la sauvegarde E2E' }])
    } finally {
      restored.close()
    }

    application = await launch()
    const restarted = await windowNamed(application, 'ImpactParoleLive — Opérateur')
    const titles = await restarted.evaluate(async () => (await window.api.songs.list('e2e')).map((song) => song.title))
    expect(titles).toEqual(['Chant de la sauvegarde E2E'])
  } finally {
    if (application) await application.close()
    rmSync(root, { recursive: true, force: true })
  }
})
