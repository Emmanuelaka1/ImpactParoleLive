import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import {
  cancelLocalTts,
  generateLocalTtsSpeech,
  getLocalTtsStatus,
  invalidateLocalTtsStatus,
  localTtsPythonCandidates,
  validateLocalTtsRequest,
  workerEnv
} from '../src/main/localTts'
import type { TtsGenerateRequest, TtsModelId } from '../src/shared/types'

// Aucun Python réel n'est lancé : execFile est simulé (promisify retombe sur la convention callback).
vi.mock('node:child_process', () => ({ execFile: vi.fn() }))
const execFileMock = execFile as unknown as Mock
type ExecCallback = (error: Error | null, result?: { stdout: string; stderr: string }) => void
type ExecOptions = { env?: NodeJS.ProcessEnv; signal?: AbortSignal }

const request = (patch: Partial<TtsGenerateRequest> = {}): TtsGenerateRequest => ({
  provider: 'local',
  text: 'Bienvenue à toutes et à tous.',
  voiceId: 'local:1',
  voiceName: 'Audrey',
  modelId: 'chatterbox_multilingual_v3',
  sampleId: 1,
  language: 'fr',
  consentConfirmed: true,
  settings: {
    stability: 0.5,
    similarityBoost: 0.75,
    style: 0.4,
    speed: 1,
    speakerBoost: true
  },
  ...patch
})

describe('Text to Speech local', () => {
  const previousPython = process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON
  const previousDisabled = process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS

  afterEach(() => {
    if (previousPython == null) delete process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON
    else process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON = previousPython
    if (previousDisabled == null) delete process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS
    else process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS = previousDisabled
  })

  it('cherche en priorité le Python explicitement configuré', () => {
    process.env.IMPACTPAROLELIVE_LOCAL_TTS_PYTHON = 'C:\\voice-ai\\python.exe'
    expect(localTtsPythonCandidates('C:\\data', 'C:\\app')[0]).toBe('C:\\voice-ai\\python.exe')
  })

  it('peut désactiver la détection locale pour une session isolée', async () => {
    process.env.IMPACTPAROLELIVE_DISABLE_LOCAL_TTS = '1'
    await expect(getLocalTtsStatus('C:\\data', 'C:\\app')).resolves.toMatchObject({
      configured: false,
      device: 'unknown'
    })
  })

  it('traduit les réglages partagés vers Chatterbox', () => {
    expect(validateLocalTtsRequest(request())).toMatchObject({
      text: 'Bienvenue à toutes et à tous.',
      language: 'fr',
      modelId: 'chatterbox_multilingual_v3',
      exaggeration: 0.4,
      cfgWeight: 0.75,
      temperature: 0.8,
      settings: expect.objectContaining({ speed: 1 })
    })
  })

  it('borne les réglages et normalise la langue', () => {
    const safe = validateLocalTtsRequest(request({
      language: undefined,
      settings: {
        stability: 4,
        similarityBoost: -1,
        style: 3,
        speed: 5,
        speakerBoost: false
      }
    }))
    expect(safe).toMatchObject({
      language: 'fr',
      exaggeration: 1,
      cfgWeight: 0,
      temperature: 0.4
    })
    expect(safe.settings.speed).toBe(1.2)
  })

  it('refuse une génération sans consentement ou sans référence', () => {
    expect(() => validateLocalTtsRequest(request({ consentConfirmed: false }))).toThrow('droits et le consentement')
    expect(() => validateLocalTtsRequest(request({ sampleId: undefined }))).toThrow('modèle vocal local')
  })

  it('refuse le mauvais modèle, le texte vide et la limite locale', () => {
    expect(() => validateLocalTtsRequest(request({ text: '   ' }))).toThrow('Saisis')
    expect(() => validateLocalTtsRequest(request({
      modelId: 'eleven_v3'
    }))).toThrow('local non autorisé')
    expect(() => validateLocalTtsRequest(request({
      modelId: 'unknown' as TtsModelId
    }))).toThrow('local non autorisé')
    expect(() => validateLocalTtsRequest(request({ text: 'x'.repeat(2_001) }))).toThrow('2 000')
  })
})

describe('Text to Speech local — processus Python', () => {
  let directory = ''

  beforeEach(() => {
    invalidateLocalTtsStatus()
    execFileMock.mockReset()
    directory = mkdtempSync(join(tmpdir(), 'ipl-local-tts-'))
    vi.stubEnv('IMPACTPAROLELIVE_LOCAL_TTS_PYTHON', 'python-test')
    vi.stubEnv('IMPACTPAROLELIVE_DISABLE_LOCAL_TTS', '')
    vi.stubEnv('OPENAI_API_KEY', 'sk-secret')
    vi.stubEnv('ELEVENLABS_API_KEY', 'el-secret')
  })

  afterEach(() => {
    cancelLocalTts()
    vi.unstubAllEnvs()
    rmSync(directory, { recursive: true, force: true })
  })

  const ready = (): void => {
    execFileMock.mockImplementation((_file: string, _args: string[], _options: ExecOptions, callback: ExecCallback) => {
      callback(null, { stdout: 'cuda\n', stderr: '' })
    })
  }

  const input = (name = 'sortie') => {
    const referencePath = join(directory, 'reference.wav')
    const workerPath = join(directory, 'worker.py')
    writeFileSync(referencePath, 'ref')
    writeFileSync(workerPath, '# worker')
    return {
      request: request(),
      referencePath,
      workerPath,
      outputPath: join(directory, `${name}.wav`),
      requestPath: join(directory, `.${name}-request.json`),
      pythonPath: 'python-test',
      cacheDir: join(directory, 'cache')
    }
  }

  it('retire les clés API cloud de l\'environnement transmis à Python', () => {
    const env = workerEnv({ PATH: '/bin', OPENAI_API_KEY: 'a', ELEVENLABS_API_KEY: 'b', openai_api_key: 'c', HF_TOKEN: 'hf' }, { HF_HOME: '/cache' })
    expect(env).toEqual({ PATH: '/bin', HF_TOKEN: 'hf', HF_HOME: '/cache' })
  })

  it('mémorise un moteur prêt, partage le contrôle en cours et relance avec force', async () => {
    ready()
    const [first, concurrent] = await Promise.all([
      getLocalTtsStatus('C:\\data', 'C:\\app'),
      getLocalTtsStatus('C:\\data', 'C:\\app')
    ])
    expect(first).toMatchObject({ configured: true, device: 'cuda', pythonPath: 'python-test' })
    expect(concurrent).toEqual(first)
    await getLocalTtsStatus('C:\\data', 'C:\\app')
    expect(execFileMock).toHaveBeenCalledTimes(1)
    const env = (execFileMock.mock.calls[0][2] as ExecOptions).env!
    expect(env.OPENAI_API_KEY).toBeUndefined()
    expect(env.ELEVENLABS_API_KEY).toBeUndefined()

    await getLocalTtsStatus('C:\\data', 'C:\\app', true)
    expect(execFileMock).toHaveBeenCalledTimes(2)
  })

  it('recontrôle à chaque appel un moteur absent', async () => {
    execFileMock.mockImplementation((_file: string, _args: string[], _options: ExecOptions, callback: ExecCallback) => {
      callback(new Error('No module named chatterbox'))
    })
    await expect(getLocalTtsStatus('C:\\data', 'C:\\app')).resolves.toMatchObject({ configured: false })
    const calls = execFileMock.mock.calls.length
    expect(calls).toBeGreaterThan(0)
    await getLocalTtsStatus('C:\\data', 'C:\\app')
    expect(execFileMock.mock.calls.length).toBe(calls * 2)
  })

  it('génère sans transmettre les clés API et nettoie la requête temporaire', async () => {
    const job = input()
    execFileMock.mockImplementation((_file: string, _args: string[], options: ExecOptions, callback: ExecCallback) => {
      expect(options.env).toMatchObject({ HF_HOME: job.cacheDir, PYTHONUTF8: '1' })
      expect(options.env!.OPENAI_API_KEY).toBeUndefined()
      writeFileSync(job.outputPath, Buffer.alloc(100))
      callback(null, { stdout: '', stderr: '' })
    })
    await expect(generateLocalTtsSpeech(job)).resolves.toMatchObject({ outputFormat: 'wav_24000' })
    expect(existsSync(job.requestPath)).toBe(false)
    expect(existsSync(job.outputPath)).toBe(true)
  })

  it('refuse une seconde génération concurrente et annule proprement la première', async () => {
    const job = input('premiere')
    execFileMock.mockImplementation((_file: string, _args: string[], options: ExecOptions, callback: ExecCallback) => {
      writeFileSync(job.outputPath, 'partiel')
      options.signal!.addEventListener('abort', () => {
        callback(Object.assign(new Error('The operation was aborted'), { name: 'AbortError', killed: true }))
      })
    })
    const first = generateLocalTtsSpeech(job)
    await expect(generateLocalTtsSpeech(input('seconde'))).rejects.toThrow('déjà en cours')
    expect(execFileMock).toHaveBeenCalledTimes(1)

    expect(cancelLocalTts()).toBe(true)
    await expect(first).rejects.toThrow('Génération locale annulée.')
    expect(existsSync(job.outputPath)).toBe(false)
    expect(existsSync(job.requestPath)).toBe(false)
    expect(cancelLocalTts()).toBe(false)
  })

  it('distingue le dépassement de journal du délai de 30 minutes', async () => {
    execFileMock.mockImplementation((_file: string, _args: string[], _options: ExecOptions, callback: ExecCallback) => {
      callback(Object.assign(new Error('stdout maxBuffer length exceeded'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', killed: true }))
    })
    await expect(generateLocalTtsSpeech(input())).rejects.toThrow('journal du worker trop volumineux')

    execFileMock.mockImplementation((_file: string, _args: string[], _options: ExecOptions, callback: ExecCallback) => {
      callback(Object.assign(new Error('timeout'), { killed: true, signal: 'SIGTERM' }))
    })
    await expect(generateLocalTtsSpeech(input())).rejects.toThrow('30 minutes')
  })

  it('oublie le statut mémorisé quand le worker échoue et supprime un fichier inexploitable', async () => {
    ready()
    await getLocalTtsStatus('C:\\data', 'C:\\app')
    expect(execFileMock).toHaveBeenCalledTimes(1)

    const job = input()
    execFileMock.mockImplementationOnce((_file: string, _args: string[], _options: ExecOptions, callback: ExecCallback) => {
      writeFileSync(job.outputPath, 'partiel')
      callback(Object.assign(new Error('Command failed'), { stderr: 'ModuleNotFoundError: No module named torch' }))
    })
    await expect(generateLocalTtsSpeech(job)).rejects.toThrow('ModuleNotFoundError')
    expect(existsSync(job.outputPath)).toBe(false)
    await getLocalTtsStatus('C:\\data', 'C:\\app')
    expect(execFileMock).toHaveBeenCalledTimes(3)

    execFileMock.mockImplementationOnce((_file: string, _args: string[], _options: ExecOptions, callback: ExecCallback) => {
      writeFileSync(job.outputPath, 'RIFF')
      callback(null, { stdout: '', stderr: '' })
    })
    await expect(generateLocalTtsSpeech(job)).rejects.toThrow('aucun fichier audio exploitable')
    expect(existsSync(job.outputPath)).toBe(false)
  })

  it('garde l\'erreur du worker quand la sortie ne peut pas être supprimée', async () => {
    const job = input()
    // Un dossier à la place du WAV fait échouer rmSync, comme un fichier encore verrouillé sous Windows.
    mkdirSync(job.outputPath)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    execFileMock.mockImplementation((_file: string, _args: string[], _options: ExecOptions, callback: ExecCallback) => {
      callback(Object.assign(new Error('Command failed'), { stderr: 'RuntimeError: CUDA out of memory' }))
    })
    await expect(generateLocalTtsSpeech(job)).rejects.toThrow('Chatterbox local : RuntimeError: CUDA out of memory')
    expect(warn).toHaveBeenCalled()
    expect(existsSync(job.requestPath)).toBe(false)
    warn.mockRestore()
  })
})
