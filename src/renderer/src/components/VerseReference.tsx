import { forwardRef, type CSSProperties } from 'react'
import type { ReferenceStyle } from '@shared/types'
import { DEFAULT_REFERENCE_STYLE, effectiveReferencePosition, referenceBackground } from '@shared/referenceStyle'
import { stageReferenceDetails } from '@/lib/format'

interface VerseReferenceProps {
  reference: string
  className: string
  /** Style choisi dans Paramètres › Référence biblique ; absent : style par défaut. */
  referenceStyle?: ReferenceStyle
}

/**
 * Variables CSS locales d'un style : opacité du fond (réglée, sinon celle du style) et accent
 * personnalisé. Les couleurs du thème restent dans la feuille (jetons --p-*).
 */
export function referenceStyleVars(style: ReferenceStyle): CSSProperties {
  const vars: Record<string, string> = { '--ref-bg-alpha': String(referenceBackground(style)) }
  if (style.colors === 'custom' && style.accent) vars['--ref-custom-accent'] = style.accent
  return vars as CSSProperties
}

/**
 * Référence biblique « Livre passage · VERSION » des sorties, des moniteurs et de l'aperçu des
 * réglages. Le style est porté par des attributs `data-ref-*` (styles/verseReference.css) : la
 * même référence se lit à l'identique sur l'écran de salle, l'écran pasteur et en miniature.
 */
export const VerseReference = forwardRef<HTMLDivElement, VerseReferenceProps>(function VerseReference(
  { reference, className, referenceStyle = DEFAULT_REFERENCE_STYLE }, ref
) {
  const details = stageReferenceDetails(reference)
  const parts = /^(.+?)\s+(\d[\d\s:,;\-–—]*)$/u.exec(details.reference)
  const custom = referenceStyle.colors === 'custom' && !!referenceStyle.accent
  return (
    <div
      className={`${className} verse-ref`}
      ref={ref}
      data-ref-style={referenceStyle.preset}
      data-ref-position={effectiveReferencePosition(referenceStyle)}
      data-ref-size={referenceStyle.size}
      data-ref-version={referenceStyle.version}
      data-ref-transform={referenceStyle.transform}
      data-ref-colors={custom ? 'custom' : 'theme'}
      style={referenceStyleVars(referenceStyle)}
    >
      <span className="verse-ref-label">
        {parts ? (
          <>
            <span className="verse-ref-book">{parts[1]}</span>
            {' '}
            <span className="verse-ref-passage">{parts[2]}</span>
          </>
        ) : details.reference}
      </span>
      {details.version && referenceStyle.version !== 'hidden' && (
        <>{' '}<span className="verse-ref-version" aria-label={`Version ${details.version}`}>{details.version}</span></>
      )}
    </div>
  )
})
