import { createServer, type Server } from 'http'
import { randomBytes, randomUUID } from 'crypto'
import { HttpError, privateIpv4, readJsonObject } from './lan'

export interface BroadcastOffer { id: string; sdp: string; type: 'offer' }
export interface BroadcastAnswer { sdp: string; type: 'answer' }
export interface BroadcastSession { url: string; token: string }

interface PendingOffer extends BroadcastOffer {
  createdAt: number
  answer?: BroadcastAnswer
}

// Une offre SDP pèse quelques Ko : 64 Ko laissent une large marge sans exposer la mémoire.
const MAX_OFFER_BYTES = 64 * 1024
const MAX_PENDING_OFFERS = 50
const OFFER_TTL_MS = 120_000

let server: Server | null = null
let session: BroadcastSession | null = null
// Démarrage en cours partagé : deux appels rapprochés ne créent jamais deux serveurs.
let starting: Promise<BroadcastSession> | null = null
const offers = new Map<string, PendingOffer>()

function pruneOffers(now = Date.now()): void {
  for (const [id, offer] of offers) if (now - offer.createdAt > OFFER_TTL_MS) offers.delete(id)
}

function sendJson(res: import('http').ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(value))
}

function viewerHtml(token: string): string {
  return `<!doctype html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ImpactParole Live</title><style>
  *{box-sizing:border-box}body{margin:0;background:#080b12;color:#eef2fb;font-family:system-ui,sans-serif;min-height:100vh;display:grid;place-items:center}.shell{width:min(1200px,100%);padding:18px}.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.brand{font-weight:750}.status{color:#9aa4b8;font-size:14px}.status.on{color:#22e0ad}video{display:block;width:100%;max-height:calc(100vh - 90px);background:#020307;border:1px solid #242a39;border-radius:14px;box-shadow:0 20px 70px #0008}.empty{aspect-ratio:16/9;display:grid;place-items:center;border:1px dashed #30384a;border-radius:14px;color:#7f899e}button{border:1px solid #3d8bff;background:#3d8bff;color:#071426;border-radius:9px;padding:9px 14px;font-weight:700;cursor:pointer}</style></head><body><main class="shell"><div class="top"><span class="brand">ImpactParole Live</span><span id="status" class="status">Connexion…</span></div><video id="video" autoplay playsinline controls></video><div id="empty" class="empty" hidden>La diffusion va commencer…</div></main><script src="/viewer.js?token=${token}"></script></body></html>`
}

function viewerJs(token: string): string {
  return `const status=document.querySelector('#status'),video=document.querySelector('#video'),empty=document.querySelector('#empty');
const waitIce=pc=>pc.iceGatheringState==='complete'?Promise.resolve():new Promise(r=>pc.addEventListener('icegatheringstatechange',()=>pc.iceGatheringState==='complete'&&r(),{once:false}));
async function start(){try{const pc=new RTCPeerConnection();pc.addTransceiver('video',{direction:'recvonly'});pc.addTransceiver('audio',{direction:'recvonly'});pc.ontrack=e=>{video.srcObject=e.streams[0];empty.hidden=true;video.hidden=false;status.textContent='EN DIRECT';status.className='status on'};pc.onconnectionstatechange=()=>{if(['failed','closed','disconnected'].includes(pc.connectionState)){status.textContent='Diffusion interrompue';status.className='status'}};await pc.setLocalDescription(await pc.createOffer());await waitIce(pc);const offer=await fetch('/api/offer?token=${token}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pc.localDescription)});if(!offer.ok)throw new Error('Offre refusée');const created=await offer.json();for(let i=0;i<60;i++){const res=await fetch('/api/answer/'+created.id+'?token=${token}',{cache:'no-store'});if(res.status===200){await pc.setRemoteDescription(await res.json());return}await new Promise(r=>setTimeout(r,500))}throw new Error('Délai dépassé')}catch(e){video.hidden=true;empty.hidden=false;status.textContent='En attente de la régie';setTimeout(start,2500)}}start();`
}

export function startBroadcastServer(): Promise<BroadcastSession> {
  if (server && session) return Promise.resolve(session)
  starting ??= launch().finally(() => { starting = null })
  return starting
}

async function launch(): Promise<BroadcastSession> {
  offers.clear()
  const token = randomBytes(12).toString('hex')
  const httpServer = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
    let url: URL
    // Une cible mal formée (« // ») ferait lever URL dans le gestionnaire, donc dans le processus principal.
    try { url = new URL(req.url ?? '/', 'http://localhost') } catch { return sendJson(res, 400, { error: 'Requête invalide' }) }
    if (url.searchParams.get('token') !== token && url.pathname !== `/${token}`) return sendJson(res, 403, { error: 'Accès refusé' })
    if (req.method === 'GET' && url.pathname === `/${token}`) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(viewerHtml(token)); return
    }
    if (req.method === 'GET' && url.pathname === '/viewer.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(viewerJs(token)); return
    }
    if (req.method === 'POST' && url.pathname === '/api/offer') {
      readJsonObject(req, MAX_OFFER_BYTES).then((body) => {
        if (typeof body.sdp !== 'string' || !body.sdp) return sendJson(res, 400, { error: 'Offre invalide' })
        pruneOffers()
        if ([...offers.values()].filter((offer) => !offer.answer).length >= MAX_PENDING_OFFERS) {
          return sendJson(res, 503, { error: 'Trop de connexions en attente' })
        }
        const id = randomUUID()
        offers.set(id, { id, sdp: body.sdp, type: 'offer', createdAt: Date.now() })
        sendJson(res, 201, { id })
      }, (error) => {
        if (error instanceof HttpError && error.status === 413) sendJson(res, 413, { error: 'Offre trop volumineuse' })
        else sendJson(res, 400, { error: 'Offre invalide' })
      })
      return
    }
    const answerMatch = url.pathname.match(/^\/api\/answer\/([\w-]+)$/)
    if (req.method === 'GET' && answerMatch) {
      const answer = offers.get(answerMatch[1])?.answer
      if (answer) return sendJson(res, 200, answer)
      res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return
    }
    sendJson(res, 404, { error: 'Introuvable' })
  })
  await new Promise<void>((resolve, reject) => { httpServer.once('error', reject); httpServer.listen(0, '0.0.0.0', resolve) })
  const address = httpServer.address()
  const port = typeof address === 'object' && address ? address.port : 0
  server = httpServer
  // Même choix d'adresse que le serveur de sondage : jamais l'adaptateur WSL/Hyper-V.
  session = { token, url: `http://${privateIpv4() ?? '127.0.0.1'}:${port}/${token}` }
  return session
}

export async function stopBroadcastServer(): Promise<void> {
  if (starting) await starting.catch(() => undefined)
  const current = server
  server = null; session = null; offers.clear()
  if (current) {
    await new Promise<void>((resolve) => {
      current.close(() => resolve())
      current.closeAllConnections()
    })
  }
}

export function takeBroadcastOffers(): BroadcastOffer[] {
  pruneOffers()
  return [...offers.values()].filter((offer) => !offer.answer).map(({ id, sdp, type }) => ({ id, sdp, type }))
}

export function answerBroadcastOffer(id: string, answer: BroadcastAnswer): boolean {
  const offer = offers.get(id)
  if (!offer) return false
  offer.answer = answer
  return true
}
