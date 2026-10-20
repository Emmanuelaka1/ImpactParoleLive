import type { ProjectionBackground, ReturnTimer, VerseLine } from '@shared/types'
import { renderEmphasis } from '@/lib/emphasis'
import { useClock } from '@/lib/useClock'
import type { Lang } from '@/lib/i18n'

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

/** Horloge isolée : seul ce texte se rafraîchit chaque seconde, pas l'écran qui l'affiche. */
function Clock({ className, lang }: { className: string; lang: Lang }): JSX.Element {
  return <div className={className}>{useClock(lang)}</div>
}

/**
 * En haut de l'écran pasteur : le décompteur s'il est actif, sinon l'horloge (§4.3).
 * `prefix` = 'r' pour la fenêtre de retour (rclock, rtimer-l…), 'rprev-' pour son aperçu.
 */
export function TimerOrClock({ timer, prefix, lang }: { timer: ReturnTimer | null; prefix: 'r' | 'rprev-'; lang: Lang }): JSX.Element {
  if (!timer?.text) return <Clock className={`${prefix}clock`} lang={lang} />
  return (
    <div className={`${prefix}clock ${prefix}clock-timer${timer.alert ? ` ${timer.alert}` : ''}`}>
      {timer.label && <span className={`${prefix}timer-l`}>{timer.label}</span>}
      <span className={`${prefix}timer-v`}>{timer.text}</span>
    </div>
  )
}
