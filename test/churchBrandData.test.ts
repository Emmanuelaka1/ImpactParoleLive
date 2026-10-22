import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { ChurchBrand } from '../src/shared/types'
import { DEFAULT_CHURCH_BRAND, DEFAULT_MONTH_THEME, projectChurchBrand } from '../src/shared/churchBrand'
import { DEFAULT_REFERENCE_STYLE } from '../src/shared/referenceStyle'

// Identité de l'église enregistrée dans app_settings, sur une vraie base SQLite d'un profil temporaire.
const paths = vi.hoisted(() => ({ resources: '', profile: '' }))
vi.mock('electron', () => ({ app: {
  isPackaged: false,
  getAppPath: () => paths.resources,
  getPath: () => paths.profile
} }))
// Vite 5 does not classify the newer node:sqlite builtin; delegate to Node.
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})

import { closeDb, getSettingsView, initDb, insertMedia, listMedia, removeMedia, saveSettings } from '../src/main/db'

const grace: ChurchBrand = { name: 'Église de la Grâce', logoMediaId: 6, display: 'logo', position: 'top-right', size: 'large', showOnHome: true, monthTheme: DEFAULT_MONTH_THEME }

let root = ''
let database: DatabaseSync

const columns = (): string[] =>
  (database.prepare('PRAGMA table_info(app_settings)').all() as { name: string }[]).map((column) => column.name)
const stored = (): unknown => (database.prepare('SELECT church_brand AS json FROM app_settings WHERE id = 1').get() as { json: string | null }).json
const store = (value: string | null): void => {
  database.prepare('UPDATE app_settings SET church_brand = ? WHERE id = 1').run(value)
}
const reopen = (): void => {
  closeDb()
  database = initDb()
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'impact-church-brand-'))
  paths.profile = join(root, 'profile')
  paths.resources = join(root, 'resources')
  mkdirSync(join(paths.resources, 'db'), { recursive: true })
  for (const file of ['schema_v1.sql', 'seed_v1.sql']) copyFileSync(resolve('db', file), join(paths.resources, 'db', file))
  // Sans les fichiers des fonds intégrés, la médiathèque reste vide.
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  database = initDb()
})

afterEach(() => {
  closeDb()
  vi.restoreAllMocks()
  // Only the test's own mkdtemp directory is eligible for cleanup.
  if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-church-brand-`)) rmSync(root, { recursive: true, force: true })
})

describe('identité de l’église : persistance', () => {
  it('adds the column to an older base, idempotently, and reads an empty identity meanwhile', () => {
    database.exec('ALTER TABLE app_settings DROP COLUMN church_brand')
    expect(columns()).not.toContain('church_brand')

    reopen()
    expect(columns()).toContain('church_brand')
    expect(stored()).toBeNull()
    expect(getSettingsView().churchBrand).toEqual(DEFAULT_CHURCH_BRAND)
    saveSettings({ churchBrand: grace })

    // Relance suivante : aucune écriture, identité conservée.
    reopen()
    expect(database.prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
    expect(getSettingsView().churchBrand).toEqual(grace)
  })

  it('reads an unreadable, foreign or partial stored identity as a complete, valid one', () => {
    for (const value of ['{pas du json', 'null', '42', '"Église"', '[]', '', null]) {
      store(value)
      expect(getSettingsView().churchBrand, String(value)).toEqual(DEFAULT_CHURCH_BRAND)
    }
    store(JSON.stringify({ name: '  Grâce  ', logoMediaId: 'C:/logo.png', position: 'center', size: 'small', futur: true }))
    expect(getSettingsView().churchBrand).toEqual({ ...DEFAULT_CHURCH_BRAND, name: 'Grâce', size: 'small' })
  })

  it('replaces the identity only when the patch carries it, always stored normalized', () => {
    expect(saveSettings({ churchBrand: { ...grace, name: '  Église de la Grâce\n' } }).churchBrand).toEqual(grace)
    expect(JSON.parse(String(stored()))).toEqual(grace)

    // Un autre réglage (style de la référence compris) n'écrase pas l'identité, même endommagée en base.
    expect(saveSettings({ verseLineBreak: true, referenceStyle: DEFAULT_REFERENCE_STYLE }).churchBrand).toEqual(grace)
    store('{pas du json')
    expect(saveSettings({ theme: 'Daylight' })).toMatchObject({ theme: 'Daylight', churchBrand: DEFAULT_CHURCH_BRAND })
    expect(stored()).toBe('{pas du json')

    expect(saveSettings({ churchBrand: { ...DEFAULT_CHURCH_BRAND } }).churchBrand).toEqual(DEFAULT_CHURCH_BRAND)
    reopen()
    expect(getSettingsView()).toMatchObject({ theme: 'Daylight', verseLineBreak: true, churchBrand: DEFAULT_CHURCH_BRAND })
  })

  it('forgets a removed logo, so the next imported media reusing its id never becomes the logo', () => {
    const image = (name: string): { path: string; title: string } => {
      const path = join(root, name)
      writeFileSync(path, 'png')
      return { path, title: name }
    }
    insertMedia([image('fond.png')])
    const [logo, photo] = insertMedia([image('logo.png'), image('photo.png')])
    saveSettings({ churchBrand: { ...grace, logoMediaId: logo.id } })

    // Un autre média supprimé ne touche pas au logo.
    expect(removeMedia(photo.id)).toBe(true)
    expect(getSettingsView().churchBrand?.logoMediaId).toBe(logo.id)

    expect(removeMedia(logo.id)).toBe(true)
    expect(getSettingsView().churchBrand).toEqual({ ...grace, logoMediaId: null })
    // L'id du logo n'est jamais réattribué (plafond des ids) : l'annonce importée ensuite en reçoit un autre.
    const [announcement] = insertMedia([image('annonce.png')])
    expect(announcement.id).not.toBe(logo.id)
    reopen()
    expect(projectChurchBrand(getSettingsView().churchBrand, listMedia()).logoSrc).toBeUndefined()
  })

  it('reads an identity saved before the theme of the month with the default theme, and keeps the saved theme', () => {
    // JSON écrit par la version précédente : aucun champ monthTheme.
    const saved = { name: 'Église de la Grâce', logoMediaId: 6, display: 'logo', position: 'top-right', size: 'large', showOnHome: true }
    store(JSON.stringify(saved))
    expect(getSettingsView().churchBrand).toEqual({ ...saved, monthTheme: DEFAULT_MONTH_THEME })
    // Un autre réglage ne réécrit pas l'identité ; la relecture reste complète.
    saveSettings({ verseLineBreak: true })
    expect(JSON.parse(String(stored()))).toEqual(saved)
    reopen()
    expect(getSettingsView().churchBrand).toEqual({ ...saved, monthTheme: DEFAULT_MONTH_THEME })

    const monthTheme = { mediaId: 9, display: 'hidden', position: 'bottom-left', size: 'small', home: 'featured' } as const
    expect(saveSettings({ churchBrand: { ...grace, monthTheme } }).churchBrand).toEqual({ ...grace, monthTheme })
    expect(JSON.parse(String(stored())).monthTheme).toEqual(monthTheme)
    reopen()
    expect(getSettingsView().churchBrand?.monthTheme).toEqual(monthTheme)
    store(JSON.stringify({ ...grace, monthTheme: { ...monthTheme, home: 'partout', mediaId: 'C:/theme.png' } }))
    expect(getSettingsView().churchBrand?.monthTheme).toEqual({ ...monthTheme, home: 'hidden', mediaId: null })
  })

  it('forgets a removed theme image without touching the logo, and the other way round', () => {
    const image = (name: string): { path: string; title: string } => {
      const path = join(root, name)
      writeFileSync(path, 'png')
      return { path, title: name }
    }
    const [logo, theme, other] = insertMedia([image('logo.png'), image('theme.png'), image('autre.png')])
    const monthTheme = { ...DEFAULT_MONTH_THEME, mediaId: theme.id, size: 'large' as const }
    saveSettings({ churchBrand: { ...grace, logoMediaId: logo.id, monthTheme } })

    expect(removeMedia(other.id)).toBe(true)
    expect(getSettingsView().churchBrand).toEqual({ ...grace, logoMediaId: logo.id, monthTheme })

    // Thème supprimé : le thème est oublié (ses autres réglages restent), le logo reste.
    expect(removeMedia(theme.id)).toBe(true)
    expect(getSettingsView().churchBrand).toEqual({ ...grace, logoMediaId: logo.id, monthTheme: { ...monthTheme, mediaId: null } })
    // L'image importée ensuite ne reprend pas l'id du thème et ne devient pas le thème.
    const [poster] = insertMedia([image('affiche.png')])
    expect(poster.id).not.toBe(theme.id)
    expect(projectChurchBrand(getSettingsView().churchBrand, listMedia()).monthThemeSrc).toBeUndefined()

    // Puis le logo : le thème choisi depuis reste.
    saveSettings({ churchBrand: { ...grace, logoMediaId: logo.id, monthTheme: { ...monthTheme, mediaId: poster.id } } })
    expect(removeMedia(logo.id)).toBe(true)
    expect(getSettingsView().churchBrand).toEqual({ ...grace, logoMediaId: null, monthTheme: { ...monthTheme, mediaId: poster.id } })
    reopen()
    expect(projectChurchBrand(getSettingsView().churchBrand, listMedia())).toMatchObject({ monthThemeSrc: `media://m/${poster.id}`, monthThemeTitle: 'affiche.png' })
  })

  it('forgets an image used as both logo and theme in one removal', () => {
    const path = join(root, 'embleme.png')
    writeFileSync(path, 'png')
    const [emblem] = insertMedia([{ path, title: 'Emblème' }])
    saveSettings({ churchBrand: { ...grace, logoMediaId: emblem.id, monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: emblem.id } } })
    expect(removeMedia(emblem.id)).toBe(true)
    expect(getSettingsView().churchBrand).toEqual({ ...grace, logoMediaId: null, monthTheme: DEFAULT_MONTH_THEME })
  })
})
