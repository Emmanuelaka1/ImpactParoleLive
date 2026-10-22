import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { AiImageRequest } from '../src/shared/types'
import { createRealtimeTranscriptionToken, enhanceTtsText, generateOpenAIImages, transcribeOpenAIAudio } from '../src/main/openai'

describe('transcription OpenAI', () => {
  const previousKey = process.env.OPENAI_API_KEY

  afterEach(() => {
    vi.restoreAllMocks()
    if (previousKey == null) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousKey
  })

  it('envoie explicitement un audio français', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const form = init?.body as FormData
      expect(form.get('language')).toBe('fr')
      expect(form.get('model')).toBe('gpt-4o-transcribe')
      expect(form.get('prompt')).toContain('français')
      return new Response(JSON.stringify({ text: 'Jean chapitre trois verset seize.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    })

    await expect(transcribeOpenAIAudio({
      audioBase64: Buffer.from('audio-test').toString('base64'),
      mimeType: 'audio/webm'
    })).resolves.toEqual({ text: 'Jean chapitre trois verset seize.', model: 'gpt-4o-transcribe' })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('signale clairement une prise sans parole détectée', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ text: '  ' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    }))

    await expect(transcribeOpenAIAudio({
      audioBase64: Buffer.from('silence-test').toString('base64'),
      mimeType: 'audio/webm'
    })).rejects.toThrow("aucune parole")
  })

  it('crée un secret court pour une session Realtime de transcription', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      expect(String(url)).toContain('/realtime/client_secrets')
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer test-key',
        'Content-Type': 'application/json'
      })
      const body = JSON.parse(String(init?.body)) as {
        expires_after: { seconds: number }
        session: {
          type: string
          audio: { input: { transcription: { model: string; language: string; delay: string }; turn_detection: null } }
        }
      }
      expect(body.expires_after.seconds).toBe(600)
      expect(body.session.type).toBe('transcription')
      expect(body.session.audio.input.transcription).toEqual({
        model: 'gpt-realtime-whisper',
        language: 'fr',
        delay: 'low'
      })
      expect(body.session.audio.input.turn_detection).toBeNull()
      return new Response(JSON.stringify({ value: 'ek_test', expires_at: 1_800_000_000 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    })

    await expect(createRealtimeTranscriptionToken({ language: 'fr', delay: 'low' })).resolves.toEqual({
      value: 'ek_test',
      expiresAt: 1_800_000_000,
      model: 'gpt-realtime-whisper',
      callsUrl: 'https://api.openai.com/v1/realtime/calls'
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('améliore un texte local avec une ponctuation compatible et sans balises', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      expect(String(url)).toBe('https://api.openai.com/v1/responses')
      const body = JSON.parse(String(init?.body)) as {
        model: string
        store: boolean
        reasoning: { effort: string }
        instructions: string
        input: string
        text: { format: { type: string; strict: boolean } }
      }
      expect(body.model).toBe('gpt-5.6-terra')
      expect(body.store).toBe(false)
      expect(body.reasoning.effort).toBe('low')
      expect(body.instructions).toContain('Do not add any bracketed')
      expect(JSON.parse(body.input)).toMatchObject({
        language: 'fr',
        targetEngine: expect.stringContaining('Chatterbox'),
        sourceText: 'Bienvenue à tous. Le culte commence à 10h.'
      })
      expect(body.text.format).toMatchObject({ type: 'json_schema', strict: true })
      return new Response(JSON.stringify({
        model: 'gpt-5.6-terra-2026-07-15',
        output: [{
          type: 'message',
          content: [{
            type: 'output_text',
            text: JSON.stringify({
              enhancedText: 'Bienvenue à tous !\n\nLe culte commence à 10 h.',
              summary: 'Rythme et respiration améliorés.',
              tags: []
            })
          }]
        }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })

    await expect(enhanceTtsText({
      text: 'Bienvenue à tous. Le culte commence à 10h.',
      language: 'fr',
      provider: 'local',
      modelId: 'chatterbox_multilingual_v3',
      maxCharacters: 2_000
    })).resolves.toEqual({
      text: 'Bienvenue à tous !\n\nLe culte commence à 10 h.',
      summary: 'Rythme et respiration améliorés.',
      tags: [],
      mode: 'natural_punctuation',
      model: 'gpt-5.6-terra-2026-07-15'
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('autorise les balises expressives uniquement pour Eleven v3', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { instructions: string }
      expect(body.instructions).toContain('[excited]')
      return new Response(JSON.stringify({
        model: 'gpt-5.6-terra',
        output: [{
          type: 'message',
          content: [{
            type: 'output_text',
            text: JSON.stringify({
              enhancedText: '[excited] ICC Brest !\n\n[whispers] Préparez-vous pour un temps inédit.',
              summary: 'Énergie et contraste ajoutés.',
              tags: ['[excited]', '[whispers]']
            })
          }]
        }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })

    await expect(enhanceTtsText({
      text: 'ICC Brest. Préparez-vous pour un temps inédit.',
      language: 'fr',
      provider: 'elevenlabs',
      modelId: 'eleven_v3',
      maxCharacters: 5_000
    })).resolves.toMatchObject({
      text: expect.stringContaining('[excited]'),
      tags: ['[excited]', '[whispers]'],
      mode: 'audio_tags'
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('adapte le budget de sortie à la longueur du texte source', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    const budgets: number[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      budgets.push((JSON.parse(String(init?.body)) as { max_output_tokens: number }).max_output_tokens)
      return new Response(JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ enhancedText: 'Texte.', summary: '', tags: [] }) }] }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    const enhance = (text: string) => enhanceTtsText({ text, language: 'fr', provider: 'local', modelId: 'chatterbox_multilingual_v3', maxCharacters: 10_000 })

    await enhance('Court.')
    await enhance('x'.repeat(8_000))
    // Un texte court garde au moins l'ancien budget fixe : pas de réponse tronquée nouvelle.
    expect(budgets[0]).toBe(3_000)
    // 8 000 caractères (≈ 2 700 tokens réécrits) + JSON + raisonnement : au-delà des 3 000 d'origine.
    expect(budgets[1]).toBeGreaterThan(5_000)
    expect(budgets[1]).toBeLessThanOrEqual(16_000)
  })

  it('signale une réponse tronquée au lieu d\'une proposition « illisible »', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
        output: [{ type: 'message', content: [{ type: 'output_text', text: '{"enhancedText":"Bienvenue à tous, nous comm' }] }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: 'incomplete',
        incomplete_details: { reason: 'content_filter' },
        output: []
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const request = { text: 'Bienvenue à tous.', language: 'fr' as const, provider: 'local' as const, modelId: 'chatterbox_multilingual_v3' as const, maxCharacters: 2_000 }

    await expect(enhanceTtsText(request)).rejects.toThrow('Texte trop long pour une amélioration en une fois')
    await expect(enhanceTtsText(request)).rejects.toThrow('filtrage de contenu')
  })
})

describe('échange HTTP unique avec OpenAI', () => {
  const previousKey = process.env.OPENAI_API_KEY
  const ok = (payload: unknown): Response => new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } })
  const png = { data: [{ b64_json: Buffer.from('png').toString('base64') }], output_format: 'png' }

  afterEach(() => {
    vi.restoreAllMocks()
    if (previousKey == null) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousKey
  })

  it('authentifie les trois chemins et ne pose Content-Type que pour un corps JSON', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    const calls: { url: string; headers: Record<string, string>; body: unknown }[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push({ url: String(url), headers: init?.headers as Record<string, string>, body: init?.body })
      return ok(String(url).includes('/images/') ? png : { text: 'Bonjour.' })
    })

    await generateOpenAIImages({ prompt: 'Lumière', style: 'Sobre', ratio: '16:9' })
    await generateOpenAIImages({ prompt: 'Lumière', style: 'Sobre', ratio: '16:9', inputs: [{ mediaId: 3, role: 'base' }], rightsConfirmed: true } as AiImageRequest,
      [{ bytes: new Uint8Array([1, 2]), mimeType: 'image/png', name: 'base.png', role: 'base' }])
    await transcribeOpenAIAudio({ audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/webm' })

    expect(calls.map((call) => call.url.replace('https://api.openai.com/v1', ''))).toEqual(['/images/generations', '/images/edits', '/audio/transcriptions'])
    expect(calls[0].headers).toEqual({ Authorization: 'Bearer test-key', 'Content-Type': 'application/json' })
    expect(JSON.parse(String(calls[0].body))).toMatchObject({ prompt: expect.stringContaining('Lumière'), n: 1 })
    for (const multipart of calls.slice(1)) {
      expect(multipart.headers).toEqual({ Authorization: 'Bearer test-key' })
      expect(multipart.body).toBeInstanceOf(FormData)
    }
  })

  it('relaie l’erreur de l’API avec le chemin appelé', async () => {
    process.env.OPENAI_API_KEY = 'test-key'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: { message: 'Quota dépassé' } }), { status: 429 }))
    await expect(transcribeOpenAIAudio({ audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/webm' }))
      .rejects.toThrow(/^OpenAI \/audio\/transcriptions : .*Quota dépassé/)
  })

  it('refuse d’appeler OpenAI sans clé', async () => {
    delete process.env.OPENAI_API_KEY
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    await expect(transcribeOpenAIAudio({ audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/webm' }))
      .rejects.toThrow('OPENAI_API_KEY est absent')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ne construit l’en-tête Authorization qu’à un seul endroit', () => {
    const source = readFileSync(resolve(__dirname, '../src/main/openai.ts'), 'utf8')
    expect(source.match(/Bearer \$\{/g)).toHaveLength(1)
    expect(source.match(/\bfetch\(/g)).toHaveLength(1)
  })
})
