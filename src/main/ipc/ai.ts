import { app, ipcMain, nativeImage } from 'electron'
import { join } from 'path'
import type { DatabaseSync } from 'node:sqlite'
import { createImageStudio } from '../imageStudio'
import { cropRectangle, visualDimensions } from '../../shared/imageStudio'
import {
  createRealtimeTranscriptionToken,
  enhanceTtsText,
  generateOpenAIImages,
  getOpenAIStatus,
  transcribeOpenAIAudio
} from '../openai'
import { getMediaPath, insertMedia, listMedia, removeMedia, updateMedia } from '../db'
import { TTS_MODELS } from '../../shared/tts'
import type {
  AiImageRequest,
  AiImageResult,
  AiImageSaveRequest,
  AiRealtimeTranscriptionToken,
  AiRealtimeTranscriptionTokenRequest,
  AiTranscriptionRequest,
  AiTranscriptionResult,
  AiTtsEnhanceRequest,
  AiTtsEnhanceResult
} from '../../shared/types'
import { integer, object, oneOf, optional, positiveId, record, text } from './validate'

/**
 * Demandes d'images : l'atelier les valide en détail (shared/imageStudio) ; l'entrée IPC
 * vérifie seulement qu'il s'agit d'un objet, pour un message clair plutôt qu'une TypeError.
 */
const imageRequest = (value: unknown, label: string): AiImageRequest => record(value, label) as unknown as AiImageRequest
const imageSaveRequest = (value: unknown, label: string): AiImageSaveRequest => record(value, label) as unknown as AiImageSaveRequest

/** Enregistrement à transcrire : ~25 Mo d'audio côté OpenAI, soit ~34 M caractères en base64. */
export const transcriptionRequest = object<AiTranscriptionRequest>({
  audioBase64: text(48 * 1024 * 1024),
  mimeType: text(200),
  prompt: optional(text(4_000))
})

const ttsModelIds = TTS_MODELS.map((model) => model.id)
export const ttsEnhanceRequest = object<AiTtsEnhanceRequest>({
  text: text(100_000),
  language: oneOf(['fr', 'en'] as const),
  provider: oneOf(['local', 'elevenlabs'] as const),
  modelId: oneOf(ttsModelIds),
  maxCharacters: integer(1, 1_000_000)
})

const realtimeTokenRequest = optional(object<AiRealtimeTranscriptionTokenRequest>({
  language: optional(text(35)),
  delay: optional(oneOf(['minimal', 'low', 'medium', 'high', 'xhigh'] as const))
}))

export function registerAiIpc(database: DatabaseSync): void {
  ipcMain.handle('ai:status', () => getOpenAIStatus())
  const decodeImage = (bytes: Buffer): Electron.NativeImage => {
    const source = nativeImage.createFromBuffer(bytes)
    const size = source.getSize()
    if (source.isEmpty() || size.width * size.height > 40_000_000) throw new Error('Image vide, illisible ou trop grande.')
    return source
  }
  const imageStudio = createImageStudio(database, {
    directory: join(app.getPath('userData'), 'generated-images'),
    listMedia, mediaPath: getMediaPath, insertMedia, removeMedia,
    labelMedia: (id, rights) => { updateMedia(id, { category: 'IA générées', usageRights: rights, tags: ['visuel'] }) },
    generate: generateOpenAIImages,
    // Simple décodage pour valider une référence : ni recadrage ni encodage PNG.
    validate: (bytes) => { decodeImage(bytes) },
    normalize: (bytes, ratio) => {
      const source = decodeImage(bytes)
      const size = source.getSize()
      const [width, height] = visualDimensions(ratio)
      const crop = cropRectangle(size.width, size.height, width, height)
      return source.crop({ x: Math.floor(crop.x), y: Math.floor(crop.y), width: Math.floor(crop.width), height: Math.floor(crop.height) }).resize({ width, height, quality: 'best' }).toPNG()
    }
  })
  ipcMain.handle('ai:generateImages', (_e, req: unknown) => imageStudio.generate(imageRequest(req, 'Demande de visuels')))
  ipcMain.handle('ai:imageHistory', () => imageStudio.list())
  ipcMain.handle('ai:archiveImage', (_e, id: unknown) => imageStudio.archive(text(200, 1)(id, 'Identifiant du visuel')))
  ipcMain.handle('ai:imageData', (_e, mediaId: unknown) => imageStudio.imageData(positiveId(mediaId, 'Identifiant du média')))
  ipcMain.handle('ai:saveImage', (_e, req: unknown) => imageStudio.save(imageSaveRequest(req, 'Composition')))
  ipcMain.handle('ai:generateImage', async (_e, req: unknown): Promise<AiImageResult> => {
    return (await imageStudio.generate({ ...imageRequest(req, 'Demande de visuel'), count: 1 }))[0]
  })
  ipcMain.handle('ai:transcribeAudio', async (_e, req: unknown): Promise<AiTranscriptionResult> =>
    transcribeOpenAIAudio(transcriptionRequest(req, 'Enregistrement à transcrire'))
  )
  ipcMain.handle('ai:enhanceTtsText', async (_e, req: unknown): Promise<AiTtsEnhanceResult> =>
    enhanceTtsText(ttsEnhanceRequest(req, 'Texte à améliorer'))
  )
  ipcMain.handle(
    'ai:createRealtimeTranscriptionToken',
    async (_e, req: unknown): Promise<AiRealtimeTranscriptionToken> =>
      createRealtimeTranscriptionToken(realtimeTokenRequest(req, 'Session de transcription'))
  )
}
