import type { DerouleItem, MediaItem, ProjectionBackground } from '@shared/types'
import type { Translator } from './i18n'

/** Constantes d'affichage communes aux vues du déroulé (onglet Déroulé, panneau de l'écran Bible). */

/** Versets projetés par page : nombre fixe ou ajustement automatique. */
export type PerPage = number | 'auto'
export const PER_PAGE_OPTIONS: PerPage[] = ['auto', 1, 2, 3, 4, 5, 6]

/** Libellé d'une option « versets par page » (« Auto », « 3/page »). */
export const perPageLabel = (value: PerPage, t: Translator): string =>
  value === 'auto' ? t('core.perPageAuto') : t('core.perPage', { count: value })

const DEROULE_ICON: Record<DerouleItem['type'], string> = {
  verse: 'ti-book',
  song: 'ti-music',
  image: 'ti-photo',
  video: 'ti-video',
  announcement: 'ti-speakerphone',
  timer: 'ti-hourglass',
  black: 'ti-square-x'
}

/** Icône Tabler d'un élément ; repli pour les types hérités acceptés en base (« text », « passage »…). */
export const derouleIcon = (type: string): string =>
  Object.prototype.hasOwnProperty.call(DEROULE_ICON, type) ? DEROULE_ICON[type as DerouleItem['type']] : 'ti-file-text'

/** Fond propre d'un élément à partir d'un média de la médiathèque (voile par défaut). */
export function mediaBackground(media: MediaItem): ProjectionBackground {
  return { src: media.src, mediaType: media.type === 'video' ? 'video' : 'image', scrim: 0.45 }
}
