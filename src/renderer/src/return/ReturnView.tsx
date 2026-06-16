import { useEffect, useState } from 'react'
import type { ProjectionPayload, ReturnTimer } from '@shared/types'
import { api } from '@/lib/api'
import { applyTheme } from '@/lib/theme'
import { returnContentOf } from '@/lib/returncontent'
import { renderEmphasis } from '@/lib/emphasis'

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
  const clock = useClock()

  useEffect(() => api.projection.onUpdate(setPayload), [])
  useEffect(() => api.returnScreen.onContent(setPayload), [])
  useEffect(() => api.returnScreen.onTimer((tm) => setTimer(tm.text ? tm : null)), [])
  useEffect(() => { void api.settings.get().then((s) => applyTheme(s.theme)) }, [])
  useEffect(() => api.projection.onTheme(applyTheme), [])

  const content = returnContentOf(payload)
  const emph = content?.emphasis && content.emphasis.length ? new Set(content.emphasis) : undefined
  return (
    <div className="rscreen" style={{ '--emph': content?.emphasisColor ?? '#f1c875' } as React.CSSProperties}>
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
                ? content.verses.map((v) => <span key={v.n}>{renderEmphasis(v.text, v.n, emph)}{' '}</span>)
                : renderEmphasis(content.text, 0, emph)}
            </div>
            {content.ref && <div className="rref">{content.ref}</div>}
          </>
        ) : (
          <div className="ridle">En attente…</div>
        )}
      </div>
    </div>
  )
}
