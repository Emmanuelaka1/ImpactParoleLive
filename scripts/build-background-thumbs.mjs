#!/usr/bin/env node
/**
 * Vignettes des fonds intégrés pour la grille des médias : un WebP 400×225 par PNG de
 * src/renderer/public/default-backgrounds, écrit dans son sous-dossier thumbs/ et versionné.
 * La grille affiche ces vignettes (MediaItem.thumb) ; le PNG pleine taille reste réservé à
 * l'aperçu et aux sorties.
 *
 * Sans Python ni dépendance native : le redimensionnement se fait dans le Chromium de
 * Playwright (déjà installé pour les goldens), par un canvas en lissage « high ».
 *
 *   node scripts/build-background-thumbs.mjs           régénère les vignettes manquantes ou périmées
 *   node scripts/build-background-thumbs.mjs --force   les régénère toutes
 *
 * Les dimensions et le nom des vignettes suivent src/shared/defaultBackgrounds.ts
 * (DEFAULT_BACKGROUND_THUMB_SIZE, defaultBackgroundThumbFileName), que vérifie
 * test/defaultBackgrounds.test.ts.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_DIR = join(ROOT, 'src/renderer/public/default-backgrounds')
const THUMB_DIR = join(SOURCE_DIR, 'thumbs')
const WIDTH = 400
const HEIGHT = 225
const QUALITY = 0.82

const force = process.argv.includes('--force')
const sources = readdirSync(SOURCE_DIR).filter((name) => name.endsWith('.png')).sort()
const thumbOf = (name) => join(THUMB_DIR, name.replace(/\.png$/, '.webp'))
const stale = sources.filter((name) => {
  if (force) return true
  try {
    return statSync(thumbOf(name)).mtimeMs < statSync(join(SOURCE_DIR, name)).mtimeMs
  } catch {
    return true
  }
})

if (!stale.length) {
  console.log(`[thumbs] ${sources.length} vignettes à jour.`)
  process.exit(0)
}

mkdirSync(THUMB_DIR, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  for (const name of stale) {
    const png = readFileSync(join(SOURCE_DIR, name)).toString('base64')
    const dataUrl = await page.evaluate(async ({ png, width, height, quality }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      // Recadrage « cover » centré : même rendu que la tuile (object-fit: cover).
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
      const w = width / scale
      const h = height / scale
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, 0, 0, width, height)
      return canvas.toDataURL('image/webp', quality)
    }, { png, width: WIDTH, height: HEIGHT, quality: QUALITY })
    if (!dataUrl.startsWith('data:image/webp;base64,')) throw new Error(`WebP non pris en charge pour ${name}`)
    const bytes = Buffer.from(dataUrl.slice('data:image/webp;base64,'.length), 'base64')
    writeFileSync(thumbOf(name), bytes)
    console.log(`[thumbs] ${name} → thumbs/${name.replace(/\.png$/, '.webp')} (${(bytes.length / 1024).toFixed(1)} Ko)`)
  }
} finally {
  await browser.close()
}
