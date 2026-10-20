import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { request, type ClientRequest } from 'http'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  adjustPollVote,
  closePollServerSession,
  deleteCurrentPollArchive,
  getPollServerState,
  pollExportContent,
  reopenPollServerSession,
  resetPollVotes,
  startPollServer,
  stopPollServer
} from '../src/main/pollServer'

let archiveDir = ''

function loopback(publicUrl: string): URL {
  const url = new URL(publicUrl)
  url.hostname = '127.0.0.1'
  return url
}

function apiUrl(participantUrl: string, endpoint: 'poll' | 'vote'): string {
  const url = loopback(participantUrl)
  const token = url.pathname.split('/').at(-1)
  return `${url.origin}/api/${endpoint}/${token}`
}

const twoOptions = (question = 'Votre choix ?') => ({
  question,
  options: [
    { id: 1, label: 'A', votes: 0 },
    { id: 2, label: 'B', votes: 0 }
  ]
})

interface RawResponse { status: number; body: string }

/** Requête HTTP brute : contrôle du chemin, des en-têtes et du moment où le corps est envoyé. */
function rawRequest(target: string, options: { method?: string; path?: string; headers?: Record<string, string | number>; body?: string } = {}): {
  req: ClientRequest
  response: Promise<RawResponse>
} {
  const url = loopback(target)
  const req = request({
    host: url.hostname,
    port: url.port,
    method: options.method ?? 'GET',
    path: options.path ?? `${url.pathname}${url.search}`,
    headers: options.headers
  })
  const response = new Promise<RawResponse>((resolve, reject) => {
    req.on('response', (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
    })
    req.on('error', reject)
  })
  if (options.body != null) req.end(options.body)
  return { req, response }
}

function postVote(voteUrl: string, body: string, headers: Record<string, string> = {}): Promise<RawResponse> {
  return rawRequest(voteUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers },
    body
  }).response
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

beforeEach(() => {
  archiveDir = mkdtempSync(join(tmpdir(), 'impactparole-poll-'))
})

afterEach(async () => {
  await stopPollServer(false)
  if (archiveDir && existsSync(archiveDir)) rmSync(archiveDir, { recursive: true, force: true })
})

describe('serveur local de sondage', () => {
  it('sert la page participant et conserve le sondage courant si le suivant est invalide', async () => {
    const state = await startPollServer({
      question: 'Quel atelier choisir ?',
      options: [
        { id: 1, label: 'Audio', votes: 0 },
        { id: 2, label: 'Vidéo', votes: 0 }
      ]
    }, archiveDir)

    const response = await fetch(loopback(state.url!).toString())
    expect(response.status).toBe(200)
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(await response.text()).toContain('Vote anonyme')
    expect(await (await fetch(apiUrl(state.url!, 'poll'))).json()).toMatchObject({
      question: 'Quel atelier choisir ?'
    })

    await expect(startPollServer({
      question: '',
      options: [{ id: 1, label: 'Seule', votes: 0 }]
    }, archiveDir)).rejects.toThrow('question')
    expect(getPollServerState()).toMatchObject({ active: true, question: 'Quel atelier choisir ?' })
  })

  it('accepte un vote anonyme puis bloque un second vote avec le même cookie', async () => {
    const state = await startPollServer({
      question: 'Votre choix ?',
      options: [
        { id: 1, label: 'A', votes: 0 },
        { id: 2, label: 'B', votes: 0 }
      ]
    }, archiveDir)
    const voteUrl = apiUrl(state.url!, 'vote')

    const first = await fetch(voteUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionId: 2 })
    })
    expect(first.status).toBe(200)
    const cookie = first.headers.get('set-cookie')
    expect(cookie).toContain('ipl_voter=')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')

    const duplicate = await fetch(voteUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie!.split(';')[0]
      },
      body: JSON.stringify({ optionId: 1 })
    })
    expect(duplicate.status).toBe(409)
    expect(getPollServerState()).toMatchObject({
      total: 1,
      options: [
        { id: 1, votes: 0 },
        { id: 2, votes: 1 }
      ]
    })
  })

  it('synchronise les corrections opérateur, le reset et la fermeture', async () => {
    const state = await startPollServer({
      question: 'Une réponse ?',
      options: [
        { id: 4, label: 'Oui', votes: 1 },
        { id: 4, label: 'Non', votes: 0 }
      ]
    }, archiveDir)
    expect(state.options.map((option) => option.id)).toEqual([1, 2])

    expect(adjustPollVote(1, -9).options[0].votes).toBe(0)
    expect(adjustPollVote(2, Number.NaN).options[1].votes).toBe(0)
    expect(adjustPollVote(2, 2.8).options[1].votes).toBe(2)
    expect(resetPollVotes().total).toBe(0)

    const closed = closePollServerSession()
    expect(closed).toMatchObject({ active: true, open: false, total: 0 })
    expect(closed.archivePath).toBeTruthy()

    const participantState = await fetch(apiUrl(state.url!, 'poll'))
    expect(participantState.status).toBe(200)
    expect(await participantState.json()).toMatchObject({ active: true, open: false })
  })

  it('archive et exporte uniquement les résultats agrégés', async () => {
    await startPollServer({
      question: 'Choisir "A" ou B ?',
      options: [
        { id: 1, label: 'A, prioritaire', votes: 3 },
        { id: 2, label: 'B', votes: 2 }
      ]
    }, archiveDir)

    const json = pollExportContent('json')
    const csv = pollExportContent('csv')
    expect(JSON.parse(json.content)).toMatchObject({ total: 5, anonymous: true })
    expect(csv.content).toContain('"Choisir ""A"" ou B ?"')
    expect(csv.content).toContain('"A, prioritaire"')

    const closed = closePollServerSession()
    const archive = readFileSync(closed.archivePath!, 'utf8')
    expect(JSON.parse(archive)).toMatchObject({ total: 5, anonymous: true })
    expect(archive).not.toContain('ipl_voter')
    expect(archive).not.toContain('voterId')

    const archivePath = closed.archivePath!
    expect(deleteCurrentPollArchive().archivePath).toBeUndefined()
    expect(existsSync(archivePath)).toBe(false)
    await stopPollServer()
    expect(existsSync(archivePath)).toBe(false)
  })

  it('répond 400 sans planter à un cookie mal encodé, à une cible « // » et à un corps non objet', async () => {
    const state = await startPollServer(twoOptions(), archiveDir)
    const voteUrl = apiUrl(state.url!, 'vote')

    const malformed = await postVote(voteUrl, JSON.stringify({ optionId: 1 }), { Cookie: 'ipl_voter=%E0%A4%A' })
    expect(malformed.status).toBe(400)
    expect(JSON.parse(malformed.body)).toEqual({ message: 'Requête invalide.' })

    const slashes = await rawRequest(state.url!, { path: '//', body: '' }).response
    expect([400, 404]).toContain(slashes.status)

    for (const body of ['null', '[1]', '"texte"', '{']) {
      const invalid = await postVote(voteUrl, body)
      expect(invalid.status).toBe(400)
      expect(JSON.parse(invalid.body)).toEqual({ message: 'JSON invalide.' })
    }

    const tooLarge = await postVote(voteUrl, JSON.stringify({ optionId: 1, padding: 'x'.repeat(20_000) }))
    expect(tooLarge.status).toBe(413)
    expect(getPollServerState().total).toBe(0)

    // Le serveur reste pleinement utilisable après ces requêtes.
    expect((await postVote(voteUrl, JSON.stringify({ optionId: 1 }))).status).toBe(200)
    expect(getPollServerState().total).toBe(1)
  })

  it('refuse un vote dont le corps arrive après la fermeture, sans changer les compteurs', async () => {
    const state = await startPollServer(twoOptions(), archiveDir)
    const body = JSON.stringify({ optionId: 2 })
    const { req, response } = rawRequest(apiUrl(state.url!, 'vote'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
    })
    req.flushHeaders()
    await wait(100)
    const closed = closePollServerSession()
    req.end(body)

    const result = await response
    expect(result.status).toBe(409)
    expect(JSON.parse(result.body)).toEqual({ message: 'Ce sondage est fermé.' })
    expect(getPollServerState()).toMatchObject({ open: false, total: 0 })
    expect(JSON.parse(readFileSync(closed.archivePath!, 'utf8'))).toMatchObject({ total: 0 })
  })

  it('rouvre la même session : même lien et un votant déjà enregistré reste bloqué', async () => {
    const state = await startPollServer(twoOptions(), archiveDir)
    const voteUrl = apiUrl(state.url!, 'vote')
    const first = await fetch(voteUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionId: 1 })
    })
    const cookie = first.headers.get('set-cookie')!.split(';')[0]
    const closed = closePollServerSession()
    expect(closed.archivePath).toBeTruthy()

    const reopened = reopenPollServerSession()
    expect(reopened).toMatchObject({ active: true, open: true, url: state.url, total: 1 })
    expect(reopened.archivePath).toBeUndefined()

    const duplicate = await postVote(voteUrl, JSON.stringify({ optionId: 2 }), { Cookie: cookie })
    expect(duplicate.status).toBe(409)
    expect((await postVote(voteUrl, JSON.stringify({ optionId: 2 }))).status).toBe(200)
    expect(getPollServerState()).toMatchObject({
      total: 2,
      options: [{ id: 1, votes: 1 }, { id: 2, votes: 1 }]
    })

    // L'archive est réécrite sous le même nom avec les résultats complets.
    const archivePath = closePollServerSession().archivePath!
    expect(archivePath).toBe(closed.archivePath)
    expect(JSON.parse(readFileSync(archivePath, 'utf8'))).toMatchObject({ total: 2 })
    await stopPollServer(false)
    expect(reopenPollServerSession()).toMatchObject({ active: false })
  })

  it('envoie un état final aux pages ouvertes puis s\'arrête même avec une requête en cours', async () => {
    const state = await startPollServer(twoOptions(), archiveDir)
    const events: string[] = []
    const stream = new Promise<void>((resolve, reject) => {
      const req = request(loopback(state.eventsUrl!), (res) => {
        res.setEncoding('utf8')
        res.on('data', (chunk: string) => { events.push(chunk) })
        res.on('close', () => resolve())
      })
      req.on('error', reject)
      req.end()
    })
    await vi.waitFor(() => expect(events.join('')).toContain('"open":true'))

    // Client lent : en-têtes envoyés, corps jamais terminé.
    const { req: slow, response: slowResponse } = rawRequest(apiUrl(state.url!, 'vote'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': 100 }
    })
    slow.write('{"optionId":')
    void slowResponse.catch(() => undefined)
    await wait(50)

    const startedAt = Date.now()
    await stopPollServer(false)
    expect(Date.now() - startedAt).toBeLessThan(2_000)
    await stream
    expect(events.join('').trim().split('\n\n').at(-1)).toBe('data: {"active":false,"open":false}')
    expect(getPollServerState().active).toBe(false)
  })

  it('arrête le serveur même si l\'archive ne peut pas être écrite', async () => {
    const blocked = join(archiveDir, 'fichier-et-non-dossier')
    writeFileSync(blocked, 'x')
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const state = await startPollServer(twoOptions(), blocked)

    await expect(stopPollServer()).resolves.toBeUndefined()
    expect(error).toHaveBeenCalled()
    expect(getPollServerState().active).toBe(false)
    await expect(fetch(apiUrl(state.url!, 'poll'))).rejects.toThrow()
    error.mockRestore()
  })

  it('sérialise deux démarrages rapprochés : un seul serveur reste à l\'écoute', async () => {
    const [first, second] = await Promise.all([
      startPollServer(twoOptions('Premier ?'), archiveDir),
      startPollServer(twoOptions('Second ?'), archiveDir)
    ])
    expect(getPollServerState()).toMatchObject({ question: 'Second ?', url: second.url })
    await expect(fetch(apiUrl(first.url!, 'poll'))).rejects.toThrow()
    expect((await fetch(apiUrl(second.url!, 'poll'))).status).toBe(200)
  })
})
