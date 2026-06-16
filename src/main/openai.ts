import type {
  AiImageRequest,
  AiStatus,
  AiTranscriptionRequest,
  AiTranscriptionResult,
  VisualRatio
} from '../shared/types'

const API_BASE = (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, '')
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL ?? 'gpt-image-1-mini'
const TRANSCRIPTION_MODEL = process.env.OPENAI_TRANSCRIBE_MODEL ?? 'gpt-4o-transcribe'

interface OpenAIImageData {
  bytes: Buffer
  ext: 'png' | 'webp' | 'jpeg'
  mimeType: string
  model: string
  prompt: string
  style: string
  ratio: VisualRatio
}

interface ImageGenerationResponse {
  data?: { b64_json?: string; url?: string }[]
  output_format?: 'png' | 'webp' | 'jpeg'
}

interface TranscriptionResponse {
  text?: string
}

function openAIKey(): string {
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key) throw new Error('OPENAI_API_KEY est absent. Définis la variable d’environnement puis redémarre l’application.')
  return key
}

export function getOpenAIStatus(): AiStatus {
  return {
    configured: !!process.env.OPENAI_API_KEY?.trim(),
    imageModel: IMAGE_MODEL,
    transcriptionModel: TRANSCRIPTION_MODEL
  }
}

async function parseError(res: Response): Promise<string> {
  const raw = await res.text().catch(() => '')
  if (!raw) return `${res.status} ${res.statusText}`.trim()
  try {
    const json = JSON.parse(raw) as { error?: { message?: string }; message?: string }
    return json.error?.message ?? json.message ?? raw
  } catch {
    return raw.slice(0, 500)
  }
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${openAIKey()}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  })
  if (!res.ok) throw new Error(`OpenAI ${path} : ${await parseError(res)}`)
  return (await res.json()) as T
}

function sizeForRatio(ratio: VisualRatio): '1536x1024' | '1024x1536' | '1024x1024' {
  if (ratio === '9:16') return '1024x1536'
  if (ratio === '1:1') return '1024x1024'
  return '1536x1024'
}

function imagePrompt(req: AiImageRequest): string {
  const base = req.prompt.trim() || 'Visuel de projection pour un culte chrétien'
  return [
    `Créer un visuel de projection pour une église à partir de cette demande : ${base}`,
    `Style demandé : ${req.style}.`,
    'Composition professionnelle pour écran de projection, lisible de loin, avec une zone calme permettant de poser du texte biblique par-dessus.',
    'Éviter le texte incrusté sauf si la demande le précise explicitement. Éviter toute marque ou logo inventé.'
  ].join(' ')
}

export async function generateOpenAIImage(req: AiImageRequest): Promise<OpenAIImageData> {
  const outputFormat: 'png' = 'png'
  const response = await postJson<ImageGenerationResponse>('/images/generations', {
    model: IMAGE_MODEL,
    prompt: imagePrompt(req),
    size: sizeForRatio(req.ratio),
    quality: req.quality ?? 'medium',
    output_format: outputFormat,
    n: 1
  })

  const first = response.data?.[0]
  const b64 = first?.b64_json
  if (!b64) throw new Error("OpenAI n'a pas renvoyé d'image encodée.")

  return {
    bytes: Buffer.from(b64, 'base64'),
    ext: response.output_format ?? outputFormat,
    mimeType: `image/${response.output_format ?? outputFormat}`,
    model: IMAGE_MODEL,
    prompt: req.prompt,
    style: req.style,
    ratio: req.ratio
  }
}

function extensionForMime(mimeType: string): string {
  if (/mp4/i.test(mimeType)) return 'mp4'
  if (/mpeg|mp3/i.test(mimeType)) return 'mp3'
  if (/ogg/i.test(mimeType)) return 'ogg'
  if (/wav/i.test(mimeType)) return 'wav'
  if (/m4a/i.test(mimeType)) return 'm4a'
  return 'webm'
}

export async function transcribeOpenAIAudio(req: AiTranscriptionRequest): Promise<AiTranscriptionResult> {
  const audio = Buffer.from(req.audioBase64, 'base64')
  if (!audio.length) throw new Error('Aucun audio à transcrire.')

  const mimeType = req.mimeType || 'audio/webm'
  const form = new FormData()
  form.append('file', new Blob([audio], { type: mimeType }), `impactparolelive.${extensionForMime(mimeType)}`)
  form.append('model', TRANSCRIPTION_MODEL)
  form.append('response_format', 'json')
  form.append('prompt', req.prompt?.trim() || 'Transcription en français de prédication, culte, références bibliques et versets.')

  const res = await fetch(`${API_BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${openAIKey()}` },
    body: form
  })
  if (!res.ok) throw new Error(`OpenAI audio/transcriptions : ${await parseError(res)}`)

  const json = (await res.json()) as TranscriptionResponse
  return { text: (json.text ?? '').trim(), model: TRANSCRIPTION_MODEL }
}
