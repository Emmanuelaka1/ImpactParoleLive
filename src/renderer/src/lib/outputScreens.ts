import type { DisplayInfo } from '@shared/types'

/**
 * Écrans proposables pour le retour pasteur. Jamais l'écran de projection : la fenêtre pasteur,
 * toujours plein écran, recouvrirait celle de l'assemblée. L'écran principal (console opérateur)
 * est exclu sauf si `allowPrimary` (choix explicite dans Paramètres) ; sur un poste à écran unique
 * (répétition, tests E2E), toutes les fenêtres se superposent de toute façon sur cet écran.
 */
export function returnScreenOptions(monitors: DisplayInfo[], projectionId: number | null, allowPrimary = false): DisplayInfo[] {
  if (allowPrimary && monitors.length === 1) return monitors
  return monitors.filter((m) => (allowPrimary || !m.primary) && m.id !== projectionId)
}

/** Retour pasteur à conserver quand l'écran de projection change : effacé s'il coïncide avec la nouvelle projection. */
export function returnAfterProjectionChange<T extends number | string>(returnId: T | null, projectionId: T): T | null {
  return returnId === projectionId ? null : returnId
}
