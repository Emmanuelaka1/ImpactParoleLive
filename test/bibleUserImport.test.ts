import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { ActionResult } from '../src/shared/types'
import { DEFAULT_BACKGROUND_ASSETS, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR } from '../src/shared/defaultBackgrounds'

// Électron simulé : profil et ressources temporaires, gestionnaires IPC capturés, sélecteur de fichier piloté.
const electron = vi.hoisted(() => ({
  resources: '',
  profile: '',
  chosen: '' as string,
  handlers: new Map<string, (...args: unknown[]) => unknown>()
}))
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => electron.resources, getPath: () => electron.profile },
  ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => electron.handlers.set(channel, handler) },
  dialog: { showOpenDialog: async () => ({ canceled: !electron.chosen, filePaths: electron.chosen ? [electron.chosen] : [] }) }
}))
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})

import { bundledBibleImportPlan, closeDb, initDb, searchReference } from '../src/main/db'
import { runBibleImportWorker } from '../src/main/bibleImport'
import type { BibleImportController } from '../src/main/bibleImportService'
import { bibleImportFile, registerBibleIpc } from '../src/main/ipc/bible'

describe("import d'une Bible par l'utilisateur", () => {
  let root = ''
  let database: DatabaseSync | undefined
  const installed = Array.from({ length: 1000 }, (_, index) => ({
    osis: 'JHN', chapter: Math.floor(index / 25) + 1, verse: index % 25 + 1, text: `Verset installé ${index + 1}`
  }))

  const lsgCount = (): number => (database!.prepare(`SELECT COUNT(*) AS n FROM bible_verses v
    JOIN bible_versions ver ON ver.id = v.version_id WHERE ver.code = 'LSG'`).get() as { n: number }).n
  /** Choisit ce fichier dans la boîte de dialogue, puis lance bible:import comme le renderer. */
  const importFile = async (content: unknown): Promise<ActionResult> => {
    electron.chosen = join(root, 'import.json')
    writeFileSync(electron.chosen, typeof content === 'string' ? content : JSON.stringify(content))
    return await electron.handlers.get('bible:import')!() as ActionResult
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'impact-bible-user-import-'))
    electron.profile = join(root, 'profile')
    electron.resources = join(root, 'resources')
    electron.chosen = ''
    electron.handlers.clear()
    mkdirSync(join(electron.resources, 'db'), { recursive: true })
    mkdirSync(join(electron.resources, 'bibles'))
    for (const file of ['schema_v1.sql', 'seed_v1.sql']) copyFileSync(resolve('db', file), join(electron.resources, 'db', file))
    writeFileSync(join(electron.resources, 'bibles', 'LSG.json'), JSON.stringify({ verses: installed }))
    const backgrounds = join(electron.resources, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR)
    mkdirSync(backgrounds, { recursive: true })
    for (const background of DEFAULT_BACKGROUND_ASSETS) writeFileSync(join(backgrounds, background.fileName), '')
    vi.stubEnv('IMPACTPAROLELIVE_BUNDLED_BIBLES', 'LSG')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    database = initDb()
    runBibleImportWorker({ ...bundledBibleImportPlan(), stop: new Int32Array(new SharedArrayBuffer(4)) }, () => undefined)
    registerBibleIpc({ status: vi.fn() } as unknown as BibleImportController)
    expect(lsgCount()).toBe(1000)
  })

  afterEach(() => {
    if (database?.isOpen) database.close()
    database = undefined
    closeDb()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-bible-user-import-`)) rmSync(root, { recursive: true, force: true })
  })

  it('refuse un fichier sans verset et garde la LSG installée', async () => {
    expect(await importFile({ code: 'LSG', verses: [] })).toEqual({
      ok: false, message: "Échec de l'import : Le fichier ne contient aucun verset : la version installée est conservée."
    })
    expect(lsgCount()).toBe(1000)
  })

  it('refuse un fichier dont aucun livre n’est reconnu, en citant les codes en cause', async () => {
    // Vrais identifiants OSIS (« John », « Gen ») au lieu des codes USFM attendus (« JHN », « GEN »).
    const result = await importFile({ code: 'LSG', verses: [
      { osis: 'John', chapter: 3, verse: 16, text: 'Car Dieu a tant aimé le monde' },
      { osis: 'Gen', chapter: 1, verse: 1, text: 'Au commencement' }
    ] })
    expect(result.ok).toBe(false)
    expect(result.message).toBe("Échec de l'import : Aucun verset d'un livre connu : codes de livres non reconnus (« John », « Gen »). "
      + 'Les livres sont désignés par leur code USFM (GEN, EXO, MAT, JHN…). La version installée est conservée.')
    expect(lsgCount()).toBe(1000)
    expect(searchReference('Jean 1:1')[0]?.text).toBe('Verset installé 1')
  })

  it.each([
    ['un verset sans texte', { code: 'LSG', verses: [{ osis: 'JHN', chapter: 3, verse: 16 }] },
      'Fichier de Bible, champ « verses », élément 1, champ « text » invalide : texte attendu.'],
    ['une liste de versets absente', { code: 'LSG' }, 'Fichier de Bible, champ « verses » invalide : liste attendue.'],
    ['un numéro de chapitre non entier', { code: 'LSG', verses: [{ osis: 'JHN', chapter: '3', verse: 16, text: 'Texte' }] },
      'Fichier de Bible, champ « verses », élément 1, champ « chapter » invalide : entier entre 1 et 200 attendu.'],
    ['un code de version vide', { code: ' ', verses: [] }, 'Fichier de Bible, champ « code » invalide : texte non vide attendu.'],
    ['un JSON illisible', '{ "code": "LSG", ', 'fichier illisible ou JSON invalide.']
  ])('refuse %s avec un message en français, sans toucher la version installée', async (_case, content, message) => {
    expect(await importFile(content)).toEqual({ ok: false, message: `Échec de l'import : ${message}` })
    expect(lsgCount()).toBe(1000)
  })

  it("accepte l'exemple minimal documenté, avec ses champs annexes, et remplace la version", async () => {
    electron.chosen = resolve('db', 'sample-bible-import.json')
    expect(await electron.handlers.get('bible:import')!()).toEqual({ ok: true, message: '4 versets importés (LSG).' })
    expect(lsgCount()).toBe(4)
    expect(searchReference('Jean 3:16')[0]?.text).toContain('Car Dieu a tant aimé le monde')
  })

  it("garde un texte vide (verset omis) et ignore les livres inconnus d'un fichier par ailleurs valide", async () => {
    expect(await importFile({ code: 'LSG', verses: [
      { osis: 'JHN', chapter: 3, verse: 16, text: 'Car Dieu a tant aimé le monde' },
      { osis: 'JHN', chapter: 3, verse: 17, text: '' },
      { osis: 'XYZ', chapter: 1, verse: 1, text: 'Livre inconnu' }
    ] })).toEqual({ ok: true, message: '2 versets importés (LSG).' })
  })

  it('valide et détache chaque verset (champs inconnus ignorés)', () => {
    const verse = { osis: 'JHN', chapter: 3, verse: 16, text: 'Texte', note: 'ignorée' }
    const parsed = bibleImportFile({ code: 'LSG', verses: [verse], _comment: 'ignoré' }, 'Fichier de Bible')
    expect(parsed).toEqual({ code: 'LSG', verses: [{ osis: 'JHN', chapter: 3, verse: 16, text: 'Texte' }] })
    expect(parsed.verses[0]).not.toBe(verse)
    expect(() => bibleImportFile({ code: 'LSG', verses: [{ ...verse, verse: 0 }] }, 'Fichier de Bible'))
      .toThrow('champ « verse » invalide : entier entre 1 et 200 attendu.')
  })
})
