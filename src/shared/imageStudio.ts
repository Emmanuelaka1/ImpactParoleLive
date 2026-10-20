import type { AiImageRequest, AiImageComposition, VisualRatio } from './types'

export function validateImageRequest(request: AiImageRequest): AiImageRequest {
  if (!request || typeof request.prompt !== 'string' || !request.prompt.trim() || request.prompt.length > 4000) throw new Error('La demande doit contenir entre 1 et 4 000 caractères.')
  if (!['16:9', '9:16', '1:1'].includes(request.ratio)) throw new Error('Format de visuel invalide.')
  if (typeof request.style !== 'string' || request.style.length > 80) throw new Error('Style de visuel invalide.')
  const count = request.count ?? 1
  if (!Number.isInteger(count) || count < 1 || count > 4) throw new Error('Choisis entre 1 et 4 variantes.')
  if (request.quality && !['low', 'medium', 'high'].includes(request.quality)) throw new Error('Qualité de visuel invalide.')
  const inputs = request.inputs ?? []
  if (!Array.isArray(inputs) || inputs.length > 4 || inputs.some(input => !input || !Number.isSafeInteger(input.mediaId) || input.mediaId <= 0 || !['style', 'color', 'base'].includes(input.role))) throw new Error('Choisis au maximum 4 images de référence.')
  if (inputs.filter(input => input.role === 'base').length > 1) throw new Error('Choisis une seule image à retoucher.')
  if (inputs.length && request.rightsConfirmed !== true) throw new Error('Confirme les droits des images avant leur envoi à OpenAI.')
  return { ...request, prompt: request.prompt.trim(), count, inputs }
}

export function visualDimensions(ratio: VisualRatio): [number, number] {
  return ratio === '9:16' ? [720, 1280] : ratio === '1:1' ? [1024, 1024] : [1280, 720]
}

export const DEFAULT_COMPOSITION: AiImageComposition = {
  text: '', fontSize: 56, color: '#ffffff', textX: 8, textY: 75,
  logoX: 80, logoY: 8, logoWidth: 12, logoOpacity: 1, cropX: 50, cropY: 50, zoom: 1
}

export function validateComposition(value: AiImageComposition): AiImageComposition {
  if (!value || typeof value.text !== 'string' || value.text.length > 1000 || !/^#[\da-f]{6}$/i.test(value.color)) throw new Error('Texte ou couleur de composition invalide.')
  const ranges = { fontSize: [12, 160], textX: [0, 90], textY: [0, 90], logoX: [0, 90], logoY: [0, 90], logoWidth: [5, 50], logoOpacity: [0, 1], cropX: [0, 100], cropY: [0, 100], zoom: [1, 3] }
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const n = value[key as keyof AiImageComposition]
    if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new Error(`Réglage de composition invalide : ${key}.`)
  }
  if (value.logoMediaId != null && (!Number.isSafeInteger(value.logoMediaId) || value.logoMediaId <= 0)) throw new Error('Logo invalide.')
  return { ...value }
}

/** Source rectangle for a cover crop, positioned by percentages without stretching. */
export function cropRectangle(width: number, height: number, targetWidth: number, targetHeight: number, x = 50, y = 50, zoom = 1): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(targetWidth / width, targetHeight / height) * zoom
  const cropWidth = targetWidth / scale, cropHeight = targetHeight / scale
  return { x: (width - cropWidth) * x / 100, y: (height - cropHeight) * y / 100, width: cropWidth, height: cropHeight }
}
