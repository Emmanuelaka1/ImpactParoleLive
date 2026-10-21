import { app, dialog, ipcMain } from 'electron'
import { basename, extname, join, resolve, sep } from 'path'
import { copyFileSync, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs'
import { generateElevenLabsSpeech, getTtsStatus, listElevenLabsVoices } from '../elevenlabs'
import { cancelLocalTts, generateLocalTtsSpeech, getLocalTtsStatus } from '../localTts'
import { DEFAULT_LOCAL_TTS_MODEL, TTS_MODELS, ttsSampleName } from '../../shared/tts'
import {
  getTtsGenerationPath,
  getTtsVoiceSamplePath,
  listTtsGenerations,
  listTtsVoiceSamples,
  recordTtsGeneration,
  recordTtsVoiceSample,
  removeTtsGeneration,
  removeTtsVoiceSample
} from '../db'
import type { ActionResult, TtsGenerateRequest, TtsGeneration, TtsStatus, TtsVoiceSample, TtsVoiceSettings } from '../../shared/types'
import { anyNumber, boolean, integer, object, oneOf, optional, positiveId, text } from './validate'

/** Nom de fichier lisible et sûr tiré d'un libellé (voix, modèle vocal). */
export function safeFilePart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\d_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 54)
    .toLowerCase() || 'visuel'
}

/**
 * Supprime un fichier seulement s'il est rangé dans le dossier que l'application possède ;
 * renvoie false pour un chemin absent ou extérieur à ce dossier.
 */
export function removeOwnedFile(filePath: string | null, ownedDir: string): boolean {
  if (!filePath) return false
  const file = resolve(filePath).toLowerCase()
  const root = `${resolve(ownedDir).toLowerCase()}${sep}`
  if (!file.startsWith(root)) return false
  // La ligne est déjà supprimée en base : un fichier verrouillé (EBUSY/EPERM sous Windows,
  // encore lu par un <audio>) ne doit pas faire échouer l'appel ni laisser l'élément affiché.
  try {
    if (existsSync(filePath)) unlinkSync(filePath)
  } catch (error) {
    console.warn('[tts] fichier non supprimé :', filePath, error)
  }
  return true
}

/** Réglages de voix : bornés ensuite par clampTtsSettings, seuls leurs types sont vérifiés ici. */
const voiceSettings = object<TtsVoiceSettings>({
  stability: anyNumber,
  similarityBoost: anyNumber,
  style: anyNumber,
  speed: anyNumber,
  speakerBoost: boolean
})

/** Demande de synthèse : le modèle vocal local est désigné par son identifiant, jamais par un chemin. */
export const ttsGenerateRequest = object<TtsGenerateRequest>({
  provider: optional(oneOf(['local', 'elevenlabs'] as const)),
  text: text(100_000),
  voiceId: text(200),
  voiceName: text(500),
  modelId: oneOf(TTS_MODELS.map((model) => model.id)),
  settings: voiceSettings,
  sampleId: optional(positiveId),
  language: optional(oneOf(['fr', 'en'] as const)),
  consentConfirmed: optional(boolean)
})

const historyLimit = optional(integer(1, 100_000))

export function registerTtsIpc(): void {
  // Une génération locale encore en cours ne doit pas survivre à l'application (macOS, Linux).
  app.once('will-quit', () => { cancelLocalTts() })
  ipcMain.handle('tts:status', async (_e, rawForce: unknown): Promise<TtsStatus> => {
    const force = optional(boolean)(rawForce, 'Actualisation du moteur')
    const elevenLabs = getTtsStatus()
    // Statut local mis en cache par localTts ; `force` (actualisation explicite du moteur) relance le contrôle Python.
    const local = await getLocalTtsStatus(app.getPath('userData'), app.getAppPath(), force === true)
    return {
      configured: local.configured || elevenLabs.configured,
      elevenLabsConfigured: elevenLabs.configured,
      defaultProvider: 'local',
      defaultModel: DEFAULT_LOCAL_TTS_MODEL,
      outputFormat: local.configured ? 'wav_24000' : elevenLabs.outputFormat,
      models: TTS_MODELS,
      local
    }
  })
  ipcMain.handle('tts:voices', () => listElevenLabsVoices())
  ipcMain.handle('tts:history', (_e, limit: unknown) => listTtsGenerations(historyLimit(limit, 'Nombre de discours')))
  ipcMain.handle('tts:generate', async (_e, rawRequest: unknown): Promise<TtsGeneration> => {
    const req = ttsGenerateRequest(rawRequest, 'Demande de synthèse vocale')
    const dir = join(app.getPath('userData'), 'generated-speech')
    mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const provider = req.provider === 'local' ? 'local' : 'elevenlabs'

    if (provider === 'local') {
      const sample = listTtsVoiceSamples().find((candidate) => candidate.id === req.sampleId)
      const referencePath = sample ? getTtsVoiceSamplePath(sample.id) : null
      if (!sample || !referencePath || !existsSync(referencePath)) {
        throw new Error('Le modèle vocal local sélectionné est introuvable.')
      }
      const local = await getLocalTtsStatus(app.getPath('userData'), app.getAppPath())
      if (!local.configured || !local.pythonPath) throw new Error(local.message)

      const file = join(dir, `${stamp}-${safeFilePart(sample.name || 'voix-locale')}.wav`)
      const requestPath = join(dir, `.${stamp}-local-tts-request.json`)
      const workerPath = app.isPackaged
        ? join(process.resourcesPath, 'local-tts-worker.py')
        : join(app.getAppPath(), 'scripts', 'local-tts-worker.py')
      const speech = await generateLocalTtsSpeech({
        request: req,
        referencePath,
        outputPath: file,
        requestPath,
        workerPath,
        pythonPath: local.pythonPath,
        cacheDir: join(app.getPath('userData'), 'local-tts-cache')
      })
      return recordTtsGeneration({
        provider,
        text: req.text,
        voiceId: `local:${sample.id}`,
        voiceName: sample.name,
        modelId: speech.modelId,
        settings: speech.settings,
        filePath: file
      })
    }

    const speech = await generateElevenLabsSpeech(req)
    const file = join(dir, `${stamp}-${safeFilePart(req.voiceName || 'voix')}.mp3`)
    writeFileSync(file, speech.bytes)
    return recordTtsGeneration({
      provider,
      text: req.text,
      voiceId: req.voiceId,
      voiceName: req.voiceName,
      modelId: speech.modelId,
      settings: speech.settings,
      filePath: file
    })
  })
  ipcMain.handle('tts:export', async (_e, id: unknown): Promise<ActionResult> => {
    const source = getTtsGenerationPath(positiveId(id, 'Identifiant du discours'))
    if (!source || !existsSync(source)) return { ok: false, message: 'Audio TTS introuvable.' }
    const res = await dialog.showSaveDialog({
      title: 'Exporter le discours',
      defaultPath: basename(source),
      filters: [{ name: 'Audio', extensions: [extname(source).replace(/^\./, '') || 'wav'] }]
    })
    if (res.canceled || !res.filePath) return { ok: false, canceled: true, message: 'Export annulé.' }
    try {
      copyFileSync(source, res.filePath)
    } catch (error) {
      // Destination verrouillée ou en lecture seule : un résultat explicite plutôt qu'un rejet IPC.
      return { ok: false, message: `Export impossible : ${(error as Error).message}` }
    }
    return { ok: true, message: `Audio exporté : ${res.filePath}` }
  })
  ipcMain.handle('tts:remove', (_e, id: unknown): boolean => {
    const generation = positiveId(id, 'Identifiant du discours')
    const dir = join(app.getPath('userData'), 'generated-speech')
    return removeOwnedFile(removeTtsGeneration(generation), dir)
  })
  ipcMain.handle('tts:samples', () => listTtsVoiceSamples())
  ipcMain.handle('tts:importSamples', async (): Promise<TtsVoiceSample[]> => {
    const res = await dialog.showOpenDialog({
      title: 'Importer des modèles vocaux de référence',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac'] }]
    })
    if (res.canceled) return []
    const dir = join(app.getPath('userData'), 'voice-samples')
    mkdirSync(dir, { recursive: true })
    return res.filePaths.map((source, index) => {
      const fileName = basename(source)
      const ext = extname(fileName).toLowerCase() || '.mp3'
      const name = ttsSampleName(fileName)
      const target = join(dir, `${Date.now()}-${index}-${safeFilePart(name)}${ext}`)
      copyFileSync(source, target)
      return recordTtsVoiceSample({ name, fileName, filePath: target })
    })
  })
  ipcMain.handle('tts:removeSample', (_e, id: unknown): boolean => {
    const sample = positiveId(id, 'Identifiant du modèle vocal')
    const dir = join(app.getPath('userData'), 'voice-samples')
    return removeOwnedFile(removeTtsVoiceSample(sample), dir)
  })
}
