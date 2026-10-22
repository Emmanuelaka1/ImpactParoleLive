import { screen, waitFor } from '@testing-library/react'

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

/**
 * Les régions role=status des écrans restent montées à vide (LiveStatus) : un test qui cherche
 * « le » message affiché ne regarde que les régions non vides.
 */
export function activeStatuses(): HTMLElement[] {
  return screen.queryAllByRole('status').filter((el) => el.textContent?.trim())
}

/** La seule région role=status non vide (erreur s'il y en a zéro ou plusieurs). */
export function getActiveStatus(): HTMLElement {
  const active = activeStatuses()
  if (active.length !== 1) throw new Error(`${active.length} régions role=status non vides au lieu d’une : ${active.map((el) => el.textContent).join(' | ')}`)
  return active[0]
}

/** Attend qu'une seule région role=status soit non vide, puis la renvoie. */
export function findActiveStatus(): Promise<HTMLElement> {
  return waitFor(getActiveStatus)
}
