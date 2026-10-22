import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import {
  DEFAULT_BACKGROUND_ASSETS,
  DEFAULT_BACKGROUND_DEV_RESOURCE_DIR,
  DEFAULT_BACKGROUND_THUMB_SIZE,
  defaultBackgroundFromSource,
  defaultBackgroundPublicUrl,
  defaultBackgroundSource,
  defaultBackgroundThumbFileName,
  defaultBackgroundThumbPublicUrl
} from '../src/shared/defaultBackgrounds'

/** Dimensions d'un fichier WebP (chunks VP8X, VP8 et VP8L), lues dans son en-tête. */
function webpSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.toString('latin1', 0, 4)).toBe('RIFF')
  expect(bytes.toString('latin1', 8, 12)).toBe('WEBP')
  const chunk = bytes.toString('latin1', 12, 16)
  if (chunk === 'VP8X') return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 }
  if (chunk === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  throw new Error(`Chunk WebP inattendu : ${chunk}`)
}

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
      expect(defaultBackgroundFromSource(defaultBackgroundSource(bg.fileName))).toBe(bg)
      expect(existsSync(join(process.cwd(), DEFAULT_BACKGROUND_DEV_RESOURCE_DIR, bg.fileName))).toBe(true)
    }
    // Seuls les fonds déclarés sont reconnus : une source arbitraire ne désigne aucun fichier.
    expect(defaultBackgroundFromSource('bundled-background:../../secret.png')).toBeUndefined()
    expect(defaultBackgroundFromSource('imported')).toBeUndefined()
    expect(defaultBackgroundFromSource(null)).toBeUndefined()
  })

  it('fournit une vignette WebP 400x225 legere par fond integre, pour la grille des medias', () => {
    let total = 0
    for (const bg of DEFAULT_BACKGROUND_ASSETS) {
      const thumb = defaultBackgroundThumbFileName(bg.fileName)
      expect(thumb).toBe(`thumbs/${bg.fileName.replace(/\.png$/, '.webp')}`)
      expect(defaultBackgroundThumbPublicUrl(bg.fileName)).toBe(`/default-backgrounds/${thumb}`)
      const file = join(process.cwd(), DEFAULT_BACKGROUND_DEV_RESOURCE_DIR, thumb)
      const bytes = readFileSync(file)
      expect(webpSize(bytes), thumb).toEqual(DEFAULT_BACKGROUND_THUMB_SIZE)
      expect(bytes.length, thumb).toBeLessThan(40 * 1024)
      total += bytes.length
    }
    // La grille entière pèse moins de 2 Mo (contre 29 Mo de PNG pleine taille).
    expect(total).toBeLessThan(2 * 1024 * 1024)
  })

  it("embarque les vignettes dans l'application packagee (extraResources)", () => {
    const builder = readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')
    const section = /- from: src\/renderer\/public\/default-backgrounds\r?\n([\s\S]*?)(?=\r?\n {2}- from:)/.exec(builder)?.[1] ?? ''
    expect(section).toContain('to: default-backgrounds')
    expect(section).toContain('"**/*.png"')
    expect(section).toContain('"**/*.webp"')
  })
})
