/** Texte qu'une région live expose aux lecteurs d'écran : le contenu en aria-hidden n'en fait pas partie. */
export function spokenText(region: Element): string {
  const clone = region.cloneNode(true) as Element
  clone.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove())
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/**
 * Enregistre les annonces d'une région live : chaque nouveau texte non vide qu'elle expose.
 * Un retrait (texte devenu vide) n'est pas annoncé (aria-relevant par défaut : additions text).
 */
export function recordAnnouncements(region: Element): { announcements: string[]; stop: () => void } {
  const announcements: string[] = []
  let last = spokenText(region)
  const observer = new MutationObserver(() => {
    const now = spokenText(region)
    if (now === last) return
    last = now
    if (now) announcements.push(now)
  })
  observer.observe(region, { childList: true, subtree: true, characterData: true })
  return { announcements, stop: () => observer.disconnect() }
}
