import type { AppSettingsView, MediaItem, ProjectionBackground } from '@shared/types'

export type BackgroundTarget = 'projection' | 'return'

export function clampScrim(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.45))
}

export function defaultBackgroundId(settings: AppSettingsView, target: BackgroundTarget): number | null {
  return target === 'projection' ? settings.defaultProjectionBackgroundId : settings.defaultReturnBackgroundId
}

export function defaultBackgroundScrim(settings: AppSettingsView, target: BackgroundTarget): number {
  return clampScrim(target === 'projection' ? settings.defaultProjectionScrim : settings.defaultReturnScrim)
}

export function buildProjectionBackground(
  media: MediaItem[],
  mediaId: number | string | null,
  scrim: number
): ProjectionBackground {
  const id = typeof mediaId === 'string' && mediaId ? Number(mediaId) : mediaId
  const item = media.find((m) => m.id === id && (m.type === 'image' || m.type === 'video'))
  const bg: ProjectionBackground = { scrim: clampScrim(scrim) }
  if (item?.src) {
    bg.src = item.src
    bg.mediaType = item.type === 'video' ? 'video' : 'image'
  }
  return bg
}

export function backgroundFromSettings(
  settings: AppSettingsView,
  media: MediaItem[],
  target: BackgroundTarget
): ProjectionBackground {
  return buildProjectionBackground(media, defaultBackgroundId(settings, target), defaultBackgroundScrim(settings, target))
}
