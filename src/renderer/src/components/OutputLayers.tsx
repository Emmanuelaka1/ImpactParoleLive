import type { ProjectionBackground, VerseLine } from '@shared/types'
import { renderEmphasis } from '@/lib/emphasis'

// Horloge et minuteur de l'écran pasteur (styles réglables) : voir TimerDisplay.
export { TimerOrClock } from './TimerDisplay'

/**
 * Briques d'affichage partagées par les fenêtres de sortie et les moniteurs opérateur,
 * pour que l'aperçu reste identique à l'écran réel (seuls les préfixes de classes diffèrent).
 */

/** Fond d'image ou de vidéo en boucle + voile de lisibilité (rien sans média). */
export function BackgroundLayer({ bg, className, scrimClassName }: { bg?: ProjectionBackground; className: string; scrimClassName: string }): JSX.Element | null {
  if (!bg?.src) return null
  return (
    <>
      {bg.mediaType === 'video'
        ? <video className={className} src={bg.src} autoPlay loop muted playsInline />
        : <img className={className} src={bg.src} alt="" />}
      <div className={scrimClassName} style={{ opacity: bg.scrim }} />
    </>
  )
}

/** Lignes de versets avec badge numéroté ; l'emphase est indexée par numéro de verset. */
export function VerseRows({ verses, emphasis }: { verses: VerseLine[]; emphasis?: Set<string> }): JSX.Element {
  return (
    <>
      {verses.map((v) => (
        <div className="vrow" key={v.n}><span className="vbadge">{v.n}</span><span>{renderEmphasis(v.text, v.n, emphasis)}</span></div>
      ))}
    </>
  )
}
