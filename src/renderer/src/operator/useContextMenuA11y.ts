import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type RefObject } from 'react'

/** Touche qui ouvre un menu contextuel au clavier : touche Menu ou Maj+F10. */
export const isContextMenuKey = (event: { key: string; shiftKey: boolean }): boolean =>
  event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')

const FOCUSABLE = 'button:not(:disabled), [tabindex="0"]'

/** Élément qui recevra le focus à la fermeture du menu : la cible si elle est focusable,
 * sinon son premier bouton, sinon le conteneur focusable qui la porte (liste de versets). */
export function menuFocusTarget(element: HTMLElement): HTMLElement | null {
  if (element.matches(FOCUSABLE)) return element
  return element.querySelector<HTMLElement>(FOCUSABLE) ?? element.closest<HTMLElement>(FOCUSABLE)
}

/**
 * Comportement commun des menus contextuels (repris de DerouleScreen) :
 * - focus sur la première action active à l'ouverture, sans défilement ;
 * - flèches / Début / Fin entre les actions, Tab ferme, Échap ferme et rend le focus au déclencheur ;
 * - fermeture au clic, au redimensionnement, au clic droit ailleurs et au défilement réel
 *   (pas celui, déjà en file, provoqué par la prise de focus du déclencheur).
 * `openState` vaut null quand le menu est fermé ; un nouvel objet (autre ligne) réinitialise le menu.
 * Renvoie le gestionnaire onKeyDown à poser sur l'élément role="menu".
 */
export function useContextMenuA11y(
  menuRef: RefObject<HTMLElement>,
  triggerRef: MutableRefObject<HTMLElement | null>,
  openState: object | null,
  onClose: () => void
): (event: ReactKeyboardEvent<HTMLElement>) => void {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!openState) return undefined
    menuRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    const close = (): void => onCloseRef.current()
    const scrollPositions = new Map<Element, { top: number; left: number }>()
    for (let element = triggerRef.current; element; element = element.parentElement) {
      scrollPositions.set(element, { top: element.scrollTop, left: element.scrollLeft })
    }
    const viewportPosition = { top: window.scrollY, left: window.scrollX }
    const closeOnScroll = (event: Event): void => {
      if (event.target instanceof Element) {
        if (menuRef.current?.contains(event.target)) return
        const position = scrollPositions.get(event.target)
        if (position?.top === event.target.scrollTop && position.left === event.target.scrollLeft) return
      } else if (viewportPosition.top === window.scrollY && viewportPosition.left === window.scrollX) {
        return
      }
      close()
    }
    // Phase de capture : un clic droit sur une autre ligne ferme ce menu avant que la ligne n'ouvre le sien.
    const closeOnContextMenu = (event: MouseEvent): void => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      close()
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      close()
      triggerRef.current?.focus({ preventScroll: true })
    }
    window.addEventListener('click', close)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('contextmenu', closeOnContextMenu, true)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('contextmenu', closeOnContextMenu, true)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [openState])

  return (event) => {
    if (event.key === 'Tab') { onCloseRef.current(); return }
    if (event.target instanceof HTMLSelectElement) return
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    // Ordre du document garanti (certains moteurs regroupent les résultats par sélecteur).
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), select'))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    if (!controls.length) return
    const index = controls.indexOf(document.activeElement as HTMLElement)
    const next = event.key === 'Home' || (index < 0 && event.key === 'ArrowDown')
      ? 0
      : event.key === 'End' || index < 0
        ? controls.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + controls.length) % controls.length
    controls[next]?.focus()
  }
}
