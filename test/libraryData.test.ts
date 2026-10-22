import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AudioSuggestionDraft, DerouleItem, TtsVoiceSettings } from '../src/shared/types'
import { profilePaths, useTempProfileDb } from './helpers/tempProfileDb'

// Écritures de la bibliothèque (chants, recueils, comptes à rebours, historiques audio et TTS,
// médias, recherche biblique) sur une vraie base SQLite, dans un profil temporaire.
vi.mock('electron', async () => (await import('./helpers/tempProfileDb')).electronMock())
vi.mock('node:sqlite', async () => (await import('./helpers/tempProfileDb')).nativeSqlite())

import {
  addSongToCollection,
  clearAudioSuggestionHistory,
  closeDb,
  createCollection,
  createCountdownPreset,
  createDerouleFromTemplate,
  currentDeroule,
  duplicateDerouleService,
  getCurrentService,
  getDbPath,
  getDerouleLibrary,
  getMediaPosterPath,
  getMediaPosterStore,
  getSong,
  getSongCollections,
  getTtsGenerationPath,
  getTtsVoiceSamplePath,
  importBible,
  importSong,
  initDb,
  insertMedia,
  listAudioSuggestionHistory,
  listBooks,
  listChapterVerses,
  listCollections,
  listCountdownPresets,
  listMedia,
  listTtsGenerations,
  listTtsVoiceSamples,
  listVersions,
  recordAudioSuggestions,
  recordTtsGeneration,
  recordTtsVoiceSample,
  removeCollection,
  removeCountdownPreset,
  removeDerouleTemplate,
  removeSong,
  removeTtsGeneration,
  removeTtsVoiceSample,
  renameCollection,
  reorderCollectionSongs,
  saveDeroule,
  saveDerouleTemplate,
  searchVerses,
  selectDerouleService,
  setSongCollections,
  songsInCollection,
  updateAudioSuggestionStatus,
  updateMedia
} from '../src/main/db'
import { videoSource } from '../src/main/mediaPosters'

const profile = useTempProfileDb('impact-library-data-', { initDb, closeDb })

const count = (sql: string, ...params: number[]): number =>
  (profile.db.prepare(sql).get(...params) as { n: number }).n
const titles = (collectionId: number): string[] => songsInCollection(collectionId).map((song) => song.title)
/** Fichier réel dans le dossier du test (les listes TTS ignorent les fichiers absents). */
const file = (name: string, content = 'audio'): string => {
  const path = join(profile.root, name)
  writeFileSync(path, content)
  return path
}

describe('chants importés : création et suppression', () => {
  it('imports a song with its sections in order, and falls back to a title, a language and one empty verse', () => {
    const song = importSong({
      title: 'Grâce infinie',
      author: 'J. Newton',
      language: 'en',
      sections: [{ type: 'Couplet 1', lyrics: 'Grâce infinie' }, { type: 'Refrain', lyrics: 'Alléluia' }]
    })
    expect(song).toEqual({
      id: song.id, title: 'Grâce infinie', author: 'J. Newton', language: 'en', ccli: null,
      sections: [{ type: 'Couplet 1', order: 1, lyrics: 'Grâce infinie' }, { type: 'Refrain', order: 2, lyrics: 'Alléluia' }]
    })

    const bare = importSong({ title: '', sections: [] })
    expect(bare).toMatchObject({ title: 'Chant importé', author: null, language: 'fr', sections: [{ type: 'Couplet 1', order: 1, lyrics: '' }] })
  })

  it('removes a song with its sections and its places in every collection, without touching the collections', () => {
    const kept = importSong({ title: 'Reste', sections: [{ type: 'Couplet 1', lyrics: 'a' }] })
    const gone = importSong({ title: 'Part', sections: [{ type: 'Couplet 1', lyrics: 'b' }, { type: 'Refrain', lyrics: 'c' }] })
    const louange = createCollection('Louange')
    addSongToCollection(louange.id, gone.id)
    addSongToCollection(louange.id, kept.id)

    removeSong(gone.id)

    expect(getSong(gone.id)).toBeNull()
    expect(count('SELECT COUNT(*) AS n FROM song_sections WHERE song_id = ?', gone.id)).toBe(0)
    expect(titles(louange.id)).toEqual(['Reste'])
    expect(listCollections()).toEqual([{ id: louange.id, name: 'Louange', count: 1 }])
    expect(getSong(kept.id)?.sections).toHaveLength(1)
  })
})

describe('recueils de chants', () => {
  const songs = (): Record<'alpha' | 'beta' | 'gamma', number> => ({
    alpha: importSong({ title: 'Alpha', sections: [] }).id,
    beta: importSong({ title: 'Beta', sections: [] }).id,
    gamma: importSong({ title: 'Gamma', sections: [] }).id
  })

  it('creates, lists by name with their size, and renames collections with trimmed names or a default one', () => {
    const louange = createCollection('  Louange  ')
    const sansNom = createCollection('   ')
    expect(louange).toEqual({ id: louange.id, name: 'Louange', count: 0 })
    expect(sansNom.name).toBe('Nouveau recueil')

    renameCollection(sansNom.id, '  Adoration ')
    expect(listCollections().map((c) => c.name)).toEqual(['Adoration', 'Louange'])
    renameCollection(sansNom.id, ' ')
    expect(listCollections().map((c) => c.name)).toEqual(['Louange', 'Recueil'])
  })

  it('appends a song at the end of a collection, once, then follows the order given by drag and drop', () => {
    const { alpha, beta, gamma } = songs()
    const louange = createCollection('Louange')
    addSongToCollection(louange.id, gamma)
    addSongToCollection(louange.id, alpha)
    addSongToCollection(louange.id, beta)
    // Ajout en double : ni seconde ligne, ni changement de place.
    addSongToCollection(louange.id, gamma)
    expect(titles(louange.id)).toEqual(['Gamma', 'Alpha', 'Beta'])
    expect(listCollections()[0].count).toBe(3)

    reorderCollectionSongs(louange.id, [beta, gamma, alpha])
    expect(titles(louange.id)).toEqual(['Beta', 'Gamma', 'Alpha'])
    addSongToCollection(louange.id, importSong({ title: 'Aube', sections: [] }).id)
    expect(titles(louange.id)).toEqual(['Beta', 'Gamma', 'Alpha', 'Aube'])
  })

  it('sets the collections of a song from the editor, without duplicates, and leaves the other songs alone', () => {
    const { alpha, beta } = songs()
    const louange = createCollection('Louange')
    const jeunesse = createCollection('Jeunesse')
    addSongToCollection(louange.id, alpha)
    addSongToCollection(louange.id, beta)

    setSongCollections(alpha, [jeunesse.id, jeunesse.id])
    expect(getSongCollections(alpha)).toEqual([jeunesse.id])
    expect(titles(louange.id)).toEqual(['Beta'])

    setSongCollections(alpha, [louange.id, jeunesse.id])
    expect(getSongCollections(alpha).sort((a, b) => a - b)).toEqual([louange.id, jeunesse.id].sort((a, b) => a - b))
    expect(listCollections()).toEqual([
      { id: jeunesse.id, name: 'Jeunesse', count: 1 },
      { id: louange.id, name: 'Louange', count: 2 }
    ])

    setSongCollections(alpha, [])
    expect(getSongCollections(alpha)).toEqual([])
    expect(getSongCollections(beta)).toEqual([louange.id])
  })

  it('keeps the place of a song in its other collections when the editor checks or unchecks one', () => {
    const { alpha, beta, gamma } = songs()
    const louange = createCollection('Louange')
    const jeunesse = createCollection('Jeunesse')
    const noel = createCollection('Noël')
    for (const id of [alpha, beta, gamma]) addSongToCollection(louange.id, id)
    reorderCollectionSongs(louange.id, [gamma, beta, alpha])
    addSongToCollection(jeunesse.id, beta)
    addSongToCollection(noel.id, gamma)

    // On coche Jeunesse pour Gamma puis pour Alpha : ils s'ajoutent en fin de liste…
    setSongCollections(gamma, [louange.id, jeunesse.id, noel.id])
    setSongCollections(alpha, [louange.id, jeunesse.id])
    expect(titles(jeunesse.id)).toEqual(['Beta', 'Gamma', 'Alpha'])
    // … sans perdre la place choisie par glisser-déposer dans Louange.
    expect(titles(louange.id)).toEqual(['Gamma', 'Beta', 'Alpha'])

    // On décoche Noël pour Gamma : les autres recueils ne bougent pas.
    setSongCollections(gamma, [louange.id, jeunesse.id])
    expect(titles(noel.id)).toEqual([])
    expect(titles(louange.id)).toEqual(['Gamma', 'Beta', 'Alpha'])
    expect(titles(jeunesse.id)).toEqual(['Beta', 'Gamma', 'Alpha'])
  })

  it('removes a collection with its links, never the songs', () => {
    const { alpha, beta } = songs()
    const louange = createCollection('Louange')
    const jeunesse = createCollection('Jeunesse')
    addSongToCollection(louange.id, alpha)
    addSongToCollection(jeunesse.id, alpha)
    addSongToCollection(louange.id, beta)

    removeCollection(louange.id)

    expect(listCollections()).toEqual([{ id: jeunesse.id, name: 'Jeunesse', count: 1 }])
    expect(count('SELECT COUNT(*) AS n FROM song_collection_items WHERE collection_id = ?', louange.id)).toBe(0)
    expect(songsInCollection(louange.id)).toEqual([])
    expect(getSongCollections(alpha)).toEqual([jeunesse.id])
    expect(getSong(alpha)).not.toBeNull()
    expect(getSong(beta)).not.toBeNull()
  })
})

describe('préréglages de compte à rebours', () => {
  it('trims the name and bounds the duration and the warning threshold', () => {
    const sermon = createCountdownPreset({ name: '  Prédication  ', durationSeconds: 5, warningThresholdSeconds: 9_000 })
    expect(sermon).toMatchObject({ name: 'Prédication', durationSeconds: 60, warningThresholdSeconds: 7_200 })
    expect(sermon.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)

    const long = createCountdownPreset({ name: 'x'.repeat(130), durationSeconds: 99_999, warningThresholdSeconds: -3 })
    expect(long).toMatchObject({ name: 'x'.repeat(120), durationSeconds: 36_000, warningThresholdSeconds: 0 })

    const rounded = createCountdownPreset({ name: 'Annonces', durationSeconds: 1_799.6, warningThresholdSeconds: 59.5 })
    expect(rounded).toMatchObject({ durationSeconds: 1_800, warningThresholdSeconds: 60 })
  })

  it('refuses an empty name or a duration that is not a number, without writing anything', () => {
    expect(() => createCountdownPreset({ name: '   ', durationSeconds: 600, warningThresholdSeconds: 60 }))
      .toThrow('Le nom du compte à rebours est obligatoire.')
    expect(() => createCountdownPreset({ name: 'Louange', durationSeconds: Number('dix'), warningThresholdSeconds: 60 }))
      .toThrow('La durée et le seuil d’alerte doivent être des nombres valides.')
    expect(() => createCountdownPreset({ name: 'Louange', durationSeconds: 600, warningThresholdSeconds: Infinity }))
      .toThrow('La durée et le seuil d’alerte doivent être des nombres valides.')
    expect(listCountdownPresets()).toEqual([])
  })

  it('lists the most recently updated first and removes only countdown presets', () => {
    const first = createCountdownPreset({ name: 'Premier', durationSeconds: 300, warningThresholdSeconds: 30 })
    const second = createCountdownPreset({ name: 'Second', durationSeconds: 600, warningThresholdSeconds: 60 })
    profile.db.prepare('UPDATE timers SET updated_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', second.id)
    const clock = Number(profile.db.prepare("INSERT INTO timers (name, type) VALUES ('Horloge', 'clock')").run().lastInsertRowid)

    expect(listCountdownPresets().map((preset) => preset.name)).toEqual(['Premier', 'Second'])

    expect(removeCountdownPreset(clock)).toBe(false)
    expect(count('SELECT COUNT(*) AS n FROM timers WHERE id = ?', clock)).toBe(1)
    // L'id venu de l'IPC est arrondi.
    expect(removeCountdownPreset(first.id + 0.3)).toBe(true)
    expect(removeCountdownPreset(first.id)).toBe(false)
    expect(listCountdownPresets().map((preset) => preset.id)).toEqual([second.id])
  })
})

describe('historique des suggestions IA Audio', () => {
  const draft = (overrides: Partial<AudioSuggestionDraft> = {}): AudioSuggestionDraft => ({
    transcript: 'car Dieu a tant aimé le monde',
    reference: 'Jean 3:16',
    versionCode: 'LSG',
    text: 'Car Dieu a tant aimé le monde…',
    confidence: 92,
    kind: 'exact_fragment',
    matchedQuery: 'dieu tant aime monde',
    ...overrides
  })

  it('records at most eight suggestions at once, trimmed and bounded, and skips the empty ones', () => {
    const drafts = [
      draft({ transcript: '  premier  ', reference: ` ${'R'.repeat(200)} `, confidence: 140 }),
      draft({ transcript: '   ' }),
      draft({ reference: '' }),
      draft({ confidence: -5, kind: 'explicit_reference' }),
      draft({ confidence: 87.6, kind: 'keyword_match', matchedQuery: '  amour  ' }),
      draft(), draft(), draft(),
      draft({ transcript: 'neuvième, au-delà de la limite' })
    ]
    const recorded = recordAudioSuggestions(drafts)

    expect(recorded).toHaveLength(6)
    expect(recorded[0]).toMatchObject({ transcript: 'premier', reference: 'R'.repeat(160), confidence: 100, status: 'detected' })
    expect(recorded[1]).toMatchObject({ confidence: 0, kind: 'explicit_reference' })
    expect(recorded[2]).toMatchObject({ confidence: 88, kind: 'keyword_match', matchedQuery: 'amour' })
    expect(recorded.map((item) => item.transcript)).not.toContain('neuvième, au-delà de la limite')
    expect(recordAudioSuggestions([draft({ transcript: '' })])).toEqual([])
    expect(count('SELECT COUNT(*) AS n FROM audio_suggestion_history')).toBe(6)
  })

  it('keeps only the 500 most recent suggestions and bounds the listing', () => {
    const insert = profile.db.prepare(
      `INSERT INTO audio_suggestion_history (transcript, reference, version_code, verse_text, confidence, match_kind, matched_query, created_at)
       VALUES ('ancien', 'Psaumes 23:1', 'LSG', 'texte', 50, 'keyword_match', 'berger', ?)`
    )
    profile.db.exec('BEGIN')
    for (let i = 0; i < 498; i += 1) insert.run(`2020-01-01T00:00:00.${String(i).padStart(3, '0')}Z`)
    profile.db.exec('COMMIT')
    const oldest = (profile.db.prepare('SELECT MIN(id) AS id FROM audio_suggestion_history').get() as { id: number }).id

    const recorded = recordAudioSuggestions([draft(), draft(), draft(), draft()])

    expect(count('SELECT COUNT(*) AS n FROM audio_suggestion_history')).toBe(500)
    expect(count('SELECT COUNT(*) AS n FROM audio_suggestion_history WHERE id IN (?, ?)', oldest, oldest + 1)).toBe(0)
    expect(listAudioSuggestionHistory().slice(0, 4).map((item) => item.id)).toEqual(recorded.map((item) => item.id).reverse())
    expect(listAudioSuggestionHistory(100)).toHaveLength(100)
    expect(listAudioSuggestionHistory(10_000)).toHaveLength(500)
    expect(listAudioSuggestionHistory(0)).toHaveLength(1)
    expect(listAudioSuggestionHistory(2.6)).toHaveLength(3)
  })

  it('updates the status of a suggestion, reports a missing one, then clears the history', () => {
    const [suggestion] = recordAudioSuggestions([draft()])
    expect(updateAudioSuggestionStatus(suggestion.id, 'projected')).toEqual({ ...suggestion, status: 'projected' })
    expect(listAudioSuggestionHistory()[0].status).toBe('projected')
    expect(updateAudioSuggestionStatus(suggestion.id + 99, 'ignored')).toBeNull()

    clearAudioSuggestionHistory()
    expect(listAudioSuggestionHistory()).toEqual([])
  })
})

describe('historique TTS : générations et échantillons de voix', () => {
  const settings: TtsVoiceSettings = { stability: 0.3, similarityBoost: 0.6, style: 0.1, speed: 1.1, speakerBoost: false }
  const generation = (filePath: string, createdAt: string): number => {
    const { id } = recordTtsGeneration({
      provider: 'elevenlabs', text: 'Bienvenue', voiceId: 'v2', voiceName: 'Claire',
      modelId: 'eleven_multilingual_v2', settings, filePath
    })
    profile.db.prepare('UPDATE tts_generations SET created_at = ? WHERE id = ?').run(createdAt, id)
    return id
  }

  it('records a generation with a trimmed text, a default voice name and its settings', () => {
    const recorded = recordTtsGeneration({
      provider: 'local', text: '  Bonjour à tous  ', voiceId: 'v1', voiceName: '   ',
      modelId: 'chatterbox_multilingual_v3', settings, filePath: file('bonjour.wav')
    })
    expect(recorded).toEqual({
      id: recorded.id, provider: 'local', text: 'Bonjour à tous', voiceId: 'v1', voiceName: 'Voix ElevenLabs',
      modelId: 'chatterbox_multilingual_v3', settings, createdAt: expect.any(String), src: `media://tts/${recorded.id}`
    })
    expect(listTtsGenerations()).toEqual([recorded])
  })

  it('lists only the generations whose file still exists, most recent first, within bounds', () => {
    const older = generation(file('ancien.mp3'), '2026-01-01T00:00:00.000Z')
    const newer = generation(file('recent.mp3'), '2026-01-02T00:00:00.000Z')
    generation(join(profile.root, 'efface.mp3'), '2026-01-03T00:00:00.000Z')

    expect(listTtsGenerations().map((item) => item.id)).toEqual([newer, older])
    profile.db.prepare("DELETE FROM tts_generations WHERE file_path LIKE '%efface.mp3'").run()
    expect(listTtsGenerations(0).map((item) => item.id)).toEqual([newer])
    expect(listTtsGenerations(1.4).map((item) => item.id)).toEqual([newer])
  })

  it('falls back to the default settings when the stored ones are unreadable', () => {
    const id = generation(file('voix.mp3'), '2026-01-01T00:00:00.000Z')
    profile.db.prepare("UPDATE tts_generations SET settings_json = '{illisible' WHERE id = ?").run(id)
    expect(listTtsGenerations()[0].settings).toEqual({ stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1, speakerBoost: true })
    expect(listTtsGenerations()[0].provider).toBe('elevenlabs')
  })

  it('removes a generation from the history and returns its file, which the IPC layer deletes', () => {
    const path = file('a-supprimer.mp3')
    const id = generation(path, '2026-01-01T00:00:00.000Z')
    expect(getTtsGenerationPath(id)).toBe(path)

    expect(removeTtsGeneration(id)).toBe(path)
    expect(existsSync(path)).toBe(true)
    expect(getTtsGenerationPath(id)).toBeNull()
    expect(removeTtsGeneration(id)).toBeNull()
    expect(listTtsGenerations()).toEqual([])
  })

  it('records voice samples with a default name, lists the existing ones and removes them by returning their file', () => {
    const kept = recordTtsVoiceSample({ name: '  ', fileName: 'pasteur.wav', filePath: file('pasteur.wav') })
    expect(kept).toEqual({ id: kept.id, name: 'Aperçu vocal', fileName: 'pasteur.wav', createdAt: expect.any(String), src: `media://tts-sample/${kept.id}` })
    const named = recordTtsVoiceSample({ name: ' Chorale ', fileName: 'chorale.wav', filePath: file('chorale.wav') })
    profile.db.prepare('UPDATE tts_voice_samples SET created_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', kept.id)
    const missing = recordTtsVoiceSample({ name: 'Perdu', fileName: 'perdu.wav', filePath: join(profile.root, 'perdu.wav') })

    expect(named.name).toBe('Chorale')
    expect(listTtsVoiceSamples().map((sample) => sample.id)).toEqual([named.id, kept.id])
    expect(getTtsVoiceSamplePath(missing.id)).toBe(join(profile.root, 'perdu.wav'))

    const path = join(profile.root, 'chorale.wav')
    expect(removeTtsVoiceSample(named.id)).toBe(path)
    expect(existsSync(path)).toBe(true)
    expect(getTtsVoiceSamplePath(named.id)).toBeNull()
    expect(removeTtsVoiceSample(named.id)).toBeNull()
    expect(listTtsVoiceSamples().map((sample) => sample.id)).toEqual([kept.id])
  })
})

describe('médiathèque : métadonnées et vignettes', () => {
  it('updates the category, the rights and the tags of an image, each field only when given', () => {
    const [image] = insertMedia([{ path: file('fond.png', 'png'), title: 'Fond' }])

    expect(updateMedia(image.id, { category: 'Annonces', usageRights: 'CC-BY', tags: ['culte', 'jeunesse'] }))
      .toMatchObject({ id: image.id, category: 'Annonces', usageRights: 'CC-BY', tags: ['culte', 'jeunesse'] })
    expect(updateMedia(image.id, { tags: ['louange'] }))
      .toMatchObject({ category: 'Annonces', usageRights: 'CC-BY', tags: ['louange'] })
    const cleared = updateMedia(image.id, { usageRights: '', tags: [] })
    expect(cleared).toMatchObject({ category: 'Annonces', tags: [] })
    expect(cleared?.usageRights).toBeUndefined()
    expect(count('SELECT COUNT(*) AS n FROM image_assets WHERE media_file_id = ?', image.id)).toBe(1)
  })

  it('creates the metadata row of a video on its first update, and reports an unknown media', () => {
    const [video] = insertMedia([{ path: file('clip.mp4', 'video'), title: 'Clip' }])
    expect(count('SELECT COUNT(*) AS n FROM image_assets WHERE media_file_id = ?', video.id)).toBe(0)
    expect(listMedia().find((media) => media.id === video.id)).toMatchObject({ category: 'Vidéos', tags: [] })

    expect(updateMedia(video.id, { tags: ['intro'] })).toMatchObject({ title: 'Clip', category: 'Vidéos', tags: ['intro'] })
    expect(profile.db.prepare('SELECT title, category FROM image_assets WHERE media_file_id = ?').get(video.id))
      .toEqual({ title: 'Clip', category: 'Vidéos' })
    expect(updateMedia(video.id + 99, { category: 'Fonds' })).toBeNull()
  })

  it('serves the poster of a video only while its source is unchanged', () => {
    const source = file('boucle.mp4', 'video')
    const [video] = insertMedia([{ path: source, title: 'Boucle' }])
    const [image] = insertMedia([{ path: file('photo.png', 'png'), title: 'Photo' }])
    const poster = join(profilePaths.profile, 'video-posters', `${video.id}-vignette.png`)
    expect(getMediaPosterPath(video.id)).toBeNull()

    mkdirSync(join(profilePaths.profile, 'video-posters'), { recursive: true })
    writeFileSync(poster, 'png')
    expect(getMediaPosterStore().save(video.id, source, { posterPath: poster, sourceKey: videoSource(source).key, error: null })).toBe(true)
    expect(getMediaPosterPath(video.id)).toBe(poster)
    expect(getMediaPosterPath(image.id)).toBeNull()
    expect(getMediaPosterPath(video.id + 99)).toBeNull()

    writeFileSync(source, 'vidéo remplacée')
    expect(getMediaPosterPath(video.id)).toBeNull()
  })
})

describe('Bible : recherche par fragment et lecture d’un chapitre', () => {
  const lsg = (): number => {
    const version = listVersions().find((item) => item.code === 'LSG')
    if (!version) throw new Error('LSG absente du catalogue')
    return version.id
  }
  const importPsalms = (): void => {
    importBible('LSG', [
      { osis: 'PSA', chapter: 136, verse: 1, text: 'Louez l’Éternel, car il est bon, car sa miséricorde dure à toujours !' },
      { osis: 'PSA', chapter: 100, verse: 5, text: 'Car l’Éternel est bon ; sa miséricorde dure toujours.' },
      { osis: 'PSA', chapter: 103, verse: 8, text: 'L’Éternel est miséricordieux et compatissant.' },
      { osis: 'JHN', chapter: 3, verse: 17, text: 'Dieu, en effet, n’a pas envoyé son Fils dans le monde pour qu’il juge le monde.' },
      { osis: 'JHN', chapter: 3, verse: 16, text: 'Car Dieu a tant aimé le monde qu’il a donné son Fils unique.' },
      { osis: 'JHN', chapter: 4, verse: 1, text: 'Le Seigneur sut que les pharisiens avaient appris…' }
    ])
  }

  it('finds word fragments that the full-text index misses, whatever the accents, the case and the punctuation', () => {
    importPsalms()
    const results = searchVerses('ternel, MISÉRICORDE !', lsg())

    // « ternel » n'est le début d'aucun mot : seule la recherche par fragment le trouve.
    expect(results.map((verse) => [verse.chapter, verse.verse])).toEqual([[100, 5], [136, 1]])
    expect(results[0]).toMatchObject({ versionCode: 'LSG', text: 'Car l’Éternel est bon ; sa miséricorde dure toujours.' })
    expect(results[0].reference).toMatch(/ 100:5$/)
    expect(results[0].score).toBeGreaterThan(results[1].score ?? 0)
    expect(results.every((verse) => (verse.score ?? 0) >= 1 && (verse.score ?? 0) <= 100)).toBe(true)
  })

  it('rewards the exact phrase and needs two words, one of them long enough, before scanning fragments', () => {
    importPsalms()
    const exact = searchVerses('isericorde dure', lsg())
    const scattered = searchVerses('dure isericorde', lsg())
    expect(exact.map((verse) => verse.verse)).toEqual([5, 1])
    expect(scattered.map((verse) => verse.verse)).toEqual([5, 1])
    expect(exact[0].score).toBeGreaterThan(scattered[0].score ?? 0)

    expect(searchVerses('ternel', lsg())).toEqual([])
    expect(searchVerses('rn ur', lsg())).toEqual([])
    expect(searchVerses('ternel introuvable', lsg())).toEqual([])
  })

  it('lists the verses of one chapter in verse order', () => {
    importPsalms()
    const john = listBooks(lsg()).find((book) => book.osis === 'JHN')
    expect(john).toBeDefined()
    const verses = listChapterVerses(lsg(), john?.id ?? 0, 3)

    expect(verses.map((verse) => verse.verse)).toEqual([16, 17])
    expect(verses[0]).toEqual({
      reference: `${john?.name} 3:16`, versionCode: 'LSG', text: 'Car Dieu a tant aimé le monde qu’il a donné son Fils unique.',
      book: john?.name, chapter: 3, verse: 16, score: undefined
    })
    expect(listChapterVerses(lsg(), john?.id ?? 0, 9)).toEqual([])
  })
})

describe('accès délégués : chemin de la base et déroulé', () => {
  it('opens the base in the profile folder', () => {
    expect(getDbPath()).toBe(join(profilePaths.profile, 'impactparolelive.db'))
  })

  it('reaches the order of service through the repository: current items, services and templates', () => {
    const items: DerouleItem[] = [{ id: 1, order: 1, type: 'announcement', label: 'Accueil' }]
    expect(currentDeroule()).toEqual([])
    saveDeroule(items)
    expect(currentDeroule()).toEqual(items)
    const first = getDerouleLibrary().currentServiceId

    const copy = duplicateDerouleService('Culte du soir')
    expect(getCurrentService().title).toBe('Culte du soir')
    expect(getDerouleLibrary().services.map((service) => service.id)).toEqual([copy.id, first])

    expect(selectDerouleService(first).items).toEqual(items)
    expect(getDerouleLibrary().currentServiceId).toBe(first)

    const template = saveDerouleTemplate('Modèle dominical')
    expect(template).toMatchObject({ name: 'Modèle dominical', itemCount: 1 })
    const fromTemplate = createDerouleFromTemplate(template.id, 'Culte de Pâques')
    expect(fromTemplate).toMatchObject({ title: 'Culte de Pâques', items })

    removeDerouleTemplate(template.id)
    expect(getDerouleLibrary().templates).toEqual([])
  })
})
