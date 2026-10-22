import { expect, test, type Page } from '@playwright/test'
import QRCode from 'qrcode'
import { MONTH_THEME_DEMO_SRC } from '../src/renderer/src/lib/demoMonthTheme'

const FIXED_NOW = Date.UTC(2026, 6, 10, 10, 30, 0)

/** Prépare un rendu reproductible, indépendant des CDN d'icônes ou de polices. */
async function openStablePage(page: Page, path = '/'): Promise<void> {
  await page.route(/https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)\//, (route) => route.abort())
  await page.addInitScript(
    ({ fixedNow }) => {
      const NativeDate = Date
      class FixedDate extends NativeDate {
        constructor(...args: ConstructorParameters<typeof Date>) {
          super(...((args.length ? args : [fixedNow]) as ConstructorParameters<typeof Date>))
        }

        static override now(): number {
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
  await expectFontsServed(page)
}

/**
 * `document.fonts.ready` se résout même quand une police n'a pas pu être chargée (réponse 403 de Vite
 * hors de sa liste autorisée, par exemple) : l'échec n'apparaîtrait qu'en écart de pixels, icônes en
 * carrés et police de repli. On échoue tôt et clairement sur toute face en erreur. (`fonts.check()` ne
 * convient pas : faux pour une face déclarée mais inutilisée, vrai pour une famille inconnue.)
 */
async function expectFontsServed(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  const failed = await page.evaluate(() => [...new Set([...document.fonts].filter((face) => face.status === 'error').map((face) => face.family))])
  expect(failed, `polices non servies : ${failed.join(', ')} (voir golden/README.md)`).toEqual([])
}

/** Couleur calculée (rgb(), rgba() ou color(srgb …)) en composantes 0-255 et opacité 0-1. */
function parseColor(value: string): { r: number, g: number, b: number, a: number } {
  const srgb = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/.exec(value)
  if (srgb) return { r: Number(srgb[1]) * 255, g: Number(srgb[2]) * 255, b: Number(srgb[3]) * 255, a: srgb[4] === undefined ? 1 : Number(srgb[4]) }
  const rgb = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(value)
  if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: rgb[4] === undefined ? 1 : Number(rgb[4]) }
  throw new Error(`Couleur non reconnue : ${value}`)
}

/** Ratio de contraste WCAG entre deux couleurs opaques. */
function contrastRatio(a: string, b: string): number {
  const lum = (value: string): number => {
    const { r, g, b: blue } = parseColor(value)
    const [x, y, z] = [r, g, blue].map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const [hi, lo] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (hi + 0.05) / (lo + 0.05)
}

/** Applique un thème intégré par le sélecteur de l'entête. */
async function selectTheme(page: Page, theme: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Thème', exact: true }).selectOption(theme)
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
}

/** La racine du document ne défile pas : seules les zones prévues (listes, réglages) défilent. */
async function expectRootUnscrolled(page: Page): Promise<void> {
  expect(await page.evaluate(() => {
    const root = document.scrollingElement!
    return { scrollTop: root.scrollTop, overflow: root.scrollHeight - root.clientHeight }
  })).toEqual({ scrollTop: 0, overflow: 0 })
}

/** Attend les images montées par l'onglet et fige les vidéos avant la double capture Playwright. */
async function expectGolden(page: Page, name: string, fullPage = true): Promise<void> {
  // Écran chargé à la demande : sous charge, son état d'attente (une .card) pouvait être capturé.
  await expect(page.getByText(/Chargement de l’écran…|Loading screen…/)).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  // Vignettes en chargement différé (loading="lazy") : réévalué jusqu'à ce que chaque image montée,
  // y compris celles rendues après le premier passage, soit chargée ou en échec. Une vignette différée
  // à plus de 1 250 px de la zone visible (marge de chargement minimale de Chromium) ne se charge qu'au
  // défilement et reste hors de la capture : elle n'est pas attendue.
  await page.waitForFunction(() => Array.from(document.images).every((image) => {
    const box = image.getBoundingClientRect()
    return image.complete || (image.loading === 'lazy' && (box.top > innerHeight + 1250 || box.bottom < -1250))
  }))
  await page.locator('img').evaluateAll(async (images: HTMLImageElement[]) => {
    await Promise.all(images.map(async (image) => {
      const box = image.getBoundingClientRect()
      if (image.loading === 'lazy' && (box.top > innerHeight + 1250 || box.bottom < -1250)) return
      if (!image.complete) {
        await new Promise<void>((resolve) => {
          image.addEventListener('load', () => resolve(), { once: true })
          image.addEventListener('error', () => resolve(), { once: true })
        })
      }
      await image.decode().catch(() => undefined)
    }))
  })
  await page.locator('video').evaluateAll((videos: HTMLVideoElement[]) => {
    videos.forEach((video) => {
      video.pause()
      video.removeAttribute('autoplay')
      try { video.currentTime = 0 } catch { /* source de démonstration sans piste vidéo */ }
    })
  })
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  // Après l'envoi du contenu (projection, retour) : une police propre à ce contenu est vérifiée aussi.
  await expectFontsServed(page)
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

/** Style de la référence relayé par la régie (canal du mock navigateur), avant le contenu projeté. */
async function sendReferenceStyle(page: Page, style: object): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await page.evaluate((value) => {
    const channel = new BroadcastChannel('ipl-reference-style')
    channel.postMessage(value)
    channel.close()
  }, style)
}

/** Styles de l'horloge et des minuteurs relayés par la régie (canal du mock navigateur). */
async function sendTimerStyle(page: Page, style: object): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await page.evaluate((value) => {
    const channel = new BroadcastChannel('ipl-timer-style')
    channel.postMessage(value)
    channel.close()
  }, style)
}

async function sendProjection(page: Page, payload: object): Promise<void> {
  // Le mock BroadcastChannel n'a pas le cache de rejeu du preload Electron :
  // laisser les effets React s'abonner avant le premier message du scénario.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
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
  await expect(page.getByRole('combobox', { name: /Jean 3:16/ })).toHaveValue('')
  await expect(page.locator('.content-bible .res')).toHaveCount(0)

  await expectGolden(page, 'operator-bible.png')
})

test('golden - console opérateur Bible compacte', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)

  await expect(page.locator('[data-tab="bible"]')).toHaveClass(/on/)
  await expect(page.locator('.quickbar')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ouvrir la Bible' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ouvrir les minuteurs' })).toBeVisible()

  await expectGolden(page, 'operator-bible-compact.png', false)
})

test('golden - régie Bible avec projection active', async ({ page }) => {
  await openStablePage(page)

  await page.getByRole('combobox', { name: /Jean 3:16/ }).fill('Jean 3:16')
  const verseResult = page.locator('.content-bible .res').filter({ hasText: 'Jean 3:16' }).first()
  await expect(verseResult).toContainText('Car Dieu a tant aimé le monde')
  await verseResult.getByRole('button', { name: 'Aperçu', exact: true }).click()
  await verseResult.getByRole('button', { name: 'Projeter' }).click()
  await expect(page.locator('.nav-status')).toHaveClass(/on/)
  await expect(page.locator('.monitor-assembly .monitor-live')).toHaveClass(/has-signal/)
  await page.getByRole('button', { name: 'Mettre en valeur', exact: true }).click()

  // Pastilles de couleur du surlignage : la pastille visible garde 18 px et la rangée garde son pas de
  // 23 px (la barre ne déborde pas, « Écran pasteur » reste entier). La zone cliquable fait 24 × 24 px
  // (WCAG 2.5.8) ; l'unique pixel de chevauchement entre deux voisines revient à la suivante, d'où le
  // bord droit testé à 10 px du centre (11 px moins l'arrondi sous-pixel ; 11,5 px pour la dernière).
  const swatches = page.locator('.monitor-toolbar .sw')
  await expect(swatches.first()).toBeVisible()
  const swatchLayout = await swatches.evaluateAll((buttons) => buttons.map((button, index) => {
    const box = button.getBoundingClientRect()
    const cx = box.left + box.width / 2
    const cy = box.top + box.height / 2
    const right = index === buttons.length - 1 ? 11.5 : 10
    const corners = [[-11.5, -11.5], [right, -11.5], [-11.5, 11.5], [right, 11.5], [-11.5, 0], [right, 0], [0, -11.5], [0, 11.5]]
    return {
      size: `${box.width}x${box.height}`,
      hit: corners.every(([dx, dy]) => document.elementFromPoint(cx + dx, cy + dy) === button),
      cx
    }
  }))
  expect(swatchLayout.map(({ size, hit }) => ({ size, hit })))
    .toEqual(swatchLayout.map(() => ({ size: '18x18', hit: true })))
  expect(swatchLayout.slice(1).map(({ cx }, index) => Math.round((cx - swatchLayout[index].cx) * 100) / 100))
    .toEqual(swatchLayout.slice(1).map(() => 23))
  expect(await page.locator('.monitor-toolbar').evaluate((toolbar) => toolbar.scrollWidth - toolbar.clientWidth)).toBe(0)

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

for (const compact of [false, true]) {
  test(`golden - navigateur Bible avec sélection${compact ? ' compacte' : ''}`, async ({ page }) => {
    if (compact) await page.setViewportSize({ width: 1024, height: 768 })
    await openStablePage(page)
    await page.getByRole('button', { name: 'Parcourir', exact: true }).click()
    const browser = page.locator('.browser')
    await browser.getByRole('button', { name: '1 Samuel', exact: true }).click()
    await browser.locator('.bcol.nums').first().getByRole('button', { name: '1', exact: true }).click()
    await browser.locator('.bcol.nums').last().getByRole('option', { name: '2', exact: true }).click()

    const header = browser.locator('.refpick-head')
    await expect(header.locator('.bch')).toHaveText('1 Samuel 1')
    await expect(header.locator('.selcount')).toHaveText('1 verset · 2')
    await header.getByRole('button', { name: 'Aperçu', exact: true }).click()
    await expect(page.locator('.monitor-assembly .monitor-preview')).toHaveClass(/has-signal/)
    await header.getByRole('button', { name: 'Ajouter au déroulé', exact: true }).click()
    await expect(header.getByRole('status')).toContainText('1 Samuel 1:2')
    // La région live reste montée : seul son message s'efface.
    await expect(header.getByRole('status')).toBeEmpty()
    await header.getByRole('button', { name: 'Projeter', exact: true }).click()
    await expect(page.locator('.nav-status')).toContainText('1 Samuel 1:2')
    await expect(page.locator('.monitor-assembly .monitor-live')).toHaveClass(/has-signal/)

    const headBox = (await header.boundingBox())!
    const readingBox = (await browser.locator('.chapterread').boundingBox())!
    const browserBox = (await browser.boundingBox())!
    // La lecture conserve la majorité de la largeur, même en petite fenêtre.
    expect(readingBox.width / browserBox.width).toBeGreaterThan(compact ? .57 : .68)
    expect(readingBox.y).toBeGreaterThanOrEqual(headBox.y + headBox.height - 1)
    expect(readingBox.height).toBeGreaterThan(100)
    for (const item of await header.locator('.bch, .selcount, button').all()) {
      const box = (await item.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(headBox.x)
      expect(box.x + box.width).toBeLessThanOrEqual(headBox.x + headBox.width)
      expect(Math.abs(box.y + box.height / 2 - headBox.y - headBox.height / 2)).toBeLessThan(2)
    }
    await expectGolden(page, `operator-bible-browse${compact ? '-compact' : ''}.png`)
  })
}

test('golden - bibliothèque de chants', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="chants"]').click()
  await expect(page.locator('.content-chants')).toBeVisible()
  await expect(page.getByText('À toi la gloire', { exact: true }).first()).toBeVisible()

  await expectGolden(page, 'operator-chants.png')
})

test('golden - nouveau chant avec deux strophes séparées par une ligne vide', async ({ page }) => {
  await openStablePage(page)
  await page.locator('[data-tab="chants"]').click()
  const songs = page.locator('.content-chants')
  await songs.getByRole('button', { name: 'Nouveau chant' }).click()
  const lyrics = songs.getByRole('textbox', { name: 'Paroles du chant' })
  await expect(lyrics).toHaveValue('')
  await lyrics.fill('Strophe 1\nLe mot édifier est le mot grecque "Oikodomeo"\n\nQui signifie :\n▪ Bâtir, construire (depuis les fondations)\n▪ Remettre en état, rebâtir, réparer\n▪ Fortifier\n')
  await expect(songs.getByLabel('Sections détectées').locator('.song-preview-section')).toHaveCount(2)
  await expect(songs.getByLabel('Sections détectées').locator('.song-preview-section').last()).toContainText('▪ Fortifier')
  await expectGolden(page, 'operator-chants-lines.png')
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

test('golden - médiathèque compacte avec recherche', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)
  await page.locator('[data-tab="medias"]').click()
  const media = page.locator('.content-medias')
  await media.getByRole('searchbox').fill('bordeaux')
  await expect(media.locator('.mtile')).toHaveCount(2)
  await media.locator('.mtile').first().click()
  await expect(media.locator('.mpreview')).toBeVisible()
  await expect(media.getByRole('searchbox')).toBeInViewport()
  await expect(media.getByRole('button', { name: 'Projeter', exact: true })).toBeInViewport()
  await expectGolden(page, 'operator-medias-compact.png', false)
})

test('golden - déroulé compact avec aperçu au clavier', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)
  await page.locator('[data-tab="deroule"]').click()
  const rows = page.locator('.content-deroule .drow')
  await rows.first().locator('.lab').focus()
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1).locator('.lab')).toBeFocused()
  await rows.nth(1).getByRole('button', { name: /^Aperçu / }).click()
  await expect(page.locator('.content-deroule .dstate.live')).toHaveCount(0)
  await expect(page.locator('.monitor-assembly .monitor-preview')).toContainText('Compte à rebours')
  await expectGolden(page, 'operator-deroule-compact.png', false)
})

for (const compact of [false, true]) {
  test(`golden - modèles de déroulé${compact ? ' compact' : ''}`, async ({ page }) => {
    if (compact) await page.setViewportSize({ width: 1024, height: 768 })
    await openStablePage(page)
    await page.locator('[data-tab="deroule"]').click()
    const plan = page.locator('.content-deroule')
    await plan.getByRole('button', { name: /^Modèles/ }).click()
    await plan.getByLabel('Nom du modèle', { exact: true }).fill('Culte du dimanche — louange et prédication')
    await plan.getByRole('button', { name: 'Enregistrer comme modèle', exact: true }).click()
    await plan.getByRole('button', { name: /^Créer depuis le modèle / }).click()
    const form = plan.getByRole('form', { name: 'Créer depuis le modèle', exact: true })
    await expect(form.getByLabel('Nom du nouveau déroulé')).toBeVisible()
    await expect(form.getByRole('button', { name: 'Créer un déroulé', exact: true })).toBeInViewport()
    await expectGolden(page, `operator-deroule-modeles${compact ? '-compact' : ''}.png`, !compact)
  })
}

const OPERATOR_VIEWS = [
  { tab: 'medias', name: 'operator-medias' },
  { tab: 'deroule', name: 'operator-deroule' },
  { tab: 'audio', name: 'operator-ia-audio' },
  { tab: 'tts', name: 'operator-tts' },
  { tab: 'captation', name: 'operator-captation' },
  { tab: 'direct', name: 'operator-direct' },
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
    if (view.tab === 'minuteurs') {
      await expect(page.locator('.timer-library-card')).toBeVisible()
      await expect(page.locator('.timer-preset-list')).toBeVisible()
      await expect(page.getByText('Prédication', { exact: true })).toBeVisible()
    }

    await expectGolden(page, `${view.name}.png`)
  })
}

for (const tab of ['captation', 'direct', 'minuteurs', 'projection', 'parametres', 'sondages']) {
  test(`golden - design menu compact ${tab}`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await openStablePage(page)
    await page.locator(`[data-tab="${tab}"]`).click()
    await expect(page.locator(`.content-${tab} .ch, .content-${tab} .sectitle`).first()).toBeVisible()
    await expect(page.locator(`[data-tab="${tab}"]`)).toHaveAttribute('aria-current', 'page')
    expect(await page.locator('.main').evaluate((main) => main.scrollWidth <= main.clientWidth + 1)).toBe(true)
    if (tab === 'captation') await expect(page.locator('.capture-console').getByRole('button', { name: 'Démarrer', exact: true })).toBeInViewport({ ratio: .95 })
    if (tab === 'projection') for (const tile of ['home', 'timer', 'black']) await expect(page.locator(`.qtile-${tile}`)).toBeInViewport({ ratio: .95 })
    if (tab === 'parametres') await expect(page.getByRole('button', { name: 'Enregistrer les paramètres', exact: true })).toBeInViewport({ ratio: .95 })
    await expectGolden(page, `operator-${tab}-compact.png`, false)
  })
}

for (const theme of ['Daylight', 'Contraste']) {
  test(`golden - design menu thème ${theme}`, async ({ page }) => {
    await openStablePage(page)
    await page.locator('[data-tab="chants"]').click()
    await expect(page.locator('.song-display-section').first()).toBeVisible()
    await page.getByRole('combobox', { name: 'Thème', exact: true }).selectOption(theme)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expectGolden(page, `operator-design-${theme.toLowerCase()}.png`)
  })
}

test('golden - design navigation réduite', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)
  await page.getByRole('button', { name: 'Réduire le menu latéral', exact: true }).click()
  await page.getByRole('button', { name: 'Chants', exact: true }).click()
  await expect(page.locator('.song-display-section').first()).toBeVisible()
  await expect(page.locator('.op')).toHaveClass(/nav-collapsed/)
  await expect(page.locator('[data-tab="chants"]')).toHaveAttribute('aria-current', 'page')
  await expectFontsServed(page)
  await expect(page.locator('.op')).toHaveScreenshot('operator-navigation-collapsed.png')
})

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
  await expect(content.locator('.audio-suggestion').getByRole('button', { name: 'Projeter', exact: true }).first()).toBeInViewport({ ratio: .95 })

  await expectGolden(page, 'operator-ia-audio-v2-compact.png', false)
})

for (const compact of [false, true]) {
  test(`golden - IA visuels modèles de description${compact ? ' compacts' : ''}`, async ({ page }) => {
    if (compact) await page.setViewportSize({ width: 1024, height: 768 })
    await openStablePage(page)
    await page.locator('[data-tab="visuels"]').click()
    const content = page.locator('.content-visuels')
    const prompt = content.getByRole('textbox', { name: 'Description du visuel' })
    await expect(prompt).toBeEnabled()
    await prompt.fill('Une description personnelle à conserver')
    await content.getByText('Modèles de description', { exact: true }).click()
    const templates = content.locator('details').filter({ hasText: 'Modèles de description' })
    await expect(templates).toHaveAttribute('open', '')
    await templates.getByRole('combobox', { name: 'Modèle', exact: true }).selectOption('announcement')
    await templates.getByRole('button', { name: 'Appliquer ce modèle' }).click()

    await expect(prompt).toHaveValue(/^Un visuel pour annoncer un événement,/)
    await expect(content.getByRole('combobox', { name: 'Format', exact: true })).toHaveValue('1:1')
    await expect(content.getByRole('button', { name: 'Abstrait', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(templates.getByRole('button', { name: 'Restaurer ma description' })).toBeVisible()
    await expect(content.getByRole('button', { name: 'Générer', exact: true })).toBeEnabled()
    await expect(content.locator('.visual-preview img')).toHaveCount(0)
    await templates.scrollIntoViewIfNeeded()
    await expect(templates.getByRole('combobox', { name: 'Modèle', exact: true })).toBeInViewport()
    await expect(templates.getByRole('button', { name: 'Appliquer ce modèle' })).toBeInViewport()

    await expectGolden(page, `operator-ia-visuels-templates${compact ? '-compact' : ''}.png`, !compact)
  })
}

test('golden - IA visuels après génération locale', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="visuels"]').click()
  const content = page.locator('.content-visuels')
  await expect(content).toBeVisible()
  await content.getByRole('button', { name: /Générer|Generate/ }).click()
  await expect(content.locator('.visual-preview img')).toBeVisible()

  await expectGolden(page, 'operator-ia-visuels-generated.png')
})

for (const compact of [false, true]) {
  test(`golden - IA visuels composition locale${compact ? ' compacte' : ''}`, async ({ page }) => {
    if (compact) await page.setViewportSize({ width: 1024, height: 768 })
    await openStablePage(page)
    await page.locator('[data-tab="visuels"]').click()
    const content = page.locator('.content-visuels')
    await content.getByRole('button', { name: 'Générer', exact: true }).click()
    await content.getByRole('button', { name: 'Texte, logo et cadrage' }).click()
    await content.getByRole('textbox', { name: 'Texte à afficher' }).fill('Bienvenue à tous')
    await content.getByText('Logo', { exact: true }).click()
    await content.getByRole('combobox', { name: 'Image du logo' }).selectOption({ label: 'Logo église' })
    await content.getByRole('checkbox', { name: 'Je dispose des droits nécessaires pour utiliser ce logo.' }).check()
    await expect(content.getByRole('button', { name: 'Enregistrer une copie PNG' })).toBeEnabled()
    if (compact) await content.locator('.visual-composer').scrollIntoViewIfNeeded()
    await expectGolden(page, `operator-ia-visuels-composition${compact ? '-compact' : ''}.png`, !compact)
  })
}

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
  await page.locator('#settings-data-title').scrollIntoViewIfNeeded()
  await expect(page.locator('#settings-data-title')).toBeInViewport()
  await expect(page.locator('.content-parametres')).toBeVisible()

  await expectGolden(page, 'operator-parametres-advanced.png', false)
})

test('golden - paramètres — éditeur de thème', async ({ page }) => {
  await openStablePage(page)

  await page.locator('[data-tab="parametres"]').click()
  // Brouillon généré depuis le fond le plus utilisé (mode navigateur : premier fond intégré).
  const create = page.getByRole('button', { name: 'Créer depuis mon fond le plus utilisé', exact: true })
  await expect(create).toBeEnabled()
  await create.click()
  await expect(page.getByRole('heading', { name: 'Nouveau thème', exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Nom', exact: true })).toHaveValue(/^Thème /)
  await expect(page.getByRole('img', { name: 'Aperçu en direct — Projection', exact: true }).locator('img')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Contrastes', exact: true })).toContainText('Tous les textes sont lisibles')
  // Rien n'est appliqué tant que le brouillon n'est pas enregistré.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'Studio')
  // Seule la liste des réglages a défilé : la barre du haut reste en place (la capture de .op ne le voit pas).
  await expectRootUnscrolled(page)

  await expectGolden(page, 'operator-parametres-theme-editor.png', false)
})

for (const size of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
  test(`golden - la racine ne défile pas (éditeur de thème, synthèse vocale) en ${size.width}`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(size)
    await openStablePage(page)
    // Abandon du brouillon : la confirmation est acceptée.
    page.on('dialog', (dialog) => void dialog.accept())

    await page.locator('[data-tab="parametres"]').click()
    await expect(page.locator('.content-parametres .settings-sections')).toBeVisible()
    await expectRootUnscrolled(page)
    await page.getByRole('button', { name: 'Créer depuis mon fond le plus utilisé', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Nouveau thème', exact: true })).toBeVisible()
    await expectRootUnscrolled(page)
    // L'éditeur est amené en haut de la liste des réglages, qui seule a défilé.
    expect(await page.locator('.settings-sections').evaluate((list) => {
      const editor = list.querySelector('.theme-editor') ?? list.querySelector('section[aria-labelledby]')
      return Math.abs((editor?.getBoundingClientRect().top ?? -1) - list.getBoundingClientRect().top) < 2 && list.scrollTop > 0
    })).toBe(true)
    await page.getByRole('button', { name: 'Retour aux thèmes', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Créer depuis mon fond le plus utilisé', exact: true })).toBeVisible()
    await expectRootUnscrolled(page)

    await page.locator('[data-tab="tts"]').click()
    await expect(page.locator('.content-tts .tts-speed-control')).toBeVisible()
    await expectRootUnscrolled(page)
  })
}

// États sélectionné et survol des listes (Sondages, Synthèse vocale, versions de Paramètres) : la
// surcouche des menus ne doit plus écraser la teinte de sélection ni le retour au survol.
test('golden - états sélectionné et survol des listes', async ({ page }) => {
  // Deux thèmes × trois écrans, avec survols réels : plus long qu'une capture.
  test.slow()
  await openStablePage(page)
  const background = (locator: ReturnType<Page['locator']>): Promise<string> => locator.evaluate((node) => getComputedStyle(node).backgroundColor)
  const states = async (on: ReturnType<Page['locator']>, off: ReturnType<Page['locator']>): Promise<Record<string, string>> => {
    await page.mouse.move(0, 0)
    const rest = { on: await background(on), off: await background(off) }
    await off.hover()
    const offHover = await background(off)
    await on.hover()
    return { ...rest, offHover, onHover: await background(on) }
  }
  const distinct = (values: Record<string, string>): void => {
    expect(values.on, 'sélection teintée').not.toBe(values.off)
    expect(values.offHover, 'survol').not.toBe(values.off)
    expect(values.onHover, 'survol de la sélection').not.toBe(values.on)
  }

  for (const theme of ['Studio', 'Daylight']) {
    if (theme !== 'Studio') await selectTheme(page, theme)
    await page.locator('[data-tab="sondages"]').click()
    const rows = page.locator('.content-sondages .poll-list-row')
    await expect(rows.first()).toBeVisible()
    if (await rows.count() < 2) await page.locator('.content-sondages').getByRole('button', { name: 'Nouveau sondage', exact: true }).click()
    await expect(rows.nth(1)).toBeVisible()
    distinct(await states(page.locator('.content-sondages .poll-list-row.on'), page.locator('.content-sondages .poll-list-row:not(.on)').first()))

    await page.locator('[data-tab="tts"]').click()
    const voices = page.locator('.content-tts .tts-voice-card')
    await expect(voices.nth(1)).toBeVisible()
    const voice = await states(page.locator('.content-tts .tts-voice-card.on'), page.locator('.content-tts .tts-voice-card:not(.on)').first())
    expect(voice.on, 'voix sélectionnée teintée').not.toBe(voice.off)
    // Modèles : un seul en synthèse locale, trois chez ElevenLabs.
    const models = page.locator('.content-tts .tts-models button')
    if (await models.count() < 2) await page.locator('.content-tts').getByRole('button', { name: 'ElevenLabs' }).click()
    await expect(models.nth(1)).toBeVisible()
    const model = await states(page.locator('.content-tts .tts-models button.on'), page.locator('.content-tts .tts-models button:not(.on)').first())
    expect(model.on, 'modèle sélectionné teinté').not.toBe(model.off)

    await page.locator('[data-tab="parametres"]').click()
    const versions = page.locator('.content-parametres .version-choice')
    await expect(versions.nth(1)).toBeVisible()
    // Toutes les versions sont visibles par défaut : on en masque une pour comparer les deux états.
    if (!await page.locator('.content-parametres .version-choice:not(.on)').count()) await page.locator('.content-parametres .version-choice.on:not(.def)').last().click()
    // Une version non visible ne change que de bordure au survol ; la visible s'éclaircit.
    const version = await states(page.locator('.content-parametres .version-choice.on').first(), page.locator('.content-parametres .version-choice:not(.on)').first())
    expect(version.on, 'version visible teintée').not.toBe(version.off)
    expect(version.onHover, 'survol de la version visible').not.toBe(version.on)
  }
})

// Couleurs dérivées du thème : sélection du sélecteur de sorties et miniature pasteur.
test('golden - sélecteur de sorties et miniature pasteur suivent le thème', async ({ page }) => {
  await openStablePage(page)
  await selectTheme(page, 'Bordeaux')
  await page.locator('.btn-out').click()
  const selected = page.locator('.scrpop .popr.on')
  await expect(selected).toBeVisible()
  // Teinte à 13 % de l'accent Bordeaux #e8607a, et non du bleu Studio.
  const tint = parseColor(await selected.evaluate((node) => getComputedStyle(node).backgroundColor))
  expect([Math.round(tint.r), Math.round(tint.g), Math.round(tint.b), Number(tint.a.toFixed(2))]).toEqual([232, 96, 122, 0.13])
  await page.keyboard.press('Escape')

  await selectTheme(page, 'Océan')
  const pastorTab = page.getByRole('tab', { name: /Pasteur/ })
  await pastorTab.click()
  const thumbnail = page.locator('#monitor-panel-pastor .rprev').first()
  await expect(thumbnail).toBeVisible()
  // Fond de la vraie fenêtre pasteur (.rscreen) : --slide d'Océan, #03181c.
  expect(await thumbnail.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgb(3, 24, 28)')
})

// Durée d'une prise en cours : lisible sur un thème clair (≥ 3:1 pour un texte de grande taille).
test('golden - Captation compacte en cours de prise, thème Daylight', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)
  await selectTheme(page, 'Daylight')
  await page.locator('[data-tab="captation"]').click()
  const capture = page.locator('.capture-console')
  await expect(capture.getByRole('button', { name: 'Démarrer', exact: true })).toBeVisible()
  // État « enregistrement » posé à la main : le mock navigateur n'a pas de micro.
  await capture.evaluate((node) => node.classList.add('recording'))
  const colors = await capture.evaluate((node) => ({
    text: getComputedStyle(node.querySelector('.big-timer')!).color,
    background: getComputedStyle(node).backgroundColor
  }))
  expect(contrastRatio(colors.text, colors.background)).toBeGreaterThanOrEqual(4.5)
  await expectGolden(page, 'operator-captation-recording-daylight.png', false)
})

test('golden - sortie de projection verset', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/projection.html')
  await sendProjection(page, {
    kind: 'verse',
    text: "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle.",
    reference: 'Jean 3:16 · LSG',
    emphasis: ['Dieu', 'aimé', 'vie', 'éternelle']
  })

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
  await sendProjection(page, {
    kind: 'verse',
    text: "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle.",
    reference: 'Jean 3:16 · LSG'
  })

  await expect(page.locator('.rscreen.verse-mode')).toBeVisible()
  await expect(page.getByText(/Car Dieu a tant aimé le monde/)).toBeVisible()
  await expect(page.locator('.verse-ref-label')).toHaveText('Jean 3:16')

  await expectGolden(page, 'return-verse.png', false)
})

test('golden - chant long paginé en régie compacte', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)
  await page.locator('[data-tab="chants"]').click()
  const songs = page.locator('.content-chants')
  await songs.getByRole('button', { name: 'Nouveau chant' }).click()
  await songs.getByRole('textbox', { name: 'Titre du chant' }).fill('Ta fidélité')
  const text = Array.from({ length: 13 }, (_, i) => `Parole ${i + 1} — Nous chantons ta fidélité`).join('\n')
  await songs.getByRole('textbox', { name: 'Paroles du chant' }).fill(text)
  await page.locator('[data-tab="bible"]').click()
  await page.locator('[data-tab="chants"]').click()
  await expect(songs.getByRole('textbox', { name: 'Paroles du chant' })).toHaveValue(text)
  await songs.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await expect(songs.locator('.song-display-section')).toHaveCount(1)
  await page.locator('[data-tab="bible"]').click()
  await page.locator('[data-tab="chants"]').click()
  await songs.locator('.song-display-section').first().getByRole('button', { name: 'Projeter', exact: true }).click()
  await page.keyboard.press('PageDown')
  await expect(page.locator('.pageind')).toHaveText('2/3')
  await expect(songs).toContainText('3 pages en projection')
  await expectGolden(page, 'operator-song-pages-compact.png', false)
})

for (const target of ['projection', 'return'] as const) {
  test(`golden - longue strophe lisible ${target}`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await openStablePage(page, `/${target}.html`)
    const text = Array.from({ length: 6 }, (_, i) => `Parole ${i + 1} — Nous chantons ta fidélité`).join('\n')
    await sendProjection(page, { kind: 'song', title: 'Ta fidélité — Strophe 1 · 1/4', text, emphasis: ['0:8'] })
    if (target === 'return') {
      await page.evaluate(() => {
        const channel = new BroadcastChannel('ipl-return')
        channel.postMessage({ text: '09:58', label: 'Prédication', alert: null })
        channel.close()
      })
      await expect(page.locator('.rtimer-v')).toHaveText('09:58')
    }
    const lyrics = page.locator(target === 'projection' ? '.pverse' : '.rtext')
    await expect(lyrics).toHaveText(text)
    await expect.poll(() => lyrics.evaluate((node) => {
      const rect = node.getBoundingClientRect()
      return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth
        && node.scrollWidth <= node.clientWidth + 1 && parseFloat(getComputedStyle(node).fontSize) >= 32
    })).toBe(true)
    await expectGolden(page, `${target}-song-pages.png`, false)
  })
}

// Styles de la référence biblique (Paramètres › Référence biblique) : rendu, place et absence de débordement.
const REFERENCE_STYLE_CASES = [
  { name: 'capsule-haut-centre', size: { width: 1600, height: 900 }, reference: 'Exode 4:30 · LSG',
    style: { preset: 'capsule', position: 'top-center', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme' } },
  { name: 'bandeau-personnalise', size: { width: 1600, height: 900 }, reference: 'Exode 4:30 · LSG',
    style: { preset: 'bandeau', position: 'top-left', size: 'large', version: 'badge', transform: 'uppercase', colors: 'custom', accent: '#f0b36a', background: 0.9 } },
  { name: 'souligne-bas-droite', size: { width: 1024, height: 768 }, reference: '1 Thessaloniciens 4:13-18 · NEG79',
    style: { preset: 'souligne', position: 'bottom-right', size: 'large', version: 'text', transform: 'uppercase', colors: 'theme' } },
  { name: 'classique', size: { width: 1024, height: 768 }, reference: '1 Thessaloniciens 4:13-18 · NEG79',
    style: { preset: 'classique', position: 'top-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme' } }
] as const

for (const { name, size, reference, style } of REFERENCE_STYLE_CASES) {
  test(`golden - projection — styles de référence : ${name}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openStablePage(page, '/projection.html')
    await sendReferenceStyle(page, style)
    await sendProjection(page, {
      kind: 'verse',
      text: "Nous ne voulons pas, frères, que vous soyez dans l'ignorance au sujet de ceux qui dorment, afin que vous ne vous affligiez pas comme les autres qui n'ont point d'espérance.",
      reference
    })
    const ref = page.locator('.pc.verse-content > .pref.verse-ref')
    await expect(ref).toHaveAttribute('data-ref-style', style.preset)
    // La référence et le verset restent entiers à l'écran, sans se chevaucher.
    await expect.poll(() => page.evaluate(() => {
      const inside = (node: Element | null): boolean => {
        const rect = node?.getBoundingClientRect()
        return !!rect && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5
      }
      const refNode = document.querySelector('.pref.verse-ref')
      const verse = document.querySelector('.pverse')
      const a = refNode?.getBoundingClientRect()
      const b = verse?.getBoundingClientRect()
      const apart = !!a && !!b && (a.bottom <= b.top + 1 || b.bottom <= a.top + 1)
      return inside(refNode) && inside(verse) && apart && (refNode?.scrollWidth ?? 0) <= (refNode?.clientWidth ?? 0) + 1
    })).toBe(true)
    await expectGolden(page, `projection-reference-${name}.png`, false)
  })
}

// Styles de l'horloge et du minuteur de l'écran pasteur (Paramètres › Horloge et minuteurs) : rendu,
// états écrits, cohabitation avec la référence dans l'en-tête et absence de débordement.
const CLOCK = { preset: 'panneau', format: 'hh:mm:ss', hour12: false, size: 'medium', colors: 'theme' }
const TIMER = { preset: 'panneau', label: 'beside', size: 'medium', progress: false, colors: 'theme' }
const COUNTDOWN = { preset: 'grand', size: 'medium', showLabel: true }
const BADGE = { preset: 'badge', position: 'top-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme' }
const PASTOR_TIMER_CASES = [
  { name: 'horloge-segments-12h', size: { width: 1600, height: 900 }, reference: BADGE, timer: null,
    style: { clock: { ...CLOCK, preset: 'segments', format: 'hh:mm', hour12: true, size: 'large' }, timer: TIMER, countdown: COUNTDOWN } },
  { name: 'minuteur-neon-seuil-barre', size: { width: 1024, height: 768 }, reference: BADGE,
    timer: { text: '01:12', label: 'Témoignage de la famille Dupont', alert: 'warn', progress: 0.88 },
    style: { clock: CLOCK, timer: { ...TIMER, preset: 'neon', progress: true }, countdown: COUNTDOWN } },
  { name: 'minuteur-contour-depasse-grand', size: { width: 1024, height: 768 },
    reference: { ...BADGE, preset: 'bandeau', size: 'large', transform: 'uppercase' },
    timer: { text: '-1:02:05', label: 'Témoignage de la famille Dupont', alert: 'over', progress: 1 },
    style: { clock: CLOCK, timer: { ...TIMER, preset: 'contour', label: 'above', size: 'large', progress: true }, countdown: COUNTDOWN } },
  { name: 'minuteur-classique-personnalise', size: { width: 1600, height: 900 }, reference: BADGE,
    timer: { text: '07:24', label: 'Prédication', progress: 0.26 },
    style: { clock: CLOCK, timer: { ...TIMER, preset: 'classique', progress: true, colors: 'custom', normal: '#1d2a6b', warn: '#ff8800', over: '#a000c8' }, countdown: COUNTDOWN } }
] as const

for (const { name, size, reference, timer, style } of PASTOR_TIMER_CASES) {
  test(`golden - pasteur — styles d'horloge et de minuteur : ${name}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openStablePage(page, '/return.html')
    await sendReferenceStyle(page, reference)
    await sendTimerStyle(page, style)
    await sendProjection(page, {
      kind: 'verse',
      text: "Nous ne voulons pas, frères, que vous soyez dans l'ignorance au sujet de ceux qui dorment, afin que vous ne vous affligiez pas comme les autres qui n'ont point d'espérance.",
      reference: '1 Thessaloniciens 4:13-18 · NEG79'
    })
    if (timer) {
      await page.evaluate((value) => {
        const channel = new BroadcastChannel('ipl-return')
        channel.postMessage(value)
        channel.close()
      }, timer)
      await expect(page.locator('.rtimer-v')).toHaveText(timer.text)
      // L'état ne repose pas sur la seule couleur.
      if ('alert' in timer) await expect(page.locator('.td-state')).toHaveText(timer.alert === 'over' ? 'Temps dépassé' : 'Seuil atteint')
    }
    const display = page.locator('.rheader > .td')
    await expect(display).toHaveAttribute('data-td-style', timer ? style.timer.preset : style.clock.preset)
    // Horloge ou minuteur, référence et texte restent entiers à l'écran, sans se chevaucher.
    await expect.poll(() => page.evaluate(() => {
      const inside = (node: Element | null): boolean => {
        const rect = node?.getBoundingClientRect()
        return !!rect && rect.left >= -0.5 && rect.top >= -0.5 && rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5
      }
      const td = document.querySelector('.rheader > .td')
      const ref = document.querySelector('.rheader > .rref.verse-ref')
      const text = document.querySelector('.rtext')
      const a = td?.getBoundingClientRect()
      const b = ref?.getBoundingClientRect()
      const apart = !!a && !!b && (a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)
      const fits = [...(td?.querySelectorAll('.td-value, .td-label') ?? [])].every((node) => node.scrollWidth <= node.clientWidth + 1 && inside(node))
      return inside(td) && inside(ref) && inside(text) && apart && fits
    })).toBe(true)
    await expectGolden(page, `return-timer-${name}.png`, false)
  })
}

test('golden - projection — compte à rebours néon', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page, '/projection.html')
  await sendTimerStyle(page, { clock: CLOCK, timer: TIMER, countdown: { preset: 'neon', size: 'large', showLabel: true } })
  await sendProjection(page, { kind: 'timer', text: '-1:02:05', label: 'Le culte commence dans' })
  const countdown = page.locator('.pc.cd')
  await expect(countdown).toHaveAttribute('data-cd-style', 'neon')
  await expect(countdown.locator('.cd-label')).toHaveText('Le culte commence dans')
  await expect.poll(() => countdown.locator('.cd-value').evaluate((node) => {
    const rect = node.getBoundingClientRect()
    return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
  })).toBe(true)
  await expectGolden(page, 'projection-countdown-neon.png', false)
})

// Rendu par défaut d'avant les styles (vérifié sans capture) : horloge historique ; en 1024 px, le
// minuteur replie son libellé au-dessus de la valeur au lieu de faire passer la référence à la ligne ;
// compte à rebours aux mesures historiques. Envois répétés : le mock peut perdre un premier message.
test('golden - pasteur et projection — rendu par défaut des minuteurs inchangé', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page, '/return.html')
  const clock = page.locator('.rheader > .rclock.td')
  await expect(clock).toHaveCSS('opacity', '0.96')
  await expect(clock).toHaveCSS('background-color', 'color(srgb 0.0117647 0.0313726 0.0705882 / 0.5)')
  const post = (channel: string, value: object): Promise<void> => page.evaluate(({ channel, value }) => {
    const sender = new BroadcastChannel(channel)
    sender.postMessage(value)
    sender.close()
  }, { channel, value })
  await expect(async () => {
    await post('ipl-projection', { kind: 'verse', text: 'Car Dieu a tant aimé le monde.', reference: '1 Thessaloniciens 4:13-18 · NEG79' })
    await post('ipl-return', { text: '-00:42', label: 'Prédication', alert: 'over' })
    await expect(page.locator('.rheader > .rref.verse-ref')).toBeVisible({ timeout: 500 })
    await expect(page.locator('.rtimer-v')).toHaveText('-00:42', { timeout: 500 })
  }).toPass()
  const layout = await page.evaluate(() => {
    const box = (selector: string): DOMRect => document.querySelector(selector)!.getBoundingClientRect()
    const middle = (rect: DOMRect): number => rect.top + rect.height / 2
    return {
      referenceOnOneLine: Math.abs(middle(box('.rref .verse-ref-version')) - middle(box('.rref .verse-ref-label'))) < 6,
      labelAboveValue: box('.rtimer-l').bottom <= box('.rtimer-v').top + 1
    }
  })
  expect(layout).toEqual({ referenceOnOneLine: true, labelAboveValue: true })

  await openStablePage(page, '/projection.html')
  await expect(async () => {
    await post('ipl-projection', { kind: 'timer', text: '05:00', label: 'Le culte commence dans' })
    await expect(page.locator('.pc.cd .cd-value')).toHaveText('05:00', { timeout: 500 })
  }).toPass()
  const value = page.locator('.pc.cd .cd-value')
  await expect(value).toHaveCSS('line-height', 'normal')
  await expect(value).toHaveCSS('letter-spacing', '2px')
  await expect(value).toHaveCSS('text-shadow', 'rgba(0, 0, 0, 0.6) 0px 2px 18px')
})
// Identité de l'église (Paramètres › Identité de l'église) : réglages, rendu sur un verset et
// évitement de la référence. Logo : celui de démonstration de la médiathèque du mode navigateur.
const DEMO_LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="96" fill="#e5bf75"/><path d="M89 45h22v43h38v22h-38v45H89v-45H51V88h38z" fill="#172033"/></svg>')}`
const CHURCH_BRAND = { name: 'Église évangélique de la Grâce', logoMediaId: 6, logoSrc: DEMO_LOGO, display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false }
const BRAND_VERSE = {
  kind: 'verse',
  text: "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle.",
  reference: 'Jean 3:16 · LSG'
}

/** Identité relayée par la régie (canal du mock navigateur), renvoyée jusqu'à ce que la sortie l'affiche. */
async function sendChurchBrand(page: Page, brand: object): Promise<void> {
  await expect(async () => {
    await page.evaluate((value) => {
      const channel = new BroadcastChannel('ipl-church-brand')
      channel.postMessage(value)
      channel.close()
    }, brand)
    await expect(page.locator('.pscreen > .church-brand')).toBeVisible({ timeout: 500 })
  }).toPass()
}

/**
 * L'identité reste entière à l'écran, à l'écart de la référence et du verset (`withReference` :
 * false pour un chant ou un texte libre, sans référence).
 */
async function expectChurchBrandApart(page: Page, withReference = true): Promise<void> {
  await expect.poll(() => page.evaluate((referenceExpected) => {
    const rect = (selector: string): DOMRect | undefined => document.querySelector(selector)?.getBoundingClientRect()
    const brand = rect('.church-brand')
    const apart = (other?: DOMRect): boolean => !!brand && !!other
      && (brand.right <= other.left + 1 || other.right <= brand.left + 1 || brand.bottom <= other.top + 1 || other.bottom <= brand.top + 1)
    const inside = !!brand && brand.left >= 0 && brand.top >= 0 && brand.right <= innerWidth + 0.5 && brand.bottom <= innerHeight + 0.5
    return inside && (referenceExpected ? apart(rect('.pref.verse-ref')) : !rect('.pref.verse-ref')) && apart(rect('.pverse'))
  }, withReference)).toBe(true)
}

test('golden - paramètres — identité de l’église', async ({ page }) => {
  await openStablePage(page)
  await page.locator('[data-tab="parametres"]').click()
  const section = page.getByRole('region', { name: 'Identité de l’église', exact: true })
  await section.getByRole('textbox', { name: /Nom de l’église/ }).fill('Église évangélique de la Grâce')
  await section.getByRole('radiogroup', { name: 'Logo', exact: true }).getByRole('radio', { name: 'Logo église', exact: true }).click()
  await section.getByRole('radiogroup', { name: 'Taille', exact: true }).getByRole('radio', { name: 'Grande', exact: true }).click()
  await expect(section.getByText('Appliqué aux écrans et enregistré.')).toBeVisible()
  // Aperçu en direct : logo et nom en bas à droite, la référence par défaut garde le haut à gauche.
  const mark = section.locator('.refstyle-preview .church-brand')
  await expect(mark).toHaveAttribute('data-brand-position', 'bottom-right')
  await expect(mark.locator('img')).toBeVisible()
  // Section en haut de la zone visible : titre, aperçu et premiers réglages.
  await page.locator('#settings-brand-title').evaluate((title) => title.scrollIntoView({ block: 'start' }))
  await expect(page.locator('#settings-brand-title')).toBeInViewport()
  await expectGolden(page, 'operator-parametres-church-brand.png', false)
})

test('golden - projection — identité de l’église : logo et nom', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/projection.html')
  await sendProjection(page, BRAND_VERSE)
  await expect(page.locator('.pc.verse-content > .pref.verse-ref')).toBeVisible()
  await sendChurchBrand(page, CHURCH_BRAND)
  const mark = page.locator('.pscreen > .church-brand')
  await expect(mark).toHaveAttribute('data-brand-position', 'bottom-right')
  await expect(mark.locator('.church-brand-name')).toHaveText('Église évangélique de la Grâce')
  await expectChurchBrandApart(page)
  await expectGolden(page, 'projection-church-brand.png', false)
})

test('golden - projection — identité de l’église : évite la référence et le bandeau', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page, '/projection.html')
  // Même coin que la référence (capsule en bas à gauche) : l'identité monte en haut à gauche.
  await sendReferenceStyle(page, { preset: 'capsule', position: 'bottom-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme' })
  await sendProjection(page, BRAND_VERSE)
  await sendChurchBrand(page, { ...CHURCH_BRAND, position: 'bottom-left', size: 'large' })
  const mark = page.locator('.pscreen > .church-brand')
  await expect(mark).toHaveAttribute('data-brand-position', 'top-left')
  await expectChurchBrandApart(page)
  // Bandeau : il occupe tout le bas, l'identité choisie en bas à droite passe en haut à droite.
  await sendReferenceStyle(page, { preset: 'bandeau', position: 'top-left', size: 'large', version: 'badge', transform: 'uppercase', colors: 'theme' })
  await sendChurchBrand(page, { ...CHURCH_BRAND, position: 'bottom-right', size: 'large' })
  await expect(page.locator('.pc.verse-content')).toHaveAttribute('data-ref-style', 'bandeau')
  await expect(mark).toHaveAttribute('data-brand-position', 'top-right')
  await expectChurchBrandApart(page)
  await expectGolden(page, 'projection-church-brand-bandeau.png', false)
})

// Passage long : le texte ajusté remplit tout son cadre, jusqu'au bord occupé par l'identité.
const BRAND_LONG_VERSE = {
  kind: 'verse',
  text: "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle. "
    + "Dieu, en effet, n'a pas envoyé son Fils dans le monde pour qu'il juge le monde, mais pour que le monde soit sauvé par lui. "
    + "Celui qui croit en lui n'est point jugé; mais celui qui ne croit pas est déjà jugé, parce qu'il n'a pas cru au nom du Fils unique de Dieu. "
    + "Et ce jugement c'est que, la lumière étant venue dans le monde, les hommes ont préféré les ténèbres à la lumière, parce que leurs oeuvres étaient mauvaises.",
  reference: 'Jean 3:16-19 · LSG'
}
const LONG_REFERENCE = '1 Thessaloniciens 5:16-18 · Louis Segond 1910'

test('golden - projection — identité de l’église : verset long, bandeau et référence centrée', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page, '/projection.html')
  const mark = page.locator('.pscreen > .church-brand')
  const reference = { size: 'large', version: 'badge', transform: 'theme', colors: 'theme' }
  // Bandeau : l'identité monte en haut à droite et le verset commence sous elle.
  await sendReferenceStyle(page, { ...reference, preset: 'bandeau', position: 'top-left' })
  await sendProjection(page, BRAND_LONG_VERSE)
  await sendChurchBrand(page, { ...CHURCH_BRAND, size: 'large' })
  await expect(mark).toHaveAttribute('data-brand-position', 'top-right')
  await expectChurchBrandApart(page)
  await expectGolden(page, 'projection-church-brand-long.png', false)
  // Référence par défaut en haut à gauche : en bas à droite, le verset s'arrête au-dessus de l'identité.
  await sendReferenceStyle(page, { ...reference, preset: 'badge', position: 'top-left', size: 'medium' })
  await expect(page.locator('.pc.verse-content')).toHaveAttribute('data-ref-style', 'badge')
  await expect(mark).toHaveAttribute('data-brand-position', 'bottom-right')
  await expectChurchBrandApart(page)
  // Référence centrée (ou longue) sur le même bord que l'identité : celle-ci change de bord.
  await sendProjection(page, { ...BRAND_VERSE, reference: LONG_REFERENCE })
  await sendReferenceStyle(page, { ...reference, preset: 'badge', position: 'top-center' })
  await sendChurchBrand(page, { ...CHURCH_BRAND, name: 'Église évangélique baptiste de la Grâce et de la Paix', position: 'top-right', size: 'large' })
  await expect(page.locator('.pc.verse-content')).toHaveAttribute('data-ref-position', 'top-center')
  await expect(mark).toHaveAttribute('data-brand-position', 'bottom-right')
  await expectChurchBrandApart(page)
  await sendReferenceStyle(page, { ...reference, preset: 'capsule', position: 'bottom-center' })
  await expect(page.locator('.pc.verse-content')).toHaveAttribute('data-ref-position', 'bottom-center')
  await expect(mark).toHaveAttribute('data-brand-position', 'top-right')
  await expectChurchBrandApart(page)
  await sendReferenceStyle(page, { ...reference, preset: 'minimal', position: 'top-left' })
  await expect(page.locator('.pc.verse-content')).toHaveAttribute('data-ref-position', 'top-left')
  await expect(mark).toHaveAttribute('data-brand-position', 'bottom-right')
  await expectChurchBrandApart(page)
})

test('golden - projection — identité de l’église : texte long en 1080p, à chaque coin', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openStablePage(page, '/projection.html')
  const mark = page.locator('.pscreen > .church-brand')
  // Taille moyenne par défaut, bandeau : l'identité en haut ne mord pas sur la première ligne.
  await sendReferenceStyle(page, { preset: 'bandeau', position: 'top-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme' })
  await sendProjection(page, BRAND_LONG_VERSE)
  await sendChurchBrand(page, CHURCH_BRAND)
  await expect(mark).toHaveAttribute('data-brand-position', 'top-right')
  await expectChurchBrandApart(page)
  // Texte libre (sans référence), grande taille : chaque coin est laissé libre par le texte ajusté.
  await sendProjection(page, { kind: 'text', text: BRAND_LONG_VERSE.text })
  await expect(page.locator('.pc.text-fit > .pverse')).toBeVisible()
  for (const position of ['top-right', 'top-left', 'bottom-left', 'bottom-right']) {
    await sendChurchBrand(page, { ...CHURCH_BRAND, position, size: 'large' })
    await expect(mark).toHaveAttribute('data-brand-position', position)
    await expectChurchBrandApart(page, false)
  }
})

test('golden - régie compacte — identité de l’église sans chevauchement dans les moniteurs', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)
  await page.locator('[data-tab="parametres"]').click()
  const section = page.getByRole('region', { name: 'Identité de l’église', exact: true })
  await section.getByRole('textbox', { name: /Nom de l’église/ }).fill('Église évangélique de la Grâce')
  await section.getByRole('radiogroup', { name: 'Logo', exact: true }).getByRole('radio', { name: 'Logo église', exact: true }).click()
  await expect(section.getByText('Appliqué aux écrans et enregistré.')).toBeVisible()
  await page.locator('[data-tab="bible"]').click()
  await page.getByRole('combobox', { name: /Jean 3:16/ }).fill('Jean 3:16')
  const verseResult = page.locator('.content-bible .res').filter({ hasText: 'Jean 3:16' }).first()
  await expect(verseResult).toContainText('Car Dieu a tant aimé le monde')
  await verseResult.getByRole('button', { name: 'Aperçu', exact: true }).click()
  await verseResult.getByRole('button', { name: 'Projeter' }).click()
  await expect(page.locator('.monitor-assembly .monitor-live')).toHaveClass(/has-signal/)
  const dock = page.locator('.content-preview-grid > .monitor-dock .monitor-assembly')
  await expect(dock.locator('.slidebox > .church-brand')).toHaveCount(2)
  // Aperçu et En direct : aucune ligne du verset (mesurée au caractère près) ne croise l'identité.
  await expect.poll(() => dock.evaluate((root) => [...root.querySelectorAll('.slidebox')].map((box) => {
    const brand = box.querySelector(':scope > .church-brand')?.getBoundingClientRect()
    const text = box.querySelector('.big.autofit')
    if (!brand || !text) return false
    const range = document.createRange()
    range.selectNodeContents(text)
    return [...range.getClientRects()].every((line) => line.width === 0 || line.bottom <= brand.top + 0.5 || line.top >= brand.bottom - 0.5
      || line.right <= brand.left + 0.5 || line.left >= brand.right - 0.5)
  }))).toEqual([true, true])
})

// Thème du mois (Paramètres › Identité de l'église › Thème du mois) : seconde image de l'identité,
// celle de démonstration de la médiathèque du mode navigateur (« Oint et consacré au Seigneur »).
const MONTH_THEME = { mediaId: 9, display: 'shown', position: 'top-right', size: 'medium', home: 'hidden' }
const THEMED_BRAND = { ...CHURCH_BRAND, monthTheme: MONTH_THEME, monthThemeSrc: MONTH_THEME_DEMO_SRC, monthThemeTitle: 'Thème du mois' }

/**
 * Logo et nom, et thème du mois empilés dans un même coin : entiers à l'écran, sans se chevaucher,
 * le thème côté centre de l'écran (au-dessus en bas, en dessous en haut) et aligné sur le même bord,
 * et aucune ligne du texte projeté (mesurée au caractère près) ni la référence ne les recouvre.
 */
async function expectThemeStacked(page: Page, edge: 'top' | 'bottom'): Promise<void> {
  await expect.poll(() => page.evaluate((stackEdge) => {
    const brand = document.querySelector('.pscreen > .church-brand')?.getBoundingClientRect()
    const theme = document.querySelector('.pscreen > .month-theme')?.getBoundingClientRect()
    const text = document.querySelector('.pc.text-fit > .pverse')
    if (!brand || !theme || !text) return 'absent'
    const apart = (a: DOMRect, b: DOMRect): boolean =>
      a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5
    const inside = (r: DOMRect): boolean => r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5
    const range = document.createRange()
    range.selectNodeContents(text)
    const lines = [...range.getClientRects()].filter((line) => line.width > 0)
    const reference = document.querySelector('.pref.verse-ref')?.getBoundingClientRect()
    return {
      inside: inside(brand) && inside(theme),
      apart: apart(brand, theme),
      towardCentre: stackEdge === 'bottom' ? theme.bottom <= brand.top + 0.5 : theme.top >= brand.bottom - 0.5,
      sameSide: Math.abs(theme.right - brand.right) <= 1 || Math.abs(theme.left - brand.left) <= 1,
      textClear: lines.length > 0 && lines.every((line) => apart(line, brand) && apart(line, theme)),
      referenceClear: !reference || (apart(reference, brand) && apart(reference, theme))
    }
  }, edge)).toEqual({ inside: true, apart: true, towardCentre: true, sameSide: true, textClear: true, referenceClear: true })
}

test('golden - paramètres — thème du mois', async ({ page }) => {
  await openStablePage(page)
  await page.locator('[data-tab="parametres"]').click()
  const section = page.getByRole('region', { name: 'Identité de l’église', exact: true })
  await section.getByRole('textbox', { name: /Nom de l’église/ }).fill('Église évangélique de la Grâce')
  await section.getByRole('radiogroup', { name: 'Logo', exact: true }).getByRole('radio', { name: 'Logo église', exact: true }).click()
  const theme = section.getByRole('group', { name: 'Thème du mois', exact: true })
  // Sélection directe : un clic sur la vignette, puis l'accueil « Grand au centre ».
  await theme.getByRole('radiogroup', { name: 'Image du thème du mois', exact: true }).getByRole('radio', { name: 'Thème du mois', exact: true }).click()
  await theme.getByRole('radiogroup', { name: 'Thème du mois sur l’écran d’accueil', exact: true }).getByRole('radio', { name: 'Grand au centre', exact: true }).click()
  await expect(section.getByText('Appliqué aux écrans et enregistré.')).toBeVisible()
  // Aperçu : verset (référence par défaut en haut à gauche, le thème descend et s'empile sur le logo) et accueil.
  const preview = section.locator('.refstyle-preview')
  await expect(preview.locator('.brand-screen:not(.brand-screen-home) > .month-theme')).toHaveAttribute('data-theme-stacked', 'true')
  await expect(preview.locator('.brand-screen-home > .month-theme')).toHaveAttribute('data-theme-mode', 'featured')
  // Sous-section en haut de la zone visible ; l'aperçu, collant, reste en regard.
  await theme.evaluate((block) => block.scrollIntoView({ block: 'start' }))
  await expect(theme.getByRole('radiogroup', { name: 'Image du thème du mois', exact: true })).toBeInViewport()
  await expect(preview.locator('.brand-screen-home')).toBeInViewport()
  await expectGolden(page, 'operator-parametres-month-theme.png', false)
})

test('golden - projection — thème du mois empilé sur le logo face à la référence', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/projection.html')
  await sendProjection(page, BRAND_VERSE)
  await expect(page.locator('.pc.verse-content > .pref.verse-ref')).toBeVisible()
  await sendChurchBrand(page, THEMED_BRAND)
  const theme = page.locator('.pscreen > img.month-theme')
  // Référence par défaut en haut à gauche : le thème choisi en haut à droite descend, sur le logo et nom.
  await expect(theme).toHaveAttribute('data-theme-position', 'bottom-right')
  await expect(theme).toHaveAttribute('data-theme-stacked', 'true')
  await expect(theme).toHaveAttribute('alt', 'Thème du mois')
  await expect(page.locator('.pscreen > .church-brand')).toHaveAttribute('data-brand-position', 'bottom-right')
  await expectThemeStacked(page, 'bottom')
  await expectGolden(page, 'projection-month-theme.png', false)
})

test('golden - projection — thème du mois : empilement sans recouvrir le texte ajusté', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page, '/projection.html')
  const theme = page.locator('.pscreen > img.month-theme')
  const reference = { size: 'large', version: 'badge', transform: 'theme', colors: 'theme' }
  // Verset long, grandes tailles, référence par défaut : pile en bas à droite.
  await sendReferenceStyle(page, { ...reference, preset: 'badge', position: 'top-left', size: 'medium' })
  await sendProjection(page, BRAND_LONG_VERSE)
  await sendChurchBrand(page, { ...THEMED_BRAND, size: 'large', monthTheme: { ...MONTH_THEME, size: 'large' } })
  await expect(theme).toHaveAttribute('data-theme-stacked', 'true')
  await expectThemeStacked(page, 'bottom')
  // Bandeau (tout le bas) : logo et thème montent ensemble en haut à droite, le thème sous le logo.
  await sendReferenceStyle(page, { ...reference, preset: 'bandeau', position: 'top-left' })
  await expect(page.locator('.pc.verse-content')).toHaveAttribute('data-ref-style', 'bandeau')
  await expect(theme).toHaveAttribute('data-theme-position', 'top-right')
  await expectThemeStacked(page, 'top')
  // 1080p, texte libre (sans référence), pile en haut à gauche puis en bas à gauche.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await sendProjection(page, { kind: 'text', text: BRAND_LONG_VERSE.text })
  for (const position of ['top-left', 'bottom-left'] as const) {
    await sendChurchBrand(page, { ...THEMED_BRAND, position, monthTheme: { ...MONTH_THEME, position } })
    await expect(theme).toHaveAttribute('data-theme-position', position)
    await expect(theme).toHaveAttribute('data-theme-stacked', 'true')
    await expectThemeStacked(page, position.startsWith('top') ? 'top' : 'bottom')
  }
})

test('golden - projection — thème du mois : sondage en 4:3 sans recouvrir la question ni les résultats', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page, '/projection.html')
  const options = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((letter, index) => ({ label: `Chant ${letter} — Louange et adoration`, votes: 3, pct: 10 + index }))
  const poll = { kind: 'poll', question: 'Quel chant voulez-vous entendre ce dimanche ?', options: options.slice(0, 6), total: 30 }
  const theme = page.locator('.pscreen > img.month-theme')
  // Chaque texte du sondage (question, libellés, pourcentages, total), chaque barre ou case d'option
  // et le QR restent entiers à l'écran, à l'écart du logo et nom comme du thème.
  const pollClear = (): Promise<unknown> => page.evaluate(() => {
    const brand = document.querySelector('.pscreen > .church-brand')?.getBoundingClientRect()
    const image = document.querySelector('.pscreen > .month-theme')?.getBoundingClientRect()
    const content = document.querySelector('.pc.ppollc')
    if (!brand || !image || !content) return 'absent'
    const apart = (a: DOMRect, b: DOMRect): boolean =>
      a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5
    const boxes = [...content.querySelectorAll('.poll-bar, .poll-question-options > span, .poll-join img')].map((element) => element.getBoundingClientRect())
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange()
      range.selectNodeContents(node)
      boxes.push(...[...range.getClientRects()].filter((line) => line.width > 0))
    }
    return boxes.length >= 3 && boxes.every((box) => box.top >= 0 && box.bottom <= innerHeight + 0.5 && apart(box, brand) && apart(box, image))
  })
  // Réglages par défaut du thème (en haut à droite, taille moyenne), résultat final de six options.
  await sendProjection(page, { ...poll, mode: 'final' })
  await sendChurchBrand(page, THEMED_BRAND)
  await expect(theme).toHaveAttribute('data-theme-position', 'top-right')
  await expect.poll(pollClear).toBe(true)
  // Grand thème, en haut puis empilé sur le logo en bas à droite ; huit options en direct.
  await sendChurchBrand(page, { ...THEMED_BRAND, size: 'large', monthTheme: { ...MONTH_THEME, size: 'large' } })
  await expect(theme).toHaveAttribute('data-theme-size', 'large')
  await expect.poll(pollClear).toBe(true)
  await sendChurchBrand(page, { ...THEMED_BRAND, size: 'large', monthTheme: { ...MONTH_THEME, size: 'large', position: 'bottom-right' } })
  await expect(theme).toHaveAttribute('data-theme-stacked', 'true')
  await expect.poll(pollClear).toBe(true)
  await sendProjection(page, { ...poll, options, mode: 'live' })
  await expect(page.locator('.poll-o')).toHaveCount(8)
  await expect.poll(pollClear).toBe(true)
  // Les autres présentations du sondage : options à l'écran, QR, compteur.
  await sendProjection(page, { ...poll, options, mode: 'question' })
  await expect(page.locator('.poll-question-options > span')).toHaveCount(8)
  await expect.poll(pollClear).toBe(true)
  const qrDataUrl = await QRCode.toDataURL('http://192.168.1.42:43120/p/demo-token', { errorCorrectionLevel: 'M', margin: 1, width: 420 })
  await sendProjection(page, { ...poll, mode: 'qr', joinUrl: 'http://192.168.1.42:43120/p/demo-token', qrDataUrl })
  await expect(page.locator('.poll-join img')).toBeVisible()
  await expect.poll(pollClear).toBe(true)
  await sendProjection(page, { ...poll, mode: 'counter' })
  await expect(page.locator('.poll-counter')).toBeVisible()
  await expect.poll(pollClear).toBe(true)
})

test('golden - régie compacte — thème du mois à côté du logo dans les moniteurs', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStablePage(page)
  await page.locator('[data-tab="parametres"]').click()
  const section = page.getByRole('region', { name: 'Identité de l’église', exact: true })
  await section.getByRole('textbox', { name: /Nom de l’église/ }).fill('Église évangélique de la Grâce')
  await section.getByRole('radiogroup', { name: 'Logo', exact: true }).getByRole('radio', { name: 'Logo église', exact: true }).click()
  await section.getByRole('radiogroup', { name: 'Image du thème du mois', exact: true }).getByRole('radio', { name: 'Thème du mois', exact: true }).click()
  await expect(section.getByText('Appliqué aux écrans et enregistré.')).toBeVisible()
  await page.locator('[data-tab="bible"]').click()
  await page.getByRole('combobox', { name: /Jean 3:16/ }).fill('Jean 3:16')
  const verseResult = page.locator('.content-bible .res').filter({ hasText: 'Jean 3:16' }).first()
  await expect(verseResult).toContainText('Car Dieu a tant aimé le monde')
  await verseResult.getByRole('button', { name: 'Aperçu', exact: true }).click()
  await verseResult.getByRole('button', { name: 'Projeter' }).click()
  const dock = page.locator('.content-preview-grid > .monitor-dock .monitor-assembly')
  // Référence en haut à gauche : le thème rejoint le logo en bas à droite.
  await expect(dock.locator('.slidebox > img.month-theme[data-theme-stacked]')).toHaveCount(2)
  // Cellules d'≈ 85 px : le thème se pose à côté du logo et nom, du côté du centre, sur la même ligne ; aucune
  // ligne du verset ne croise l'une ou l'autre image, et le texte tient dans sa cellule.
  await expect.poll(() => dock.evaluate((root) => [...root.querySelectorAll('.slidebox')].map((box) => {
    const brand = box.querySelector(':scope > .church-brand')?.getBoundingClientRect()
    const theme = box.querySelector(':scope > .month-theme')?.getBoundingClientRect()
    const text = box.querySelector<HTMLElement>('.big.autofit')
    if (!brand || !theme || !text) return false
    const apart = (a: DOMRect, b: DOMRect): boolean =>
      a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5
    const range = document.createRange()
    range.selectNodeContents(text)
    const lines = [...range.getClientRects()].filter((line) => line.width > 0)
    return theme.right <= brand.left + 0.5 && Math.abs(theme.bottom - brand.bottom) <= 3
      && lines.every((line) => apart(line, brand) && apart(line, theme))
      && text.scrollHeight <= text.clientHeight + 1
  }))).toEqual([true, true])
  // Aperçu de l'écran Projection (cadre rembourré de 16 px) : le thème empilé sur le logo, puis le grand
  // thème seul en bas à gauche, laissent le verset et sa référence entiers, comme en salle.
  await page.locator('[data-tab="projection"]').click()
  const slide = page.locator('.content-projection .pslide')
  const slideClear = (): Promise<unknown> => slide.evaluate((box) => {
    const brand = box.querySelector(':scope > .church-brand')?.getBoundingClientRect()
    const theme = box.querySelector(':scope > .month-theme')
    const themeBox = theme?.getBoundingClientRect()
    const texts = [...box.querySelectorAll('.pc .big, .pc .sm')]
    if (!brand || !theme || !themeBox || texts.length !== 2) return 'absent'
    const apart = (a: DOMRect, b: DOMRect): boolean =>
      a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5
    const lines = texts.flatMap((text) => {
      const range = document.createRange()
      range.selectNodeContents(text)
      return [...range.getClientRects()].filter((line) => line.width > 0)
    })
    return { position: theme.getAttribute('data-theme-position'), clear: lines.length > 2 && lines.every((line) => apart(line, brand) && apart(line, themeBox)) }
  })
  await expect.poll(slideClear).toEqual({ position: 'bottom-right', clear: true })
  await page.locator('[data-tab="parametres"]').click()
  await section.getByRole('radiogroup', { name: 'Taille du thème du mois', exact: true }).getByRole('radio', { name: 'Grande', exact: true }).click()
  await section.getByRole('radiogroup', { name: 'Position du thème du mois', exact: true }).getByRole('radio', { name: 'En haut à gauche', exact: true }).click()
  await expect(section.getByText('Appliqué aux écrans et enregistré.')).toBeVisible()
  await page.locator('[data-tab="projection"]').click()
  await expect.poll(slideClear).toEqual({ position: 'bottom-left', clear: true })
})

test('golden - projection — thème du mois grand au centre de l’accueil', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openStablePage(page, '/projection.html')
  const featured = { ...THEMED_BRAND, showOnHome: true, monthTheme: { ...MONTH_THEME, home: 'featured' } }
  // « Bienvenue » au lancement : le thème tient lieu de message d'accueil, le logo et nom restent au coin.
  await sendChurchBrand(page, featured)
  const theme = page.locator('.pscreen > img.month-theme')
  await expect(theme).toHaveAttribute('data-theme-mode', 'featured')
  await expect(page.locator('.pwelcome')).toBeHidden()
  await sendProjection(page, { kind: 'home' })
  await expect(page.locator('.pscreen.home > img.month-theme')).toHaveAttribute('data-theme-mode', 'featured')
  // Centré, proportions gardées (1,4:1), 70 % × 55 % de l'écran au plus, à l'écart du logo et nom.
  await expect.poll(() => page.evaluate(() => {
    const image = document.querySelector<HTMLImageElement>('.pscreen > img.month-theme')
    const brand = document.querySelector('.pscreen > .church-brand')?.getBoundingClientRect()
    if (!image?.naturalWidth || !brand) return 'absent'
    const box = image.getBoundingClientRect()
    const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    const top = box.top + (box.height - height) / 2
    return {
      centred: Math.abs(box.left + box.width / 2 - innerWidth / 2) <= 1 && Math.abs(box.top + box.height / 2 - innerHeight / 2) <= 1,
      bounded: width <= innerWidth * 0.7 + 1 && height <= innerHeight * 0.55 + 1,
      large: Math.abs(width - innerWidth * 0.7) <= 1 || Math.abs(height - innerHeight * 0.55) <= 1,
      ratio: Math.abs(width / height - 1.4) < 0.01,
      apart: top + height <= brand.top + 0.5
    }
  })).toEqual({ centred: true, bounded: true, large: true, ratio: true, apart: true })
  await expectGolden(page, 'projection-month-theme-home.png', false)
})
