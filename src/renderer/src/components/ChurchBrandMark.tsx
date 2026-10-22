import { useState } from 'react'
import type { ProjectedChurchBrand, ReferenceStyle } from '@shared/types'
import { churchBrandMarks, type ChurchBrandScreen } from '@shared/churchBrand'

/**
 * Identité de l'église dans un coin de la projection assemblée, des miroirs, des moniteurs de la
 * régie et des aperçus : logo et/ou nom (`.church-brand`), et thème du mois (`.month-theme`, dans
 * un coin ou grand au centre de l'accueil). Rien sur un écran exclu (noir, vide, fenêtre partagée,
 * accueil sauf demande) ni quand rien n'est renseigné. Place et taille sont portées par des
 * attributs `data-brand-*` / `data-theme-*` (styles/churchBrand.css), mis à l'échelle par chaque
 * contexte ; churchBrandMarks décide des coins et de l'empilement.
 */
export function ChurchBrandMark({ brand, screen, reference, className = '' }: {
  brand: ProjectedChurchBrand
  screen: ChurchBrandScreen
  /** Référence biblique affichée (verset) : l'identité lui laisse son coin, et le bas au bandeau. */
  reference?: Pick<ReferenceStyle, 'preset' | 'position'> | null
  className?: string
}): JSX.Element | null {
  // Fichier illisible (média supprimé depuis, disque débranché) : l'image disparaît, sans erreur.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [failedThemeSrc, setFailedThemeSrc] = useState<string | null>(null)
  const logoSrc = brand.logoSrc && brand.logoSrc !== failedSrc ? brand.logoSrc : undefined
  const monthThemeSrc = brand.monthThemeSrc && brand.monthThemeSrc !== failedThemeSrc ? brand.monthThemeSrc : undefined
  const { brand: mark, theme } = churchBrandMarks({ ...brand, logoSrc, monthThemeSrc }, screen, reference)
  if (!mark && !theme) return null
  return (
    <>
      {mark && (
        <div className={`church-brand${className ? ` ${className}` : ''}`} data-brand-position={mark.position} data-brand-size={mark.size}>
          {mark.logo && (
            <img
              className="church-brand-logo"
              src={logoSrc}
              // Le nom affiché à côté suffit ; seul, le logo porte le nom de l'église s'il est connu.
              alt={mark.name ? '' : brand.name}
              onError={() => setFailedSrc(logoSrc ?? null)}
            />
          )}
          {mark.name && <span className="church-brand-name">{brand.name}</span>}
        </div>
      )}
      {theme && (
        <img
          className="month-theme"
          src={monthThemeSrc}
          alt={brand.monthThemeTitle ?? ''}
          data-theme-mode={theme.mode}
          data-theme-position={theme.mode === 'corner' ? theme.position : undefined}
          data-theme-size={theme.mode === 'corner' ? theme.size : undefined}
          data-theme-stacked={theme.mode === 'corner' && theme.stacked ? 'true' : undefined}
          onError={() => setFailedThemeSrc(monthThemeSrc ?? null)}
        />
      )}
    </>
  )
}
