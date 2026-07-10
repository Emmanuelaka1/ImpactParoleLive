import { useEffect, useState } from 'react'
import type { ProjectionBackground, ProjectionPayload, ReturnTimer } from '@shared/types'
import { api } from '@/lib/api'
import { applyTheme } from '@/lib/theme'
import { returnContentOf } from '@/lib/returncontent'
import { renderEmphasis } from '@/lib/emphasis'
import { backgroundFromSettings } from '@/lib/backgrounds'
import { stageReference } from '@/lib/format'

/**
 * Écran de retour pasteur (§4.3) — fenêtre dédiée sur le moniteur de retour : horloge,
 * contenu (miroir de la projection OU envoi dédié à l'écran pasteur) et décompteur de parole.
 */
function useClock(): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return now.toLocaleTimeString('fr-FR')
}

export default function ReturnView(): JSX.Element {
  // Le contenu vient de deux sources, le dernier message reçu l'emporte : la projection
  // assemblée (miroir) et un envoi dédié « écran pasteur » (return:content). Voir App.tsx.
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  const [timer, setTimer] = useState<ReturnTimer | null>(null)
  const [bg, setBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [verseLineBreak, setVerseLineBreak] = useState(false)
  const clock = useClock()

  useEffect(() => api.projection.onUpdate(setPayload), [])
  useEffect(() => api.returnScreen.onContent(setPayload), [])
  useEffect(() => api.returnScreen.onTimer((tm) => setTimer(tm.text ? tm : null)), [])
  useEffect(() => api.returnScreen.onBackground(setBg), [])
  useEffect(() => {
    void Promise.all([api.settings.get(), api.media.list('Tous')]).then(([s, media]) => {
      applyTheme(s.theme)
      setVerseLineBreak(s.verseLineBreak)
      setBg(backgroundFromSettings(s, media, 'return'))
    })
  }, [])
  useEffect(() => api.projection.onTheme(applyTheme), [])

  const content = returnContentOf(payload)
  const isHome = payload?.kind === 'home'
  const effectiveBg = isHome && payload.background ? payload.background : bg
  const emph = content?.emphasis && content.emphasis.length ? new Set(content.emphasis) : undefined
  const isVerse = payload?.kind === 'verse'
  const effectiveVerseLineBreak = isVerse ? payload.verseLineBreak ?? verseLineBreak : verseLineBreak
  const verseLayoutClass = isVerse ? (effectiveVerseLineBreak ? ' verse-lines' : ' verse-inline') : ''
  return (
    <div className={`rscreen${isVerse ? ' verse-mode' : ''}${verseLayoutClass}`} style={{ '--emph': content?.emphasisColor ?? '#f1c875' } as React.CSSProperties}>
      {effectiveBg.src ? (
        effectiveBg.mediaType === 'video'
          ? <video className="rbg" src={effectiveBg.src} autoPlay loop muted playsInline />
          : <img className="rbg" src={effectiveBg.src} alt="" />
      ) : null}
      {effectiveBg.src && <div className="rscrim" style={{ opacity: effectiveBg.scrim }} />}
      {/* En haut à droite : le décompteur s'il est actif, sinon l'horloge (§4.3). */}
      {timer && timer.text ? (
        <div className={`rclock rclock-timer${timer.alert ? ` ${timer.alert}` : ''}`}>
          {timer.label && <span className="rtimer-l">{timer.label}</span>}
          <span className="rtimer-v">{timer.text}</span>
        </div>
      ) : (
        <div className="rclock">{clock}</div>
      )}
      <div className="rmain">
        {content ? (
          <>
            <div className="rtext">
              {content.verses && content.verses.length
                ? (
                    <div className="vlines">
                      {content.verses.map((v) => (
                        <div className="vrow" key={v.n}><span className="vbadge">{v.n}</span><span>{renderEmphasis(v.text, v.n, emph)}</span></div>
                      ))}
                    </div>
                  )
                : renderEmphasis(content.text, 0, emph)}
            </div>
            {content.ref && <div className={`rref${isVerse ? ' verse-ref' : ''}`}>{isVerse ? stageReference(content.ref) : content.ref}</div>}
          </>
        ) : null}
      </div>
    </div>
  )
}
