import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  adjustPollVote,
  closePollServerSession,
  deleteCurrentPollArchive,
  getPollServerState,
  pollExportContent,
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
})
