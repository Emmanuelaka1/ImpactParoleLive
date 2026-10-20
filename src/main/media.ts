import { extname } from 'path'
import { statSync, createReadStream } from 'fs'
import { Readable } from 'stream'

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.ogv': 'video/ogg', '.avi': 'video/x-msvideo', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac'
}

/** Type MIME d'un fichier d'après son extension (sinon flux binaire générique). */
export function mimeOf(p: string): string {
  return MIME[extname(p).toLowerCase()] ?? 'application/octet-stream'
}

/**
 * Sert un fichier disque en respectant les requêtes Range (HTTP 206), indispensable
 * pour que le lecteur vidéo puisse se positionner — sinon la barre de progression reste figée.
 */
export function serveFile(p: string, rangeHeader: string | null): Response {
  const total = statSync(p).size
  const type = mimeOf(p)
  const m = rangeHeader ? /bytes=(\d*)-(\d*)/.exec(rangeHeader) : null
  // « bytes=- » (deux bornes vides) n'est pas une plage : on sert le fichier entier.
  if (m && (m[1] || m[2])) {
    let start = m[1] ? parseInt(m[1], 10) : 0
    let end = m[2] ? parseInt(m[2], 10) : total - 1
    if (!m[1]) {
      // Plage suffixe (RFC 9110) : « bytes=-500 » désigne les 500 DERNIERS octets.
      const suffix = parseInt(m[2], 10)
      start = suffix > 0 ? Math.max(0, total - suffix) : total
      end = total - 1
    }
    if (Number.isNaN(start)) start = 0
    if (Number.isNaN(end) || end >= total) end = total - 1
    if (start > end || start >= total) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } })
    }
    const body = Readable.toWeb(createReadStream(p, { start, end })) as ReadableStream
    return new Response(body, {
      status: 206,
      headers: {
        'Content-Type': type,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes'
      }
    })
  }
  const body = Readable.toWeb(createReadStream(p)) as ReadableStream
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': type, 'Content-Length': String(total), 'Accept-Ranges': 'bytes' }
  })
}
