import { useEffect, useState } from 'react'
import type { ProjectionPayload, ReturnTimer } from '@shared/types'
import { api } from '@/lib/api'
import { applyTheme } from '@/lib/theme'

/**
 * Écran de retour pasteur (§4.3) — fenêtre dédiée sur le moniteur de retour : horloge,
 * miroir du contenu projeté (verset/chant/texte) et décompteur de temps de parole.
 */
function useClock(): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return now.toLocaleTimeString('fr-FR')
}

function contentOf(p: ProjectionPayload | null): { ref: string; text: string } | null {
  if (!p) return null
  if (p.kind === 'verse') return { ref: p.reference, text: p.text }
  if (p.kind === 'song') return { ref: p.title, text: p.text }
  if (p.kind === 'text') return { ref: '', text: p.text }
  return null
}

export default function ReturnView(): JSX.Element {
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  const [timer, setTimer] = useState<ReturnTimer | null>(null)
  const clock = useClock()

  useEffect(() => api.projection.onUpdate(setPayload), [])
  useEffect(() => api.returnScreen.onTimer((tm) => setTimer(tm.text ? tm : null)), [])
  useEffect(() => { void api.settings.get().then((s) => applyTheme(s.theme)) }, [])
  useEffect(() => api.projection.onTheme(applyTheme), [])

  const content = contentOf(payload)
  return (
    <div className="rscreen">
      <div className="rclock">{clock}</div>
      <div className="rmain">
        {content ? (
          <>
            <div className="rtext">{content.text}</div>
            {content.ref && <div className="rref">{content.ref}</div>}
          </>
        ) : (
          <div className="ridle">En attente…</div>
        )}
      </div>
      {timer && (
        <div className="rtimer">
          {timer.label && <span className="rtimer-l">{timer.label}</span>}
          <span className="rtimer-v">{timer.text}</span>
        </div>
      )}
    </div>
  )
}
