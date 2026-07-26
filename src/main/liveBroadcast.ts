import { createServer, type Server } from 'http'
import { networkInterfaces } from 'os'
import { randomBytes, randomUUID } from 'crypto'

export interface BroadcastOffer { id: string; sdp: string; type: 'offer' }
export interface BroadcastAnswer { sdp: string; type: 'answer' }
export interface BroadcastSession { url: string; token: string }

interface PendingOffer extends BroadcastOffer {
  createdAt: number
  answer?: BroadcastAnswer
}

let server: Server | null = null
let session: BroadcastSession | null = null
const offers = new Map<string, PendingOffer>()

function localAddress(): string {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address
    }
  }
  return '127.0.0.1'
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
async function start(){try{const pc=new RTCPeerConnection();pc.addTransceiver('video',{direction:'recvonly'});pc.addTransceiver('audio',{direction:'recvonly'});pc.ontrack=e=>{video.srcObject=e.streams[0];empty.hidden=true;video.hidden=false;status.textContent='EN DIRECT';status.className='status on'};pc.onconnectionstatechange=()=>{if(['failed','closed','disconnected'].includes(pc.connectionState)){status.textContent='Diffusion interrompue';status.className='status'}};await pc.setLocalDescription(await pc.createOffer());await waitIce(pc);const created=await fetch('/api/offer?token=${token}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pc.localDescription)}).then(r=>r.json());for(let i=0;i<60;i++){const res=await fetch('/api/answer/'+created.id+'?token=${token}',{cache:'no-store'});if(res.status===200){await pc.setRemoteDescription(await res.json());return}await new Promise(r=>setTimeout(r,500))}throw new Error('Délai dépassé')}catch(e){video.hidden=true;empty.hidden=false;status.textContent='En attente de la régie';setTimeout(start,2500)}}start();`
}

export async function startBroadcastServer(): Promise<BroadcastSession> {
  if (server && session) return session
  offers.clear()
  const token = randomBytes(12).toString('hex')
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.searchParams.get('token') !== token && url.pathname !== `/${token}`) return sendJson(res, 403, { error: 'Accès refusé' })
    if (req.method === 'GET' && url.pathname === `/${token}`) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(viewerHtml(token)); return
    }
    if (req.method === 'GET' && url.pathname === '/viewer.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(viewerJs(token)); return
    }
    if (req.method === 'POST' && url.pathname === '/api/offer') {
      let raw = ''; req.on('data', (chunk) => { raw += chunk }); req.on('end', () => {
        try { const body = JSON.parse(raw) as { sdp: string; type: 'offer' }; const id = randomUUID(); offers.set(id, { id, sdp: body.sdp, type: 'offer', createdAt: Date.now() }); sendJson(res, 201, { id }) } catch { sendJson(res, 400, { error: 'Offre invalide' }) }
      }); return
    }
    const answerMatch = url.pathname.match(/^\/api\/answer\/([\w-]+)$/)
    if (req.method === 'GET' && answerMatch) {
      const answer = offers.get(answerMatch[1])?.answer
      if (answer) return sendJson(res, 200, answer)
      res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return
    }
    sendJson(res, 404, { error: 'Introuvable' })
  })
  await new Promise<void>((resolve, reject) => { server!.once('error', reject); server!.listen(0, '0.0.0.0', resolve) })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  session = { token, url: `http://${localAddress()}:${port}/${token}` }
  return session
}

export async function stopBroadcastServer(): Promise<void> {
  const current = server
  server = null; session = null; offers.clear()
  if (current) await new Promise<void>((resolve) => current.close(() => resolve()))
}

export function takeBroadcastOffers(): BroadcastOffer[] {
  const now = Date.now()
  for (const [id, offer] of offers) if (now - offer.createdAt > 120_000) offers.delete(id)
  return [...offers.values()].filter((offer) => !offer.answer).map(({ id, sdp, type }) => ({ id, sdp, type }))
}

export function answerBroadcastOffer(id: string, answer: BroadcastAnswer): boolean {
  const offer = offers.get(id)
  if (!offer) return false
  offer.answer = answer
  return true
}
