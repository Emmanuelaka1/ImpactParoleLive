import { expect, test, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')

async function windowNamed(application: ElectronApplication, expectedTitle: string): Promise<Page> {
  await expect.poll(
    async () => Promise.all(application.windows().map(async (page) => page.title())),
    { message: `Attente de la fenêtre « ${expectedTitle} »`, timeout: 30_000 }
  ).toContain(expectedTitle)

  const windows = application.windows()
  for (const page of windows) {
    if ((await page.title()) === expectedTitle) return page
  }
  throw new Error(`Fenêtre « ${expectedTitle} » introuvable.`)
}

test('parcours réel Electron : contenus, direct, IA locale, sorties et persistance', async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'impactparolelive-e2e-'))
  const appData = join(tempRoot, 'appdata')
  const localAppData = join(tempRoot, 'localappdata')
  mkdirSync(appData, { recursive: true })
  mkdirSync(localAppData, { recursive: true })

  let application: ElectronApplication | null = null
  const rendererErrors: string[] = []
  let expectedDuplicateVoteUrl = ''
  const watched = new Set<Page>()
  const electronEnv = {
    ...process.env,
    APPDATA: appData,
    LOCALAPPDATA: localAppData,
    IMPACTPAROLELIVE_USER_DATA_DIR: appData,
    IMPACTPAROLELIVE_BUNDLED_BIBLES: 'LSG',
    ELECTRON_RENDERER_URL: '',
    OPENAI_API_KEY: '',
    ELEVENLABS_API_KEY: '',
    IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1',
    NODE_ENV: 'test'
  }

  const watchPage = (page: Page): void => {
    if (watched.has(page)) return
    watched.add(page)
    page.on('pageerror', (error) => rendererErrors.push(`pageerror: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') {
        const location = message.location()
        const source = location.url ? ` (${location.url}:${location.lineNumber + 1})` : ''
        rendererErrors.push(`console${source}: ${message.text()}`)
      }
    })
    page.on('response', (response) => {
      if (response.status() >= 400) rendererErrors.push(`response: ${response.status()} ${response.url()}`)
    })
  }

  try {
    application = await electron.launch({
      args: ['.'],
      cwd: ROOT,
      env: electronEnv
    })
    application.on('window', watchPage)
    application.windows().forEach(watchPage)

    const operator = await windowNamed(application, 'ImpactParoleLive — Opérateur')
    const projection = await windowNamed(application, 'Projection')
    watchPage(operator)
    watchPage(projection)

    const actualUserData = await application.evaluate(({ app }) => app.getPath('userData'))
    expect(resolve(actualUserData)).toBe(resolve(appData))
    const missingMediaTitle = 'Média déplacé E2E'
    // Premier lancement : le worker importe encore LSG et tient le verrou d'écriture le temps
    // de cette version ; on l'attend, comme le fait la connexion du processus principal.
    const externalDb = new DatabaseSync(join(actualUserData, 'impactparolelive.db'), { timeout: 15_000 })
    try {
      externalDb.prepare('INSERT INTO media_files (type, title, file_path) VALUES (?, ?, ?)')
        .run('image', missingMediaTitle, join(tempRoot, 'fichier-absent.png'))
    } finally {
      externalDb.close()
    }

    await expect(operator.locator('[data-tab="bible"]')).toHaveClass(/on/)
    const bibleSearch = operator.getByRole('combobox', { name: /Jean 3:16/ })
    await expect(bibleSearch).toBeVisible()
    await bibleSearch.fill('Jean 3:16')

    const verseResult = operator.locator('.content-bible .res').filter({ hasText: 'Jean 3:16' }).first()
    await expect(verseResult).toContainText('Car Dieu a tant aimé le monde', { timeout: 30_000 })
    await verseResult.getByRole('button', { name: 'Projeter' }).click()

    await expect(projection.locator('.pscreen .pverse')).toBeVisible()
    await expect(projection.getByText(/Car Dieu a tant aimé le monde/)).toBeVisible()
    await expect(projection.getByText('Jean 3:16', { exact: true })).toBeVisible()

    // Les recherches d'un/deux mots traversent le vrai IPC et l'index SQLite.
    await operator.getByRole('button', { name: /passer aux mots-clés/ }).click()
    const keywordSearch = operator.getByPlaceholder('Rechercher un mot ou une expression…')
    for (const query of ['amour', 'foi', 'car dieu']) {
      await keywordSearch.fill(query)
      const keywordResults = operator.locator('.content-bible .keyword-hit')
      await expect(keywordResults.first()).toBeVisible()
      await expect(keywordResults.first()).toContainText(new RegExp(query.split(' ').at(-1)!, 'i'))
      expect(await keywordResults.count()).toBeLessThanOrEqual(40)
    }
    await expect(projection.getByText('Jean 3:16', { exact: true })).toBeVisible()

    await operator.locator('[data-tab="projection"]').click()
    await operator.locator('.content-projection').getByRole('button', { name: 'Écran noir', exact: true }).click()
    await expect(projection.locator('.pscreen.black')).toBeVisible()

    await operator.locator('[data-tab="chants"]').click()
    const firstSongSection = operator.locator('.content-chants .song-display-section').first()
    await expect(firstSongSection).toBeVisible({ timeout: 20_000 })
    const projectedLyrics = (await firstSongSection.locator('.song-display-lines').innerText()).trim()
    expect(projectedLyrics.length).toBeGreaterThan(0)
    await firstSongSection.getByRole('button', { name: 'Projeter' }).click()
    await expect(projection.locator('.pverse')).toContainText(projectedLyrics)

    await operator.locator('[data-tab="medias"]').click()
    const missingMediaTile = operator.getByRole('button', { name: missingMediaTitle, exact: true })
    await expect(missingMediaTile).toBeVisible({ timeout: 20_000 })
    await expect(missingMediaTile.locator('img, video')).toHaveCount(0)
    const mediaTile = operator.locator('.content-medias .mtile').filter({ has: operator.locator('img') }).first()
    await expect(mediaTile).toBeVisible({ timeout: 20_000 })
    await expect.poll(
      () => mediaTile.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
      { message: 'Chargement du fond intégré via le protocole media://' }
    ).toBe(true)
    await mediaTile.click()
    await operator.locator('.content-medias .mpreview').getByRole('img').waitFor()
    await operator.locator('.content-medias .acts').getByRole('button', { name: 'Projeter' }).click()
    await expect(projection.locator('img.pmedia')).toBeVisible()
    await expect.poll(
      () => projection.locator('img.pmedia').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
      { message: 'Chargement du média sur la fenêtre de projection' }
    ).toBe(true)

    // Une sauvegarde répétée des paramètres doit conserver la même fenêtre pasteur.
    await operator.locator('[data-tab="parametres"]').click()
    const settings = operator.locator('.content-parametres')
    const returnScreenRow = settings.locator('.frow').filter({ hasText: 'Écran de retour pasteur' })
    const returnScreenSelect = returnScreenRow.locator('select')
    await expect(returnScreenSelect).toBeVisible()
    await returnScreenSelect.selectOption({ index: 1 })
    const pastorWindow = await windowNamed(application, 'Écran de retour')
    watchPage(pastorWindow)
    const firstPastorWindowId = await application.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().find((win) => win.getTitle() === 'Écran de retour')?.id ?? null
    )
    expect(firstPastorWindowId).not.toBeNull()

    const saveSettings = settings.getByRole('button', { name: 'Enregistrer les paramètres' })
    await saveSettings.click()
    await saveSettings.click()
    await expect.poll(() => application!.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .filter((win) => win.getTitle() === 'Écran de retour')
        .map((win) => win.id)
    )).toEqual([firstPastorWindowId])

    // An explicit pastor clear differs from returning to the room mirror. It
    // must survive renderer reload, until the next room projection takes over.
    await operator.evaluate(() => window.api.projection.show({ kind: 'text', text: 'Assemblée avant effacement E2E' }))
    await expect(pastorWindow.locator('.rtext')).toHaveText('Assemblée avant effacement E2E')
    await operator.evaluate(() => window.api.returnScreen.setContent({ kind: 'text', text: 'Message pasteur E2E' }))
    await expect(pastorWindow.locator('.rtext')).toHaveText('Message pasteur E2E')
    await operator.evaluate(() => window.api.returnScreen.setContent(null))
    await expect(pastorWindow.locator('.rmain')).toBeEmpty()
    await pastorWindow.reload()
    await expect(pastorWindow.locator('.rscreen')).toBeVisible()
    // Await the actual null replay, not merely the initially empty React tree.
    await expect.poll(() => pastorWindow.evaluate(() => {
      const received: unknown[] = []
      const stop = window.api.returnScreen.onContent((payload) => received.push(payload))
      stop()
      return received
    })).toEqual([null])
    await expect(pastorWindow.locator('.rmain')).toBeEmpty()
    await operator.evaluate(() => window.api.projection.show({ kind: 'text', text: 'Nouvelle projection E2E' }))
    await expect(pastorWindow.locator('.rtext')).toHaveText('Nouvelle projection E2E')
    await pastorWindow.reload()
    await expect(pastorWindow.locator('.rtext')).toHaveText('Nouvelle projection E2E')

    // Le minuteur doit piloter la vraie fenêtre pasteur, y compris ses mises à jour et son masquage.
    await operator.locator('[data-tab="minuteurs"]').click()
    const timers = operator.locator('.content-minuteurs')
    await expect(timers.locator('.big-timer')).toHaveText('10:00')
    await timers.getByRole('button', { name: 'Afficher (pasteur)' }).click()
    await expect(pastorWindow.locator('.rclock-timer')).toContainText('10:00')
    await expect(pastorWindow.locator('.rclock-timer')).toContainText('Prédication')
    await timers.getByRole('button', { name: '+1 min' }).click()
    await expect(timers.locator('.big-timer')).toHaveText('11:00')
    await expect(pastorWindow.locator('.rclock-timer')).toContainText('11:00')

    // The timer lives above the lazily mounted tab. Its real IPC output must
    // keep advancing when this test's operator window is hidden, and account
    // for time spent inside a blocked renderer instead of counting callbacks.
    const timerWindows = await application.evaluate(({ BrowserWindow }) => {
      const operatorWindow = BrowserWindow.getAllWindows().find((win) => win.getTitle() === 'ImpactParoleLive — Opérateur')
      const returnWindow = BrowserWindow.getAllWindows().find((win) => win.getTitle() === 'Écran de retour')
      if (!operatorWindow || !returnWindow) throw new Error('Fenêtres du test minuteur introuvables.')
      return {
        operatorId: operatorWindow.id,
        operatorThrottled: operatorWindow.webContents.getBackgroundThrottling(),
        returnThrottled: returnWindow.webContents.getBackgroundThrottling()
      }
    })
    expect(timerWindows.operatorThrottled).toBe(false)
    expect(timerWindows.returnThrottled).toBe(false)
    const timerValue = pastorWindow.locator('.rtimer-v')
    const readRemainingSeconds = async (): Promise<number> => {
      const text = (await timerValue.innerText()).trim()
      expect(text).toMatch(/^\d+:\d{2}$/)
      const [minutes, seconds] = text.split(':').map(Number)
      return minutes * 60 + seconds
    }
    const startTimer = timers.getByRole('button', { name: 'Démarrer', exact: true })
    await startTimer.evaluate((button) => {
      button.addEventListener('click', () => {
        document.documentElement.dataset.e2eTimerStartedAt = String(performance.timeOrigin + performance.now())
      }, { capture: true, once: true })
    })
    await startTimer.click()
    try {
      await expect(timers.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
      const startedAt = await operator.evaluate(() => Number(document.documentElement.dataset.e2eTimerStartedAt))
      expect(Number.isFinite(startedAt)).toBe(true)
      await operator.locator('[data-tab="bible"]').click()
      await expect(operator.locator('.content-minuteurs')).toHaveCount(0)
      const hidden = await application.evaluate(({ BrowserWindow }, id) => {
        const window = BrowserWindow.fromId(id)
        if (!window) throw new Error('Fenêtre opérateur de test fermée.')
        window.hide()
        return !window.isVisible()
      }, timerWindows.operatorId)
      expect(hidden).toBe(true)
      const hiddenAtSeconds = await readRemainingSeconds()
      await expect.poll(readRemainingSeconds, {
        message: 'Le retour pasteur avance de trois secondes pendant que la console est masquée',
        timeout: 7_000,
        intervals: [100, 250]
      }).toBeLessThanOrEqual(hiddenAtSeconds - 3)

      const blockedFor = await operator.evaluate(() => {
        const before = performance.now()
        // Deliberate, bounded event-loop stall in the disposable test renderer.
        while (performance.now() - before < 2300) { /* simulate a slow synchronous operation */ }
        return performance.now() - before
      })
      expect(blockedFor).toBeGreaterThanOrEqual(2300)
      await expect.poll(() => pastorWindow.evaluate((start) => {
        const text = document.querySelector('.rtimer-v')?.textContent?.trim() ?? ''
        if (!/^\d+:\d{2}$/.test(text)) throw new Error(`Décompteur de retour invalide : ${text}`)
        const [minutes, seconds] = text.split(':').map(Number)
        const expected = 11 * 60 - Math.floor((performance.timeOrigin + performance.now() - start) / 1000)
        return minutes * 60 + seconds - expected
      }, startedAt), {
        message: 'Le décompteur rattrape le blocage JS à partir du temps réellement écoulé',
        timeout: 1_500,
        intervals: [50, 100]
      }).toBe(0)
    } finally {
      // Operate only on the BrowserWindow belonging to this ElectronApplication.
      await application.evaluate(({ BrowserWindow }, id) => {
        const window = BrowserWindow.fromId(id)
        if (!window) return
        window.restore()
        window.show()
        window.focus()
      }, timerWindows.operatorId)
      await operator.locator('[data-tab="minuteurs"]').click()
      await expect(timers.locator('.big-timer')).toBeVisible()
      const pauseTimer = timers.getByRole('button', { name: 'Pause', exact: true })
      if (await pauseTimer.count()) await pauseTimer.click()
      await operator.evaluate(() => { delete document.documentElement.dataset.e2eTimerStartedAt })
    }
    await expect(timers.getByRole('button', { name: 'Démarrer', exact: true })).toBeVisible()
    await expect(timerValue).toHaveText(await timers.locator('.big-timer').innerText())
    await timers.getByRole('button', { name: 'Sur écran pasteur' }).click()
    await expect(pastorWindow.locator('.rclock-timer')).toHaveCount(0)
    await expect(pastorWindow.locator('.rclock')).toBeVisible()

    // Les comptes à rebours réutilisables se créent sous la console et sont persistés en SQLite.
    await timers.getByRole('button', { name: 'Nouveau compte à rebours' }).click()
    const timerForm = timers.getByRole('form', { name: 'Nouveau compte à rebours' })
    await timerForm.getByLabel('Nom').fill('Temps de prière')
    await timerForm.getByRole('spinbutton', { name: /Durée/ }).fill('15')
    await timerForm.getByRole('combobox', { name: /Seuil d'alerte/ }).selectOption('2')
    await timerForm.getByRole('button', { name: 'Créer' }).click()
    const savedTimer = timers.locator('.timer-preset-row').filter({ hasText: 'Temps de prière' })
    await expect(savedTimer).toContainText('15 min')
    await expect(savedTimer).toContainText('alerte à 2 min')
    await expect(timers.locator('.big-timer')).toHaveText('15:00')

    const timerDb = new DatabaseSync(join(actualUserData, 'impactparolelive.db'))
    try {
      expect(timerDb.prepare(
        "SELECT name, duration_seconds, warning_threshold_seconds FROM timers WHERE type = 'countdown_duration' AND name = ?"
      ).get('Temps de prière')).toEqual({
        name: 'Temps de prière',
        duration_seconds: 900,
        warning_threshold_seconds: 120
      })
    } finally {
      timerDb.close()
    }

    // Sondage P1 : saisie, serveur Wi-Fi, vote participant, anti double-vote et projection multi-mode.
    await operator.locator('[data-tab="sondages"]').click()
    const polls = operator.locator('.content-sondages')
    const pollQuestion = 'Quel thème approfondir ?'
    await polls.getByPlaceholder(/Question/).fill(pollQuestion)
    await polls.getByRole('button', { name: '+1' }).nth(0).click()
    await polls.getByRole('button', { name: '+1' }).nth(0).click()
    await polls.getByRole('button', { name: '+1' }).nth(1).click()
    await expect(polls.getByText(/Total votes/)).toContainText('3')
    await polls.getByRole('button', { name: 'Résultats live' }).click()
    await polls.getByRole('button', { name: 'Projeter les résultats' }).click()
    await expect(projection.locator('.pquestion')).toHaveText(pollQuestion)
    await expect(projection.locator('.poll-o')).toHaveCount(2)
    await expect(projection.locator('.poll-o').nth(0)).toContainText('67%')
    await expect(projection.locator('.poll-o').nth(1)).toContainText('33%')
    await expect(projection.locator('.pref')).toHaveText('3 votes')

    await polls.getByRole('button', { name: 'Ouvrir' }).click()
    await expect(polls.getByAltText('QR code du lien de vote')).toBeVisible()
    const publicParticipantUrl = await polls.locator('.poll-url-row code').textContent()
    expect(publicParticipantUrl).toBeTruthy()
    const participantUrl = new URL(publicParticipantUrl!)
    participantUrl.hostname = '127.0.0.1'
    expectedDuplicateVoteUrl = `${participantUrl.origin}/api/vote/${participantUrl.pathname.split('/').at(-1)}`

    const participantWindow = application.waitForEvent('window')
    await application.evaluate(async ({ BrowserWindow }, url) => {
      const window = new BrowserWindow({
        show: false,
        width: 430,
        height: 760,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      })
      await window.loadURL(url)
    }, participantUrl.toString())
    const participant = await participantWindow
    await expect(participant.getByRole('heading', { name: pollQuestion })).toBeVisible()
    await expect(participant.getByText(/Vote anonyme/)).toBeVisible()

    await polls.getByRole('button', { name: 'Projeter les résultats' }).click()
    await expect(projection.locator('.poll-mode-qr')).toBeVisible()
    await expect(projection.getByAltText('QR code de participation')).toBeVisible()

    await participant.getByRole('button', { name: 'Option B' }).click()
    await expect(participant.getByRole('status')).toContainText('Votre vote est enregistré')
    await participant.reload()
    await participant.getByRole('button', { name: 'Option A' }).click()
    await expect(participant.getByRole('status')).toContainText('Un vote a déjà été enregistré')
    await participant.close()
    await expect(polls.getByText(/Total votes/)).toContainText('4')

    await polls.getByRole('button', { name: 'Résultats live' }).click()
    await polls.getByRole('button', { name: 'Projeter les résultats' }).click()
    await expect(projection.locator('.poll-o').nth(0)).toContainText('50%')
    await expect(projection.locator('.poll-o').nth(1)).toContainText('50%')

    // Les résultats projetés restent vivants hors de l'onglet Sondages.
    await operator.locator('[data-tab="bible"]').click()
    await operator.evaluate(() => window.api.polls.adjustVote(1, 1))
    await expect(projection.locator('.pref')).toHaveText('5 votes')
    await expect(projection.locator('.poll-o').nth(0)).toContainText('60%')
    await operator.locator('[data-tab="projection"]').click()
    const projectionControls = operator.locator('.content-projection')
    await projectionControls.getByRole('button', { name: 'Pasteur', exact: true }).click()
    await projectionControls.getByRole('button', { name: 'Écran noir', exact: true }).click()
    await expect(pastorWindow.locator('.rscreen.black')).toBeVisible()
    await operator.evaluate(() => window.api.polls.adjustVote(2, 1))
    await expect(projection.locator('.pref')).toHaveText('6 votes')
    await expect(pastorWindow.locator('.rscreen.black')).toBeVisible()
    await pastorWindow.reload()
    await expect(pastorWindow.locator('.rscreen.black')).toBeVisible()
    // Un vote tardif ne doit jamais remplacer un écran noir choisi par la régie.
    await projectionControls.getByRole('button', { name: 'Projection', exact: true }).click()
    await projectionControls.getByRole('button', { name: 'Écran noir', exact: true }).click()
    await operator.evaluate(() => window.api.polls.adjustVote(1, 1))
    await operator.waitForTimeout(1100)
    await expect(projection.locator('.pscreen.black')).toBeVisible()
    await operator.locator('[data-tab="sondages"]').click()
    await expect(polls.getByText(/Total votes/)).toContainText('7')
    await polls.getByRole('button', { name: 'Résultats live' }).click()
    await polls.getByRole('button', { name: 'Projeter les résultats' }).click()
    await expect(projection.locator('.pref')).toHaveText('7 votes')
    await polls.getByRole('button', { name: 'Fermer' }).click()
    await expect(polls.getByText('Collecte fermée')).toBeVisible()
    await polls.getByRole('button', { name: 'Projeter les résultats' }).click()
    await expect(projection.locator('.pref')).toHaveText('Résultat final · 7 votes')

    // IA Visuels sans clé : génération locale, ajout SQLite au déroulé et projection.
    await operator.locator('[data-tab="visuels"]').click()
    const visuals = operator.locator('.content-visuels')
    const visualModule = visuals.locator('.grid2').first()
    await expect(visualModule.getByText(/Mode local/)).toBeVisible()
    await visualModule.getByRole('button', { name: 'Générer' }).click()
    const generatedPreview = visualModule.locator('.visual-preview img')
    await expect(generatedPreview).toBeVisible()
    await expect.poll(() => generatedPreview.getAttribute('src')).toMatch(/^media:\/\/m\//)
    await visualModule.getByRole('button', { name: 'Ajouter au déroulé' }).click()
    await visualModule.getByRole('button', { name: 'Projeter' }).click()
    await expect(projection.locator('img.pmedia')).toBeVisible()

    // Le visuel ajouté doit survivre au changement d'onglet et toutes les mutations du déroulé passent par SQLite.
    await operator.locator('[data-tab="deroule"]').click()
    const plan = operator.locator('.content-deroule')
    const generatedRows = plan.locator('.drow').filter({ hasText: 'La lumière du monde' })
    await expect(generatedRows).toHaveCount(1)
    await generatedRows.first().click({ button: 'right' })
    await operator.getByRole('menu', { name: /Actions pour La lumière du monde/ })
      .getByRole('menuitem', { name: 'Dupliquer' }).click()
    await expect(generatedRows).toHaveCount(2)
    await generatedRows.last().click({ button: 'right' })
    await operator.getByRole('menu', { name: /Actions pour La lumière du monde/ })
      .getByRole('menuitem', { name: 'Supprimer' }).click()
    await expect(generatedRows).toHaveCount(1)
    await operator.locator('[data-tab="bible"]').click()
    await operator.locator('[data-tab="deroule"]').click()
    await expect(plan.locator('.drow').filter({ hasText: 'La lumière du monde' })).toHaveCount(1)

    // Un modèle capture tout le déroulé ; une copie s'édite sans modifier l'original.
    const originalPlan = await operator.evaluate(() => window.api.deroule.document())
    const currentPlan = plan.getByLabel('Déroulé courant')
    await expect(currentPlan).toHaveValue(String(originalPlan.id))
    await plan.getByRole('button', { name: /^Modèles/ }).click()
    await plan.getByLabel('Nom du modèle', { exact: true }).fill('Culte modèle E2E')
    await plan.getByRole('button', { name: 'Enregistrer comme modèle', exact: true }).click()
    await expect(plan.locator('.deroule-template-row')).toContainText('Culte modèle E2E')
    await plan.getByRole('button', { name: 'Dupliquer le déroulé', exact: true }).click()
    await plan.getByLabel('Nom du nouveau déroulé').fill('Copie indépendante E2E')
    await plan.getByRole('button', { name: 'Créer la copie', exact: true }).click()
    await expect(currentPlan.locator('option:checked')).toContainText('Copie indépendante E2E')
    const copiedPlan = await operator.evaluate(() => window.api.deroule.document())
    expect(copiedPlan.id).not.toBe(originalPlan.id)
    expect(copiedPlan.items).toEqual(originalPlan.items)
    await generatedRows.first().getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(generatedRows).toHaveCount(0)
    await currentPlan.selectOption(String(originalPlan.id))
    await expect(generatedRows).toHaveCount(1)
    expect((await operator.evaluate(() => window.api.deroule.document())).items).toEqual(originalPlan.items)
    await expect(projection.locator('img.pmedia')).toBeVisible()

    // Le modèle crée un troisième déroulé et la sélection persiste lors de la relance.
    await plan.getByRole('button', { name: 'Créer depuis le modèle Culte modèle E2E', exact: true }).click()
    await plan.getByLabel('Nom du nouveau déroulé').fill('Culte depuis modèle E2E')
    await plan.getByRole('form', { name: 'Créer depuis le modèle', exact: true })
      .getByRole('button', { name: 'Créer un déroulé', exact: true }).click()
    await expect(currentPlan.locator('option:checked')).toContainText('Culte depuis modèle E2E')
    const templatePlan = await operator.evaluate(() => window.api.deroule.document())
    expect(templatePlan.items).toEqual(originalPlan.items)
    expect(new Set([originalPlan.id, copiedPlan.id, templatePlan.id]).size).toBe(3)

    // L'accueil assemblée est un état sans texte distinct, diffusé par la vraie fenêtre de projection.
    await operator.locator('[data-tab="projection"]').click()
    const projectionSettings = operator.locator('.content-projection')
    const availableBackgrounds = projectionSettings.locator('.bgtile').filter({ has: operator.locator('img') })
    await availableBackgrounds.first().click()
    await projectionSettings.locator('.ptool').getByText('Accueil', { exact: true }).click()
    await availableBackgrounds.nth(1).click()
    const homeBackgroundSrc = await availableBackgrounds.nth(1).locator('img').getAttribute('src')
    expect(homeBackgroundSrc).toBeTruthy()
    const homeScrim = projectionSettings.getByRole('slider')
    await homeScrim.focus()
    await homeScrim.press('Home')
    for (let step = 0; step < 5; step++) await homeScrim.press('ArrowRight')
    await expect(homeScrim).toHaveValue('25')
    await projectionSettings.locator('.qtile').filter({ hasText: 'Accueil assemblée' }).click()
    await expect(projection.locator('.pscreen.home')).toBeVisible()
    await expect(projection.locator('.pc')).toHaveCount(0)
    await expect(projection.locator('img.pbg')).toHaveAttribute('src', homeBackgroundSrc!)
    await expect(projection.locator('.pscrim')).toHaveCSS('opacity', '0.25')

    // Le bouton du bandeau et H affichent exactement le même fond d'accueil, sans texte.
    for (const action of ['button', 'keyboard']) {
      await projectionSettings.getByRole('button', { name: 'Écran noir', exact: true }).click()
      if (action === 'button') await operator.getByTitle('Accueil assemblée · sans texte (H)', { exact: true }).click()
      else await operator.keyboard.press('h')
      await expect(projection.locator('.pscreen.home')).toBeVisible()
      await expect(projection.locator('.pc')).toHaveCount(0)
      await expect(projection.locator('img.pbg')).toHaveAttribute('src', homeBackgroundSrc!)
      await expect(projection.locator('.pscrim')).toHaveCSS('opacity', '0.25')
    }

    // Redémarrage complet : les sorties enregistrées et le déroulé SQLite doivent être restaurés.
    await application.close()
    application = null
    application = await electron.launch({ args: ['.'], cwd: ROOT, env: electronEnv })
    application.on('window', watchPage)
    application.windows().forEach(watchPage)

    const restartedOperator = await windowNamed(application, 'ImpactParoleLive — Opérateur')
    const restartedProjection = await windowNamed(application, 'Projection')
    await windowNamed(application, 'Écran de retour')
    await restartedOperator.locator('[data-tab="parametres"]').click()
    const restartedSettings = restartedOperator.locator('.content-parametres')
    const restartedReturnSelect = restartedSettings.locator('.frow')
      .filter({ hasText: 'Écran de retour pasteur' }).locator('select')
    await expect(restartedReturnSelect).not.toHaveValue('')
    await restartedOperator.locator('[data-tab="deroule"]').click()
    await expect(restartedOperator.locator('.content-deroule .drow')
      .filter({ hasText: 'La lumière du monde' })).toHaveCount(1)
    const restartedPlan = restartedOperator.locator('.content-deroule')
    await expect(restartedPlan.getByLabel('Déroulé courant')).toHaveValue(String(templatePlan.id))
    expect(await restartedOperator.evaluate(() => window.api.deroule.document())).toEqual(templatePlan)
    await restartedPlan.getByRole('button', { name: /^Modèles/ }).click()
    await expect(restartedPlan.locator('.deroule-template-row')).toContainText('Culte modèle E2E')
    await restartedPlan.getByLabel('Déroulé courant').selectOption(String(copiedPlan.id))
    await expect(restartedPlan.locator('.drow').filter({ hasText: 'La lumière du monde' })).toHaveCount(0)
    await restartedPlan.getByLabel('Déroulé courant').selectOption(String(originalPlan.id))
    await expect(restartedPlan.getByLabel('Déroulé courant')).toHaveValue(String(originalPlan.id))
    expect((await restartedOperator.evaluate(() => window.api.deroule.document())).items).toEqual(originalPlan.items)
    // Supprimer le modèle laisse les trois déroulés existants disponibles.
    await restartedPlan.getByRole('button', { name: 'Supprimer le modèle Culte modèle E2E', exact: true }).click()
    await restartedPlan.getByRole('group', { name: 'Confirmer la suppression du modèle' })
      .getByRole('button', { name: 'Supprimer le modèle', exact: true }).click()
    await expect(restartedPlan.locator('.deroule-template-row')).toHaveCount(0)
    await expect(restartedPlan.getByLabel('Déroulé courant').locator('option')).toHaveCount(3)

    // IA Audio en saisie manuelle : détection, validation dans la Bible SQLite puis projection.
    await restartedOperator.locator('[data-tab="audio"]').click()
    const audio = restartedOperator.locator('.content-audio .grid2').first()
    await expect(audio.getByText('Transcription cloud non configurée (clé OpenAI absente).')).toBeVisible()
    await audio.locator('textarea').fill('Le message cite Jean 3:16 pour parler de la vie éternelle.')
    const detectedVerse = audio.locator('.res').filter({ hasText: 'Jean 3:16' }).first()
    await expect(detectedVerse).toContainText('Car Dieu a tant aimé le monde', { timeout: 20_000 })
    await detectedVerse.getByRole('button', { name: 'Projeter' }).click()
    await expect(restartedProjection.getByText(/Car Dieu a tant aimé le monde/)).toBeVisible()
    await audio.getByRole('tab', { name: /Historique/ }).click()
    await expect(audio.getByText('Référence explicite').first()).toBeVisible()
    await expect(audio.getByText('Projeté').first()).toBeVisible()
    const audioHistoryDb = new DatabaseSync(join(actualUserData, 'impactparolelive.db'))
    try {
      const lastSuggestion = audioHistoryDb.prepare(
        'SELECT reference, confidence, match_kind AS kind, status FROM audio_suggestion_history ORDER BY id DESC LIMIT 1'
      ).get() as { reference: string; confidence: number; kind: string; status: string } | undefined
      expect(lastSuggestion).toMatchObject({
        reference: 'Jean 3:16',
        confidence: 100,
        kind: 'explicit_reference',
        status: 'projected'
      })
    } finally {
      audioHistoryDb.close()
    }

    // Text to Speech : le mode local reste prioritaire et explicite son installation,
    // tandis que le fournisseur cloud demeure optionnel.
    await restartedOperator.locator('[data-tab="tts"]').click()
    const tts = restartedOperator.locator('.content-tts')
    await expect(tts.getByText('Moteur vocal local absent.')).toBeVisible()
    await expect(tts.getByRole('slider', { name: 'Débit de parole' })).toHaveValue('0.8')
    await expect(tts.getByRole('button', { name: /Posé/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(tts.getByText('IA texte non configurée')).toBeVisible()
    await expect(tts.getByRole('button', { name: 'Améliorer avec l’IA' })).toBeDisabled()
    await expect(tts.getByRole('button', { name: 'Générer localement' })).toBeDisabled()
    await expect(tts.getByText('Aucun aperçu vocal')).toBeVisible()
    await tts.getByRole('button', { name: 'ElevenLabs' }).click()
    await expect(tts.getByText('Clé ElevenLabs absente.')).toBeVisible()
    await expect(tts.getByRole('button', { name: 'Générer le MP3' })).toBeDisabled()

    // Captation : le module réel doit s'initialiser sans lancer de permission micro implicite.
    await restartedOperator.locator('[data-tab="captation"]').click()
    const capture = restartedOperator.locator('.content-captation .grid2').first()
    const browserBroadcast = restartedOperator.locator('.content-captation .browser-broadcast')
    await expect(browserBroadcast.getByText('Diffusion navigateur')).toBeVisible()
    await expect(browserBroadcast.getByRole('tab', { name: 'Écran complet' })).toHaveAttribute('aria-selected', 'true')
    await expect(browserBroadcast.locator('.share-source')).not.toHaveCount(0)
    await browserBroadcast.locator('.share-source').first().click()
    await browserBroadcast.getByRole('button', { name: 'Démarrer la diffusion' }).click()
    const viewerUrl = await browserBroadcast.getByLabel('Lien de diffusion').inputValue()
    expect(viewerUrl).toMatch(/^http:\/\//)
    await application.evaluate(({ BrowserWindow }, url) => {
      const viewer = new BrowserWindow({ width: 960, height: 600, show: false })
      void viewer.loadURL(url)
    }, viewerUrl)
    const viewer = await windowNamed(application, 'ImpactParole Live')
    await expect(viewer.getByText('EN DIRECT')).toBeVisible({ timeout: 30_000 })
    await browserBroadcast.getByRole('button', { name: 'Arrêter la diffusion' }).click()
    await viewer.close()
    await expect(capture.locator('.big-timer')).toHaveText('00:00')
    await expect(capture.getByText(/Aucun enregistrement/)).toBeVisible()

    // CRUD chant complet : une strophe par paragraphe, sauvegarde SQLite, projection puis rechargement.
    await restartedOperator.locator('[data-tab="chants"]').click()
    let songs = restartedOperator.locator('.content-chants .grid2').first()
    await songs.getByRole('button', { name: 'Nouveau chant' }).click()
    await songs.getByPlaceholder('Titre du chant').fill('Chant persistant E2E')
    await expect(songs.locator('textarea.song-bulk-text')).toHaveValue('')
    await songs.locator('textarea.song-bulk-text').fill(
      'Strophe 1\nLe mot édifier est le mot grecque "Oikodomeo"\n\nQui signifie :\n▪ Bâtir, construire (depuis les fondations)\n▪ Remettre en état, rebâtir, réparer\n▪ Fortifier\n'
    )
    await expect(songs.getByLabel('Sections détectées').locator('.song-preview-section')).toHaveCount(2)
    await songs.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(songs.locator('.song-display-section')).toHaveCount(2)
    await songs.locator('.song-display-section').last().getByRole('button', { name: 'Projeter' }).click()
    await expect(restartedProjection.locator('.pverse')).toContainText('Qui signifie :')
    await expect(restartedProjection.locator('.pverse')).toContainText('▪ Fortifier')
    await expect(restartedProjection.locator('.pverse')).not.toContainText('Oikodomeo')

    await restartedOperator.locator('[data-tab="bible"]').click()
    await restartedOperator.locator('[data-tab="chants"]').click()
    songs = restartedOperator.locator('.content-chants .grid2').first()
    await songs.getByPlaceholder(/Titre ou parole/).fill('Chant persistant E2E')
    await songs.locator('.row').filter({ hasText: 'Chant persistant E2E' }).click()
    await expect(songs.locator('.song-display-section')).toHaveCount(2)

    const expectedDuplicateErrors = rendererErrors.filter((error) =>
      error.includes(expectedDuplicateVoteUrl) && error.includes('409')
    )
    expect(expectedDuplicateErrors).toHaveLength(2)
    const unexpectedRendererErrors = rendererErrors.filter((error) => !expectedDuplicateErrors.includes(error))
    expect(unexpectedRendererErrors, unexpectedRendererErrors.join('\n')).toEqual([])
  } finally {
    if (application) await application.close()
    rmSync(tempRoot, { recursive: true, force: true })
  }
})
