import { execFile } from 'node:child_process'
import { existsSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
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
// Le contrôle importe torch et Chatterbox (plusieurs secondes) : un moteur prêt est mémorisé.
const STATUS_TTL_MS = 10 * 60 * 1000
// Les clés cloud restent dans le processus principal : la pile pip tierce n'en a pas besoin.
const SECRET_ENV_KEYS = new Set(['OPENAI_API_KEY', 'ELEVENLABS_API_KEY'])

let statusCache: { key: string; at: number; promise: Promise<TtsLocalStatus> } | null = null
// Une seule génération à la fois : deux modèles Chatterbox chargés saturent RAM ou VRAM.
let activeGeneration: AbortController | null = null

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

/**
 * Supprime une sortie inexploitable. Après une annulation, execFile rend la main avant la fin
 * du processus : un WAV encore verrouillé (Windows) ne doit pas masquer l'erreur d'origine.
 */
function discardOutput(path: string): void {
  try {
    rmSync(path, { force: true })
  } catch (error) {
    console.warn('[tts] sortie locale non supprimée :', path, error)
  }
}

/** Environnement des processus Python : celui de l'application, sans les clés API cloud. */
export function workerEnv(base: NodeJS.ProcessEnv, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(base)) {
    // Comparaison insensible à la casse : les noms de variables ne la distinguent pas sous Windows.
    if (!SECRET_ENV_KEYS.has(key.toUpperCase())) env[key] = value
  }
  return { ...env, ...extra }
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
      maxBuffer: 1024 * 1024,
      env: workerEnv(process.env)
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

/**
 * État du moteur local. Un moteur prêt reste en cache 10 min (`force` relance le contrôle) ;
 * un moteur absent est recontrôlé à chaque appel, pour détecter une installation récente.
 */
export async function getLocalTtsStatus(userData: string, appPath: string, force = false): Promise<TtsLocalStatus> {
  if (process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS === '1') {
    return {
      configured: false,
      engine: 'chatterbox',
      model: 'chatterbox_multilingual_v3',
      device: 'unknown',
      message: 'Moteur local désactivé pour cette session.'
    }
  }
  const key = [userData, appPath, process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON ?? ''].join('\n')
  if (!force && statusCache?.key === key && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.promise
  // La promesse en cours est partagée : un appel concurrent ne relance pas Python.
  const entry = { key, at: Date.now(), promise: detectLocalTts(userData, appPath) }
  statusCache = entry
  const forget = (): void => { if (statusCache === entry) statusCache = null }
  entry.promise.then((status) => { if (!status.configured) forget() }, forget)
  return entry.promise
}

/** Oublie le statut mémorisé (moteur désinstallé, worker qui ne démarre plus). */
export function invalidateLocalTtsStatus(): void {
  statusCache = null
}

async function detectLocalTts(userData: string, appPath: string): Promise<TtsLocalStatus> {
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
  if (activeGeneration) throw new Error('Une génération locale est déjà en cours.')
  const controller = new AbortController()
  activeGeneration = controller
  try {
    return await runLocalWorker(input, safe, controller.signal)
  } finally {
    if (activeGeneration === controller) activeGeneration = null
  }
}

/** Interrompt la génération locale en cours (fermeture de l'application). */
export function cancelLocalTts(): boolean {
  if (!activeGeneration) return false
  activeGeneration.abort()
  return true
}

async function runLocalWorker(
  input: { referencePath: string; outputPath: string; requestPath: string; workerPath: string; pythonPath: string; cacheDir: string },
  safe: LocalTtsValidatedRequest,
  signal: AbortSignal
): Promise<LocalTtsSpeech> {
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
      signal,
      env: workerEnv(process.env, {
        HF_HOME: input.cacheDir,
        TOKENIZERS_PARALLELISM: 'false',
        PYTHONUTF8: '1'
      })
    })
  } catch (caught) {
    // Un fichier partiel ne doit pas rester dans generated-speech sans entrée en base.
    discardOutput(input.outputPath)
    const error = caught as Error & { stderr?: string; killed?: boolean; code?: unknown }
    // Annulation et dépassement de maxBuffer mettent aussi `killed` à vrai : on les teste avant.
    if (error.name === 'AbortError') throw new Error('Génération locale annulée.')
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
      throw new Error('Chatterbox local : journal du worker trop volumineux, génération interrompue.')
    }
    // Python introuvable, import cassé… : le prochain statut refera le contrôle complet.
    invalidateLocalTtsStatus()
    if (error.killed) throw new Error('La génération locale a dépassé 30 minutes et a été arrêtée.')
    const details = error.stderr?.trim().split(/\r?\n/).slice(-4).join(' ') || error.message
    throw new Error(`Chatterbox local : ${details.slice(0, 800)}`)
  } finally {
    if (existsSync(input.requestPath)) unlinkSync(input.requestPath)
  }

  if (!existsSync(input.outputPath) || statSync(input.outputPath).size <= 44) {
    discardOutput(input.outputPath)
    throw new Error("Chatterbox n'a produit aucun fichier audio exploitable.")
  }
  return {
    modelId: safe.modelId,
    outputFormat: 'wav_24000',
    settings: safe.settings
  }
}
