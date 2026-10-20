import type { AiImageComposition, VisualRatio } from '@shared/types'
import { cropRectangle, validateComposition, visualDimensions } from '@shared/imageStudio'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image-load'))
    image.src = src
  })
}

/** Wraps at word boundaries, preserving explicit line breaks and every character. */
export function textLines(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    if (!paragraph) { lines.push(''); continue }
    let line = ''
    for (const word of paragraph.split(/(\s+)/)) {
      if (line && measure(line + word) > maxWidth && word.trim()) {
        lines.push(line.trimEnd())
        line = word
      } else line += word
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/** The same PNG is used for preview and saving; source files remain untouched. */
export async function composeImage({ source, ratio, composition, logoSource }: {
  source: string
  ratio: VisualRatio
  composition: AiImageComposition
  logoSource?: string
}): Promise<string> {
  const settings = validateComposition(composition)
  const [base, logo] = await Promise.all([loadImage(source), logoSource ? loadImage(logoSource) : Promise.resolve(null)])
  const [width, height] = visualDimensions(ratio)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas-unavailable')
  const crop = cropRectangle(base.naturalWidth, base.naturalHeight, width, height, settings.cropX, settings.cropY, settings.zoom)
  ctx.drawImage(base, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  if (logo) {
    const safeX = width * .03
    const safeY = height * .03
    const logoWidth = Math.min(width * settings.logoWidth / 100, width - 2 * safeX, (height - 2 * safeY) * logo.naturalWidth / logo.naturalHeight)
    const logoHeight = logoWidth * logo.naturalHeight / logo.naturalWidth
    const logoX = Math.max(safeX, Math.min(width - safeX - logoWidth, width * settings.logoX / 100))
    const logoY = Math.max(safeY, Math.min(height - safeY - logoHeight, height * settings.logoY / 100))
    ctx.save()
    ctx.globalAlpha = settings.logoOpacity
    ctx.drawImage(logo, logoX, logoY, logoWidth, logoHeight)
    ctx.restore()
  }
  if (settings.text) {
    ctx.font = `700 ${settings.fontSize}px Arial, sans-serif`
    ctx.textBaseline = 'top'
    ctx.fillStyle = settings.color
    ctx.shadowColor = 'rgba(0,0,0,.7)'
    ctx.shadowBlur = 4
    const x = width * settings.textX / 100
    const y = height * settings.textY / 100
    const lines = textLines(settings.text, width - x - width * .03, (value) => ctx.measureText(value).width)
    const lineHeight = settings.fontSize * 1.2
    if (lines.some((line) => ctx.measureText(line).width > width - x) || y + lines.length * lineHeight > height) {
      throw new Error('text-overflow')
    }
    lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight))
  }
  return canvas.toDataURL('image/png')
}
