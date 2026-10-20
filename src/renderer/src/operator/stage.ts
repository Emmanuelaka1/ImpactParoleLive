import type { ProjectionPayload, VerseLine, DerouleItem } from '@shared/types'
import { setProjectionBackground } from '@/lib/outputBackgrounds'
import { translate, type Translator } from '@/lib/i18n'

/** Contenu affiché dans les moniteurs aperçu / en-direct de l'opérateur. */
export interface Slide {
  title: string
  text: string
  /** Si présent : passage de plusieurs versets, affiché un par ligne avec badge numéroté. */
  verses?: VerseLine[]
  /** Mots mis en valeur — clés de position "<verset>:<index-mot>". */
  emphasis?: string[]
  /** Couleur du surlignage. */
  emphasisColor?: string
  /** Média (image/vidéo) à afficher dans les moniteurs aperçu/en-direct. */
  media?: { src: string; type: 'image' | 'video'; poster?: string }
}

/** Liste ordonnée des sections d'un chant utilisée par les boutons précédent/suivant. */
export interface SongNavItem {
  title: string
  text: string
  emphasis?: string[]
  emphasisColor?: string
}

export interface SongNavigator {
  items: SongNavItem[]
  idx: number
}

/** Passé à chaque écran de module pour piloter aperçu et projection. */
export interface Stage {
  /** `payload` (optionnel) = contenu projetable, conservé pour projeter l'aperçu (avec emphase). */
  preview: (s: Slide, payload?: ProjectionPayload, songNav?: SongNavigator) => void
  go: (payload: ProjectionPayload, slide: Slide, songNav?: SongNavigator) => void
  /** Charge un élément du déroulé dans l'aperçu pour éditer son emphase puis le ré-enregistrer. */
  loadForEdit: (payload: ProjectionPayload, derouleId: number) => void
  /** Traducteur de la régie, pour les titres générés (écran noir, élément de déroulé). Français à défaut. */
  t?: Translator
}

const frenchT: Translator = (key, params) => translate('fr', key, params)

/** Slide des moniteurs pour un payload rejoué (déroulé, édition) ; `label` sert aux contenus sans titre propre. */
export function slideFromPayload(p: ProjectionPayload, label: string): Slide {
  return p.kind === 'verse'
    ? { title: p.reference, text: p.text, verses: p.verses, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
    : p.kind === 'song'
      ? { title: p.title, text: p.text, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
      : { title: label, text: 'text' in p ? p.text : label }
}

function slideFromDerouleItem(d: DerouleItem, t: Translator): { payload: ProjectionPayload; slide: Slide } {
  if (d.payload) return { payload: d.payload, slide: slideFromPayload(d.payload, d.label) }
  if (d.type === 'black') return { payload: { kind: 'black' }, slide: { title: t('proj.black'), text: '' } }
  return { payload: { kind: 'text', text: d.label }, slide: { title: t('nav.deroule'), text: d.label } }
}

export function previewDerouleItem(d: DerouleItem, stage: Stage): void {
  const { payload, slide } = slideFromDerouleItem(d, stage.t ?? frenchT)
  stage.preview(slide, payload)
}

/** Projette un élément du déroulé (rejoue son contenu exact si mémorisé). Partagé par tous les écrans. */
export function projectDerouleItem(d: DerouleItem, stage: Stage): void {
  // Fond propre à l'élément (surcharge le fond global) ; sinon on laisse le fond courant.
  // Le helper prévient aussi les moniteurs de la régie, que le main ne notifie pas.
  if (d.background) {
    void setProjectionBackground(d.background).catch((error: unknown) => console.error('[sorties]', error))
  }
  const { payload, slide } = slideFromDerouleItem(d, stage.t ?? frenchT)
  stage.go(payload, slide)
}
