import { expect, test, type Page } from '@playwright/test'
import QRCode from 'qrcode'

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
      window.localStorage.clear()
    },
    { fixedNow: FIXED_NOW }
  )
  await page.goto(path)
  await expect(page.locator('#root > *').first()).toBeVisible()
  await page.addStyleTag({
    content: '* { animation: none !important; transition: none !important; caret-color: transparent !important; }'
  })
  await page.evaluate(() => document.fonts.ready)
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
  const operator = page.locator('.op')
  if (await operator.count()) {
    await expect(page.locator('.logo-copy')).toBeVisible()
    await expect(page.locator('.navlist')).toBeVisible()
    await expect(page.locator('.top')).toBeVisible()
    await expect(operator).toHaveScreenshot(name)
    return
  }
  await expect(page).toHaveScreenshot(name, { fullPage })
}

async function sendProjection(page: Page, payload: object): Promise<void> {
  await page.evaluate((value) => {
    const channel = new BroadcastChannel('ipl-projection')
    channel.postMessage(value)
    channel.close()
  }, payload)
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

test('golden - régie Bible avec projection active', async ({ page }) => {
  await openStablePage(page)

  const verseResult = page.locator('.content-bible .res').filter({ hasText: 'Jean 3:16' }).first()
  await expect(verseResult).toContainText('Car Dieu a tant aimé le monde')
  await verseResult.getByRole('button', { name: 'Projeter' }).click()
  await expect(page.locator('.nav-status')).toHaveClass(/on/)
  await expect(page.locator('.monitor-assembly .monitor-live')).toHaveClass(/has-signal/)

  await expectGolden(page, 'operator-bible-live.png')
})

test('golden - dock de retour pasteur', async ({ page }) => {
  await openStablePage(page)

  const pastorTab = page.getByRole('tab', { name: /Pasteur/ })
  await pastorTab.click()
  await expect(pastorTab).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#monitor-panel-pastor')).toBeVisible()

  await expectGolden(page, 'operator-pastor-dock.png')
})

test('golden - bibliothèque de chants', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="chants"]').click()
  await expect(page.locator('.content-chants')).toBeVisible()
  await expect(page.getByText('À toi la gloire', { exact: true }).first()).toBeVisible()

  await expectGolden(page, 'operator-chants.png')
})

test('golden - médiathèque avec média sélectionné', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="medias"]').click()
  const firstMedia = page.locator('.content-medias .mtile').first()
  await firstMedia.click()
  await expect(firstMedia).toHaveAttribute('aria-pressed', 'true')
  await expect(firstMedia.locator('.mselected')).toBeVisible()
  await expect(page.locator('.content-medias .mpreview')).toBeVisible()

  await expectGolden(page, 'operator-medias-selected.png')
})

test('golden - déroulé avec direct et élément suivant', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="deroule"]').click()
  await page.locator('.content-deroule .drow .lab').first().click()
  await expect(page.locator('.content-deroule .dstate.live')).toBeVisible()
  await expect(page.locator('.content-deroule .dstate.next')).toBeVisible()

  await expectGolden(page, 'operator-deroule-live.png')
})

const OPERATOR_VIEWS = [
  { tab: 'medias', name: 'operator-medias' },
  { tab: 'deroule', name: 'operator-deroule' },
  { tab: 'audio', name: 'operator-ia-audio' },
  { tab: 'tts', name: 'operator-tts' },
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

test('golden - Text to Speech compact avec débit visible', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 780 })
  await openStablePage(page)

  await page.locator('[data-tab="tts"]').click()
  const content = page.locator('.content-tts')
  await expect(content.getByRole('slider', { name: 'Débit de parole' })).toHaveValue('0.8')
  await expect(content.getByRole('button', { name: 'Améliorer avec l’IA' })).toBeVisible()
  await expect(content.locator('.tts-library-card')).toBeVisible()
  await expect(content.getByRole('radio')).toHaveCount(3)
  const firstVoice = await content.getByRole('radio').first().boundingBox()
  expect(firstVoice?.height ?? 0).toBeGreaterThanOrEqual(50)
  await content.locator('.tts-speed-control').scrollIntoViewIfNeeded()

  await expectGolden(page, 'operator-tts-compact.png', false)
})

test('golden - Text to Speech avec proposition IA', async ({ page }) => {
  await openStablePage(page, '/?demoRealtime=1')

  await page.locator('[data-tab="tts"]').click()
  const content = page.locator('.content-tts')
  await content.getByRole('button', { name: 'ElevenLabs' }).click()
  await content.getByRole('button', { name: /Expressif/ }).click()
  const improve = content.getByRole('button', { name: 'Améliorer avec l’IA' })
  await expect(improve).toBeEnabled()
  await improve.click()
  await expect(content.getByText('Proposition de l’IA')).toBeVisible()
  await expect(content.getByText('Balises Eleven v3')).toBeVisible()
  await expect(content.getByText('[excited]', { exact: true })).toBeVisible()
  await expect(content.getByRole('button', { name: 'Appliquer le texte' })).toBeVisible()
  await content.locator('.tts-enhancement-panel').scrollIntoViewIfNeeded()

  await expectGolden(page, 'operator-tts-ai-enhancement.png', false)
})

test('golden - IA Audio V2 avec suggestion expliquée', async ({ page }) => {
  await openStablePage(page, '/?demoRealtime=1')

  await page.locator('[data-tab="audio"]').click()
  const content = page.locator('.content-audio')
  await expect(content).toBeVisible()
  await content.locator('textarea').fill('Le message cite Jean 3:16.')
  await expect(content.getByText(/Référence explicite|Explicit reference/)).toBeVisible()
  await expect(content.getByText('100%', { exact: true })).toBeVisible()

  await expectGolden(page, 'operator-ia-audio-v2.png')
})

test('golden - IA Audio V2 compacte', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page, '/?demoRealtime=1')

  await page.locator('[data-tab="audio"]').click()
  const content = page.locator('.content-audio')
  await expect(content.getByRole('button', { name: /Direct Realtime|Realtime live/ })).toBeVisible()
  await content.locator('textarea').fill('Le message cite Jean 3:16.')
  await expect(content.getByText('100%', { exact: true })).toBeVisible()

  await expectGolden(page, 'operator-ia-audio-v2-compact.png', false)
})

test('golden - IA visuels après génération locale', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="visuels"]').click()
  const content = page.locator('.content-visuels')
  await expect(content).toBeVisible()
  await content.getByRole('button', { name: /Générer|Generate/ }).click()
  await expect(content.locator('.mpreview img')).toBeVisible()

  await expectGolden(page, 'operator-ia-visuels-generated.png')
})

test('golden - sondage ouvert avec QR et résultats', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="sondages"]').click()
  const content = page.locator('.content-sondages')
  await expect(content).toBeVisible()
  await content.getByRole('button', { name: '+1' }).first().click()
  await content.getByRole('button', { name: /Ouvrir|Open/ }).click()
  await expect(content.getByAltText(/QR code du lien de vote|Voting link QR code/)).toBeVisible()

  await expectGolden(page, 'operator-sondage-participation.png')

  await content.getByRole('button', { name: /Résultats live|Live results/ }).click()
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

test('golden - sortie de sondage QR puis résultat final', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/projection.html')
  const qrDataUrl = await QRCode.toDataURL('http://192.168.1.42:43120/p/demo-token', {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 420
  })
  const base = {
    kind: 'poll',
    question: 'Quel thème approfondir ?',
    options: [
      { label: 'La foi', votes: 18, pct: 60 },
      { label: 'La prière', votes: 12, pct: 40 }
    ],
    total: 30
  }

  await sendProjection(page, {
    ...base,
    mode: 'qr',
    joinUrl: 'http://192.168.1.42:43120/p/demo-token',
    qrDataUrl
  })
  await expect(page.locator('.poll-mode-qr')).toBeVisible()
  await expectGolden(page, 'projection-poll-qr.png', false)

  await sendProjection(page, { ...base, mode: 'final' })
  await expect(page.locator('.poll-mode-final')).toBeVisible()
  await expect(page.getByText('Résultat final · 30 votes')).toBeVisible()
  await expectGolden(page, 'projection-poll-final.png', false)
})

test('golden - écran de retour pasteur avec verset', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/return.html')

  await expect(page.locator('.rscreen.verse-mode')).toBeVisible()
  await expect(page.getByText(/Car Dieu a tant aimé le monde/)).toBeVisible()
  await expect(page.getByText('Jean 3:16', { exact: true })).toBeVisible()

  await expectGolden(page, 'return-verse.png', false)
})
