import { useEffect, useRef, useState } from 'react'
import type { DisplayInfo } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'

export default function OutputSelector(): JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [monitors, setMonitors] = useState<DisplayInfo[]>([])
  const [projectionId, setProjectionId] = useState<number | null>(null)
  const [returnId, setReturnId] = useState<number | null>(null)
  const [mirror, setMirror] = useState<Set<number>>(new Set())
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    Promise.all([api.screens.list(), api.settings.get()]).then(([m, settings]) => {
      setMonitors(m)
      const saved = Number(settings.projectionScreen)
      const savedReturn = settings.returnScreen ? Number(settings.returnScreen) : null
      setProjectionId(m.some((x) => x.id === saved) ? saved : (m.find((x) => !x.primary) ?? m[0])?.id ?? null)
      setReturnId(savedReturn && m.some((x) => x.id === savedReturn) ? savedReturn : null)
    })
  }, [])

  useEffect(() => {
    const onDoc = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [])

  const projLabel = monitors.find((m) => m.id === projectionId)?.label ?? '-'
  const returnLabel = monitors.find((m) => m.id === returnId)?.label ?? '-'
  const returnOptions = monitors.filter((m) => !m.primary && m.id !== projectionId)

  const chooseProjection = (id: number): void => {
    setProjectionId(id)
    const nextMirror = new Set(mirror)
    nextMirror.delete(id)
    if (nextMirror.size !== mirror.size) {
      setMirror(nextMirror)
      void api.screens.setMirror([...nextMirror])
    }
    const patch: { projectionScreen: string; returnScreen?: string | null } = { projectionScreen: id.toString() }
    if (returnId === id) {
      setReturnId(null)
      patch.returnScreen = null
      void api.screens.setReturn(null)
    }
    void api.screens.setProjection(id)
    void api.settings.save(patch)
  }

  const chooseReturn = (value: string): void => {
    const id = value ? Number(value) : null
    const nextReturn = Number.isFinite(id) ? id : null
    setReturnId(nextReturn)
    if (nextReturn !== null) {
      setMirror((s) => {
        if (!s.has(nextReturn)) return s
        const next = new Set(s)
        next.delete(nextReturn)
        void api.screens.setMirror([...next])
        return next
      })
    }
    void api.screens.setReturn(nextReturn)
    void api.settings.save({ returnScreen: nextReturn === null ? null : nextReturn.toString() })
  }

  const toggleMirror = (id: number): void =>
    setMirror((s) => {
      if (id === projectionId || id === returnId) return s
      const next = new Set(s)
      next.has(id) ? next.delete(id) : next.add(id)
      void api.screens.setMirror([...next])
      return next
    })

  return (
    <div className="outsel" ref={ref}>
      <div className="seg btn-out" onClick={() => setOpen((o) => !o)}>
        <span className="on"><span className="dot" /> {t('output.projection')} · {projLabel} <i className="ti ti-chevron-down ca" aria-hidden="true" /></span>
        <span>{t('output.return')} · {returnLabel}</span>
      </div>
      {open && (
        <div className="scrpop">
          <div className="poph">{t('output.title')}</div>
          {monitors.map((m) => {
            const isProj = m.id === projectionId
            const isReturn = m.id === returnId
            const isMirror = mirror.has(m.id)
            const canMirror = !m.primary && !isProj && !isReturn
            return (
              <button
                key={m.id}
                type="button"
                className={`popr${isProj ? ' on' : ''}${isReturn ? ' pastor' : ''}`}
                title={!m.primary && !isProj ? t('output.setProjection') : undefined}
                onClick={() => !m.primary && !isProj && chooseProjection(m.id)}
              >
                <div><i aria-hidden="true" className={`ti ${m.primary ? 'ti-device-desktop' : 'ti-device-tv'}`} /> {m.label} <small>{m.width}×{m.height}</small></div>
                {m.primary ? (
                  <span className="ptag">{t('output.operator')}</span>
                ) : isProj ? (
                  <span className="ptag acc">{t('output.projection')}</span>
                ) : isReturn ? (
                  <span className="ptag pastor">{t('output.pastor')}</span>
                ) : (
                  <span
                    className="mirrorctl"
                    role="switch"
                    aria-checked={isMirror}
                    aria-label={t('output.mirrorLabel', { name: m.label })}
                    title={isMirror ? t('output.removeMirror') : t('output.setMirror')}
                    onClick={(e) => { e.stopPropagation(); if (canMirror) toggleMirror(m.id) }}
                  >
                    <span className={`tog${isMirror ? '' : ' off'}`} />
                    <span className="mirror-label">{t(isMirror ? 'output.mirrorActive' : 'output.mirror')}</span>
                  </span>
                )}
              </button>
            )
          })}
          <div className={`poprow2${mirror.size ? '' : ' off'}`}>
            <i aria-hidden="true" className="ti ti-copy" />
            {mirror.size ? t(mirror.size > 1 ? 'output.mirroredMany' : 'output.mirroredOne', { count: mirror.size }) : t('output.noMirror')}
          </div>
          <div className="popreturn">
            <label className="popreturn-label" htmlFor="return-screen-select"><i aria-hidden="true" className="ti ti-user-screen" /> {t('output.pastorScreen')}</label>
            <select
              id="return-screen-select"
              className="popselect"
              value={returnId?.toString() ?? ''}
              aria-label={t('output.pastorScreen')}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => chooseReturn(e.target.value)}
            >
              <option value="">{t('output.none')}</option>
              {returnOptions.map((m) => <option key={m.id} value={m.id.toString()}>{m.label}</option>)}
            </select>
          </div>
          <div className="popnote">{t('output.hint')}</div>
        </div>
      )}
    </div>
  )
}
