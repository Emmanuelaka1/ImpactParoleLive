import type { ReactNode } from 'react'

/**
 * Met en valeur les mots par position (clé `<vid>:<index>`) — couche d'affichage partagée (§15.1).
 * Les mots surlignés sont enveloppés dans `<span class="hl">` (couleur via la variable CSS `--emph`
 * portée par un ancêtre). Utilisé par la projection ET l'écran de retour pasteur, pour un rendu identique.
 */
export function renderEmphasis(text: string, vid: number, emphasis?: Set<string>): ReactNode {
  if (!emphasis || emphasis.size === 0) return text
  return text.split(/(\s+)/).map((tok, i) =>
    tok.trim() !== '' && emphasis.has(`${vid}:${i}`) ? <span className="hl" key={i}>{tok}</span> : <span key={i}>{tok}</span>
  )
}
