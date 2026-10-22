import { app, dialog, ipcMain } from 'electron'
import { basename, join } from 'path'
import { createVideoPosterService, mediaImageDataUrl, posterDataUrl } from '../mediaPosters'
import { captureVideoPoster } from '../videoPosterCapture'
import { getMediaPath, getMediaPosterPath, getMediaPosterStore, insertMedia, listMedia, mostUsedBackground, removeMedia, updateMedia } from '../db'
import type { MediaPatch } from '../../shared/types'
import { boolean, list, object, omittable, optional, positiveId, text } from './validate'

/** Champs modifiables d'un média : catégorie, mots-clés et droits, tous facultatifs. */
export const mediaPatch = object<MediaPatch>({
  category: optional(text(200)),
  tags: optional(list(text(200), 200)),
  usageRights: optional(text(1_000))
})

export function registerMediaIpc(): void {
  ipcMain.handle('media:list', (_e, category: unknown) => listMedia(omittable(text(200))(category, 'Catégorie de médias')))
  // Fond dont la régie extrait les couleurs d'un thème accordé (image, ou vidéo avec vignette).
  ipcMain.handle('media:mostUsedBackground', () => mostUsedBackground())
  // Vignette d'une vidéo relue en data: URL : le canvas de la régie peut en extraire la palette.
  ipcMain.handle('media:posterData', (_e, rawId: unknown) =>
    posterDataUrl(getMediaPosterPath(positiveId(rawId, 'Identifiant du média'))))
  // Image d'un fond relue en data: URL (PNG, JPEG, WebP, GIF ≤ 20 Mo), même usage que la vignette.
  ipcMain.handle('media:imageData', (_e, rawId: unknown) =>
    mediaImageDataUrl(getMediaPath(positiveId(rawId, 'Identifiant du média'))))
  const videoPosters = createVideoPosterService({
    directory: join(app.getPath('userData'), 'video-posters'),
    store: getMediaPosterStore(),
    capture: captureVideoPoster
  })
  app.once('before-quit', () => videoPosters.stop())
  ipcMain.handle('media:generatePoster', async (_event, rawId: unknown, rawRetry: unknown) => {
    const id = positiveId(rawId, 'Identifiant du média')
    const retry = optional(boolean)(rawRetry, 'Nouvelle tentative')
    await videoPosters.generate(id, retry === true)
    return listMedia().find((media) => media.id === id) ?? null
  })
  ipcMain.handle('media:import', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Importer des médias (images / vidéos)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Médias', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov', 'm4v'] },
        { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] },
        { name: 'Vidéos', extensions: ['mp4', 'webm', 'mov', 'm4v', 'ogv'] }
      ]
    })
    if (res.canceled) return []
    const added = insertMedia(res.filePaths.map((p) => ({ path: p, title: basename(p) })))
    for (const media of added) {
      if (media.type === 'video') void videoPosters.generate(media.id).catch(() => undefined)
    }
    return added
  })
  ipcMain.handle('media:update', (_e, id: unknown, patch: unknown) =>
    updateMedia(positiveId(id, 'Identifiant du média'), mediaPatch(patch, 'Modification du média')))
  ipcMain.handle('media:remove', (_e, rawId: unknown) => {
    const id = positiveId(rawId, 'Identifiant du média')
    const poster = getMediaPosterStore().get(id)?.posterPath ?? null
    const removed = removeMedia(id)
    if (removed) videoPosters.remove(poster)
    return removed
  })
}
