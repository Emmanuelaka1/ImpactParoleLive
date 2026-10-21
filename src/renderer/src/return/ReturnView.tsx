import { useEffect, useState } from 'react'
import type { ProjectionPayload, ReturnTimer } from '@shared/types'
import { api } from '@/lib/api'
import { returnContentOf } from '@/lib/returncontent'
import { DEFAULT_EMPHASIS_COLOR, emphasisSet, renderEmphasis } from '@/lib/emphasis'
import { useOutputSettings } from '@/lib/useOutputSettings'
import { useOutputTextFit } from '@/lib/useOutputTextFit'
import { VerseReference } from '@/components/VerseReference'
import { BackgroundLayer, TimerOrClock, VerseRows } from '@/components/OutputLayers'

/**
 * Écran de retour pasteur (§4.3) — fenêtre dédiée sur le moniteur de retour : horloge,
 * contenu (miroir de la projection OU envoi dédié à l'écran pasteur) et décompteur de parole.
 */
export default function ReturnView(): JSX.Element {
  // Le contenu vient de deux sources, le dernier message reçu l'emporte : la projection
  // assemblée (miroir) et un envoi dédié « écran pasteur » (return:content). Voir App.tsx.
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  const [timer, setTimer] = useState<ReturnTimer | null>(null)
  const { bg, verseLineBreak, lang, referenceStyle, timerStyle } = useOutputSettings('return')

  useEffect(() => api.projection.onUpdate(setPayload), [])
  useEffect(() => api.returnScreen.onContent(setPayload), [])
  useEffect(() => api.returnScreen.onTimer((tm) => setTimer(tm.text ? tm : null)), [])

  const content = returnContentOf(payload)
  const isHome = payload?.kind === 'home'
  const effectiveBg = isHome && payload.background ? payload.background : bg
  const emph = emphasisSet(content?.emphasis)
  const isVerse = payload?.kind === 'verse'
  const effectiveVerseLineBreak = isVerse ? payload.verseLineBreak ?? verseLineBreak : verseLineBreak
  const verseLayoutClass = isVerse ? (effectiveVerseLineBreak ? ' verse-lines' : ' verse-inline') : ''
  const { frameRef, textRef, titleRef } = useOutputTextFit({
    enabled: content !== null,
    content: payload,
    // La référence garde l'en-tête, mais sa taille et sa version changent la hauteur de celui-ci.
    layout: `${effectiveVerseLineBreak}|${referenceStyle.preset}|${referenceStyle.size}|${referenceStyle.version}`
  })
  if (payload?.kind === 'black') return <div className="rscreen black" style={{ background: '#000' }} />
  return (
    <div className={`rscreen${isVerse ? ' verse-mode' : ''}${verseLayoutClass}`} style={{ '--emph': content?.emphasisColor ?? DEFAULT_EMPHASIS_COLOR } as React.CSSProperties}>
      <BackgroundLayer bg={effectiveBg} className="rbg" scrimClassName="rscrim" />
      <div className="rheader">
        {/* Même style que la salle (taille, version, casse, couleurs) ; la place reste l'en-tête. */}
        {isVerse && content?.ref && <VerseReference className="rref" reference={content.ref} referenceStyle={referenceStyle} />}
        {/* Le décompteur remplace l'horloge lorsqu'un minuteur est actif (§4.3), aux styles choisis. */}
        <TimerOrClock timer={timer} prefix="r" lang={lang} style={timerStyle} />
      </div>
      <div className="rmain" ref={frameRef}>
        {content ? (
          <>
            <div className="rtext" ref={textRef}>
              {content.verses && content.verses.length
                ? <div className="vlines"><VerseRows verses={content.verses} emphasis={emph} /></div>
                : renderEmphasis(content.text, 0, emph)}
            </div>
            {!isVerse && content.ref && <div className="rref" ref={titleRef}>{content.ref}</div>}
          </>
        ) : null}
      </div>
    </div>
  )
}
