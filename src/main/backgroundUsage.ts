/**
 * Comptage d'usage des fonds de la médiathèque (thème généré depuis le fond le plus utilisé).
 * Seul un changement réel de fond est compté : le curseur de voile renvoie le même fond à
 * chaque cran, la régie le renvoie quand elle (re)charge ou rouvre l'écran Projection. Le même
 * fond appliqué aussitôt aux deux sorties (fonds par défaut au démarrage) n'est qu'un usage.
 */

/** Sorties dont le fond est suivi : projection assemblée (et ses miroirs), écran de retour pasteur. */
export type BackgroundOutput = 'projection' | 'return'

const LIBRARY_MEDIA_SRC = /^media:\/\/m\/(\d{1,15})\/?(?:[?#].*)?$/i

/** `media://m/<id>` (fichier de la médiathèque) → id ; null pour tout autre fond ou pour aucun fond. */
export function libraryMediaId(src: string | undefined): number | null {
  const match = src ? LIBRARY_MEDIA_SRC.exec(src) : null
  if (!match) return null
  const id = Number(match[1])
  return id > 0 ? id : null
}

export interface BackgroundUsageTracker {
  /**
   * Fond appliqué à une sortie. Un usage n'est compté que pour un fond de la médiathèque
   * différent du précédent fond de cette sortie (depuis le démarrage du processus), sauf s'il
   * prolonge le dernier usage compté, celui du même fond sur l'autre sortie, toujours affiché ;
   * renvoie true quand il l'a été.
   */
  applied(output: BackgroundOutput, src: string | undefined): boolean
}

/**
 * `record` incrémente le compteur d'un média en base (false : média inconnu). Son échec est
 * seulement signalé : le fond est déjà affiché, le comptage n'est qu'une statistique.
 */
export function createBackgroundUsageTracker(record: (mediaId: number) => boolean): BackgroundUsageTracker {
  // Dernier fond de chaque sortie ; un même média désigné par deux URL n'est pas un changement.
  const current = new Map<BackgroundOutput, string>()
  // Dernier usage compté : la régie envoie un même fond à la projection puis à l'écran pasteur
  // (fonds par défaut au démarrage, même fond choisi pour les deux) ; c'est une seule utilisation.
  let lastCounted: { output: BackgroundOutput; key: string } | null = null
  return {
    applied(output, src) {
      const mediaId = libraryMediaId(src)
      const key = mediaId === null ? `src:${src ?? ''}` : `media:${mediaId}`
      if (current.get(output) === key) return false
      current.set(output, key)
      if (mediaId === null) return false
      const previous = lastCounted
      if (previous && previous.output !== output && previous.key === key && current.get(previous.output) === key) return false
      lastCounted = { output, key }
      try {
        return record(mediaId)
      } catch (error) {
        console.warn('[fonds] usage du fond non enregistré :', error)
        return false
      }
    }
  }
}
