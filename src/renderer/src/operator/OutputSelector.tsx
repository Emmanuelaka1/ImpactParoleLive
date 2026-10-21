import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { DisplayInfo } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { returnAfterProjectionChange, returnScreenOptions } from '@/lib/outputScreens'

interface OutputSelectorProps {
  /** Écran de retour assigné, piloté par la régie (sinon état interne, lu dans les réglages). */
  returnId?: number | null
  /** Appelé au chargement des réglages et à chaque changement d'écran de retour. */
  onReturnChange?: (id: number | null) => void
}

/** Échec d'un réglage d'écran : journalisé, la régie reste utilisable. */
const reportScreenError = (error: unknown): void => { console.error('[sorties]', error) }

export default function OutputSelector({ returnId: controlledReturnId, onReturnChange }: OutputSelectorProps = {}): JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [monitors, setMonitors] = useState<DisplayInfo[]>([])
  const [projectionId, setProjectionId] = useState<number | null>(null)
  const [ownReturnId, setOwnReturnId] = useState<number | null>(null)
  const returnId = controlledReturnId === undefined ? ownReturnId : controlledReturnId
  const [mirror, setMirror] = useState<Set<number>>(new Set())
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const onReturnChangeRef = useRef(onReturnChange)
  onReturnChangeRef.current = onReturnChange

  const updateReturn = (id: number | null): void => {
    setOwnReturnId(id)
    onReturnChangeRef.current?.(id)
  }

  useEffect(() => {
    let active = true
    Promise.all([api.screens.list(), api.settings.get()]).then(([m, settings]) => {
      if (!active) return
      setMonitors(m)
      const saved = Number(settings.projectionScreen)
      const savedReturn = settings.returnScreen ? Number(settings.returnScreen) : null
      setProjectionId(m.some((x) => x.id === saved) ? saved : (m.find((x) => !x.primary) ?? m[0])?.id ?? null)
      const nextReturn = savedReturn && m.some((x) => x.id === savedReturn) ? savedReturn : null
      setOwnReturnId(nextReturn)
      onReturnChangeRef.current?.(nextReturn)
    }).catch((error: unknown) => {
      // Libellés « Aucun » : le choix des écrans reste possible depuis les Paramètres.
      reportScreenError(error)
    })
    return () => { active = false }
  }, [])

  // À chaque ouverture, écrans et projection sont relus : Paramètres a pu les changer entre-temps
  // (le retour, lui, est partagé en direct par la régie via `returnId`).
  useEffect(() => {
    if (!open) return
    let active = true
    Promise.all([api.screens.list(), api.settings.get()]).then(([m, settings]) => {
      if (!active) return
      setMonitors(m)
      const saved = Number(settings.projectionScreen)
      if (m.some((x) => x.id === saved)) setProjectionId(saved)
    }).catch(reportScreenError)
    return () => { active = false }
  }, [open])

  useEffect(() => {
    const onDoc = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [])

  const closeOnEscape = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Escape' || !open) return
    e.stopPropagation()
    setOpen(false)
    triggerRef.current?.focus()
  }

  const projLabel = monitors.find((m) => m.id === projectionId)?.label ?? t('output.none')
  const returnLabel = monitors.find((m) => m.id === returnId)?.label ?? t('output.none')
  const returnOptions = returnScreenOptions(monitors, projectionId)
  // Un retour choisi dans Paramètres sur l'écran principal (permis là-bas) reste affiché ici.
  const currentReturn = monitors.find((m) => m.id === returnId)
  const returnChoices = currentReturn && !returnOptions.some((m) => m.id === currentReturn.id) ? [currentReturn, ...returnOptions] : returnOptions

  const applyMirror = (next: Set<number>): void => {
    setMirror(next)
    void api.screens.setMirror([...next]).catch(reportScreenError)
  }

  const chooseProjection = (id: number): void => {
    setProjectionId(id)
    const nextMirror = new Set(mirror)
    nextMirror.delete(id)
    if (nextMirror.size !== mirror.size) applyMirror(nextMirror)
    const patch: { projectionScreen: string; returnScreen?: string | null } = { projectionScreen: id.toString() }
    if (returnId !== null && returnAfterProjectionChange(returnId, id) === null) {
      updateReturn(null)
      patch.returnScreen = null
      void api.screens.setReturn(null).catch(reportScreenError)
    }
    void api.screens.setProjection(id).catch(reportScreenError)
    void api.settings.save(patch).catch(reportScreenError)
  }

  const chooseReturn = (value: string): void => {
    const id = value ? Number(value) : null
    const nextReturn = Number.isFinite(id) ? id : null
    updateReturn(nextReturn)
    // Calculé hors d'un updater d'état : l'IPC n'est envoyé qu'une fois, même en StrictMode.
    if (nextReturn !== null && mirror.has(nextReturn)) {
      const next = new Set(mirror)
      next.delete(nextReturn)
      applyMirror(next)
    }
    void api.screens.setReturn(nextReturn).catch(reportScreenError)
    void api.settings.save({ returnScreen: nextReturn === null ? null : nextReturn.toString() }).catch(reportScreenError)
  }

  const toggleMirror = (id: number): void => {
    if (id === projectionId || id === returnId) return
    const next = new Set(mirror)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    applyMirror(next)
  }

  return (
    <div className="outsel" ref={ref} onKeyDown={closeOnEscape}>
      <button
        ref={triggerRef}
        type="button"
        className="seg btn-out"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? 'output-selector-panel' : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="on"><span className="dot" /> {t('output.projection')} · {projLabel} <i className="ti ti-chevron-down ca" aria-hidden="true" /></span>
        <span>{t('output.return')} · {returnLabel}</span>
      </button>
      {open && (
        <div className="scrpop" id="output-selector-panel" role="dialog" aria-labelledby="output-selector-title">
          <div className="poph" id="output-selector-title">{t('output.title')}</div>
          {monitors.map((m) => {
            const isProj = m.id === projectionId
            const isReturn = m.id === returnId
            const isMirror = mirror.has(m.id)
            const selectable = !m.primary && !isProj
            return (
              <div key={m.id} className={`popr${isProj ? ' on' : ''}${isReturn ? ' pastor' : ''}`}>
                <button
                  type="button"
                  className="popr-main"
                  disabled={!selectable}
                  title={selectable ? t('output.setProjection') : undefined}
                  onClick={() => chooseProjection(m.id)}
                >
                  <i aria-hidden="true" className={`ti ${m.primary ? 'ti-device-desktop' : 'ti-device-tv'}`} /> {m.label} <small>{m.width}×{m.height}</small>
                </button>
                {m.primary ? (
                  <span className="ptag">{t('output.operator')}</span>
                ) : isProj ? (
                  <span className="ptag acc">{t('output.projection')}</span>
                ) : isReturn ? (
                  <span className="ptag pastor">{t('output.pastor')}</span>
                ) : (
                  <button
                    type="button"
                    className="mirrorctl"
                    role="switch"
                    aria-checked={isMirror}
                    aria-label={t('output.mirrorLabel', { name: m.label })}
                    title={isMirror ? t('output.removeMirror') : t('output.setMirror')}
                    onClick={() => toggleMirror(m.id)}
                  >
                    <span className={`tog${isMirror ? '' : ' off'}`} aria-hidden="true" />
                    <span className="mirror-label">{t(isMirror ? 'output.mirrorActive' : 'output.mirror')}</span>
                  </button>
                )}
              </div>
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
              {returnChoices.map((m) => <option key={m.id} value={m.id.toString()}>{m.label}</option>)}
            </select>
          </div>
          <div className="popnote">{t('output.hint')}</div>
        </div>
      )}
    </div>
  )
}
