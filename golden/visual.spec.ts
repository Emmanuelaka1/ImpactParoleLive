import { expect, test, type Page } from '@playwright/test'

const FIXED_NOW = Date.UTC(2026, 6, 10, 10, 30, 0)

/** Prépare un rendu reproductible, indépendant des CDN d'icônes ou de polices. */
async function openStablePage(page: Page, path = '/'): Promise<void> {
  await page.route(/https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)\//, (route) => route.abort())
  await page.addInitScript(
    ({ fixedNow }) => {
      const NativeDate = Date
      class FixedDate extends NativeDate {
        constructor(...args: ConstructorParameters<typeof Date>) {
          super(...(args.length ? args : [fixedNow]))
        }

        static now(): number {
          return fixedNow
        }
      }
      Object.defineProperty(window, 'Date', { configurable: true, value: FixedDate })
    },
    { fixedNow: FIXED_NOW }
  )
  await page.goto(path)
  await expect(page.locator('#root > *').first()).toBeVisible()
  await page.addStyleTag({
    content: '* { animation: none !important; transition: none !important; caret-color: transparent !important; }'
  })
}

/** Attend les images montées par l'onglet et fige les vidéos avant la double capture Playwright. */
async function expectGolden(page: Page, name: string, fullPage = true): Promise<void> {
  await page.waitForLoadState('networkidle')
  await page.locator('img').evaluateAll(async (images) => {
    await Promise.all(images.map(async (image) => {
      if (!image.complete) {
        await new Promise<void>((resolve) => {
          image.addEventListener('load', () => resolve(), { once: true })
          image.addEventListener('error', () => resolve(), { once: true })
        })
      }
      await image.decode().catch(() => undefined)
    }))
  })
  await page.locator('video').evaluateAll((videos) => {
    videos.forEach((video) => {
      video.pause()
      video.removeAttribute('autoplay')
      try { video.currentTime = 0 } catch { /* source de démonstration sans piste vidéo */ }
    })
  })
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await expect(page).toHaveScreenshot(name, { fullPage })
}

test('golden - console opérateur Bible', async ({ page }) => {
  await openStablePage(page)

  await expect(page.locator('[data-tab="bible"]')).toHaveClass(/on/)
  await expect(page.locator('.content-bible')).toBeVisible()
  await expect(page.getByRole('combobox', { name: /Jean 3:16/ })).toHaveValue('Jean 3:16')

  await expectGolden(page, 'operator-bible.png')
})

test('golden - console opérateur Bible compacte', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)

  await expect(page.locator('[data-tab="bible"]')).toHaveClass(/on/)
  await expect(page.locator('.quickbar')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Afficher un écran noir' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Afficher un écran vide' })).toBeVisible()

  await expectGolden(page, 'operator-bible-compact.png', false)
})

test('golden - bibliothèque de chants', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="chants"]').click()
  await expect(page.locator('.content-chants')).toBeVisible()
  await expect(page.getByText('À toi la gloire', { exact: true }).first()).toBeVisible()

  await expectGolden(page, 'operator-chants.png')
})

const OPERATOR_VIEWS = [
  { tab: 'medias', name: 'operator-medias' },
  { tab: 'deroule', name: 'operator-deroule' },
  { tab: 'audio', name: 'operator-ia-audio' },
  { tab: 'captation', name: 'operator-captation' },
  { tab: 'minuteurs', name: 'operator-minuteurs' },
  { tab: 'projection', name: 'operator-projection' },
  { tab: 'parametres', name: 'operator-parametres' }
] as const

for (const view of OPERATOR_VIEWS) {
  test(`golden - vue opérateur ${view.tab}`, async ({ page }) => {
    await openStablePage(page)

    await page.locator(`[data-tab="${view.tab}"]`).click()
    await expect(page.locator(`.content-${view.tab}`)).toBeVisible()
    await expect(page.locator(`.content-${view.tab} .card, .content-${view.tab} .ch`).first()).toBeVisible()

    await expectGolden(page, `${view.name}.png`)
  })
}

test('golden - IA visuels après génération locale', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="visuels"]').click()
  const content = page.locator('.content-visuels')
  await expect(content).toBeVisible()
  await content.getByRole('button', { name: /Générer|Generate/ }).click()
  await expect(content.locator('.mpreview img')).toBeVisible()

  await expectGolden(page, 'operator-ia-visuels-generated.png')
})

test('golden - sondage ouvert avec résultats', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="sondages"]').click()
  const content = page.locator('.content-sondages')
  await expect(content).toBeVisible()
  await content.getByRole('button', { name: '+1' }).first().click()
  await content.getByRole('button', { name: /Ouvrir|Open/ }).click()
  await expect(content.getByText('100%', { exact: true })).toBeVisible()

  await expectGolden(page, 'operator-sondage-results.png')
})

test('golden - sélecteur de sorties', async ({ page }) => {
  await openStablePage(page)

  await page.locator('.btn-out').click()
  await expect(page.locator('.scrpop')).toBeVisible()
  await expect(page.getByLabel(/retour pasteur/i)).toBeVisible()

  await expectGolden(page, 'operator-output-selector.png')
})

test('golden - paramètres avancés et sauvegarde', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="parametres"]').click()
  const save = page.getByRole('button', { name: /Enregistrer les paramètres|Save settings/ })
  await expect(save).toBeVisible()
  await save.scrollIntoViewIfNeeded()
  await expect(page.locator('.content-parametres')).toBeVisible()

  await expectGolden(page, 'operator-parametres-advanced.png', false)
})

test('golden - sortie de projection verset', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/projection.html')

  await expect(page.locator('.pscreen.verse-inline')).toBeVisible()
  await expect(page.getByText(/Car Dieu a tant aimé le monde/)).toBeVisible()

  await expectGolden(page, 'projection-verse.png', false)
})

test('golden - écran de retour pasteur avec verset', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/return.html')

  await expect(page.locator('.rscreen.verse-mode')).toBeVisible()
  await expect(page.getByText(/Car Dieu a tant aimé le monde/)).toBeVisible()
  await expect(page.getByText('Jean 3:16', { exact: true })).toBeVisible()

  await expectGolden(page, 'return-verse.png', false)
})
