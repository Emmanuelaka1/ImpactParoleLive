import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Api } from '../src/preload'
import type { MediaItem } from '../src/shared/types'

const ROOT = resolve(__dirname, '..')
const operatorWindow = async (application: ElectronApplication): Promise<Page> => {
  await expect.poll(async () => Promise.all(application.windows().map((page) => page.title()))).toContain('ImpactParoleLive — Opérateur')
  for (const page of application.windows()) if (await page.title() === 'ImpactParoleLive — Opérateur') return page
  throw new Error('Operator not found')
}
const listMedia = (page: Page): Promise<MediaItem[]> => page.evaluate(() => (window as unknown as { api: Api }).api.media.list())

/** WebM local : quatre aplats fixes, 320 × 180, sans entrée caméra/micro ni téléchargement. */
async function videoFixture(page: Page, path: string): Promise<void> {
  const chunks = await page.evaluate(`(async () => {
        const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180;
        const context = canvas.getContext('2d');
        const draw = () => {
          [['#ff0000',0,0],['#00ff00',160,0],['#0000ff',0,90],['#ffffff',160,90]].forEach(([color,x,y]) => {
            context.fillStyle = color; context.fillRect(x,y,160,90);
          });
        };
        draw();
        const chunks = []; let error;
        const encoder = new VideoEncoder({ output: chunk => {
          const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes);
          chunks.push({ timestamp: chunk.timestamp, key: chunk.type === 'key', bytes: [...bytes] });
        }, error: caught => { error = caught.message; } });
        encoder.configure({ codec: 'vp8', width: 320, height: 180, bitrate: 1000000, framerate: 10, latencyMode: 'quality' });
        for (let index = 0; index < 10; index++) {
          const frame = new VideoFrame(canvas, { timestamp: index * 100000, duration: 100000 });
          encoder.encode(frame, { keyFrame: index === 0 }); frame.close();
        }
        await encoder.flush(); encoder.close();
        if (error) throw new Error(error);
        if (chunks.length !== 10) throw new Error('Fixture must contain ten frames');
        return chunks;
      })()`) as { timestamp: number; key: boolean; bytes: number[] }[]
  // EBML minimal avec durée explicite, comme le banc vidéo ; aucun enregistrement mural.
  const uint = (n: number): Buffer => { const bytes: number[] = []; do { bytes.unshift(n & 255); n = Math.floor(n / 256) } while (n); return Buffer.from(bytes) }
  const size = (n: number): Buffer => {
    let width = 1
    while (n >= 2 ** (7 * width) - 1) width++
    const bytes = Buffer.alloc(width)
    for (let i = width - 1; i >= 0; i--) { bytes[i] = n % 256; n = Math.floor(n / 256) }
    bytes[0] |= 1 << (8 - width)
    return bytes
  }
  const element = (id: string, value: Buffer): Buffer => Buffer.concat([Buffer.from(id, 'hex'), size(value.length), value])
  const number = (id: string, n: number): Buffer => element(id, uint(n))
  const string = (id: string, value: string): Buffer => element(id, Buffer.from(value))
  const group = (id: string, values: Buffer[]): Buffer => element(id, Buffer.concat(values))
  const duration = Buffer.alloc(8); duration.writeDoubleBE(1000)
  const header = group('1a45dfa3', [number('4286', 1), number('42f7', 1), number('42f2', 4), number('42f3', 8), string('4282', 'webm'), number('4287', 4), number('4285', 2)])
  const info = group('1549a966', [number('2ad7b1', 1_000_000), string('4d80', 'IPL poster test'), string('5741', 'IPL poster test'), element('4489', duration)])
  const tracks = group('1654ae6b', [group('ae', [number('d7', 1), number('73c5', 1), number('83', 1), string('86', 'V_VP8'), number('23e383', 100_000_000), group('e0', [number('b0', 320), number('ba', 180)])])])
  const blocks = chunks.map((chunk) => {
    const prefix = Buffer.alloc(4); prefix[0] = 0x81; prefix.writeInt16BE(Math.round(chunk.timestamp / 1000), 1); prefix[3] = chunk.key ? 0x80 : 0
    return element('a3', Buffer.concat([prefix, Buffer.from(chunk.bytes)]))
  })
  writeFileSync(path, Buffer.concat([header, group('18538067', [info, tracks, group('1f43b675', [number('e7', 0), ...blocks])])]))
}

test('posters vidéo réels : import, pixels, rattrapage, erreurs et cache après relance', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ipl-posters-e2e-'))
  const userData = join(root, 'profile')
  mkdirSync(userData, { recursive: true })
  const env = {
    ...process.env, APPDATA: userData, LOCALAPPDATA: userData,
    IMPACTPAROLELIVE_USER_DATA_DIR: userData, IMPACTPAROLELIVE_BUNDLED_BIBLES: 'LSG',
    IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', ELECTRON_RENDERER_URL: '', OPENAI_API_KEY: '', ELEVENLABS_API_KEY: '', NODE_ENV: 'test'
  }
  let application: ElectronApplication | null = null
  try {
    application = await electron.launch({ args: ['.'], cwd: ROOT, env })
    let operator = await operatorWindow(application)
    expect(await application.evaluate(({ app }) => app.getPath('userData'))).toBe(userData)
    const source = join(root, 'quadrants.webm')
    await videoFixture(operator, source)
    expect(statSync(source).size).toBeGreaterThan(100)
    await application.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, source)
    const imported = await operator.evaluate(() => (window as unknown as { api: Api }).api.media.import())
    expect(imported).toHaveLength(1)
    const id = imported[0].id
    expect(imported[0].type).toBe('video')
    // Aucune demande generatePoster : l'import déclenche lui-même la génération.
    await expect.poll(async () => (await listMedia(operator)).find((media) => media.id === id)?.posterStatus, { timeout: 25_000 }).toBe('ready')
    const dbFile = join(userData, 'impactparolelive.db')
    let db = new DatabaseSync(dbFile)
    const record = db.prepare('SELECT thumbnail_path AS path, thumbnail_source_key AS key FROM media_files WHERE id = ?').get(id) as { path: string; key: string }
    db.close()
    expect(record.path.startsWith(join(userData, 'video-posters'))).toBe(true)
    expect(readFileSync(record.path).subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    const actual = await application.evaluate(({ nativeImage }, path) => {
      const image = nativeImage.createFromPath(path)
      const size = image.getSize()
      const bitmap = image.toBitmap()
      const pixel = (x: number, y: number) => {
        const index = (y * size.width + x) * 4
        return [bitmap[index + 2], bitmap[index + 1], bitmap[index], bitmap[index + 3]]
      }
      return { size, pixels: [pixel(80, 45), pixel(240, 45), pixel(80, 135), pixel(240, 135)] }
    }, record.path)
    expect(actual.size).toEqual({ width: 320, height: 180 })
    for (const [index, expected] of [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255]].entries()) {
      // VP8 passes through a limited-range YUV conversion on this GPU (about 22/255).
      // Keep a bounded tolerance that still distinguishes all four source quadrants.
      for (let channel = 0; channel < 4; channel++) expect(Math.abs(actual.pixels[index][channel] - expected[channel]), JSON.stringify(actual.pixels)).toBeLessThan(32)
    }
    const stamp = statSync(record.path).mtimeMs
    await application.close()
    application = await electron.launch({ args: ['.'], cwd: ROOT, env })
    operator = await operatorWindow(application)
    const restored = await operator.evaluate((mediaId) => (window as unknown as { api: Api }).api.media.generatePoster(mediaId), id)
    expect(restored?.posterStatus).toBe('ready')
    expect(statSync(record.path).mtimeMs).toBe(stamp)

    // Anciennes entrées sans thumbnail_path : rattrapage lors de l'ouverture de la médiathèque.
    const invalid = join(root, 'unsupported.webm')
    writeFileSync(invalid, 'This is not a decodable video')
    db = new DatabaseSync(dbFile)
    const legacyId = Number(db.prepare('INSERT INTO media_files (type,title,file_path) VALUES (?,?,?)').run('video', 'Ancienne vidéo', source).lastInsertRowid)
    const invalidId = Number(db.prepare('INSERT INTO media_files (type,title,file_path) VALUES (?,?,?)').run('video', 'Codec non pris en charge', invalid).lastInsertRowid)
    const remoteId = Number(db.prepare('INSERT INTO media_files (type,title,file_path) VALUES (?,?,?)').run('video', 'Source distante refusée', 'https://example.invalid/never-fetch.mp4').lastInsertRowid)
    db.close()
    await operator.locator('[data-tab="medias"]').click()
    const legacyTile = operator.getByRole('button', { name: 'Ancienne vidéo', exact: true })
    await expect(legacyTile.locator('img')).toBeVisible({ timeout: 25_000 })
    await expect(operator.locator('.mgrid video')).toHaveCount(0)
    await expect.poll(async () => (await listMedia(operator)).find((media) => media.id === legacyId)?.posterStatus).toBe('ready')
    await expect.poll(async () => (await listMedia(operator)).find((media) => media.id === invalidId)?.posterStatus, { timeout: 25_000 }).toBe('unavailable')
    const remote = await operator.evaluate((mediaId) => (window as unknown as { api: Api }).api.media.generatePoster(mediaId), remoteId)
    expect(remote).toMatchObject({ posterStatus: 'unavailable' })
    expect(remote?.src).toBeUndefined()
    await expect.poll(async () => Promise.all(application!.windows().map((page) => page.title()))).not.toContain('Video thumbnail')
  } finally {
    if (application) await application.close()
    rmSync(root, { recursive: true, force: true })
  }
})
