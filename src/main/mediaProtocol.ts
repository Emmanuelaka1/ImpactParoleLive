import { protocol } from 'electron'
import { existsSync } from 'fs'
import { serveFile } from './media'
import { getMediaPath, getMediaPosterPath, getMediaThumbPath, getTtsGenerationPath, getTtsVoiceSamplePath } from './db'

/** Schéma `media://` pour servir les fichiers (images/vidéos) au renderer — à déclarer avant « ready ». */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
  ])
}

/**
 * media://m/<id> → fichier disque (streaming, supporte les requêtes Range vidéo). Le renderer
 * ne désigne qu'un identifiant : le chemin est toujours relu en base. media://thumb/<id> : vignette
 * précalculée d'un fond intégré (grille des médias).
 */
export function handleMediaProtocol(): void {
  protocol.handle('media', (request) => {
    try {
      const url = new URL(request.url)
      const id = Number(url.pathname.replace(/^\/+/, ''))
      const p = url.host === 'tts'
        ? getTtsGenerationPath(id)
        : url.host === 'tts-sample'
          ? getTtsVoiceSamplePath(id)
          : url.host === 'poster'
            ? getMediaPosterPath(id)
            : url.host === 'thumb'
              ? getMediaThumbPath(id)
              : url.host === 'm' ? getMediaPath(id) : null
      if (!p || !existsSync(p)) return new Response('Not found', { status: 404 })
      return serveFile(p, request.headers.get('Range'))
    } catch {
      return new Response('Error', { status: 500 })
    }
  })
}
