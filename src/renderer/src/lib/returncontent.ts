import type { ProjectionPayload, VerseLine } from '@shared/types'

/** Contenu lisible affiché sur l'écran de retour pasteur, surlignage compris. */
export interface ReturnContent {
  ref: string
  text: string
  /** Passage multi-versets (rendu un par un avec le bon `vid` pour le surlignage). */
  verses?: VerseLine[]
  /** Mots mis en valeur — clés de position "<verset>:<index-mot>". */
  emphasis?: string[]
  /** Couleur du surlignage. */
  emphasisColor?: string
}

/**
 * Contenu lisible (référence + texte + emphase) mis en miroir sur l'écran de retour pasteur (§4.3).
 * Renvoie `null` pour les types non lisibles (média, sondage, écran noir/vide…) → « En attente… ».
 * Partagé par la fenêtre de retour et l'aperçu opérateur pour rester strictement identiques.
 */
export function returnContentOf(p: ProjectionPayload | null): ReturnContent | null {
  if (!p) return null
  if (p.kind === 'verse') return { ref: p.reference, text: p.text, verses: p.verses, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
  if (p.kind === 'song') return { ref: p.title, text: p.text, emphasis: p.emphasis, emphasisColor: p.emphasisColor }
  if (p.kind === 'text') return { ref: '', text: p.text }
  return null
}
