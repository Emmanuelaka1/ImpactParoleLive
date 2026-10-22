import { useSyncExternalStore } from 'react'
import type { MediaItem, ProjectedChurchBrand } from '@shared/types'
import { churchBrandWithoutMedia, normalizeProjectedChurchBrand, projectChurchBrand, sameChurchBrand } from '@shared/churchBrand'
import { api } from './api'
import { createDisplayStyleBus } from './displayStyleBus'

/**
 * Identité de l'église côté régie (moniteurs, aperçu de l'écran Projection, Paramètres), logo déjà
 * résolu dans la médiathèque ; voir createDisplayStyleBus.
 */
const bus = createDisplayStyleBus<ProjectedChurchBrand>({
  normalize: normalizeProjectedChurchBrand,
  same: sameChurchBrand,
  relay: (brand) => api.projection.setChurchBrand(brand)
})

/** Identité courante de la régie (aucune tant que les réglages ne sont pas lus). */
export function getChurchBrand(): ProjectedChurchBrand {
  return bus.get()
}

/** S'abonne à l'identité ; rappelle aussitôt avec l'identité courante. Renvoie le désabonnement. */
export function subscribeChurchBrand(cb: (brand: ProjectedChurchBrand) => void): () => void {
  return bus.subscribe(cb)
}

/** Identité courante pour un composant de la régie, re-rendu à chaque changement. */
export function useChurchBrand(): ProjectedChurchBrand {
  return useSyncExternalStore(subscribeChurchBrand, getChurchBrand)
}

/** Montre aussitôt une identité dans la régie, sans la relayer aux sorties (réglage en cours). */
export function publishChurchBrand(brand: unknown, media: readonly MediaItem[]): ProjectedChurchBrand {
  return bus.publish(projectChurchBrand(brand, media))
}

/**
 * Applique une identité : logo résolu dans la médiathèque donnée, régie, puis projection et miroirs
 * (le main la mémorise et la rejoue aux sorties qui s'ouvrent ou se rechargent).
 */
export function applyChurchBrand(brand: unknown, media: readonly MediaItem[]): Promise<ProjectedChurchBrand> {
  return bus.apply(projectChurchBrand(brand, media))
}

/**
 * Média supprimé de la médiathèque (le main l'a déjà retiré des réglages) : son image, logo ou thème
 * du mois, quitte aussitôt la régie et les sorties ; l'autre reste affichée. null : média sans rôle
 * dans l'identité, rien n'est relayé.
 */
export function forgetChurchBrandMedia(mediaId: number): Promise<ProjectedChurchBrand> | null {
  const brand = bus.get()
  if (brand.logoMediaId !== mediaId && brand.monthTheme.mediaId !== mediaId) return null
  return bus.apply(churchBrandWithoutMedia(brand, mediaId))
}
