import { request } from 'http'
import { afterEach, describe, expect, it } from 'vitest'
import { answerBroadcastOffer, startBroadcastServer, stopBroadcastServer, takeBroadcastOffers } from '../src/main/liveBroadcast'

describe('serveur de diffusion navigateur', () => {
  afterEach(async () => stopBroadcastServer())

  it('sert la page protégée et relaie offre puis réponse WebRTC', async () => {
    const session = await startBroadcastServer()
    const localUrl = session.url.replace(/\/\/[^:/]+:/, '//127.0.0.1:')

    const page = await fetch(localUrl)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('ImpactParole Live')

    const base = new URL(localUrl)
    const created = await fetch(`${base.origin}/api/offer?token=${session.token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'offer', sdp: 'viewer-offer' })
    }).then((response) => response.json()) as { id: string }

    expect(takeBroadcastOffers()).toContainEqual({ id: created.id, type: 'offer', sdp: 'viewer-offer' })
    expect(answerBroadcastOffer(created.id, { type: 'answer', sdp: 'operator-answer' })).toBe(true)

    const answer = await fetch(`${base.origin}/api/answer/${created.id}?token=${session.token}`)
    expect(await answer.json()).toEqual({ type: 'answer', sdp: 'operator-answer' })
  })

  it('refuse une offre trop volumineuse ou invalide sans faire tomber le serveur', async () => {
    const session = await startBroadcastServer()
    const base = new URL(session.url.replace(/\/\/[^:/]+:/, '//127.0.0.1:'))
    const post = (body: string) => fetch(`${base.origin}/api/offer?token=${session.token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    })

    const tooLarge = await post(JSON.stringify({ type: 'offer', sdp: 'x'.repeat(70 * 1024) }))
    expect(tooLarge.status).toBe(413)
    expect((await post('null')).status).toBe(400)
    expect((await post(JSON.stringify({ type: 'offer' }))).status).toBe(400)
    expect(takeBroadcastOffers()).toEqual([])

    const slashes = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: base.port, path: '//' }, (res) => { res.resume(); resolve(res.statusCode ?? 0) })
      req.on('error', reject)
      req.end()
    })
    expect(slashes).toBe(400)
    expect((await post(JSON.stringify({ type: 'offer', sdp: 'ok' }))).status).toBe(201)
  })

  it('plafonne les offres en attente de réponse', async () => {
    const session = await startBroadcastServer()
    const base = new URL(session.url.replace(/\/\/[^:/]+:/, '//127.0.0.1:'))
    const post = () => fetch(`${base.origin}/api/offer?token=${session.token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'offer', sdp: 'viewer-offer' })
    })
    for (let index = 0; index < 50; index++) expect((await post()).status).toBe(201)
    expect((await post()).status).toBe(503)
    const [first] = takeBroadcastOffers()
    answerBroadcastOffer(first.id, { type: 'answer', sdp: 'operator-answer' })
    expect((await post()).status).toBe(201)
  })

  it('partage un démarrage concurrent et l\'arrêt ferme bien l\'unique serveur', async () => {
    const [first, second] = await Promise.all([startBroadcastServer(), startBroadcastServer()])
    expect(second).toBe(first)
    const localUrl = first.url.replace(/\/\/[^:/]+:/, '//127.0.0.1:')
    expect((await fetch(localUrl)).status).toBe(200)
    await stopBroadcastServer()
    await expect(fetch(localUrl)).rejects.toThrow()
  })

  it('attend un démarrage en cours avant d\'arrêter', async () => {
    const starting = startBroadcastServer()
    await stopBroadcastServer()
    const session = await starting
    await expect(fetch(session.url.replace(/\/\/[^:/]+:/, '//127.0.0.1:'))).rejects.toThrow()
  })
})
