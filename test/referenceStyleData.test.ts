import { describe, expect, it, vi } from 'vitest'
import type { ReferenceStyle } from '../src/shared/types'
import { DEFAULT_REFERENCE_STYLE } from '../src/shared/referenceStyle'
import { useTempProfileDb } from './helpers/tempProfileDb'

// Style de la référence enregistré dans app_settings, sur une vraie base SQLite d'un profil temporaire.
vi.mock('electron', async () => (await import('./helpers/tempProfileDb')).electronMock())
vi.mock('node:sqlite', async () => (await import('./helpers/tempProfileDb')).nativeSqlite())

import { closeDb, getSettingsView, initDb, saveSettings } from '../src/main/db'

const capsule: ReferenceStyle = {
  preset: 'capsule', position: 'bottom-right', size: 'large', version: 'text', transform: 'none', colors: 'custom',
  accent: '#e8607a', background: 0.4
}

const profile = useTempProfileDb('impact-reference-style-', { initDb, closeDb })

const columns = (): string[] =>
  (profile.db.prepare('PRAGMA table_info(app_settings)').all() as { name: string }[]).map((column) => column.name)
const stored = (): unknown => (profile.db.prepare('SELECT reference_style AS json FROM app_settings WHERE id = 1').get() as { json: string | null }).json
const store = (value: string | null): void => {
  profile.db.prepare('UPDATE app_settings SET reference_style = ? WHERE id = 1').run(value)
}
const reopen = (): void => {
  profile.reopen()
}

describe('style de la référence : persistance', () => {
  it('adds the column to an older base, idempotently, and reads the default style meanwhile', () => {
    profile.db.exec('ALTER TABLE app_settings DROP COLUMN reference_style')
    expect(columns()).not.toContain('reference_style')

    reopen()
    expect(columns()).toContain('reference_style')
    expect(stored()).toBeNull()
    expect(getSettingsView().referenceStyle).toEqual(DEFAULT_REFERENCE_STYLE)
    saveSettings({ referenceStyle: capsule })

    // Relance suivante : aucune écriture, style conservé.
    reopen()
    expect(profile.db.prepare('SELECT total_changes() AS count').get()).toEqual({ count: 0 })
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
