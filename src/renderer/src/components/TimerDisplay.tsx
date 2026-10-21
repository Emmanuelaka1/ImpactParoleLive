import type { CSSProperties } from 'react'
import type { ClockDisplayStyle, CountdownDisplayStyle, PastorTimerDisplayStyle, ReturnTimer, TimerDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE, clockBackground, timerBackground } from '@shared/timerStyle'
import { ensureContrast } from '@/lib/color'
import { translate, type Lang } from '@/lib/i18n'
import { useClock } from '@/lib/useClock'

/**
 * Horloge et minuteur de l'écran pasteur, compte à rebours projeté : mêmes composants pour les
 * sorties, les moniteurs de la régie et les aperçus des Paramètres. Le style est porté par des
 * attributs `data-td-*` / `data-cd-*` et des variables locales (styles/timerDisplay.css).
 * `prefix` garde les classes de chaque contexte : 'r' (fenêtre pasteur : rclock, rtimer-v…),
 * 'rprev-' (miniature de la régie), 'tdprev-' (aperçus des Paramètres). Éléments en ligne (span) :
 * les aperçus des Paramètres les posent dans des boutons.
 */
export type TimerDisplayPrefix = 'r' | 'rprev-' | 'tdprev-'

/** Fond sombre de référence des sorties, contre lequel une couleur choisie doit rester lisible. */
const OUTPUT_BACKDROP = '#10131c'
const inks = new Map<string, string>()

/** Fond réel des sorties dans le thème actif (--slide, posé en ligne sur :root par applyTheme). */
function currentSlide(): string {
  if (typeof document === 'undefined') return OUTPUT_BACKDROP
  const slide = getComputedStyle(document.documentElement).getPropertyValue('--slide').trim()
  return /^#[0-9a-f]{6}$/i.test(slide) ? slide : OUTPUT_BACKDROP
}

/**
 * Couleur personnalisée lisible sur les sorties : la même teinte, éclaircie au besoin jusqu'à un
 * contraste de 4,5:1 sur le fond de référence ET sur le --slide du thème (Contraste, thèmes
 * générés…) : un bleu nuit choisi reste bleu, mais se lit de loin.
 */
export function readableInk(hex: string, slide: string = currentSlide()): string {
  const key = `${hex}|${slide}`
  let ink = inks.get(key)
  if (!ink) {
    ink = ensureContrast(hex, [OUTPUT_BACKDROP, slide], 4.5, 'lighter')
    inks.set(key, ink)
  }
  return ink
}

/** Afficheur à segments : chaque chiffre a son « 8 » éteint derrière lui (même largeur en chasse fixe). */
const segmentsGhost = (text: string): string => text.replace(/\d/g, '8')

/** Variables locales de l'horloge : opacité du fond (réglée, sinon celle du style) et couleur choisie. */
export function clockStyleVars(style: ClockDisplayStyle): CSSProperties {
  const vars: Record<string, string> = { '--td-bg-alpha': String(clockBackground(style)) }
  if (style.colors === 'custom' && style.accent) {
    vars['--td-custom-color'] = style.accent
    vars['--td-custom-ink'] = readableInk(style.accent)
  }
  return vars as CSSProperties
}

/** Variables locales du minuteur : fond, couleur choisie pour l'état courant, part écoulée. */
export function timerStyleVars(style: PastorTimerDisplayStyle, timer: Pick<ReturnTimer, 'alert' | 'progress'>): CSSProperties {
  const vars: Record<string, string> = { '--td-bg-alpha': String(timerBackground(style)) }
  const custom = style.colors === 'custom' ? style[timer.alert ?? 'normal'] : undefined
  if (custom) {
    vars['--td-custom-color'] = custom
    vars['--td-custom-ink'] = readableInk(custom)
  }
  if (timer.progress !== undefined) vars['--td-progress'] = String(Math.min(1, Math.max(0, timer.progress)))
  return vars as CSSProperties
}

/** Horloge isolée : seul ce composant se rafraîchit chaque seconde, pas l'écran qui l'affiche. */
function Clock({ prefix, lang, style }: { prefix: TimerDisplayPrefix; lang: Lang; style: ClockDisplayStyle }): JSX.Element {
  const { time, period } = useClock(lang, style)
  const custom = style.colors === 'custom' && !!style.accent
  return (
    <span
      className={`${prefix}clock td`}
      data-td-kind="clock"
      data-td-style={style.preset}
      data-td-size={style.size}
      data-td-colors={custom ? 'custom' : 'theme'}
      data-td-format={style.format}
      style={clockStyleVars(style)}
    >
      <span className="td-value" data-ghost={segmentsGhost(time)}>{time}</span>
      {period && <span className="td-period">{period}</span>}
    </span>
  )
}

/** Petite icône des états : triangle (seuil atteint), sablier renversé (temps dépassé). */
function StateIcon({ alert }: { alert: 'warn' | 'over' }): JSX.Element {
  return (
    <svg className="td-state-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {alert === 'warn'
        ? <path d="M12 3.5 22 20.5H2L12 3.5Zm0 5.5v5.5m0 2.6v.4" />
        : <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" />}
    </svg>
  )
}

/** Minuteur pasteur : libellé (à côté, au-dessus ou masqué), valeur, état écrit et barre de progression. */
export function PastorTimer({ timer, prefix, lang, style }: {
  timer: ReturnTimer
  prefix: TimerDisplayPrefix
  lang: Lang
  style: PastorTimerDisplayStyle
}): JSX.Element {
  const label = style.label !== 'hidden' && timer.label ? style.label : 'hidden'
  const custom = style.colors === 'custom' && !!style[timer.alert ?? 'normal']
  const showProgress = style.progress && timer.progress !== undefined
  return (
    <span
      className={`${prefix}clock ${prefix}clock-timer td${timer.alert ? ` ${timer.alert}` : ''}`}
      data-td-kind="timer"
      data-td-style={style.preset}
      data-td-size={style.size}
      data-td-colors={custom ? 'custom' : 'theme'}
      data-td-label={label}
      data-td-state={timer.alert ?? 'normal'}
      data-td-progress={showProgress ? 'on' : 'off'}
      style={timerStyleVars(style, timer)}
    >
      {/* Libellé et valeur sur une rangée qui se replie (libellé au-dessus) quand la place manque,
          comme avant les styles : le minuteur ne réclame que la largeur de sa valeur. */}
      <span className="td-main">
        {label !== 'hidden' && <span className={`${prefix}timer-l td-label`}>{timer.label}</span>}
        <span className={`${prefix}timer-v td-value`} data-ghost={segmentsGhost(timer.text)}>{timer.text}</span>
      </span>
      {/* L'état ne repose pas sur la seule couleur (WCAG 1.4.1) : icône et mention écrite, en pastille hors du
          flux (timerDisplay.css) — le passage au seuil ne fait pas sauter le verset du pasteur. */}
      <span className="td-state" aria-hidden={timer.alert ? undefined : true}>
        <StateIcon alert={timer.alert ?? 'warn'} />
        {translate(lang, timer.alert === 'over' ? 'timer.alertOver' : 'timer.alertWarn')}
      </span>
      {showProgress && <span className="td-progress" aria-hidden="true"><i /></span>}
    </span>
  )
}

/**
 * En haut de l'écran pasteur : le minuteur s'il est actif, sinon l'horloge (§4.3), chacun au style
 * choisi dans Paramètres › Horloge et minuteurs.
 */
export function TimerOrClock({ timer, prefix, lang, style = DEFAULT_TIMER_STYLE }: {
  timer: ReturnTimer | null
  prefix: TimerDisplayPrefix
  lang: Lang
  style?: Readonly<TimerDisplayStyle>
}): JSX.Element {
  if (!timer?.text) return <Clock prefix={prefix} lang={lang} style={style.clock} />
  return <PastorTimer timer={timer} prefix={prefix} lang={lang} style={style.timer} />
}

/** Compte à rebours projeté plein écran sur la sortie assemblée (contenu `kind: 'timer'`). */
export function ProjectedCountdown({ text, label, style = DEFAULT_TIMER_STYLE.countdown, className = 'pc', inline = false }: {
  text: string
  label?: string
  style?: Readonly<CountdownDisplayStyle>
  /** Cadre du contexte : `pc` sur la projection, `cdprev` dans les aperçus des Paramètres. */
  className?: string
  /** Éléments en ligne (aperçus des Paramètres, posés dans des boutons). */
  inline?: boolean
}): JSX.Element {
  const Box = inline ? 'span' : 'div'
  return (
    <Box className={`${className} cd`} data-cd-style={style.preset} data-cd-size={style.size}>
      <Box className="ptimer cd-value">{text}</Box>
      {style.showLabel && label && <Box className="pref cd-label">{label}</Box>}
    </Box>
  )
}
