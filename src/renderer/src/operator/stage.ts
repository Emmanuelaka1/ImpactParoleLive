import type { ProjectionPayload, VerseLine, DerouleItem } from '@shared/types'
import { api } from '@/lib/api'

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
}

function slideFromDerouleItem(d: DerouleItem): { payload: ProjectionPayload; slide: Slide } {
  const p = d.payload
  if (p) {
    const slide: Slide =
      p.kind === 'verse'
        ? { title: p.reference, text: p.text, verses: p.verses, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
        : p.kind === 'song'
          ? { title: p.title, text: p.text, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
          : { title: d.label, text: 'text' in p ? p.text : d.label }
    return { payload: p, slide }
  }
  if (d.type === 'black') return { payload: { kind: 'black' }, slide: { title: 'Écran noir', text: '' } }
  return { payload: { kind: 'text', text: d.label }, slide: { title: 'Déroulé', text: d.label } }
}

export function previewDerouleItem(d: DerouleItem, stage: Stage): void {
  const { payload, slide } = slideFromDerouleItem(d)
  stage.preview(slide, payload)
}

/** Projette un élément du déroulé (rejoue son contenu exact si mémorisé). Partagé par tous les écrans. */
export function projectDerouleItem(d: DerouleItem, stage: Stage): void {
  // Fond propre à l'élément (surcharge le fond global) ; sinon on laisse le fond courant.
  if (d.background) void api.projection.setBackground(d.background)
  const p = d.payload
  if (p) {
    const slide: Slide =
      p.kind === 'verse'
        ? { title: p.reference, text: p.text, verses: p.verses, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
        : p.kind === 'song'
          ? { title: p.title, text: p.text, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
          : { title: d.label, text: 'text' in p ? p.text : d.label }
    stage.go(p, slide)
  } else if (d.type === 'black') {
    stage.go({ kind: 'black' }, { title: 'Écran noir', text: '' })
  } else {
    stage.go({ kind: 'text', text: d.label }, { title: 'Déroulé', text: d.label })
  }
}
