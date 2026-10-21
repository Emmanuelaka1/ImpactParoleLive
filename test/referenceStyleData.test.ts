import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { ReferenceStyle } from '../src/shared/types'
import { DEFAULT_REFERENCE_STYLE } from '../src/shared/referenceStyle'

// Style de la référence enregistré dans app_settings, sur une vraie base SQLite d'un profil temporaire.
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

import { closeDb, getSettingsView, initDb, saveSettings } from '../src/main/db'

const capsule: ReferenceStyle = {
  preset: 'capsule', position: 'bottom-right', size: 'large', version: 'text', transform: 'none', colors: 'custom',
  accent: '#e8607a', background: 0.4
}

let root = ''
let database: DatabaseSync

const columns = (): string[] =>
  (database.prepare('PRAGMA table_info(app_settings)').all() as { name: string }[]).map((column) => column.name)
const stored = (): unknown => (database.prepare('SELECT reference_style AS json FROM app_settings WHERE id = 1').get() as { json: string | null }).json
const store = (value: string | null): void => {
  database.prepare('UPDATE app_settings SET reference_style = ? WHERE id = 1').run(value)
}
const reopen = (): void => {
  closeDb()
  database = initDb()
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'impact-reference-style-'))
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
  if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-reference-style-`)) rmSync(root, { recursive: true, force: true })
})

describe('style de la référence : persistance', () => {
  it('adds the column to an older base, idempotently, and reads the default style meanwhile', () => {
    database.exec('ALTER TABLE app_settings DROP COLUMN reference_style')
    expect(columns()).not.toContain('reference_style')

    reopen()
    expect(columns()).toContain('reference_style')
    expect(stored()).toBeNull()
    expect(getSettingsView().referenceStyle).toEqual(DEFAULT_REFERENCE_STYLE)
    saveSettings({ referenceStyle: capsule })

    // Relance suivante : aucune écriture, style conservé.
    reopen()
    expect(database.prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
    expect(getSettingsView().referenceStyle).toEqual(capsule)
  })

  it('reads an unreadable, foreign or partial stored style as a complete, valid one', () => {
    for (const value of ['{pas du json', 'null', '42', '"capsule"', '[]', '', null]) {
      store(value)
      expect(getSettingsView().referenceStyle, String(value)).toEqual(DEFAULT_REFERENCE_STYLE)
    }
    store(JSON.stringify({ preset: 'souligne', position: 'nulle-part', accent: 'url(x)', background: 3, futur: true }))
    expect(getSettingsView().referenceStyle).toEqual({ ...DEFAULT_REFERENCE_STYLE, preset: 'souligne', background: 1 })
  })

  it('replaces the style only when the patch carries it, always stored normalized', () => {
    expect(saveSettings({ referenceStyle: { ...capsule, accent: '#E8607A' } }).referenceStyle).toEqual(capsule)
    expect(JSON.parse(String(stored()))).toEqual(capsule)

    // Un autre réglage n'écrase pas le style, même endommagé en base.
    expect(saveSettings({ verseLineBreak: true }).referenceStyle).toEqual(capsule)
    store('{pas du json')
    expect(saveSettings({ theme: 'Daylight' })).toMatchObject({ theme: 'Daylight', referenceStyle: DEFAULT_REFERENCE_STYLE })
    expect(stored()).toBe('{pas du json')

    expect(saveSettings({ referenceStyle: { ...DEFAULT_REFERENCE_STYLE } }).referenceStyle).toEqual(DEFAULT_REFERENCE_STYLE)
    reopen()
    expect(getSettingsView()).toMatchObject({ theme: 'Daylight', verseLineBreak: true, referenceStyle: DEFAULT_REFERENCE_STYLE })
  })
})
