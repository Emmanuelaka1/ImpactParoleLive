import { useEffect, useState, type ReactNode } from 'react'

/**
 * Valeur retenue une fois stable pendant `delayMs` : un compteur qui suit la frappe n'est
 * annoncé qu'à la fin de la saisie, et non à chaque touche.
 *
 * Pour une région live, retenir son contenu entier, conditions d'affichage comprises
 * (`useSettled(pret ? compte : '')`) : garder la condition hors du délai ferait apparaître,
 * quand elle redevient vraie, une valeur retenue périmée (celle du montage, ou d'avant un
 * rechargement), annoncée avant la bonne.
 */
export function useSettled<T>(value: T, delayMs = 600): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), delayMs)
    return () => window.clearTimeout(id)
  }, [value, delayMs])
  return settled
}

/**
 * Région role=status toujours montée : seul son contenu change, pour être annoncé. Une région
 * insérée en même temps que son texte n'est souvent pas lue par les lecteurs d'écran sous
 * Chromium (role=alert l'est : les erreurs gardent leur montage conditionnel).
 *
 * Avec un contenu, le rendu est celui de l'ancien `{x && <div className=… role="status">…}`.
 * Sans contenu, l'élément vide reste dans le DOM, retiré du flux (.sr-only : ni place, ni
 * écart de flex/grid), et `className` ne s'applique pas (pas de marge ni de bordure à vide).
 * Une même notice n'est annoncée de nouveau qu'après être repassée par un contenu vide.
 */
export function LiveStatus({ children, className, as: Tag = 'div', title }: {
  /** Contenu annoncé ; `false`, `null`, `undefined` ou '' : région vide. */
  children?: ReactNode
  className?: string
  as?: 'div' | 'span' | 'p'
  title?: string
}): JSX.Element {
  const active = children !== undefined && children !== null && children !== false && children !== ''
  return (
    <Tag role="status" className={active ? className : 'sr-only'} title={active ? title : undefined}>
      {active ? children : null}
    </Tag>
  )
}
