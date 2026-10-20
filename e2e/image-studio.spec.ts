import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

test('visuels : variantes, référence multipart, composition PNG et historique après redémarrage', async () => {
  const temporary = mkdtempSync(join(tmpdir(), 'ipl-visual-e2e-'))
  const profile = join(temporary, 'profile'); mkdirSync(profile)
  const calls: { url: string; body: string; contentType: string }[] = []
  let generatedPng = '', application: ElectronApplication | undefined
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const body = Buffer.concat(chunks).toString()
    calls.push({ url: request.url!, body, contentType: request.headers['content-type'] || '' })
    const count = request.url?.endsWith('generations') ? JSON.parse(body).n : 1
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ data: Array.from({ length: count }, () => ({ b64_json: generatedPng })) }))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  const launch = async () => {
    application = await electron.launch({ args: ['.'], cwd: resolve(__dirname, '..'), env: {
      ...process.env, APPDATA: profile, LOCALAPPDATA: profile, IMPACTPAROLELIVE_USER_DATA_DIR: profile, IMPACTPAROLELIVE_BUNDLED_BIBLES: 'LSG',
      OPENAI_API_KEY: 'fixture-only', OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1`, ELEVENLABS_API_KEY: '', IMPACTPAROLELIVE_DISABLE_LOCAL_TTS: '1', ELECTRON_RENDERER_URL: '', NODE_ENV: 'test'
    } })
    await expect.poll(async () => Promise.all(application!.windows().map(page => page.title()))).toContain('ImpactParoleLive — Opérateur')
    for (const page of application.windows()) if (await page.title() === 'ImpactParoleLive — Opérateur') return page
    throw new Error('Operator missing')
  }
  try {
    let operator = await launch()
    generatedPng = await operator.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128
      const context = canvas.getContext('2d')!; context.fillStyle = '#2266cc'; context.fillRect(0, 0, 128, 128)
      return canvas.toDataURL('image/png').split(',')[1]
    })
    const variants = await operator.evaluate(() => window.api.ai.generateImages({ prompt: 'Fond de test', style: 'Sobre', ratio: '16:9', count: 2 }))
    expect(variants).toHaveLength(2)
    expect(variants[0].mediaId).not.toBe(variants[1].mediaId)
    expect(calls[0].url).toBe('/v1/images/generations')
    const pixels = await operator.evaluate(async id => {
      const image = new Image(); image.src = await window.api.ai.imageData(id!); await image.decode()
      return { width: image.naturalWidth, height: image.naturalHeight }
    }, variants[0].mediaId)
    expect(pixels).toEqual({ width: 1280, height: 720 })
    const edited = await operator.evaluate(id => window.api.ai.generateImages({ prompt: 'Éclaircir le fond', style: 'Sobre', ratio: '1:1', inputs: [{ mediaId: id!, role: 'base' }], rightsConfirmed: true }), variants[0].mediaId)
    expect(edited[0]).toMatchObject({ operation: 'edit', parentId: variants[0].id })
    expect(calls[1].url).toBe('/v1/images/edits')
    expect(calls[1].contentType).toContain('multipart/form-data')
    expect(calls[1].body).toContain('name="image[]"')
    const composition = await operator.evaluate(async source => {
      const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720
      const context = canvas.getContext('2d')!; const image = new Image(); image.src = await window.api.ai.imageData(source.mediaId!); await image.decode(); context.drawImage(image, 0, 0)
      context.fillStyle = '#ff0000'; context.fillRect(0, 0, 50, 50)
      return window.api.ai.saveImage({ pngDataUrl: canvas.toDataURL('image/png'), prompt: source.prompt, style: source.style, ratio: source.ratio, sourceId: source.id, composition: { text: 'Bienvenue', fontSize: 56, color: '#ffffff', textX: 8, textY: 75, logoX: 80, logoY: 8, logoWidth: 12, logoOpacity: 1, cropX: 50, cropY: 50, zoom: 1 } })
    }, variants[0])
    expect(composition.parentId).toBe(variants[0].id)
    expect(calls).toHaveLength(2)
    const pngPixel = await operator.evaluate(async mediaId => {
      const image = new Image(); image.src = await window.api.ai.imageData(mediaId!); await image.decode()
      const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0); return Array.from(ctx.getImageData(10, 10, 1, 1).data)
    }, composition.mediaId)
    expect(pngPixel).toEqual([255, 0, 0, 255])
    await operator.evaluate(id => window.api.ai.archiveImage(id!), variants[1].id)
    await application!.close(); application = undefined
    operator = await launch()
    const history = await operator.evaluate(() => window.api.ai.imageHistory())
    expect(history).toHaveLength(3)
    expect(history.find(item => item.id === composition.id)).toMatchObject({ composition: { text: 'Bienvenue' }, model: 'local-compositor' })
    expect(history.every(item => !item.missing)).toBe(true)
    // Archived variants remain usable by already prepared services.
    expect(await operator.evaluate(id => window.api.ai.imageData(id!), variants[1].mediaId)).toMatch(/^data:image\/png/)
    await operator.evaluate(src => window.api.projection.show({ kind: 'image', label: 'Composition', src, mediaType: 'image' }), composition.src)
    await expect.poll(async () => Promise.all(application!.windows().map(page => page.title()))).toContain('Projection')
    const projection = (await Promise.all(application!.windows().map(async page => ({ page, title: await page.title() }))))
      .find(item => item.title === 'Projection')!.page
    await expect(projection.locator('img.pmedia')).toBeVisible()
    await expect(projection.locator('img.pmedia')).toHaveAttribute('src', composition.src)
    await expect.poll(() => projection.locator('img.pmedia').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(1280)
    // A late state subscriber must receive the current image without a second
    // show() call. This also covers React mounting after did-finish-load replay.
    const replayed = await projection.evaluate(async () => {
      let unsubscribe = (): void => {}
      let timer = 0
      try {
        return await new Promise((resolve, reject) => {
          timer = window.setTimeout(() => reject(new Error('État de projection perdu pour un abonnement tardif')), 5000)
          unsubscribe = window.api.projection.onUpdate(payload => {
            window.clearTimeout(timer)
            resolve(payload)
          })
        })
      } finally { window.clearTimeout(timer); unsubscribe() }
    })
    expect(replayed).toMatchObject({ kind: 'image', src: composition.src, label: 'Composition' })
    // Recreating the renderer must replay the same state as opening the output;
    // the operator must not need to project the content a second time.
    await projection.reload()
    await expect(projection.locator('img.pmedia')).toBeVisible()
    await expect(projection.locator('img.pmedia')).toHaveAttribute('src', composition.src)
    await expect.poll(() => projection.locator('img.pmedia').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(1280)
  } finally {
    if (application) await application.close()
    await new Promise<void>(resolve => server.close(() => resolve()))
    rmSync(temporary, { recursive: true, force: true })
  }
})
