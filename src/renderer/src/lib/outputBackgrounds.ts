import type { ProjectionBackground } from '@shared/types'
import { api } from './api'
import { createLatestBus } from './returnbus'

/**
 * Fonds réellement envoyés aux sorties, pour que les moniteurs de la régie les reflètent.
 * Le main n'envoie `projection:background` / `return:background` qu'aux fenêtres de sortie
 * (et le BroadcastChannel du mock ne se livre pas à lui-même) : la régie ne peut pas s'y abonner.
 */
export const projectionBackgroundBus = createLatestBus<ProjectionBackground | null>(null)
export const returnBackgroundBus = createLatestBus<ProjectionBackground | null>(null)

/** Applique un fond à la projection assemblée (et à ses miroirs) puis le signale aux moniteurs. */
export async function setProjectionBackground(bg: ProjectionBackground): Promise<void> {
  await api.projection.setBackground(bg)
  projectionBackgroundBus.publish(bg)
}

/** Applique un fond à l'écran de retour pasteur puis le signale aux moniteurs. */
export async function setReturnBackground(bg: ProjectionBackground): Promise<void> {
  await api.returnScreen.setBackground(bg)
  returnBackgroundBus.publish(bg)
}
