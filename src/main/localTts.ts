import { execFile } from 'node:child_process'
import { existsSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type {
  TtsGenerateRequest,
  TtsLocalStatus,
  TtsModelId,
  TtsVoiceSettings
} from '../shared/types'
import {
  clampTtsSettings,
  DEFAULT_LOCAL_TTS_MODEL,
  isTtsModelForProvider,
  TTS_MODELS
} from '../shared/tts'

const execFileAsync = promisify(execFile)
const CHECK_SCRIPT = [
  'import inspect',
  'import torch',
  'from chatterbox.mtl_tts import ChatterboxMultilingualTTS',
  'assert "t3_model" in inspect.signature(ChatterboxMultilingualTTS.from_pretrained).parameters',
  'print("cuda" if torch.cuda.is_available() else ("mps" if hasattr(torch.backends, "mps") and torch.backends.mps.is_available() else "cpu"))'
].join(';')

export interface LocalTtsSpeech {
  modelId: TtsModelId
  outputFormat: 'wav_24000'
  settings: TtsVoiceSettings
}

export interface LocalTtsValidatedRequest {
  text: string
  language: 'fr' | 'en'
  modelId: TtsModelId
  settings: TtsVoiceSettings
  exaggeration: number
  cfgWeight: number
  temperature: number
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))]
}

export function localTtsPythonCandidates(userData: string, appPath: string): string[] {
  const names = process.platform === 'win32'
    ? [
        join(userData, 'local-tts', 'Scripts', 'python.exe'),
        join(appPath, '.venv-local-tts', 'Scripts', 'python.exe'),
        'python.exe',
        'python'
      ]
    : [
        join(userData, 'local-tts', 'bin', 'python'),
        join(appPath, '.venv-local-tts', 'bin', 'python'),
        'python3',
        'python'
      ]
  return unique([process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON?.trim() ?? '', ...names])
}

async function checkPython(candidate: string, workingDirectory: string): Promise<TtsLocalStatus | null> {
  if ((candidate.includes('/') || candidate.includes('\\')) && !existsSync(candidate)) return null
  try {
    const { stdout } = await execFileAsync(candidate, ['-c', CHECK_SCRIPT], {
      cwd: workingDirectory,
      timeout: 45_000,
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024
    })
    const reported = stdout.trim().split(/\s+/).at(-1)
    const device = reported === 'cuda' || reported === 'mps' || reported === 'cpu' ? reported : 'unknown'
    return {
      configured: true,
      engine: 'chatterbox',
      model: 'chatterbox_multilingual_v3',
      device,
      pythonPath: candidate,
      message: device === 'cpu'
        ? 'Moteur local prêt sur CPU. La génération peut prendre plusieurs minutes.'
        : `Moteur local prêt sur ${device.toUpperCase()}.`
    }
  } catch {
    return null
  }
}

export async function getLocalTtsStatus(userData: string, appPath: string): Promise<TtsLocalStatus> {
  if (process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS === '1') {
    return {
      configured: false,
      engine: 'chatterbox',
      model: 'chatterbox_multilingual_v3',
      device: 'unknown',
      message: 'Moteur local désactivé pour cette session.'
    }
  }
  for (const candidate of localTtsPythonCandidates(userData, appPath)) {
    const status = await checkPython(candidate, userData)
    if (status) return status
  }
  return {
    configured: false,
    engine: 'chatterbox',
    model: 'chatterbox_multilingual_v3',
    device: 'unknown',
    message: 'Moteur local absent. Lance npm run tts:local:setup pour l’installer automatiquement.'
  }
}

export function validateLocalTtsRequest(request: TtsGenerateRequest): LocalTtsValidatedRequest {
  const text = request.text.trim()
  if (!text) throw new Error('Saisis un texte à convertir en parole.')
  if (!request.consentConfirmed) {
    throw new Error('Confirme les droits et le consentement liés à cette voix avant la génération locale.')
  }
  if (!request.sampleId || !Number.isInteger(request.sampleId) || request.sampleId < 1) {
    throw new Error('Sélectionne un modèle vocal local.')
  }
  if (!isTtsModelForProvider(request.modelId, 'local')) {
    throw new Error('Modèle TTS local non autorisé.')
  }
  const model = TTS_MODELS.find((candidate) => candidate.id === request.modelId)
  if (text.length > (model?.maxCharacters ?? 2_000)) {
    throw new Error(`Le texte dépasse la limite locale de ${(model?.maxCharacters ?? 2_000).toLocaleString('fr-FR')} caractères.`)
  }
  const settings = clampTtsSettings(request.settings)
  return {
    text,
    language: request.language === 'en' ? 'en' : 'fr',
    modelId: DEFAULT_LOCAL_TTS_MODEL,
    settings,
    exaggeration: settings.style,
    cfgWeight: settings.similarityBoost,
    temperature: Number((1.2 - settings.stability * 0.8).toFixed(3))
  }
}

export async function generateLocalTtsSpeech(input: {
  request: TtsGenerateRequest
  referencePath: string
  outputPath: string
  requestPath: string
  workerPath: string
  pythonPath: string
  cacheDir: string
}): Promise<LocalTtsSpeech> {
  const safe = validateLocalTtsRequest(input.request)
  if (!existsSync(input.referencePath)) throw new Error('Le fichier vocal de référence est introuvable.')
  if (!existsSync(input.workerPath)) throw new Error('Le worker Chatterbox local est introuvable.')

  writeFileSync(input.requestPath, JSON.stringify({
    text: safe.text,
    language: safe.language,
    referencePath: input.referencePath,
    outputPath: input.outputPath,
    exaggeration: safe.exaggeration,
    cfgWeight: safe.cfgWeight,
    temperature: safe.temperature,
    speed: safe.settings.speed
  }), 'utf8')

  try {
    await execFileAsync(input.pythonPath, [input.workerPath, '--request', input.requestPath], {
      cwd: dirname(input.requestPath),
      timeout: 30 * 60 * 1000,
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 5 * 1024 * 1024,
      env: {
        ...process.env,
        HF_HOME: input.cacheDir,
        TOKENIZERS_PARALLELISM: 'false',
        PYTHONUTF8: '1'
      }
    })
  } catch (caught) {
    const error = caught as Error & { stderr?: string; killed?: boolean }
    const details = error.stderr?.trim().split(/\r?\n/).slice(-4).join(' ') || error.message
    if (error.killed) throw new Error('La génération locale a dépassé 30 minutes et a été arrêtée.')
    throw new Error(`Chatterbox local : ${details.slice(0, 800)}`)
  } finally {
    if (existsSync(input.requestPath)) unlinkSync(input.requestPath)
  }

  if (!existsSync(input.outputPath) || statSync(input.outputPath).size <= 44) {
    throw new Error("Chatterbox n'a produit aucun fichier audio exploitable.")
  }
  return {
    modelId: safe.modelId,
    outputFormat: 'wav_24000',
    settings: safe.settings
  }
}
