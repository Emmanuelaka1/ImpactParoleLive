import { useState } from 'react'
import type { ProjectedChurchBrand, ReferenceStyle } from '@shared/types'
import { churchBrandParts, churchBrandPlacement, churchBrandShownOn, type ChurchBrandScreen } from '@shared/churchBrand'

/**
 * Identité de l'église (logo et/ou nom) dans un coin de la projection assemblée, des miroirs, des
 * moniteurs de la régie et des aperçus. Rien sur un écran exclu (noir, vide, fenêtre partagée,
 * accueil sauf demande) ni quand rien n'est renseigné. Place et taille sont portées par des
 * attributs `data-brand-*` (styles/churchBrand.css), mis à l'échelle par chaque contexte.
 */
export function ChurchBrandMark({ brand, screen, reference, className = '' }: {
  brand: ProjectedChurchBrand
  screen: ChurchBrandScreen
  /** Référence biblique affichée (verset) : l'identité lui laisse son coin, et le bas au bandeau. */
  reference?: Pick<ReferenceStyle, 'preset' | 'position'> | null
  className?: string
}): JSX.Element | null {
  // Fichier du logo illisible (média supprimé depuis, disque débranché) : nom seul, sans erreur.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const logoSrc = brand.logoSrc && brand.logoSrc !== failedSrc ? brand.logoSrc : undefined
  const parts = churchBrandParts({ ...brand, logoSrc })
  if (!churchBrandShownOn(screen, brand.showOnHome) || (!parts.logo && !parts.name)) return null
  return (
    <div
      className={`church-brand${className ? ` ${className}` : ''}`}
      data-brand-position={churchBrandPlacement(brand.position, reference)}
      data-brand-size={brand.size}
    >
      {parts.logo && (
        <img
          className="church-brand-logo"
          src={logoSrc}
          // Le nom affiché à côté suffit ; seul, le logo porte le nom de l'église s'il est connu.
          alt={parts.name ? '' : brand.name}
          onError={() => setFailedSrc(logoSrc ?? null)}
        />
      )}
      {parts.name && <span className="church-brand-name">{brand.name}</span>}
    </div>
  )
}
