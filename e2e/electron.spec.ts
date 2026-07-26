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
    const externalDb = new DatabaseSync(join(actualUserData, 'impactparolelive.db'))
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

    await operator.getByTitle('Écran noir (B)').click()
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
    await timers.getByRole('button', { name: 'Sur écran pasteur' }).click()
    await expect(pastorWindow.locator('.rclock-timer')).toHaveCount(0)
    await expect(pastorWindow.locator('.rclock')).toBeVisible()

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

    await polls.getByRole('button', { name: 'Fermer' }).click()
    await expect(polls.getByText('Collecte fermée')).toBeVisible()
    await polls.getByRole('button', { name: 'Projeter les résultats' }).click()
    await expect(projection.locator('.pref')).toHaveText('Résultat final · 4 votes')

    // IA Visuels sans clé : génération locale, ajout SQLite au déroulé et projection.
    await operator.locator('[data-tab="visuels"]').click()
    const visuals = operator.locator('.content-visuels')
    const visualModule = visuals.locator('.grid2').first()
    await expect(visualModule.getByText(/Mode local/)).toBeVisible()
    await visualModule.getByRole('button', { name: 'Générer' }).click()
    const generatedPreview = visualModule.locator('.mpreview img')
    await expect(generatedPreview).toBeVisible()
    await expect.poll(() => generatedPreview.getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
    await visualModule.getByRole('button', { name: '+ Déroulé' }).click()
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

    // L'accueil assemblée est un état sans texte distinct, diffusé par la vraie fenêtre de projection.
    await operator.locator('[data-tab="projection"]').click()
    const projectionSettings = operator.locator('.content-projection')
    await projectionSettings.locator('.qtile').filter({ hasText: 'Accueil assemblée' }).click()
    await expect(projection.locator('.pscreen.home')).toBeVisible()
    await expect(projection.locator('.pc')).toHaveCount(0)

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

    // IA Audio en saisie manuelle : détection, validation dans la Bible SQLite puis projection.
    await restartedOperator.locator('[data-tab="audio"]').click()
    const audio = restartedOperator.locator('.content-audio .grid2').first()
    await expect(audio.getByText('OPENAI_API_KEY absent')).toBeVisible()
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

    // CRUD chant complet : création structurée, sauvegarde SQLite, projection puis rechargement.
    await restartedOperator.locator('[data-tab="chants"]').click()
    let songs = restartedOperator.locator('.content-chants .grid2').first()
    await songs.getByRole('button', { name: 'Nouveau chant' }).click()
    await songs.getByPlaceholder('Titre du chant').fill('Chant persistant E2E')
    await songs.locator('textarea.song-bulk-text').fill(
      'Strophe 1\nLigne unique E2E\n\nRefrain\nRefrain persistant E2E'
    )
    await expect(songs.getByLabel('Sections détectées').locator('.song-preview-section')).toHaveCount(2)
    await songs.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(songs.locator('.song-display-section')).toHaveCount(2)
    await songs.locator('.song-display-section').last().getByRole('button', { name: 'Projeter' }).click()
    await expect(restartedProjection.locator('.pverse')).toContainText('Refrain persistant E2E')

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
