import type { ProjectionPayload } from '@shared/types'

/**
 * Contenu lisible (référence + texte) mis en miroir sur l'écran de retour pasteur (§4.3).
 * Renvoie `null` pour les types non lisibles (média, sondage, écran noir/vide…) → « En attente… ».
 * Partagé par la fenêtre de retour et l'aperçu opérateur pour rester strictement identiques.
 */
export function returnContentOf(p: ProjectionPayload | null): { ref: string; text: string } | null {
  if (!p) return null
  if (p.kind === 'verse') return { ref: p.reference, text: p.text }
  if (p.kind === 'song') return { ref: p.title, text: p.text }
  if (p.kind === 'text') return { ref: '', text: p.text }
  return null
}
