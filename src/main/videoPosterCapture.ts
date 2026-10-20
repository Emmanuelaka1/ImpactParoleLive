import { BrowserWindow, nativeImage, session, type Session } from 'electron'
import { randomUUID } from 'node:crypto'
import { serveFile } from './media'
import { videoSource } from './mediaPosters'

const ORIGIN = 'media://poster-capture'
const documents = new Set<string>()
const sources = new Map<string, string>()
let captureSession: Session | undefined
const CAPTURE_SCRIPT = `(async () => {
  const video = document.querySelector('video');
  const wait = (name) => new Promise((resolve, reject) => {
    const failed = () => { video.removeEventListener(name, done); reject(new Error('Video decode failed: ' + video.error?.code + ' ' + video.error?.message)); };
    const done = () => { video.removeEventListener('error', failed); resolve(); };
    video.addEventListener(name, done, { once: true });
    video.addEventListener('error', failed, { once: true });
  });
  const metadata = wait('loadedmetadata');
  video.src = '__POSTER_SOURCE__';
  video.load();
  await metadata;
  const target = Number.isFinite(video.duration) ? Math.min(1, video.duration / 4) : 0;
  if (target > 0) { const sought = wait('seeked'); video.currentTime = target; await sought; }
  if (video.readyState < 2) await wait('loadeddata');
  if (!video.videoWidth || !video.videoHeight) throw new Error('No video frame');
  const scale = Math.min(640 / video.videoWidth, 360 / video.videoHeight, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  const result = canvas.toDataURL('image/png');
  video.removeAttribute('src'); video.load();
  return result;
})()`

function isolatedSession(): Session {
  if (captureSession) return captureSession
  const isolated = session.fromPartition('video-poster-capture', { cache: false })
  isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  isolated.setPermissionCheckHandler(() => false)
  isolated.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !documents.has(details.url) && !sources.has(details.url) }))
  isolated.protocol.handle('media', (request) => {
    if (documents.has(request.url)) return new Response('<!doctype html><title>Video thumbnail</title><video muted playsinline preload="auto"></video>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; media-src 'self'" }
    })
    const source = sources.get(request.url)
    if (source) {
      try { return serveFile(source, request.headers.get('Range')) }
      catch { return new Response('Not found', { status: 404 }) }
    }
    return new Response('Not found', { status: 404 })
  })
  captureSession = isolated
  return isolated
}

/** Chromium embarqué décode un seul fichier local dans une session sans accès réseau ni preload. */
export async function captureVideoPoster(path: string, signal: AbortSignal): Promise<Buffer> {
  if (signal.aborted) throw new Error('poster-aborted')
  const source = videoSource(path)
  const isolated = isolatedSession()
  const token = randomUUID()
  const documentUrl = `${ORIGIN}/${token}/index.html`
  const sourceUrl = `${ORIGIN}/${token}/source`
  documents.add(documentUrl)
  sources.set(sourceUrl, source.path)
  const window = new BrowserWindow({
    show: false, width: 640, height: 360, skipTaskbar: true,
    webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => { if (url !== documentUrl) event.preventDefault() })
  const abort = (): void => { if (!window.isDestroyed()) window.destroy() }
  signal.addEventListener('abort', abort, { once: true })
  try {
    await window.loadURL(documentUrl)
    const data = await window.webContents.executeJavaScript(CAPTURE_SCRIPT.replace('__POSTER_SOURCE__', sourceUrl))
    if (typeof data !== 'string' || !data.startsWith('data:image/png;base64,') || data.length > 3_000_000) throw new Error('invalid-poster')
    const image = nativeImage.createFromDataURL(data)
    if (image.isEmpty()) throw new Error('empty-poster')
    return image.toPNG()
  } finally {
    signal.removeEventListener('abort', abort)
    abort()
    documents.delete(documentUrl)
    sources.delete(sourceUrl)
  }
}
