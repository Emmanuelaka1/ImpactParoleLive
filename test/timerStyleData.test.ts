import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { TimerDisplayStyle } from '../src/shared/types'
import { DEFAULT_TIMER_STYLE } from '../src/shared/timerStyle'
import { DEFAULT_REFERENCE_STYLE } from '../src/shared/referenceStyle'

// Styles de l'horloge et des minuteurs enregistrés dans app_settings, sur une vraie base SQLite d'un profil temporaire.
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

const custom: TimerDisplayStyle = {
  clock: { preset: 'segments', format: 'hh:mm', hour12: true, size: 'large', colors: 'custom', accent: '#e8607a', background: 0.4 },
  timer: { preset: 'neon', label: 'above', size: 'small', progress: true, colors: 'custom', warn: '#ff8800' },
  countdown: { preset: 'minimal', size: 'large', showLabel: false }
}

let root = ''
let database: DatabaseSync

const columns = (): string[] =>
  (database.prepare('PRAGMA table_info(app_settings)').all() as { name: string }[]).map((column) => column.name)
const stored = (): unknown => (database.prepare('SELECT timer_style AS json FROM app_settings WHERE id = 1').get() as { json: string | null }).json
const store = (value: string | null): void => {
  database.prepare('UPDATE app_settings SET timer_style = ? WHERE id = 1').run(value)
}
const reopen = (): void => {
  closeDb()
  database = initDb()
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'impact-timer-style-'))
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
  if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-timer-style-`)) rmSync(root, { recursive: true, force: true })
})

describe('styles de l’horloge et des minuteurs : persistance', () => {
  it('adds the column to an older base, idempotently, and reads the default styles meanwhile', () => {
    database.exec('ALTER TABLE app_settings DROP COLUMN timer_style')
    expect(columns()).not.toContain('timer_style')

    reopen()
    expect(columns()).toContain('timer_style')
    expect(stored()).toBeNull()
    expect(getSettingsView().timerStyle).toEqual(DEFAULT_TIMER_STYLE)
    saveSettings({ timerStyle: custom })

    // Relance suivante : aucune écriture, styles conservés.
    reopen()
    expect(database.prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
    expect(getSettingsView().timerStyle).toEqual(custom)
  })

  it('reads unreadable, foreign or partial stored styles as complete, valid ones', () => {
    for (const value of ['{pas du json', 'null', '42', '"neon"', '[]', '', null]) {
      store(value)
      expect(getSettingsView().timerStyle, String(value)).toEqual(DEFAULT_TIMER_STYLE)
    }
    store(JSON.stringify({ clock: { preset: 'capsule', format: 'hh', accent: 'url(x)', background: 3 }, timer: 'neon', futur: true }))
    expect(getSettingsView().timerStyle).toEqual({ ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'capsule', background: 1 } })
  })

  it('replaces the styles only when the patch carries them, always stored normalized', () => {
    expect(saveSettings({ timerStyle: { ...custom, clock: { ...custom.clock, accent: '#E8607A' } } }).timerStyle).toEqual(custom)
    expect(JSON.parse(String(stored()))).toEqual(custom)

    // Un autre réglage (référence comprise) n'écrase pas les styles, même endommagés en base.
    expect(saveSettings({ verseLineBreak: true, referenceStyle: { ...DEFAULT_REFERENCE_STYLE, preset: 'capsule' } }).timerStyle).toEqual(custom)
    store('{pas du json')
    expect(saveSettings({ theme: 'Daylight' })).toMatchObject({ theme: 'Daylight', timerStyle: DEFAULT_TIMER_STYLE })
    expect(stored()).toBe('{pas du json')

    expect(saveSettings({ timerStyle: { ...DEFAULT_TIMER_STYLE } }).timerStyle).toEqual(DEFAULT_TIMER_STYLE)
    reopen()
    expect(getSettingsView()).toMatchObject({
      theme: 'Daylight', verseLineBreak: true, timerStyle: DEFAULT_TIMER_STYLE,
      referenceStyle: { ...DEFAULT_REFERENCE_STYLE, preset: 'capsule' }
    })
  })
})
