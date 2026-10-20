import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtempSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createImageStudio } from '../src/main/imageStudio'
import { validateImageRequest, validateComposition, DEFAULT_COMPOSITION, cropRectangle, visualDimensions } from '../src/shared/imageStudio'
import { generateOpenAIImages } from '../src/main/openai'
import type { AiImageRequest, MediaItem } from '../src/shared/types'
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const cleanups: (() => void)[] = []
const req: AiImageRequest = { prompt: 'La lumière', style: 'Sobre', ratio: '16:9' }
const pngDataUrl = 'data:image/png;base64,' + Buffer.from('fixture-bytes').toString('base64')
afterEach(() => { cleanups.splice(0).reverse().forEach(fn => fn()); vi.restoreAllMocks(); vi.unstubAllEnvs() })

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'ipl-image-test-'))
  cleanups.push(() => rmSync(directory, { recursive: true, force: true }))
  const db = new DatabaseSync(join(directory, 'test.db'))
  cleanups.push(() => db.close())
  const files = new Map<number, string>()
  const media: MediaItem[] = []
  let nextId = 1
  const generate = vi.fn(async (r: AiImageRequest) => Array.from({ length: r.count || 1 }, () => ({ bytes: Buffer.from('generated'), ext: 'png' as const, mimeType: 'image/png', model: 'test-model', prompt: r.prompt, style: r.style, ratio: r.ratio })))
  const dependencies = {
    directory: join(directory, 'images'), listMedia: () => media, mediaPath: (id: number) => files.get(id) || null,
    insertMedia: (entries: { path: string; title: string }[]) => entries.map(entry => {
      const item: MediaItem = { id: nextId++, title: entry.title, src: 'fixture', type: 'image', color: '#000', category: 'test', usageRights: 'Droits test' }
      files.set(item.id, entry.path); media.push(item); return item
    }),
    removeMedia: (id: number) => { files.delete(id); return true },
    labelMedia: vi.fn(),
    validate: vi.fn((bytes: Buffer) => { if (bytes.toString() === 'invalid') throw new Error('decode') }),
    normalize: vi.fn((bytes: Buffer) => { if (bytes.toString() === 'invalid') throw new Error('decode'); return bytes }), generate
  }
  const addInput = (extension = 'png') => {
    const path = join(directory, `input-${nextId}.${extension}`); writeFileSync(path, 'reference')
    return dependencies.insertMedia([{ path, title: 'Source' }])[0].id
  }
  return { studio: createImageStudio(db, dependencies), db, dependencies, generate, files, addInput }
}

describe('atelier visuels', () => {
  it('persiste les variantes et leur provenance après réouverture du repository', async () => {
    const f = fixture(), mediaId = f.addInput()
    const output = await f.studio.generate({ ...req, count: 2, inputs: [{ mediaId, role: 'color' }], rightsConfirmed: true })
    expect(output).toHaveLength(2)
    expect(output[0].id).not.toBe(output[1].id)
    expect(output[0]).toMatchObject({ operation: 'generate', inputs: [{ mediaId, role: 'color', title: 'Source', usageRights: 'Droits test' }], rightsConfirmed: true })
    const restored = createImageStudio(f.db, f.dependencies).list()
    expect(restored).toHaveLength(2)
    expect(restored[0].src).toMatch(/^media:\/\/m\//)
    expect(f.generate.mock.calls[0][0]).toMatchObject({ count: 2 })
  })
  it('retouche une copie et archive sans casser le média source', async () => {
    const f = fixture()
    const original = (await f.studio.generate(req))[0]
    const edited = (await f.studio.generate({ ...req, prompt: 'Plus lumineux', inputs: [{ mediaId: original.mediaId!, role: 'base' }], rightsConfirmed: true }))[0]
    expect(edited).toMatchObject({ parentId: original.id, operation: 'edit' })
    expect(f.studio.archive(original.id!)).toBe(true)
    expect(f.studio.list().map(item => item.id)).toEqual([edited.id])
    expect(existsSync(f.files.get(original.mediaId!)!)).toBe(true)
  })
  it('compose un logo local, garde les paramètres et ne fait aucun appel cloud', () => {
    const f = fixture(), logoMediaId = f.addInput()
    const original = f.studio.save({ ...req, pngDataUrl })
    const result = f.studio.save({ ...req, pngDataUrl, sourceId: original.id, rightsConfirmed: true, composition: { ...DEFAULT_COMPOSITION, logoMediaId, text: 'Bienvenue', logoOpacity: 0.6 } })
    expect(result).toMatchObject({ parentId: original.id, model: 'local-compositor', inputs: [{ role: 'logo', mediaId: logoMediaId }], composition: { text: 'Bienvenue', logoOpacity: 0.6 } })
    expect(f.studio.imageData(logoMediaId)).toMatch(/^data:image\/png;base64,/)
    expect(f.generate).not.toHaveBeenCalled()
    expect(() => f.studio.save({ ...req, pngDataUrl, composition: { ...DEFAULT_COMPOSITION, logoMediaId } })).toThrow(/droits/)
  })
  it('signale les fichiers déplacés et bloque leurs références avant envoi', async () => {
    const f = fixture(), mediaId = f.addInput()
    rmSync(f.files.get(mediaId)!)
    await expect(f.studio.generate({ ...req, inputs: [{ mediaId, role: 'style' }], rightsConfirmed: true })).rejects.toThrow(/introuvable/)
    expect(f.generate).not.toHaveBeenCalled()
    const saved = f.studio.save({ ...req, pngDataUrl })
    rmSync(f.files.get(saved.mediaId!)!)
    expect(f.studio.list()[0]).toMatchObject({ missing: true, src: '' })
  })
  it('refuse les sources non prises en charge et les valeurs IPC invalides', async () => {
    const f = fixture(), mediaId = f.addInput('svg')
    await expect(f.studio.generate({ ...req, inputs: [{ mediaId, role: 'style' }], rightsConfirmed: true })).rejects.toThrow(/PNG/)
    await expect(f.studio.generate({ ...req, inputs: [{ mediaId, role: 'style' }] })).rejects.toThrow(/droits/)
    expect(() => f.studio.save({ ...req, pngDataUrl: 'data:image/svg+xml;base64,Zm9v' })).toThrow(/PNG/)
    expect(() => f.studio.save({ ...req, pngDataUrl, sourceId: 'missing' })).toThrow(/source/)
    for (const count of [0, -1, 5, NaN, 1.5]) expect(() => validateImageRequest({ ...req, count })).toThrow()
    expect(() => validateComposition({ ...DEFAULT_COMPOSITION, zoom: Infinity })).toThrow()
  })
  it('nettoie tous les nouveaux fichiers si un lot échoue à la sauvegarde', async () => {
    const f = fixture()
    f.dependencies.labelMedia.mockImplementationOnce(() => {}).mockImplementationOnce(() => { throw new Error('disk') })
    await expect(f.studio.generate({ ...req, count: 2 })).rejects.toThrow('disk')
    expect(f.studio.list()).toEqual([])
    expect(readdirSync(f.dependencies.directory)).toEqual([])
  })
  it('normalise chaque variante une seule fois et valide les références sans les normaliser', async () => {
    const f = fixture(), mediaId = f.addInput()
    await f.studio.generate({ ...req, count: 3, inputs: [{ mediaId, role: 'style' }], rightsConfirmed: true })
    expect(f.dependencies.normalize).toHaveBeenCalledTimes(3)
    expect(f.dependencies.validate).toHaveBeenCalledTimes(1)
    f.studio.imageData(mediaId)
    expect(f.dependencies.normalize).toHaveBeenCalledTimes(3)
    // L'enregistrement d'une composition garde sa propre normalisation.
    f.studio.save({ ...req, pngDataUrl })
    expect(f.dependencies.normalize).toHaveBeenCalledTimes(4)
  })
  it('n\'écrit aucune variante si une seule du lot est illisible', async () => {
    const f = fixture()
    f.generate.mockResolvedValueOnce([
      { bytes: Buffer.from('generated'), ext: 'png', mimeType: 'image/png', model: 'test-model', prompt: req.prompt, style: req.style, ratio: req.ratio },
      { bytes: Buffer.from('invalid'), ext: 'png', mimeType: 'image/png', model: 'test-model', prompt: req.prompt, style: req.style, ratio: req.ratio }
    ])
    await expect(f.studio.generate({ ...req, count: 2 })).rejects.toThrow('decode')
    expect(f.studio.list()).toEqual([])
    expect(existsSync(f.dependencies.directory)).toBe(false)
  })
  it('refuse une référence qui ne se décode pas avant tout envoi', async () => {
    const f = fixture(), mediaId = f.addInput()
    writeFileSync(f.files.get(mediaId)!, 'invalid')
    await expect(f.studio.generate({ ...req, inputs: [{ mediaId, role: 'style' }], rightsConfirmed: true })).rejects.toThrow('decode')
    expect(f.generate).not.toHaveBeenCalled()
  })
  it('recadre sans déformer vers les trois formats exacts', () => {
    expect(visualDimensions('16:9')).toEqual([1280, 720])
    expect(visualDimensions('9:16')).toEqual([720, 1280])
    expect(visualDimensions('1:1')).toEqual([1024, 1024])
    expect(cropRectangle(1200, 800, 1000, 1000)).toEqual({ x: 200, y: 0, width: 800, height: 800 })
    expect(cropRectangle(1200, 800, 1000, 1000, 100, 100, 2)).toEqual({ x: 800, y: 400, width: 400, height: 400 })
  })
})

describe('contrat OpenAI images sans réseau', () => {
  it('demande toutes les variantes en JSON et décode chaque réponse', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only')
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: 'YQ==' }, { b64_json: 'Yg==' }] })))
    const output = await generateOpenAIImages({ ...req, count: 2 })
    expect(output.map(item => item.bytes.toString())).toEqual(['a', 'b'])
    expect(String(fetch.mock.calls[0][0])).toMatch(/images\/generations$/)
    expect(JSON.parse(fetch.mock.calls[0][1]!.body as string)).toMatchObject({ n: 2, model: 'gpt-image-1-mini', output_format: 'png' })
  })
  it('envoie les images de référence en multipart sur edits avec leurs rôles', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only')
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: 'YQ==' }] })))
    await generateOpenAIImages({ ...req, inputs: [{ mediaId: 1, role: 'base' }], rightsConfirmed: true }, [{ bytes: new Uint8Array([1, 2]), mimeType: 'image/png', name: 'reference.png', role: 'base' }])
    expect(String(fetch.mock.calls[0][0])).toMatch(/images\/edits$/)
    const form = fetch.mock.calls[0][1]!.body as FormData
    expect(form.getAll('image[]')).toHaveLength(1)
    expect(form.get('prompt')).toContain('image à retoucher')
    expect(form.get('n')).toBe('1')
    expect(fetch.mock.calls[0][1]!.headers).not.toHaveProperty('Content-Type')
  })
  it('remonte les erreurs du fournisseur et les lots incomplets', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only')
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Quota test' } }), { status: 429 })).mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ b64_json: 'YQ==' }] })))
    await expect(generateOpenAIImages(req)).rejects.toThrow('Quota test')
    await expect(generateOpenAIImages({ ...req, count: 2 })).rejects.toThrow('au lieu de 2')
  })
})
