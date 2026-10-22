import type { AppSettingsView, MediaItem, ProjectionBackground } from '@shared/types'

export type BackgroundTarget = 'projection' | 'home' | 'return' | 'returnHome'

/** Voile de lisibilité par défaut (45 %) quand aucun réglage n'est enregistré. */
export const DEFAULT_SCRIM = 0.45

/** Ordre d'affichage des cibles de fond (Projection, Paramètres). */
export const BACKGROUND_TARGETS: readonly BackgroundTarget[] = ['projection', 'home', 'return', 'returnHome']

/** Seule correspondance cible → clés de réglages (fond par défaut + voile). */
export const BACKGROUND_SETTING_KEYS = {
  projection: { id: 'defaultProjectionBackgroundId', scrim: 'defaultProjectionScrim' },
  home: { id: 'defaultHomeBackgroundId', scrim: 'defaultHomeScrim' },
  return: { id: 'defaultReturnBackgroundId', scrim: 'defaultReturnScrim' },
  returnHome: { id: 'defaultReturnHomeBackgroundId', scrim: 'defaultReturnHomeScrim' }
} as const satisfies Record<BackgroundTarget, { id: keyof AppSettingsView; scrim: keyof AppSettingsView }>

export function clampScrim(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : DEFAULT_SCRIM))
}

export function defaultBackgroundId(settings: AppSettingsView, target: BackgroundTarget): number | null {
  return settings[BACKGROUND_SETTING_KEYS[target].id] ?? null
}

export function defaultBackgroundScrim(settings: AppSettingsView, target: BackgroundTarget): number {
  return clampScrim(settings[BACKGROUND_SETTING_KEYS[target].scrim] ?? DEFAULT_SCRIM)
}

/** Patch de réglages pour une cible : exactement `{ defaultXBackgroundId, defaultXScrim }`. */
export function backgroundSettingsPatch(target: BackgroundTarget, bgId: number | null, scrim: number): Partial<AppSettingsView> {
  const keys = BACKGROUND_SETTING_KEYS[target]
  return { [keys.id]: bgId, [keys.scrim]: scrim }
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
