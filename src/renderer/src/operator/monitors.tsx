import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ProjectionBackground } from '@shared/types'
import { LangContext, useT } from '@/lib/i18n'
import { getReturnTimer, subscribeReturnTimer } from '@/lib/returnbus'
import type { ReturnContent } from '@/lib/returncontent'
import { DEFAULT_EMPHASIS_COLOR, emphasisSet, renderEmphasis } from '@/lib/emphasis'
import { BackgroundLayer, TimerOrClock, VerseRows } from '@/components/OutputLayers'
import { VerseReference } from '@/components/VerseReference'
import { useReferenceStyle } from '@/lib/referenceStyleBus'
import { useTimerStyle } from '@/lib/timerStyleBus'
import { useChurchBrand } from '@/lib/churchBrandBus'
import { ChurchBrandMark } from '@/components/ChurchBrandMark'
import type { ChurchBrandScreen } from '@shared/churchBrand'
import { verseLayoutClass, type VerseLayoutSource } from '@/lib/verseLayout'
import type { Slide } from './stage'

/**
 * Moniteurs du dock opérateur (aperçu / direct, assemblée / pasteur) : miniatures des fenêtres
 * de sortie, construites avec les mêmes briques (fond, versets, décompteur) que les vraies fenêtres.
 */

/** Rend un texte mot à mot : surligne par position (clé `<vid>:<index>`), cliquable si `onToggle`. */
function Words({ text, vid, emphasis, onToggle }: { text: string; vid: number; emphasis?: Set<string>; onToggle?: (vid: number, i: number, shift: boolean) => void }): JSX.Element {
  const t = useT()
  return (
    <>
      {text.split(/(\s+)/).map((tok, i) => {
        if (tok.trim() === '') return tok
        const highlighted = emphasis?.has(`${vid}:${i}`) ?? false
        const className = `${onToggle ? 'word word-action' : ''}${highlighted ? ' hl' : ''}`
        return onToggle ? (
          <button
            type="button"
            key={`${vid}-${i}`}
            className={className}
            aria-label={t('app.emphasizeWord', { word: tok })}
            aria-pressed={highlighted}
            onClick={(e) => onToggle(vid, i, e.shiftKey)}
          >
            {tok}
          </button>
        ) : (
          <span key={`${vid}-${i}`} className={className}>{tok}</span>
        )
      })}
    </>
  )
}

/** Hauteur (marges comprises) des voisins du texte restés dans le flux de sa cellule. */
function siblingsHeight(el: HTMLElement, box: HTMLElement | null): number {
  if (!box || el.parentElement !== box) return 0
  let total = 0
  for (const child of Array.from(box.children)) {
    if (child === el || !(child instanceof HTMLElement)) continue
    const style = getComputedStyle(child)
    if (style.position === 'absolute' || style.position === 'fixed' || style.display === 'none') continue
    total += child.getBoundingClientRect().height + (Number.parseFloat(style.marginTop) || 0) + (Number.parseFloat(style.marginBottom) || 0)
  }
  return total
}

/**
 * Plus grand pas `0…steps` pour lequel `fits` est vrai (0 si aucun) : le résultat de l'ancienne
 * boucle descendante, pour un ajustement monotone (une police plus petite ne prend pas plus de place).
 * Part de `start`, la dernière taille trouvée : 2 essais quand elle ne change pas (redimensionnement),
 * puis dichotomie au-dessus ou au-dessous (au plus 7 essais, contre 19 pour la boucle).
 */
export function largestFittingStep(fits: (step: number) => boolean, steps: number, start: number): number {
  /** Plus grand pas qui tient dans [low, high], sinon low − 1. */
  const search = (low: number, high: number): number => {
    let best = low - 1
    while (low <= high) {
      const mid = (low + high) >> 1
      if (fits(mid)) {
        best = mid
        low = mid + 1
      } else {
        high = mid - 1
      }
    }
    return best
  }
  const from = Math.min(steps, Math.max(0, start))
  if (fits(from)) {
    if (from === steps || !fits(from + 1)) return from
    return search(from + 2, steps)
  }
  if (from === 0) return 0
  if (fits(from - 1)) return from - 1
  return Math.max(0, search(0, from - 2))
}

/** Ajuste la taille du texte d'un moniteur à sa cellule (pas de 0,5 px entre `max` et `min`). */
function useAutoFitFont<T extends HTMLElement>(active: boolean, watchKey: string, max = 16, min = 7): { ref: React.RefObject<T>; style: React.CSSProperties | undefined } {
  const ref = useRef<T>(null)
  const [fontSize, setFontSize] = useState(max)
  // Dernier pas trouvé (0 = `min`), point de départ de l'ajustement suivant.
  const lastStep = useRef(Math.round((max - min) * 2))

  useEffect(() => {
    if (!active) {
      setFontSize(max)
      return
    }

    let frame = 0
    const fit = (): void => {
      const el = ref.current
      if (!el) return
      const box = el.closest<HTMLElement>('.slidebox-main, .rprev-main') ?? el.parentElement
      // La référence en miniature, posée dans le flux à côté du texte, lui retire sa hauteur ; le
      // rembourrage de la cellule, la place réservée à l'identité de l'église (styles/churchBrand.css).
      const boxStyle = box ? getComputedStyle(box) : null
      const reserved = boxStyle ? (Number.parseFloat(boxStyle.paddingTop) || 0) + (Number.parseFloat(boxStyle.paddingBottom) || 0) : 0
      const availableHeight = Math.max(0, (box?.clientHeight ?? el.clientHeight) - reserved - siblingsHeight(el, box) - 2)
      const availableWidth = Math.max(0, (box?.clientWidth ?? el.clientWidth) - 2)
      if (!availableHeight || !availableWidth) return

      const previousFontSize = el.style.fontSize
      // Chaque essai écrit la taille puis lit la mise en page (un layout forcé) : on en fait le moins possible.
      const sizeAt = (step: number): number => min + step / 2
      const fits = (step: number): boolean => {
        el.style.fontSize = `${sizeAt(step)}px`
        return el.scrollHeight <= availableHeight + 1 && el.scrollWidth <= availableWidth + 1
      }
      const step = largestFittingStep(fits, Math.round((max - min) * 2), lastStep.current)
      lastStep.current = step
      el.style.fontSize = previousFontSize
      setFontSize(sizeAt(step))
    }
    const schedule = (): void => {
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }

    schedule()
    const el = ref.current
    const box = el?.closest<HTMLElement>('.slidebox-main, .rprev-main') ?? el?.parentElement ?? null
    const observer = typeof ResizeObserver !== 'undefined' && box ? new ResizeObserver(schedule) : null
    if (observer && box) observer.observe(box)
    window.addEventListener('resize', schedule)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }, [active, max, min, watchKey])

  return { ref, style: active ? { fontSize } : undefined }
}

/**
 * Contenu d'un moniteur assemblée : média (image/vidéo), versets avec badge, ou texte simple.
 * `reference` (verset projeté) : référence biblique en miniature, au style et à la place de la salle.
 */
export function SlideBox({ slide, emphasis, onToggle, reference }: { slide: Slide; emphasis?: Set<string>; onToggle?: (vid: number, i: number, shift: boolean) => void; reference?: string }): JSX.Element {
  const referenceStyle = useReferenceStyle()
  // Tout réglage qui change l'encombrement de la référence (la cellule, elle, garde sa taille).
  const fitKey = `${slide.title}|${slide.text}|${slide.verses?.map((v) => `${v.n}:${v.text}`).join('|') ?? ''}|${reference ? `${reference}:${referenceStyle.preset}:${referenceStyle.position}:${referenceStyle.size}:${referenceStyle.version}:${referenceStyle.transform}` : ''}`
  const fit = useAutoFitFont<HTMLDivElement>(!slide.media, fitKey)
  const miniReference = reference && !slide.media
    ? <VerseReference className="mref" reference={reference} referenceStyle={referenceStyle} />
    : null
  if (slide.media) {
    return (
      <>
        <div className="mslide">
          {slide.media.type === 'video'
            ? <video src={slide.media.src} poster={slide.media.poster} muted />
            : <img src={slide.media.src} alt={slide.title} />}
        </div>
        <div className="sm">{slide.title}</div>
      </>
    )
  }
  const text = slide.verses ? (
    <div ref={fit.ref} className="big vlines autofit" style={fit.style}>
      {slide.verses.map((v) => (
        <div className="vrow" key={v.n}><span className="vbadge">{v.n}</span><span><Words text={v.text} vid={v.n} emphasis={emphasis} onToggle={onToggle} /></span></div>
      ))}
    </div>
  ) : (
    <div ref={fit.ref} className="big autofit" style={{ whiteSpace: 'pre-line', ...fit.style }}><Words text={slide.text} vid={0} emphasis={emphasis} onToggle={onToggle} /></div>
  )
  // La référence prend sa place dans le cadre (styles/verseReference.css) : le texte s'ajuste au reste.
  return miniReference ? <>{text}{miniReference}</> : text
}

/**
 * Identité de l'église en miniature dans un moniteur assemblée, aux mêmes règles que la projection :
 * écran affiché (`screen`), coin évitant la référence d'un verset (`verse`).
 */
export function MonitorChurchBrand({ screen, verse = false }: { screen: ChurchBrandScreen; verse?: boolean }): JSX.Element | null {
  const brand = useChurchBrand()
  const referenceStyle = useReferenceStyle()
  return <ChurchBrandMark brand={brand} screen={screen} reference={verse ? referenceStyle : null} />
}

/** Cadre 16:9 d'un moniteur assemblée : fond de projection (image/vidéo + voile) sous le contenu. */
export function ProjectionMonitorFrame({
  background,
  children,
  className = '',
  style,
  overlay
}: {
  background?: ProjectionBackground
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
  /** Posé dans un coin du cadre, hors de la cellule ajustée du contenu (identité de l'église). */
  overlay?: React.ReactNode
}): JSX.Element {
  return (
    <div className={`slidebox${className}`} style={style}>
      <BackgroundLayer bg={background} className="slidebox-bg" scrimClassName="slidebox-scrim" />
      <div className="slidebox-main">{children}</div>
      {overlay}
    </div>
  )
}

/** Contenu lisible mis en miroir sur l'écran de retour pasteur (verset/chant/texte ; rien pour un média). */
export function slideContent(slide: Slide | null): ReturnContent | null {
  if (!slide || slide.media) return null
  return { ref: slide.title, text: slide.text, verses: slide.verses, emphasis: slide.emphasis, emphasisColor: slide.emphasisColor }
}

/**
 * Miniature fidèle de l'écran de retour pasteur (§4.3) : horloge en haut, contenu projeté au centre
 * (surlignage des mots compris), décompteur de parole en bas — la mise en page de la fenêtre de retour.
 * L'horloge et le décompteur sont lus ici : leurs mises à jour ne re-rendent pas toute la régie.
 */
export function ReturnPreview({ content, background, black = false, layout = null, verseLineBreak = false, reference }: {
  content: ReturnContent | null
  background?: ProjectionBackground
  black?: boolean
  /**
   * Contenu montré, pour la mise en page des versets : en direct, le payload reçu par l'écran pasteur
   * (son réglage figé à l'envoi) ; en aperçu, un verset sans réglage, qui suit `verseLineBreak`.
   */
  layout?: VerseLayoutSource | null
  /** Réglage courant « un verset par ligne », appliqué faute de réglage dans `layout`. */
  verseLineBreak?: boolean
  /** Verset affiché : sa référence en miniature dans l'en-tête, comme sur l'écran pasteur. */
  reference?: string
}): JSX.Element {
  const lang = useContext(LangContext)
  const referenceStyle = useReferenceStyle()
  const timerStyle = useTimerStyle()
  const timer = useSyncExternalStore(subscribeReturnTimer, getReturnTimer)
  const emph = emphasisSet(content?.emphasis)
  const layoutClass = content ? verseLayoutClass(layout, verseLineBreak) : ''
  const fitKey = content ? `${content.ref ?? ''}|${content.text}|${content.verses?.map((v) => `${v.n}:${v.text}`).join('|') ?? ''}` : ''
  const fit = useAutoFitFont<HTMLDivElement>(!!content, fitKey)
  if (black) return <div className="rprev black" style={{ background: '#000' }} />
  return (
    <div className={`rprev${layoutClass}`} style={{ '--emph': content?.emphasisColor ?? DEFAULT_EMPHASIS_COLOR } as React.CSSProperties}>
      <BackgroundLayer bg={background} className="rprev-bg" scrimClassName="rprev-scrim" />
      {/* En haut à droite : le décompteur s'il est actif, sinon l'horloge (comme la vraie fenêtre pasteur). */}
      <TimerOrClock timer={timer} prefix="rprev-" lang={lang} style={timerStyle} />
      {content && reference && <VerseReference className="mref" reference={reference} referenceStyle={referenceStyle} />}
      <div className="rprev-main">
        {content && (
          <div ref={fit.ref} className="rprev-text autofit" style={fit.style}>
            {content.verses && content.verses.length
              ? <div className="vlines"><VerseRows verses={content.verses} emphasis={emph} /></div>
              : renderEmphasis(content.text, 0, emph)}
          </div>
        )}
      </div>
    </div>
  )
}
