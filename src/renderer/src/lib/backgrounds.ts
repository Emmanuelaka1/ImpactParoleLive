import type { AppSettingsView, MediaItem, ProjectionBackground } from '@shared/types'

export type BackgroundTarget = 'projection' | 'home' | 'return' | 'returnHome'

export function clampScrim(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.45))
}

export function defaultBackgroundId(settings: AppSettingsView, target: BackgroundTarget): number | null {
  switch (target) {
    case 'projection': return settings.defaultProjectionBackgroundId
    case 'home': return settings.defaultHomeBackgroundId ?? null
    case 'return': return settings.defaultReturnBackgroundId
    case 'returnHome': return settings.defaultReturnHomeBackgroundId ?? null
  }
}

export function defaultBackgroundScrim(settings: AppSettingsView, target: BackgroundTarget): number {
  switch (target) {
    case 'projection': return clampScrim(settings.defaultProjectionScrim)
    case 'home': return clampScrim(settings.defaultHomeScrim ?? 0.45)
    case 'return': return clampScrim(settings.defaultReturnScrim)
    case 'returnHome': return clampScrim(settings.defaultReturnHomeScrim ?? 0.45)
  }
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
