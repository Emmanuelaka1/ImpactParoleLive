import { useEffect, useRef, useState } from 'react'
import type { DisplayInfo } from '@shared/types'
import { api } from '@/lib/api'

export default function OutputSelector(): JSX.Element {
  const [open, setOpen] = useState(false)
  const [monitors, setMonitors] = useState<DisplayInfo[]>([])
  const [projectionId, setProjectionId] = useState<number | null>(null)
  const [mirror, setMirror] = useState<Set<number>>(new Set())
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    Promise.all([api.screens.list(), api.settings.get()]).then(([m, settings]) => {
      setMonitors(m)
      const saved = Number(settings.projectionScreen)
      setProjectionId(m.some((x) => x.id === saved) ? saved : (m.find((x) => !x.primary) ?? m[0])?.id ?? null)
    })
  }, [])

  useEffect(() => {
    const onDoc = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [])

  const projLabel = monitors.find((m) => m.id === projectionId)?.label ?? '—'
  const chooseProjection = (id: number): void => {
    setProjectionId(id)
    void api.screens.setProjection(id)
    void api.settings.save({ projectionScreen: id.toString() })
  }
  const toggleMirror = (id: number): void =>
    setMirror((s) => {
      const next = new Set(s)
      next.has(id) ? next.delete(id) : next.add(id)
      void api.screens.setMirror([...next])
      return next
    })

  return (
    <div className="outsel" ref={ref}>
      <div className="seg btn-out" onClick={() => setOpen((o) => !o)}>
        <span className="on"><span className="dot" /> Projection · {projLabel} <i className="ti ti-chevron-down ca" /></span>
        <span>Retour · —</span>
      </div>
      {open && (
        <div className="scrpop">
          <div className="poph">Sorties d'affichage</div>
          {monitors.map((m) => {
            const isProj = m.id === projectionId
            return (
              <button key={m.id} className={`popr${isProj ? ' on' : ''}`} onClick={() => !m.primary && !isProj && chooseProjection(m.id)}>
                <div><i className={`ti ${m.primary ? 'ti-device-desktop' : 'ti-device-tv'}`} /> {m.label} <small>{m.width}×{m.height}</small></div>
                {m.primary ? (
                  <span className="ptag">Opérateur</span>
                ) : isProj ? (
                  <span className="ptag acc">Projection</span>
                ) : (
                  <span
                    className={`tog${mirror.has(m.id) ? '' : ' off'}`}
                    role="switch"
                    aria-checked={mirror.has(m.id)}
                    onClick={(e) => { e.stopPropagation(); toggleMirror(m.id) }}
                  />
                )}
              </button>
            )
          })}
          <div className={`poprow2${mirror.size ? '' : ' off'}`}><i className="ti ti-copy" /> Dupliquer la projection (miroir) sur les écrans cochés</div>
          <button className="popr"><div><i className="ti ti-user-screen" /> Écran de retour pasteur</div><span className="ptag">— aucun</span></button>
          <div className="popnote">Miroir = même contenu sur plusieurs écrans. Contenu indépendant par écran : à venir (V2+).</div>
        </div>
      )}
    </div>
  )
}
