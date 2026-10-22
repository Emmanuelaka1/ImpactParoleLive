import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')
async function windowNamed(application: ElectronApplication, title: string): Promise<Page> {
  await expect.poll(async () => Promise.all(application.windows().map((page) => page.title()))).toContain(title)
  for (const page of application.windows()) if (await page.title() === title) return page
  throw new Error(`Fenêtre manquante : ${title}`)
}

async function expectReadable(page: Page, selector: string): Promise<void> {
  await expect.poll(() => page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const parent = element.parentElement!
    const bounds = parent.getBoundingClientRect()
    return {
      fits: element.scrollWidth <= element.clientWidth + 1
        && parent.scrollHeight <= parent.clientHeight + 1
        && rect.left >= 0 && rect.right <= innerWidth + 1
        && rect.top >= bounds.top - 1 && rect.bottom <= innerHeight,
      readable: parseFloat(getComputedStyle(element).fontSize) >= 32
    }
  })).toEqual({ fits: true, readable: true })
}

test('chants : brouillons entre onglets et longues strophes sur les deux sorties', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ipl-songs-e2e-'))
  const profile = join(root, 'profile')
  mkdirSync(profile, { recursive: true })
  let application: ElectronApplication | null = null
  const errors: string[] = []
  try {
    application = await electron.launch({
      args: ['.'], cwd: ROOT,
      env: {
        ...process.env, APPDATA: profile, LOCALAPPDATA: profile,
        IMPACTPAROLELIVE_USER_DATA_DIR: profile, IMPACTPAROLELIVE_BUNDLED_BIBLES: 'LSG',
        IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', ELECTRON_RENDERER_URL: '',
        OPENAI_API_KEY: '', ELEVENLABS_API_KEY: '', NODE_ENV: 'test'
      }
    })
    const operator = await windowNamed(application, 'ImpactParoleLive — Opérateur')
    expect(resolve(await application.evaluate(({ app }) => app.getPath('userData')))).toBe(resolve(profile))
    const projection = await windowNamed(application, 'Projection')
    operator.on('pageerror', (error) => errors.push(error.message))
    projection.on('pageerror', (error) => errors.push(error.message))
    await operator.locator('[data-tab="parametres"]').click()
    await operator.locator('.content-parametres .frow').filter({ hasText: 'Écran de retour pasteur' }).locator('select').selectOption({ index: 1 })
    const pastor = await windowNamed(application, 'Écran de retour')
    pastor.on('pageerror', (error) => errors.push(error.message))

    await operator.locator('[data-tab="chants"]').click()
    const songs = operator.locator('.content-chants')
    await songs.getByRole('button', { name: 'Nouveau chant' }).click()
    const title = 'Chant long conservé E2E'
    const lines = Array.from({ length: 19 }, (_, i) => `Parole ${i + 1} — Nous chantons ta fidélité`)
    const text = `Strophe 1\n${lines.join('\n')}\n\nRefrain\nÀ toi la gloire\nPour toujours`
    await songs.getByRole('textbox', { name: 'Titre du chant' }).fill(title)
    await songs.getByRole('textbox', { name: 'Auteur' }).fill('Auteur du brouillon')
    await songs.getByRole('textbox', { name: 'Paroles du chant' }).fill(text)
    await expect(songs.locator('.song-preview-section')).toHaveCount(2)
    for (const tab of ['bible', 'medias', 'minuteurs']) {
      await operator.locator(`[data-tab="${tab}"]`).click()
      await operator.locator('[data-tab="chants"]').click()
      await expect(songs.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue(title)
      await expect(songs.getByRole('textbox', { name: 'Paroles du chant' })).toHaveValue(text)
      await expect(songs.getByRole('textbox', { name: 'Auteur' })).toHaveValue('Auteur du brouillon')
    }
    // Le brouillon ne remplace pas silencieusement le chant de la bibliothèque.
    expect((await operator.evaluate(() => window.api.songs.list())).some((song) => song.title === title)).toBe(false)
    await songs.getByRole('button', { name: 'Enregistrer', exact: true }).click()
    await expect(songs.locator('.song-display-section')).toHaveCount(2)
    await expect(songs.locator('.song-display-section').first()).toContainText('4 pages en projection')
    const saved = await operator.evaluate(async () => {
      const list = await window.api.songs.list()
      const song = list.find((item) => item.title === 'Chant long conservé E2E')
      if (!song) throw new Error('Chant enregistré introuvable')
      return window.api.songs.get(song.id)
    })
    expect(saved?.sections).toHaveLength(2)
    expect(saved?.sections[0].lyrics).toBe(lines.join('\n'))

    await songs.locator('.song-display-section').first().getByRole('button', { name: 'Projeter', exact: true }).click()
    await expect(projection.locator('.pref')).toHaveText(`${title} — Strophe 1 · 1/4`)
    await expect(pastor.locator('.rref')).toHaveText(`${title} — Strophe 1 · 1/4`)
    const projected: string[] = []
    for (let i = 0; i < 4; i++) {
      if (i) await operator.keyboard.press('PageDown')
      await expect(projection.locator('.pref')).toHaveText(`${title} — Strophe 1 · ${i + 1}/4`)
      await expect(pastor.locator('.rtext')).toHaveText(await projection.locator('.pverse').innerText())
      projected.push((await projection.locator('.pverse').innerText()).trim())
    }
    expect(projected.join('\n')).toBe(lines.join('\n'))
    await operator.keyboard.press('PageDown')
    await expect(projection.locator('.pref')).toHaveText(`${title} — Refrain`)
    await operator.keyboard.press('PageUp')
    await expect(projection.locator('.pref')).toHaveText(`${title} — Strophe 1 · 4/4`)
    for (let i = 0; i < 3; i++) await operator.keyboard.press('PageUp')

    await operator.evaluate(() => window.api.returnScreen.setTimer({ text: '09:58', label: 'Prédication', alert: undefined }))
    await expect(pastor.locator('.rtimer-v')).toHaveText('09:58')
    for (const size of [{ width: 1024, height: 768 }, { width: 1280, height: 720 }]) {
      await application.evaluate(async ({ BrowserWindow }, value) => {
        for (const window of BrowserWindow.getAllWindows()) {
          if (['Projection', 'Écran de retour'].includes(window.getTitle())) {
            if (window.isFullScreen()) {
              await new Promise<void>((resolve) => {
                window.once('leave-full-screen', () => resolve())
                window.setFullScreen(false)
              })
            }
            window.unmaximize()
            window.setContentSize(value.width, value.height)
          }
        }
      }, size)
      for (const output of [projection, pastor]) {
        // Le cadre Windows/DPI peut différer de l'inset estimé par setContentSize.
        // Ajuster d'après le viewport réellement rendu, après la transition.
        await output.evaluate(() => new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        const actual = await output.evaluate(() => ({ width: innerWidth, height: innerHeight, title: document.title }))
        await application.evaluate(({ BrowserWindow }, value) => {
          const window = BrowserWindow.getAllWindows().find((entry) => entry.getTitle() === value.actual.title)!
          const bounds = window.getBounds()
          window.setBounds({
            ...bounds,
            width: bounds.width + value.size.width - value.actual.width,
            height: bounds.height + value.size.height - value.actual.height
          })
        }, { actual, size })
        await expect(async () => {
          const viewport = await output.evaluate(() => ({ width: innerWidth, height: innerHeight }))
          expect(Math.abs(viewport.width - size.width), `Largeur réelle : ${viewport.width}`).toBeLessThanOrEqual(2)
          expect(Math.abs(viewport.height - size.height), `Hauteur réelle : ${viewport.height}`).toBeLessThanOrEqual(2)
        }).toPass({ timeout: 20_000 })
      }
      await expectReadable(projection, '.pverse')
      await expectReadable(pastor, '.rtext')
      expect(await pastor.locator('.rclock').evaluate((clock) => {
        const text = document.querySelector('.rtext')!.getBoundingClientRect()
        return clock.getBoundingClientRect().bottom <= text.top
      })).toBe(true)
      await projection.screenshot({ path: `artifacts/song-projection-${size.width}.png` })
      await pastor.screenshot({ path: `artifacts/song-return-${size.width}.png` })
    }

    // Un seul élément de déroulé mémorise la strophe entière et retrouve ses pages.
    await songs.locator('.song-display-section').first().getByRole('button', { name: 'Ajouter au déroulé', exact: true }).click()
    await expect.poll(async () => (await operator.evaluate(() => window.api.deroule.document())).items
      .filter((item) => item.label === `${title} — Strophe 1`).length).toBe(1)
    await operator.locator('[data-tab="deroule"]').click()
    const row = operator.locator('.content-deroule .drow').filter({ hasText: `${title} — Strophe 1` })
    await row.getByRole('button', { name: `Projeter ${title} — Strophe 1`, exact: true }).click()
    await expect(projection.locator('.pref')).toHaveText(`${title} — Strophe 1 · 1/4`)
    await operator.keyboard.press('PageDown')
    await expect(projection.locator('.pref')).toHaveText(`${title} — Strophe 1 · 2/4`)

    // Tester une emphase en direct conserve l'élément à mettre à jour.
    const beforeEdit = (await operator.evaluate(() => window.api.deroule.document())).items
      .find((item) => item.label === `${title} — Strophe 1`)!
    await row.getByRole('button', { name: "Éditer l'emphase", exact: true }).click()
    await operator.getByTitle("Page suivante de l'aperçu", { exact: true }).click()
    await operator.locator('.monitor-assembly .monitor-preview')
      .getByRole('button', { name: 'Mettre en valeur « 7 »', exact: true }).click()
    await operator.getByRole('button', { name: "Projeter l'aperçu", exact: true }).click()
    await expect(projection.locator('.pref')).toHaveText(`${title} — Strophe 1 · 2/4`)
    await operator.getByRole('button', { name: 'Mettre à jour', exact: true }).click()
    await expect.poll(async () => {
      const document = await operator.evaluate(() => window.api.deroule.document())
      const matching = document.items.filter((item) => item.label === `${title} — Strophe 1`)
      const payload = matching[0]?.payload
      return {
        count: matching.length,
        id: matching[0]?.id,
        text: payload?.kind === 'song' ? payload.text : null,
        emphasized: !!payload && 'emphasis' in payload && !!payload.emphasis?.length
      }
    }).toEqual({ count: 1, id: beforeEdit.id, text: lines.join('\n'), emphasized: true })
    expect(errors).toEqual([])
  } finally {
    if (application) await application.close()
    // root is the fresh, explicitly scoped temporary profile created above.
    rmSync(root, { recursive: true, force: true })
  }
})
