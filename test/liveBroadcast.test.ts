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
})
