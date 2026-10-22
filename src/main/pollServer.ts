import { randomBytes } from 'crypto'
import { mkdirSync, unlinkSync, writeFileSync } from 'fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { join } from 'path'
import type { PollServerOption, PollServerStartRequest, PollServerState } from '../shared/types'
import { HttpError, privateIpv4, readJsonObject } from './lan'

const MAX_BODY_BYTES = 16 * 1024
const MAX_OPTIONS = 8
// Les flux SSE ne servent qu'à rafraîchir les pages : au-delà, le vote reste possible.
const MAX_SSE_CLIENTS = 2_000
// Identifiants émis par ce serveur (base64url) : tout autre cookie vient d'un client forgé.
const VOTER_ID = /^[A-Za-z0-9_-]{8,64}$/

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
// Démarrages et arrêts sont enchaînés : deux appels rapprochés ne créent jamais deux serveurs.
let lifecycle: Promise<unknown> = Promise.resolve()

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = lifecycle.then(task, task)
  lifecycle = run.catch(() => undefined)
  return run
}

function safeText(value: unknown, maxLength: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength)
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

function cookieValue(req: IncomingMessage, name: string): string | null {
  for (const pair of String(req.headers.cookie ?? '').split(';')) {
    const [key, ...parts] = pair.trim().split('=')
    if (key !== name) continue
    const raw = parts.join('=')
    // Un cookie mal encodé ne doit pas faire lever decodeURIComponent : il sera refusé par VOTER_ID.
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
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
const token=${serializedToken};const q=document.querySelector('#question');const list=document.querySelector('#options');const status=document.querySelector('#status');let last=null;let voted=false;
function message(text,kind=''){status.textContent=text;status.className=kind}
function render(data){last=data;q.textContent=data.question||'Sondage indisponible';list.replaceChildren();for(const option of(data.options||[])){const b=document.createElement('button');b.textContent=option.label;b.disabled=!data.open||voted;b.onclick=()=>vote(option.id);list.append(b)}if(!data.open)message('Ce sondage est fermé.','err');else if(voted)message('Votre vote est enregistré. Merci !','ok');else message('Choisissez une réponse.')}
function ended(){q.textContent='Sondage terminé';list.replaceChildren();message('Ce sondage est terminé. Scannez le nouveau QR code.','err');events.close()}
async function load(){const r=await fetch('/api/poll/'+token,{cache:'no-store'});if(!r.ok)throw new Error('Sondage introuvable');render(await r.json())}
async function vote(optionId){document.querySelectorAll('button').forEach(b=>b.disabled=true);message('Envoi du vote…');try{const r=await fetch('/api/vote/'+token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({optionId})});const data=await r.json().catch(()=>({}));if(r.ok){voted=true;message('Votre vote est enregistré. Merci !','ok');return}if(r.status!==409&&last)render(last);message(data.message||'Vote refusé.','err')}catch{if(last)render(last);message('Connexion perdue. Vérifiez le Wi-Fi puis réessayez.','err')}}
load().catch(e=>message(e.message,'err'));const events=new EventSource('/api/events/'+token);events.onmessage=e=>{const data=JSON.parse(e.data);if(!data.active){ended();return}if(!last||last.open!==data.open)render(data)};
</script></body></html>`
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const parts = url.pathname.split('/').filter(Boolean)
  const token = parts.at(-1)
  // Session capturée une fois : un arrêt ou une fermeture pendant la lecture du corps est revérifié plus bas.
  const current = session
  const valid = !!current && token === current.token

  if (req.method === 'GET' && parts[0] === 'p' && valid) {
    sendHtml(res, participantHtml(current!.token))
    return
  }
  if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'poll' && valid) {
    sendJson(res, 200, publicState())
    return
  }
  if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'events' && valid) {
    if (sseClients.size >= MAX_SSE_CLIENTS) {
      sendJson(res, 503, { message: 'Trop de connexions simultanées.' })
      return
    }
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
    const poll = current!
    if (!poll.open) {
      sendJson(res, 409, { message: 'Ce sondage est fermé.' })
      return
    }
    const existingVoter = cookieValue(req, 'ipl_voter')
    if (existingVoter && !VOTER_ID.test(existingVoter)) {
      sendJson(res, 400, { message: 'Requête invalide.' })
      return
    }
    if (existingVoter && poll.voters.has(existingVoter)) {
      sendJson(res, 409, { message: 'Un vote a déjà été enregistré depuis ce navigateur.' })
      return
    }
    let body: Record<string, unknown>
    try {
      body = await readJsonObject(req, MAX_BODY_BYTES)
    } catch (error) {
      if (error instanceof HttpError) sendJson(res, error.status, { message: error.message })
      else sendJson(res, 400, { message: 'Requête invalide.' })
      return
    }
    // Le sondage a pu être fermé, arrêté ou remplacé pendant la réception du corps.
    if (session !== poll || !poll.open) {
      sendJson(res, 409, { message: 'Ce sondage est fermé.' })
      return
    }
    const optionId = Number(body.optionId)
    const option = poll.options.find((candidate) => candidate.id === optionId)
    if (!option) {
      sendJson(res, 400, { message: 'Option invalide.' })
      return
    }
    const voterId = existingVoter || randomBytes(18).toString('base64url')
    // Deux envois simultanés avec le même cookie : seul le premier est compté.
    if (poll.voters.has(voterId)) {
      sendJson(res, 409, { message: 'Un vote a déjà été enregistré depuis ce navigateur.' })
      return
    }
    poll.voters.add(voterId)
    option.votes += 1
    sendJson(res, 200, { ok: true }, {
      'Set-Cookie': `ipl_voter=${encodeURIComponent(voterId)}; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax`
    })
    broadcast()
    return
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

/** Instantané anonyme des résultats, commun à l'archive (closedAt) et à l'export JSON (exportedAt). */
function resultsSnapshot(state: PollServerState, moment: { closedAt: string } | { exportedAt: string }): string {
  return JSON.stringify({
    question: state.question,
    options: state.options,
    total: state.total,
    startedAt: state.startedAt,
    ...moment,
    anonymous: true
  }, null, 2)
}

function archiveCurrent(): string | undefined {
  if (!session) return undefined
  if (session.archiveSuppressed) return undefined
  if (session.archivePath) return session.archivePath
  mkdirSync(session.archiveDir, { recursive: true })
  const stamp = session.startedAt.replace(/[:.]/g, '-')
  const file = join(session.archiveDir, `${stamp}-${session.token.slice(0, 8)}.json`)
  writeFileSync(file, resultsSnapshot(getPollServerState(), { closedAt: new Date().toISOString() }))
  session.archivePath = file
  return file
}

export function startPollServer(request: PollServerStartRequest, archiveDir: string): Promise<PollServerState> {
  return serialized(async () => {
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

    await stopNow(true)
    const token = randomBytes(24).toString('base64url')
    const httpServer = createServer({
      // Un client lent ou une connexion Wi-Fi instable ne retient pas une requête plus de 15 s
      // (les flux SSE ne sont pas concernés : leur requête GET est complète dès l'ouverture).
      requestTimeout: 15_000,
      headersTimeout: 10_000
    }, (req, res) => {
      route(req, res).catch(() => {
        if (!res.headersSent) sendJson(res, 400, { message: 'Requête invalide.' })
        else res.destroy()
      })
    })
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
  })
}

export function closePollServerSession(): PollServerState {
  if (!session) return emptyState()
  session.open = false
  // Les téléphones apprennent la fermeture avant l'écriture de l'archive : un échec disque ne
  // doit pas leur laisser des boutons de vote actifs alors que le serveur refuse les votes.
  broadcast()
  try {
    archiveCurrent()
  } catch (error) {
    // Disque plein ou dossier en lecture seule : la fermeture aboutit quand même (état sans archivePath).
    console.error('[sondage] archive impossible :', error)
  }
  return getPollServerState()
}

/**
 * Rouvre la collecte du sondage courant sans recréer de session : même lien, même QR code,
 * et les votants déjà enregistrés restent bloqués. L'archive sera réécrite à la prochaine fermeture.
 */
export function reopenPollServerSession(): PollServerState {
  if (!session) return emptyState()
  session.open = true
  session.archivePath = undefined
  session.archiveSuppressed = false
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
  if (format === 'json') return { extension: 'json', content: resultsSnapshot(state, { exportedAt: new Date().toISOString() }) }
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

async function stopNow(archive: boolean): Promise<void> {
  try {
    if (archive) archiveCurrent()
  } catch (error) {
    // Un disque plein ou un dossier en lecture seule ne doit pas laisser le serveur exposé.
    console.error('[sondage] archive impossible :', error)
  } finally {
    session = null
    // Dernier état envoyé aux pages ouvertes : elles affichent « sondage terminé » au lieu de rester figées.
    const last = `data: ${JSON.stringify(publicState())}\n\n`
    for (const client of sseClients) client.end(last)
    sseClients.clear()
  }
  const current = server
  server = null
  if (!current) return
  await new Promise<void>((resolve) => {
    current.close(() => resolve())
    // close() attend chaque connexion active : on coupe aussi les requêtes en cours.
    current.closeAllConnections()
  })
}

export function stopPollServer(archive = true): Promise<void> {
  return serialized(() => stopNow(archive))
}
