import { randomBytes } from 'crypto'
import { mkdirSync, unlinkSync, writeFileSync } from 'fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { networkInterfaces } from 'os'
import { join } from 'path'
import type { PollServerOption, PollServerStartRequest, PollServerState } from '../shared/types'

const MAX_BODY_BYTES = 16 * 1024
const MAX_OPTIONS = 8

interface PollSession {
  token: string
  question: string
  options: PollServerOption[]
  open: boolean
  startedAt: string
  url: string
  eventsUrl: string
  localOnly: boolean
  voters: Set<string>
  archiveDir: string
  archivePath?: string
  archiveSuppressed: boolean
}

let server: Server | null = null
let session: PollSession | null = null
const sseClients = new Set<ServerResponse>()

function safeText(value: unknown, maxLength: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

function privateIpv4(): string | null {
  const candidates = Object.entries(networkInterfaces())
    .flatMap(([name, entries]) => (entries ?? []).map((entry) => ({ name, entry })))
    .filter(({ entry }) => entry.family === 'IPv4' && !entry.internal)
    .filter(({ entry }) => (
      entry.address.startsWith('10.')
      || entry.address.startsWith('192.168.')
      || /^172\.(1[6-9]|2\d|3[01])\./.test(entry.address)
    ))
    .map(({ name, entry }) => {
      const normalized = name.toLowerCase()
      const virtual = /(virtual|vethernet|wsl|docker|vmware|virtualbox|hyper-v|tailscale|zerotier)/.test(normalized)
      const interfaceScore = /(wi-?fi|wlan|wireless)/.test(normalized)
        ? 100
        : /(ethernet|local area|réseau local)/.test(normalized) ? 80 : 40
      const subnetScore = entry.address.startsWith('192.168.') ? 30 : entry.address.startsWith('10.') ? 20 : 10
      return { address: entry.address, score: interfaceScore + subnetScore - (virtual ? 200 : 0) }
    })
    .sort((left, right) => right.score - left.score)
  return candidates[0]?.address ?? null
}

function emptyState(): PollServerState {
  return {
    active: false,
    open: false,
    url: null,
    eventsUrl: null,
    question: '',
    options: [],
    total: 0,
    startedAt: null,
    localOnly: false
  }
}

export function getPollServerState(): PollServerState {
  if (!session) return emptyState()
  return {
    active: true,
    open: session.open,
    url: session.url,
    eventsUrl: session.eventsUrl,
    question: session.question,
    options: session.options.map((option) => ({ ...option })),
    total: session.options.reduce((sum, option) => sum + option.votes, 0),
    startedAt: session.startedAt,
    localOnly: session.localOnly,
    archivePath: session.archivePath
  }
}

function publicState(): object {
  if (!session) return { active: false, open: false }
  return {
    active: true,
    open: session.open,
    question: session.question,
    options: session.options.map(({ id, label }) => ({ id, label }))
  }
}

function sendJson(res: ServerResponse, status: number, value: object, headers: Record<string, string> = {}): void {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  })
  res.end(body)
}

function sendHtml(res: ServerResponse, html: string): void {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
  })
  res.end(html)
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Requête trop volumineuse.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>)
      } catch {
        reject(new Error('JSON invalide.'))
      }
    })
    req.on('error', reject)
  })
}

function cookieValue(req: IncomingMessage, name: string): string | null {
  for (const pair of String(req.headers.cookie ?? '').split(';')) {
    const [key, ...parts] = pair.trim().split('=')
    if (key === name) return decodeURIComponent(parts.join('='))
  }
  return null
}

function broadcast(): void {
  const line = `data: ${JSON.stringify(publicState())}\n\n`
  for (const client of sseClients) {
    if (!client.destroyed) client.write(line)
    else sseClients.delete(client)
  }
}

function participantHtml(token: string): string {
  const serializedToken = JSON.stringify(token).replace(/</g, '\\u003c')
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ImpactParoleLive · Vote</title><style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#090c12;color:#f5f7fb}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:radial-gradient(circle at top,#16345a 0,#090c12 48%)}
main{width:min(560px,100%);padding:28px;border:1px solid #29354a;border-radius:20px;background:#101620;box-shadow:0 20px 70px #0008}
.brand{display:flex;align-items:center;gap:10px;color:#8bbcff;font-weight:750}.dot{width:12px;height:12px;border-radius:50%;background:#2ce1b8;box-shadow:0 0 0 5px #2ce1b822}
h1{font-size:clamp(24px,7vw,38px);line-height:1.12;margin:28px 0 22px}
#options{display:grid;gap:12px}button{width:100%;min-height:56px;padding:14px 16px;border:1px solid #33445e;border-radius:12px;background:#172131;color:#fff;font:650 17px/1.25 inherit;text-align:left;cursor:pointer}
button:hover,button:focus-visible{border-color:#4d95ff;background:#1b2c46;outline:3px solid #4d95ff33}button:disabled{cursor:not-allowed;opacity:.55}
#status{min-height:48px;margin-top:18px;padding:12px 14px;border-radius:10px;background:#0b1018;color:#aebbd0;line-height:1.4}
#status.ok{color:#2ce1b8;border:1px solid #2ce1b844}#status.err{color:#ff8d87;border:1px solid #ff625844}
small{display:block;margin-top:20px;color:#8190a8;line-height:1.45}
</style></head><body><main>
<div class="brand"><span class="dot"></span> ImpactParoleLive</div>
<h1 id="question">Chargement…</h1><div id="options"></div>
<div id="status" role="status" aria-live="polite">Choisissez une réponse.</div>
<small>Vote anonyme : un identifiant aléatoire est conservé dans ce navigateur uniquement pour empêcher un second vote.</small>
</main><script>
const token=${serializedToken};const q=document.querySelector('#question');const list=document.querySelector('#options');const status=document.querySelector('#status');
function message(text,kind=''){status.textContent=text;status.className=kind}
function render(data){q.textContent=data.question||'Sondage indisponible';list.replaceChildren();for(const option of(data.options||[])){const b=document.createElement('button');b.textContent=option.label;b.disabled=!data.open;b.onclick=()=>vote(option.id,b);list.append(b)}if(!data.open)message('Ce sondage est fermé.','err')}
async function load(){const r=await fetch('/api/poll/'+token,{cache:'no-store'});if(!r.ok)throw new Error('Sondage introuvable');render(await r.json())}
async function vote(optionId,button){document.querySelectorAll('button').forEach(b=>b.disabled=true);message('Envoi du vote…');const r=await fetch('/api/vote/'+token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({optionId})});const data=await r.json().catch(()=>({}));if(r.ok)message('Votre vote est enregistré. Merci !','ok');else{message(data.message||'Vote refusé.','err');if(r.status!==409)button.disabled=false}}
load().catch(e=>message(e.message,'err'));const events=new EventSource('/api/events/'+token);events.onmessage=e=>{const data=JSON.parse(e.data);if(!data.open)render(data)};
</script></body></html>`
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const parts = url.pathname.split('/').filter(Boolean)
  const token = parts.at(-1)
  const valid = !!session && token === session.token

  if (req.method === 'GET' && parts[0] === 'p' && valid) {
    sendHtml(res, participantHtml(session!.token))
    return
  }
  if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'poll' && valid) {
    sendJson(res, 200, publicState())
    return
  }
  if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'events' && valid) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive'
    })
    res.write(`data: ${JSON.stringify(publicState())}\n\n`)
    sseClients.add(res)
    req.on('close', () => sseClients.delete(res))
    return
  }
  if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'vote' && valid) {
    if (!session!.open) {
      sendJson(res, 409, { message: 'Ce sondage est fermé.' })
      return
    }
    const existingVoter = cookieValue(req, 'ipl_voter')
    if (existingVoter && session!.voters.has(existingVoter)) {
      sendJson(res, 409, { message: 'Un vote a déjà été enregistré depuis ce navigateur.' })
      return
    }
    try {
      const body = await readJson(req)
      const optionId = Number(body.optionId)
      const option = session!.options.find((candidate) => candidate.id === optionId)
      if (!option) {
        sendJson(res, 400, { message: 'Option invalide.' })
        return
      }
      const voterId = existingVoter || randomBytes(18).toString('base64url')
      session!.voters.add(voterId)
      option.votes += 1
      sendJson(res, 200, { ok: true }, {
        'Set-Cookie': `ipl_voter=${encodeURIComponent(voterId)}; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax`
      })
      broadcast()
      return
    } catch (error) {
      sendJson(res, 400, { message: (error as Error).message })
      return
    }
  }
  sendJson(res, 404, { message: 'Ressource introuvable.' })
}

function listen(httpServer: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    httpServer.once('error', reject)
    httpServer.listen(0, '0.0.0.0', () => {
      const address = httpServer.address()
      if (!address || typeof address === 'string') reject(new Error('Port de vote indisponible.'))
      else resolve(address.port)
    })
  })
}

function archiveCurrent(): string | undefined {
  if (!session) return undefined
  if (session.archiveSuppressed) return undefined
  if (session.archivePath) return session.archivePath
  mkdirSync(session.archiveDir, { recursive: true })
  const stamp = session.startedAt.replace(/[:.]/g, '-')
  const file = join(session.archiveDir, `${stamp}-${session.token.slice(0, 8)}.json`)
  const state = getPollServerState()
  writeFileSync(file, JSON.stringify({
    question: state.question,
    options: state.options,
    total: state.total,
    startedAt: state.startedAt,
    closedAt: new Date().toISOString(),
    anonymous: true
  }, null, 2))
  session.archivePath = file
  return file
}

export async function startPollServer(request: PollServerStartRequest, archiveDir: string): Promise<PollServerState> {
  const question = safeText(request.question, 300)
  const options = request.options
    .slice(0, MAX_OPTIONS)
    .map((option, index) => ({
      id: Number.isFinite(option.id) ? Math.trunc(option.id) : index + 1,
      label: safeText(option.label, 160),
      votes: Math.max(0, Math.trunc(Number(option.votes) || 0))
    }))
    .filter((option) => option.label)
  if (!question) throw new Error('La question du sondage est vide.')
  if (options.length < 2) throw new Error('Le sondage doit contenir au moins deux options.')
  if (new Set(options.map((option) => option.id)).size !== options.length) {
    options.forEach((option, index) => { option.id = index + 1 })
  }

  await stopPollServer()
  const token = randomBytes(24).toString('base64url')
  const httpServer = createServer((req, res) => { void route(req, res) })
  const port = await listen(httpServer)
  const lanAddress = privateIpv4()
  const host = lanAddress ?? '127.0.0.1'
  const base = `http://${host}:${port}`
  server = httpServer
  session = {
    token,
    question,
    options,
    open: true,
    startedAt: new Date().toISOString(),
    url: `${base}/p/${token}`,
    eventsUrl: `${base}/api/events/${token}`,
    localOnly: !lanAddress,
    voters: new Set(),
    archiveDir,
    archiveSuppressed: false
  }
  return getPollServerState()
}

export function closePollServerSession(): PollServerState {
  if (!session) return emptyState()
  session.open = false
  archiveCurrent()
  broadcast()
  return getPollServerState()
}

export function adjustPollVote(optionId: number, delta: number): PollServerState {
  if (!session) return emptyState()
  const option = session.options.find((candidate) => candidate.id === optionId)
  const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0
  if (option) option.votes = Math.max(0, option.votes + safeDelta)
  session.archivePath = undefined
  session.archiveSuppressed = false
  broadcast()
  return getPollServerState()
}

export function resetPollVotes(): PollServerState {
  if (!session) return emptyState()
  session.options.forEach((option) => { option.votes = 0 })
  session.voters.clear()
  session.archivePath = undefined
  session.archiveSuppressed = false
  broadcast()
  return getPollServerState()
}

export function pollExportContent(format: 'json' | 'csv'): { content: string; extension: 'json' | 'csv' } {
  const state = getPollServerState()
  if (!state.active) throw new Error('Aucun sondage participant actif.')
  if (format === 'json') {
    return {
      extension: 'json',
      content: JSON.stringify({
        question: state.question,
        options: state.options,
        total: state.total,
        startedAt: state.startedAt,
        exportedAt: new Date().toISOString(),
        anonymous: true
      }, null, 2)
    }
  }
  const quote = (value: unknown): string => `"${String(value ?? '').replace(/"/g, '""')}"`
  const rows = [
    ['question', 'option', 'votes'],
    ...state.options.map((option) => [state.question, option.label, String(option.votes)])
  ]
  return {
    extension: 'csv',
    content: rows.map((row) => row.map(quote).join(',')).join('\r\n')
  }
}

export function deleteCurrentPollArchive(): PollServerState {
  if (!session?.archivePath) return getPollServerState()
  try {
    unlinkSync(session.archivePath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  session.archivePath = undefined
  session.archiveSuppressed = true
  return getPollServerState()
}

export async function stopPollServer(archive = true): Promise<void> {
  if (archive) archiveCurrent()
  session = null
  for (const client of sseClients) client.end()
  sseClients.clear()
  const current = server
  server = null
  if (!current) return
  await new Promise<void>((resolve) => current.close(() => resolve()))
}
