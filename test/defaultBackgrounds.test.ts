import { describe, expect, it } from 'vitest'
import { existsSync } from 'fs'
import { join } from 'path'
import {
  DEFAULT_BACKGROUND_ASSETS,
  DEFAULT_BACKGROUND_DEV_RESOURCE_DIR,
  defaultBackgroundPublicUrl,
  defaultBackgroundSource
} from '../src/shared/defaultBackgrounds'

describe('default backgrounds', () => {
  it('declare les 20 fonds integres avec des noms et fichiers uniques', () => {
    expect(DEFAULT_BACKGROUND_ASSETS).toHaveLength(20)

    const names = new Set(DEFAULT_BACKGROUND_ASSETS.map((bg) => bg.title))
    const files = new Set(DEFAULT_BACKGROUND_ASSETS.map((bg) => bg.fileName))

    expect(names.size).toBe(DEFAULT_BACKGROUND_ASSETS.length)
    expect(files.size).toBe(DEFAULT_BACKGROUND_ASSETS.length)
    expect(names).toContain('Ciel de Gloire')
    expect(names).toContain('Nuit Étoilée')
    expect(DEFAULT_BACKGROUND_ASSETS.find((bg) => bg.title === 'Nuit Étoilée')?.fileName).toBe('nuit-etoilee.png')
  })

  it('pointe vers des fichiers publics et des sources stables', () => {
    for (const bg of DEFAULT_BACKGROUND_ASSETS) {
      expect(defaultBackgroundPublicUrl(bg.fileName)).toBe(`/default-backgrounds/${bg.fileName}`)
      expect(defaultBackgroundSource(bg.fileName)).toBe(`bundled-background:${bg.fileName}`)
      expect(existsSync(join(process.cwd(), DEFAULT_BACKGROUND_DEV_RESOURCE_DIR, bg.fileName))).toBe(true)
    }
  })
})
