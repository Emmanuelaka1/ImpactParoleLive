import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import type { DerouleDocument, DerouleItem, DerouleLibrary, DerouleTemplateSummary, MediaItem } from '@shared/types'
import { api } from '@/lib/api'
import { setProjectionBackground } from '@/lib/outputBackgrounds'
import { derouleIcon } from '@/lib/deroule'
import { useT } from '@/lib/i18n'
import { previewDerouleItem, projectDerouleItem, type Stage } from '../stage'

type DType = DerouleItem['type']
type PerPage = number | 'auto'
const ADD: { type: DType; labelKey: string }[] = [
  { type: 'verse', labelKey: 'deroule.newVerse' },
  { type: 'song', labelKey: 'songs.newTitle' },
  { type: 'image', labelKey: 'deroule.image' },
  { type: 'video', labelKey: 'deroule.video' },
  { type: 'announcement', labelKey: 'deroule.announcement' },
  { type: 'timer', labelKey: 'deroule.countdown' },
  { type: 'black', labelKey: 'deroule.black' }
]
const PER_PAGE_OPTIONS: PerPage[] = ['auto', 1, 2, 3, 4, 5, 6]
/** Durée d'affichage du bandeau « Annuler », suspendue tant qu'il a le focus ou le survol. */
export const UNDO_DELAY_MS = 6000

/** Suppression annulable : l'élément, sa place et son état (en direct / actif) au moment de la suppression. */
interface RemovedEntry { serviceId: number; item: DerouleItem; index: number; wasProjected: boolean; wasActive: boolean }

/** Ctrl+Z (ou Cmd+Z) seul, hors des zones de saisie : leur propre annulation reste prioritaire. */
function isUndoShortcut(event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.repeat) return false
  if (event.key.toLowerCase() !== 'z') return false
  return !event.composedPath().some((target) => target instanceof HTMLElement
    && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable))
}

export default function DerouleScreen({
  stage,
  refreshKey,
  perPage,
  onPerPageChange,
  onServiceChange
}: {
  stage: Stage
  refreshKey?: number
  perPage: PerPage
  onPerPageChange: (value: PerPage) => void
  onServiceChange?: () => void
}): JSX.Element {
  const t = useT()
  const [items, setItems] = useState<DerouleItem[]>([])
  const [library, setLibrary] = useState<DerouleLibrary | null>(null)
  const serviceIdRef = useRef<number | null>(null)
  const onServiceChangeRef = useRef(onServiceChange)
  onServiceChangeRef.current = onServiceChange
  const operationQueue = useRef<Promise<unknown>>(Promise.resolve())
  const loadingRef = useRef(true)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [serviceDraft, setServiceDraft] = useState<{ template: DerouleTemplateSummary | null; title: string } | null>(null)
  const [deleteTemplateId, setDeleteTemplateId] = useState<number | null>(null)
  const [operationError, setOperationError] = useState('')
  const [needsReload, setNeedsReload] = useState(false)
  const [notice, setNotice] = useState('')
  const [active, setActive] = useState<number | null>(null)
  const [projected, setProjected] = useState<number | null>(null)
  const projectedRef = useRef<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [backgroundError, setBackgroundError] = useState(false)
  const [backgroundApplyError, setBackgroundApplyError] = useState(false)
  const [reload, setReload] = useState(0)
  const savingRef = useRef(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuTriggerRef = useRef<HTMLElement | null>(null)
  const [newType, setNewType] = useState<DType>('verse')
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)
  const [fonds, setFonds] = useState<MediaItem[]>([])
  const [bgPickFor, setBgPickFor] = useState<number | null>(null)
  const [contextMenu, setContextMenu] = useState<{ id: number; x: number; y: number } | null>(null)
  // Dernière suppression annulable : liée au déroulé où elle a eu lieu.
  const [removed, setRemoved] = useState<RemovedEntry | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(undoTimer.current), [])
  // Le bandeau « Annuler » reste affiché tant qu'il a le focus ou le survol (délai réglable, WCAG 2.2.1).
  const undoHold = useRef({ focus: false, hover: false })
  const undoBannerRef = useRef<HTMLDivElement>(null)
  const undoButtonRef = useRef<HTMLButtonElement>(null)
  // Annonce de la suppression, posée une seule fois par armUndo et distincte du bandeau visible :
  // celui-ci est masqué pendant chaque enregistrement puis réaffiché, et sa réinsertion dans la
  // région live ferait répéter « … retiré du déroulé » après un simple déplacement.
  // La clé change à chaque armement : une nouvelle suppression est annoncée même à libellé identique.
  const [undoAnnouncement, setUndoAnnouncement] = useState<{ key: number; text: string } | null>(null)
  const undoAnnouncementSeq = useRef(0)
  // Après une suppression ou une annulation, le focus va sur le bouton « Supprimer » de cet élément
  // (ou sur « Ajouter » s'il n'en reste aucun) plutôt que de retomber sur la page, où Entrée projetterait.
  // Pas sur la ligne elle-même : son focus la sélectionnerait, et Entrée la projetterait.
  // Si l'annulation échoue, il revient sur « Annuler », réaffiché pour un nouvel essai.
  const [pendingFocus, setPendingFocus] = useState<{ id: number | null; undo?: boolean } | null>(null)
  const removeButtons = useRef(new Map<number, HTMLButtonElement>())
  const addButtonRef = useRef<HTMLButtonElement>(null)

  const enqueue = <T,>(action: () => Promise<T>): Promise<T> => {
    const pending = operationQueue.current.then(action)
    operationQueue.current = pending.catch(() => undefined)
    return pending
  }
  const expireUndo = (): void => {
    setRemoved(null)
    setUndoAnnouncement(null)
  }
  const clearUndo = (): void => {
    clearTimeout(undoTimer.current)
    expireUndo()
  }
  const resetServiceSelection = (): void => {
    clearUndo()
    setActive(null)
    setProjected(null)
    projectedRef.current = null
    setBgPickFor(null)
    setContextMenu(null)
    setDragIdx(null)
    setOverIdx(null)
    setServiceDraft(null)
    setDeleteTemplateId(null)
    setBackgroundApplyError(false)
    menuTriggerRef.current = null
  }

  // Recharge à l'ouverture et à chaque mutation externe (ex. « Mettre à jour » depuis l'aperçu).
  useEffect(() => {
    let cancelled = false
    loadingRef.current = true
    setLoading(true)
    setLoadError(false)
    void enqueue(async () => {
      if (cancelled) return
      const document = await api.deroule.document()
      const nextLibrary = await api.deroule.library()
      if (document.id !== nextLibrary.currentServiceId) throw new Error('service-changed')
      if (cancelled) return
      const changed = serviceIdRef.current != null && serviceIdRef.current !== nextLibrary.currentServiceId
      serviceIdRef.current = nextLibrary.currentServiceId
      setItems(document.items)
      setLibrary(nextLibrary)
      setNeedsReload(false)
      setOperationError('')
      setSaveError(false)
      if (changed) {
        resetServiceSelection()
        onServiceChangeRef.current?.()
      }
    })
      .catch(() => { if (!cancelled) setLoadError(true) })
      .finally(() => {
        if (!cancelled) {
          loadingRef.current = false
          setLoading(false)
        }
      })
    return () => { cancelled = true }
  }, [refreshKey, reload])
  useEffect(() => {
    let cancelled = false
    void api.media.list('Tous')
      .then((media) => { if (!cancelled) setFonds(media.filter((item) => item.type === 'image' || item.type === 'video')) })
      .catch(() => { if (!cancelled) setBackgroundError(true) })
    return () => { cancelled = true }
  }, [])
  useEffect(() => {
    if (active != null && !items.some((item) => item.id === active)) setActive(null)
    if (projected != null && !items.some((item) => item.id === projected)) {
      setProjected(null)
      projectedRef.current = null
    }
    if (bgPickFor != null && !items.some((item) => item.id === bgPickFor)) setBgPickFor(null)
  }, [items, active, projected, bgPickFor])
  useEffect(() => {
    if (!contextMenu) return undefined
    // A focus-induced scroll would immediately dismiss the menu via the scroll listener.
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    const close = (): void => setContextMenu(null)
    // Scrolling the trigger into view can leave a queued scroll event behind
    // the contextmenu event. Only a new movement should dismiss the open menu.
    const scrollPositions = new Map<Element, { top: number; left: number }>()
    for (let element = menuTriggerRef.current; element; element = element.parentElement) {
      scrollPositions.set(element, { top: element.scrollTop, left: element.scrollLeft })
    }
    const viewportPosition = { top: window.scrollY, left: window.scrollX }
    const closeOnScroll = (event: Event): void => {
      if (event.target instanceof Element) {
        const position = scrollPositions.get(event.target)
        if (position?.top === event.target.scrollTop && position.left === event.target.scrollLeft) return
      } else if (viewportPosition.top === window.scrollY && viewportPosition.left === window.scrollX) {
        return
      }
      close()
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close()
        menuTriggerRef.current?.focus({ preventScroll: true })
      }
    }
    window.addEventListener('click', close)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [contextMenu])

  /** Affecte (ou retire) un fond propre à un élément du déroulé. */
  const setItemBg = async (d: DerouleItem, m: MediaItem | null): Promise<void> => {
    const background = m ? { src: m.src, mediaType: m.type === 'video' ? ('video' as const) : ('image' as const), scrim: 0.45 } : undefined
    if (!await commit(items.map((it) => (it.id === d.id ? { ...it, background } : it)))) return
    if (projectedRef.current === d.id && background) {
      try { await setProjectionBackground(background) }
      catch { setBackgroundApplyError(true) }
    }
    setBgPickFor(null)
  }

  const mutationDisabled = loading || saving || loadError || needsReload || !library
  const undoVisible = !!removed && !loading && !saving
  // Focus différé : la ligne visée n'est rendue (et son bouton réactivé) qu'après l'enregistrement.
  useEffect(() => {
    const target = pendingFocus
    if (!target || mutationDisabled) return
    setPendingFocus(null)
    const button = target.undo ? undoButtonRef.current
      : target.id == null ? addButtonRef.current : removeButtons.current.get(target.id)
    ;(button ?? addButtonRef.current)?.focus()
  }, [pendingFocus, items, mutationDisabled])
  // Ctrl+Z annule la dernière suppression tant que le bandeau est visible.
  const undoRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    if (!undoVisible || mutationDisabled) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || !isUndoShortcut(event)) return
      event.preventDefault()
      undoRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoVisible, mutationDisabled])
  const mutate = async (action: (serviceId: number) => Promise<void>, errorKey: string): Promise<boolean> => {
    const expectedServiceId = serviceIdRef.current
    if (loadingRef.current || loadError || needsReload || savingRef.current || expectedServiceId == null) return false
    savingRef.current = true
    setSaving(true)
    setSaveError(false)
    setBackgroundApplyError(false)
    setOperationError('')
    setNotice('')
    try {
      await enqueue(async () => {
        const latest = await api.deroule.library()
        if (latest.currentServiceId !== expectedServiceId) {
          setNeedsReload(true)
          throw new Error('service-changed')
        }
        await action(expectedServiceId)
      })
      return true
    } catch (error) {
      if (error instanceof Error && error.message === 'service-changed') setOperationError('deroule.serviceChanged')
      else if (errorKey === 'deroule.saveError') setSaveError(true)
      else setOperationError(errorKey)
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const commit = async (next: DerouleItem[]): Promise<boolean> => {
    const renum = next.map((it, i) => ({ ...it, order: i + 1 }))
    return mutate(async (serviceId) => {
      await api.deroule.save(renum, serviceId)
      setItems(renum)
      setLibrary((previous) => previous && ({
        ...previous,
        services: previous.services.map((service) => service.id === serviceId ? { ...service, itemCount: renum.length } : service)
      }))
    }, 'deroule.saveError')
  }
  const acceptDocument = (document: DerouleDocument): void => {
    serviceIdRef.current = document.id
    setItems(document.items)
    setLibrary((previous) => {
      if (!previous) return previous
      const summary = { id: document.id, title: document.title, date: document.date, itemCount: document.items.length }
      return {
        ...previous,
        currentServiceId: document.id,
        services: previous.services.some((service) => service.id === document.id)
          ? previous.services.map((service) => service.id === document.id ? summary : service)
          : [summary, ...previous.services]
      }
    })
    resetServiceSelection()
    setNotice(t('deroule.serviceOpened', { name: document.title }))
    onServiceChangeRef.current?.()
  }
  const selectService = (id: number): void => {
    if (id === serviceIdRef.current) return
    void mutate(async () => acceptDocument(await api.deroule.selectService(id)), 'deroule.selectError')
  }
  const createService = (event: FormEvent): void => {
    event.preventDefault()
    if (!serviceDraft) return
    const title = serviceDraft.title.trim()
    if (!title || title.length > 120) { setOperationError('deroule.nameRequired'); return }
    const template = serviceDraft.template
    void mutate(async () => {
      acceptDocument(template
        ? await api.deroule.createFromTemplate(template.id, title)
        : await api.deroule.duplicateService(title))
    }, template ? 'deroule.fromTemplateError' : 'deroule.duplicateError')
  }
  const saveTemplate = (event: FormEvent): void => {
    event.preventDefault()
    const name = templateName.trim()
    if (!name || name.length > 120) { setOperationError('deroule.templateNameRequired'); return }
    void mutate(async () => {
      const template = await api.deroule.saveTemplate(name)
      setLibrary((previous) => previous && ({ ...previous, templates: [...previous.templates, template] }))
      setTemplateName('')
      setNotice(t('deroule.templateSaved', { name: template.name }))
    }, 'deroule.templateSaveError')
  }
  const removeTemplate = (id: number): void => {
    void mutate(async () => {
      await api.deroule.removeTemplate(id)
      setLibrary((previous) => previous && ({ ...previous, templates: previous.templates.filter((template) => template.id !== id) }))
      setDeleteTemplateId(null)
      if (serviceDraft?.template?.id === id) setServiceDraft(null)
      setNotice(t('deroule.templateRemoved'))
    }, 'deroule.templateRemoveError')
  }

  const move = (i: number, dir: -1 | 1): void => {
    const j = i + dir
    if (j < 0 || j >= items.length) return
    const next = items.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    void commit(next)
  }
  const startUndoTimer = (): void => {
    clearTimeout(undoTimer.current)
    undoTimer.current = setTimeout(expireUndo, UNDO_DELAY_MS)
  }
  const armUndo = (entry: RemovedEntry): void => {
    undoHold.current = { focus: false, hover: false }
    setRemoved(entry)
    undoAnnouncementSeq.current += 1
    setUndoAnnouncement({ key: undoAnnouncementSeq.current, text: t('deroule.itemRemoved', { label: entry.item.label }) })
    startUndoTimer()
  }
  /** Focus ou survol du bandeau : le délai est suspendu, puis repart en entier quand les deux cessent. */
  const holdUndo = (reason: 'focus' | 'hover', held: boolean): void => {
    undoHold.current[reason] = held
    if (held) clearTimeout(undoTimer.current)
    else if (!undoHold.current.focus && !undoHold.current.hover) startUndoTimer()
  }
  const remove = (id: number): void => {
    const index = items.findIndex((it) => it.id === id)
    const item = items[index]
    const serviceId = serviceIdRef.current
    // Mémorisés avant l'écriture : une fois l'élément retiré de la liste, l'effet de nettoyage les remet à zéro.
    const wasProjected = projectedRef.current === id
    const wasActive = active === id
    // Ligne suivante, ou précédente pour la dernière ; « Ajouter » si la liste devient vide.
    const neighbour = items[index + 1] ?? items[index - 1]
    void commit(items.filter((it) => it.id !== id)).then((saved) => {
      if (!saved || !item || serviceId == null || serviceIdRef.current !== serviceId) return
      setPendingFocus({ id: neighbour?.id ?? null })
      armUndo({ serviceId, item, index, wasProjected, wasActive })
    })
  }
  /** Réinsère l'élément dans la liste COURANTE (déplacements et ajouts faits entre-temps conservés). */
  const undoRemove = (): void => {
    const pending = removed
    // « Annuler » va disparaître avec le bandeau : le focus suivra l'élément restauré.
    const focusInBanner = !!undoBannerRef.current?.contains(document.activeElement)
    clearUndo()
    if (!pending || serviceIdRef.current !== pending.serviceId) return
    // Un ajout fait entre-temps a pu reprendre l'identifiant libéré.
    const item = items.some((it) => it.id === pending.item.id)
      ? { ...pending.item, id: Math.max(0, ...items.map((x) => x.id)) + 1 }
      : pending.item
    const next = items.slice()
    next.splice(Math.min(pending.index, next.length), 0, item)
    // Échec de l'enregistrement : l'annulation reste proposée, sinon l'élément serait perdu.
    void commit(next).then((saved) => {
      if (!saved) {
        if (serviceIdRef.current === pending.serviceId) {
          armUndo(pending)
          // Le bouton qui avait le focus a disparu pendant l'enregistrement : sans cela le focus
          // resterait sur la page, et Entrée (pour réessayer) projetterait l'aperçu.
          if (focusInBanner) setPendingFocus({ id: null, undo: true })
        }
        return
      }
      if (focusInBanner) setPendingFocus({ id: item.id })
      // L'élément revient avec son état EN DIRECT / actif (sous son nouvel id en cas de collision),
      // sans écraser un autre élément projeté ou sélectionné entre-temps.
      if (pending.wasProjected && projectedRef.current == null) {
        projectedRef.current = item.id
        setProjected(item.id)
      }
      if (pending.wasActive) setActive((current) => current ?? item.id)
    })
  }
  undoRef.current = undoRemove
  const duplicate = (it: DerouleItem): void => {
    const i = items.findIndex((x) => x.id === it.id)
    const copy = { ...it, id: Math.max(0, ...items.map((x) => x.id)) + 1 }
    const next = items.slice()
    next.splice(i + 1, 0, copy)
    void commit(next)
  }
  const add = (): void => {
    const def = ADD.find((a) => a.type === newType)!
    void commit([...items, { id: Math.max(0, ...items.map((x) => x.id)) + 1, order: items.length + 1, type: newType, label: t(def.labelKey) }])
  }
  const projectItem = (d: DerouleItem): void => {
    setActive(d.id)
    projectDerouleItem(d, stage)
    setProjected(d.id)
    projectedRef.current = d.id
  }
  const previewItem = (d: DerouleItem): void => {
    setActive(d.id)
    previewDerouleItem(d, stage)
  }
  const editEmphasis = (d: DerouleItem): void => {
    if (d.payload?.kind === 'verse' || d.payload?.kind === 'song') stage.loadForEdit(d.payload, d.id)
  }
  const showContextMenu = (d: DerouleItem, x: number, y: number, trigger: HTMLElement): void => {
    setActive(d.id)
    setBgPickFor(null)
    menuTriggerRef.current = trigger
    const width = 230
    const height = 376
    setContextMenu({
      id: d.id,
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - height - 8))
    })
  }
  const openContextMenu = (d: DerouleItem) => (e: React.MouseEvent<HTMLElement>): void => {
    e.preventDefault()
    showContextMenu(d, e.clientX, e.clientY, e.currentTarget.querySelector<HTMLElement>('.lab') ?? e.currentTarget)
  }
  const runContextAction = (action: () => void): void => {
    action()
    setContextMenu(null)
    menuTriggerRef.current?.focus({ preventScroll: true })
  }

  const onItemKeyDown = (d: DerouleItem, index: number) => (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault()
      event.stopPropagation()
      const rect = event.currentTarget.getBoundingClientRect()
      showContextMenu(d, rect.left, rect.bottom, event.currentTarget)
    } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      event.stopPropagation()
      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        move(index, event.key === 'ArrowUp' ? -1 : 1)
        return
      }
      const buttons = event.currentTarget.closest('.dlist')?.querySelectorAll<HTMLButtonElement>('.drow .lab')
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : index + (event.key === 'ArrowUp' ? -1 : 1)
      buttons?.[Math.max(0, Math.min(next, items.length - 1))]?.focus()
    }
  }
  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Tab') { setContextMenu(null); return }
    if (event.target instanceof HTMLSelectElement) return
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), select'))
    const index = controls.indexOf(document.activeElement as HTMLElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + controls.length) % controls.length
    controls[next]?.focus()
  }

  // --- réordonnancement par glisser-déposer (poignée) ---
  const onDragStart = (i: number) => (e: React.DragEvent): void => {
    if (mutationDisabled) { e.preventDefault(); return }
    setDragIdx(i)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(i))
    const row = (e.currentTarget as HTMLElement).closest('.drow')
    if (row) e.dataTransfer.setDragImage(row as HTMLElement, 16, 16)
  }
  const onDragOver = (i: number) => (e: React.DragEvent): void => {
    if (dragIdx == null) return
    e.preventDefault()
    if (overIdx !== i) setOverIdx(i)
  }
  const onDrop = (i: number) => (e: React.DragEvent): void => {
    e.preventDefault()
    const from = dragIdx
    setDragIdx(null)
    setOverIdx(null)
    if (from == null || from === i || mutationDisabled) return
    const next = items.slice()
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(i, 0, moved)
    void commit(next)
  }
  const onDragEnd = (): void => { setDragIdx(null); setOverIdx(null) }
  const menuItem = contextMenu ? items.find((it) => it.id === contextMenu.id) : null
  const menuIndex = menuItem ? items.findIndex((it) => it.id === menuItem.id) : -1
  const menuCanEdit = menuItem?.payload?.kind === 'verse' || menuItem?.payload?.kind === 'song'
  const activeItem = items.find((item) => item.id === active)
  const projectTarget = activeItem ?? items[0]
  const projectedIndex = projected == null ? -1 : items.findIndex((item) => item.id === projected)
  const currentService = library?.services.find((service) => service.id === library.currentServiceId)
  const itemCountLabel = (count: number): string => t(count === 1 ? 'deroule.oneItem' : 'deroule.itemCount', { count })
  const serviceForm = serviceDraft && (
    <form className="deroule-name-form" onSubmit={createService} aria-label={t(serviceDraft.template ? 'deroule.fromTemplate' : 'deroule.duplicateService')}>
      <label className="deroule-field" htmlFor="deroule-new-title">
        <span>{t('deroule.newServiceName')}</span>
        <input id="deroule-new-title" className="finput" value={serviceDraft.title} maxLength={120} autoFocus required disabled={mutationDisabled}
          onChange={(event) => setServiceDraft({ ...serviceDraft, title: event.target.value })} />
      </label>
      <button className="btn primary" type="submit" disabled={mutationDisabled}>{t(serviceDraft.template ? 'deroule.createService' : 'deroule.createCopy')}</button>
      <button className="btn" type="button" disabled={saving} onClick={() => setServiceDraft(null)}>{t('deroule.cancel')}</button>
    </form>
  )

  return (
    <div className="card deroule-card">
      <div className="ch deroule-head">
        <span className="ch-main"><i aria-hidden="true" className="ti ti-list-check" /> {t('deroule.heading')}</span>
        <span className="deroule-count" title={t('core.itemCount')}>{items.length}</span>
        <span className="ch-r">
          <button className="btn" onClick={() => activeItem && duplicate(activeItem)} disabled={!activeItem || mutationDisabled} title={t(activeItem ? 'deroule.duplicateHint' : 'deroule.duplicateNeedsSelection')}><i aria-hidden="true" className="ti ti-copy" /> {t('deroule.duplicate')}</button>
          <button className="btn primary" onClick={() => projectTarget && projectItem(projectTarget)} disabled={!projectTarget}><i aria-hidden="true" className="ti ti-device-tv" /> {t('btn.project')}</button>
        </span>
      </div>
      <div className="deroule-library-bar">
        <label className="deroule-field" htmlFor="deroule-current-service">
          <span>{t('deroule.currentService')}</span>
          <select id="deroule-current-service" className="fselect" value={library?.currentServiceId ?? ''} disabled={mutationDisabled}
            onChange={(event) => selectService(Number(event.target.value))}>
            {!library && <option value="">{t('deroule.loading')}</option>}
            {library?.services.map((service) => <option key={service.id} value={service.id}>{service.title} · {itemCountLabel(service.itemCount)}</option>)}
          </select>
        </label>
        <button className="btn" disabled={mutationDisabled} aria-expanded={serviceDraft?.template === null}
          onClick={() => setServiceDraft(serviceDraft?.template === null ? null : { template: null, title: `${(currentService?.title ?? '').slice(0, 110)} — ${t('deroule.copySuffix')}` })}>
          <i aria-hidden="true" className="ti ti-copy" /> {t('deroule.duplicateService')}
        </button>
        <button className="btn" disabled={!library} aria-expanded={templatesOpen} aria-controls="deroule-templates" onClick={() => setTemplatesOpen(!templatesOpen)}>
          <i aria-hidden="true" className="ti ti-template" /> {t('deroule.templates')} <span className="deroule-template-count">{library?.templates.length ?? 0}</span>
        </button>
      </div>
      {loading && <div className="hintline" role="status">{t('deroule.loading')}</div>}
      {saving && <div className="hintline" role="status">{t('deroule.saving')}</div>}
      {loadError && <div className="hintline danger" role="alert">{t('deroule.loadError')} <button className="btn" onClick={() => setReload((value) => value + 1)}>{t('deroule.retry')}</button></div>}
      {saveError && <div className="hintline danger" role="alert">{t('deroule.saveError')}</div>}
      {operationError && <div className="hintline danger" role="alert">{t(operationError)} {needsReload && <button className="btn" onClick={() => setReload((value) => value + 1)}>{t('deroule.reload')}</button>}</div>}
      {backgroundApplyError && <div className="hintline danger" role="alert">{t('deroule.backgroundApplyError')}</div>}
      {notice && !loading && !saving && <div className="flashline" role="status"><i aria-hidden="true" className="ti ti-check" /> {notice}</div>}
      {/* Région d'annonce montée en permanence et masquée visuellement : un texte inséré dans une
          région déjà présente est annoncé de façon fiable. Elle ne dépend que de l'armement de
          l'annulation, pas des enregistrements qui masquent temporairement le bandeau ci-dessous. */}
      <div className="deroule-undo-live sr-only" role="status">
        {undoAnnouncement && <span key={undoAnnouncement.key}>{undoAnnouncement.text}</span>}
      </div>
      {undoVisible && removed && (
        <div
          ref={undoBannerRef}
          className="flashline deroule-undo"
          onFocus={() => holdUndo('focus', true)}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) holdUndo('focus', false) }}
          onMouseEnter={() => holdUndo('hover', true)}
          onMouseLeave={() => holdUndo('hover', false)}
        >
          {/* Texte déjà exposé par la région d'annonce juste avant : masqué ici pour ne pas le lire deux fois. */}
          <i aria-hidden="true" className="ti ti-check" /><span aria-hidden="true">{t('deroule.itemRemoved', { label: removed.item.label })}</span>
          <button ref={undoButtonRef} className="btn" disabled={mutationDisabled} onClick={undoRemove}><i aria-hidden="true" className="ti ti-arrow-back-up" /> {t('deroule.undo')}</button>
        </div>
      )}
      {serviceDraft?.template === null && serviceForm}
      {templatesOpen && library && (
        <section id="deroule-templates" className="deroule-templates" aria-label={t('deroule.templates')}>
          <div className="deroule-template-intro"><h3>{t('deroule.templates')}</h3><p>{t('deroule.templatesHint')}</p></div>
          <form className="deroule-name-form" onSubmit={saveTemplate} aria-label={t('deroule.saveTemplate')}>
            <label className="deroule-field" htmlFor="deroule-template-name">
              <span>{t('deroule.templateName')}</span>
              <input id="deroule-template-name" className="finput" value={templateName} maxLength={120} required disabled={mutationDisabled}
                placeholder={t('deroule.templatePlaceholder')} onChange={(event) => setTemplateName(event.target.value)} />
            </label>
            <button className="btn" type="submit" disabled={mutationDisabled}><i aria-hidden="true" className="ti ti-device-floppy" /> {t('deroule.saveTemplate')}</button>
          </form>
          {library.templates.length === 0 ? <p className="deroule-templates-empty">{t('deroule.noTemplates')}</p> : (
            <ul className="deroule-template-list">
              {library.templates.map((template) => (
                <li key={template.id} className="deroule-template-row">
                  <div className="deroule-template-main">
                    <div className="deroule-template-label"><strong>{template.name}</strong><span>{itemCountLabel(template.itemCount)}</span></div>
                    <button className="btn" disabled={mutationDisabled} aria-label={`${t('deroule.fromTemplate')} ${template.name}`} onClick={() => { setServiceDraft({ template, title: template.name }); setDeleteTemplateId(null) }}>
                      <i aria-hidden="true" className="ti ti-file-plus" /> {t('deroule.createService')}
                    </button>
                    <button className="iconbtn" disabled={mutationDisabled} aria-label={`${t('deroule.removeTemplate')} ${template.name}`} title={t('deroule.removeTemplate')}
                      onClick={() => { setDeleteTemplateId(template.id); setServiceDraft(null) }}><i aria-hidden="true" className="ti ti-trash" /></button>
                  </div>
                  {serviceDraft?.template?.id === template.id && serviceForm}
                  {deleteTemplateId === template.id && (
                    <div className="deroule-template-confirm" role="group" aria-label={t('deroule.confirmRemoval')}>
                      <p>{t('deroule.removeTemplateConfirm', { name: template.name })}</p>
                      <button className="btn" autoFocus disabled={saving} onClick={() => setDeleteTemplateId(null)}>{t('deroule.cancel')}</button>
                      <button className="btn danger" disabled={mutationDisabled} onClick={() => removeTemplate(template.id)}>{t('deroule.removeTemplate')}</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {!loading && !loadError && items.length === 0 ? (
        <div className="empty">{t('deroule.empty')}</div>
      ) : (
        <div className="dlist">
          {items.map((d, i) => (
            <Fragment key={d.id}>
              <div
                className={`drow${active === d.id ? ' on' : ''}${overIdx === i && dragIdx !== i ? ' over' : ''}${dragIdx === i ? ' dragging' : ''}`}
                onDragOver={onDragOver(i)}
                onDrop={onDrop(i)}
                onContextMenu={openContextMenu(d)}
              >
                <i aria-hidden="true" className="ti ti-grip-vertical grip" draggable={!mutationDisabled} onDragStart={onDragStart(i)} onDragEnd={onDragEnd} title={t('deroule.dragHint')} />
                <span className="n">{d.order}</span>
                <button className="lab" onClick={() => projectItem(d)} onFocus={() => setActive(d.id)} onKeyDown={onItemKeyDown(d, i)} aria-label={`${t('btn.project')} ${d.label}`} title={d.label}>
                  <i aria-hidden="true" className={`ti ${derouleIcon(d.type)}`} /> <span>{d.label}</span>
                  {projected === d.id && <span className="dstate live"><i aria-hidden="true" className="ti ti-broadcast" /> {t('deroule.live')}</span>}
                  {(projectedIndex < 0 ? i === 0 : i === projectedIndex + 1) && <span className="dstate next">{t('deroule.next')}</span>}
                </button>
                {d.duration && <span className="dur">{d.duration}</span>}
                <span className="ord">
                  <button className="iconbtn" onClick={() => previewItem(d)} aria-label={`${t('deroule.preview')} ${d.label}`} title={t('deroule.preview')}><i aria-hidden="true" className="ti ti-eye" /></button>
                  <button className={`iconbtn${d.background ? ' on' : ''}`} onClick={() => setBgPickFor(bgPickFor === d.id ? null : d.id)} aria-label={t('deroule.backgroundLabel')} aria-expanded={bgPickFor === d.id} title={t('deroule.backgroundHint')}><i aria-hidden="true" className="ti ti-photo" /></button>
                  {(d.payload?.kind === 'verse' || d.payload?.kind === 'song') && (
                    <button className="iconbtn" onClick={() => d.payload && stage.loadForEdit(d.payload, d.id)} aria-label={t('core.editEmphasis')} title={t('deroule.editEmphasisHint')}><i aria-hidden="true" className="ti ti-highlight" /></button>
                  )}
                  <button className="iconbtn" onClick={() => move(i, -1)} disabled={mutationDisabled || i === 0} aria-label={t('core.moveUp')} title={t('deroule.moveUpHint')}><i aria-hidden="true" className="ti ti-chevron-up" /></button>
                  <button className="iconbtn" onClick={() => move(i, 1)} disabled={mutationDisabled || i === items.length - 1} aria-label={t('core.moveDown')} title={t('deroule.moveDownHint')}><i aria-hidden="true" className="ti ti-chevron-down" /></button>
                  <button className="iconbtn" ref={(button) => { if (button) removeButtons.current.set(d.id, button); else removeButtons.current.delete(d.id) }} onClick={() => remove(d.id)} disabled={mutationDisabled} aria-label={t('core.delete')} title={t('core.delete')}><i aria-hidden="true" className="ti ti-trash" /></button>
                </span>
              </div>
              {bgPickFor === d.id && (
                <div className="bgrow">
                  {backgroundError && <span className="hintline danger" role="alert">{t('deroule.backgroundError')}</span>}
                  <button className={`bgmini none${!d.background ? ' on' : ''}`} disabled={mutationDisabled} onClick={() => { void setItemBg(d, null) }} title={t('core.noOwnBackground')}><i aria-hidden="true" className="ti ti-ban" /></button>
                  {fonds.map((m) => (
                    <button key={m.id} className={`bgmini${d.background?.src === m.src ? ' on' : ''}`} disabled={mutationDisabled} onClick={() => { void setItemBg(d, m) }} title={m.title}>
                      {m.type === 'video'
                        // Aucun lecteur vidéo par vignette : poster persistant ou icône de repli.
                        ? m.poster ? <img src={m.poster} alt={m.title} loading="lazy" decoding="async" /> : <i aria-hidden="true" className="ti ti-video" />
                        : <img src={m.src} alt={m.title} loading="lazy" decoding="async" />}
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
      <div className="dadd">
        <select className="fselect" aria-label={t('deroule.addType')} value={newType} disabled={mutationDisabled} onChange={(e) => setNewType(e.target.value as DType)}>
          {ADD.map((a) => <option key={a.type} value={a.type}>{t(a.labelKey)}</option>)}
        </select>
        <button ref={addButtonRef} className="btn" onClick={add} disabled={mutationDisabled}><i aria-hidden="true" className="ti ti-plus" /> {t('deroule.addItem')}</button>
      </div>
      {contextMenu && menuItem && (
        <div
          ref={menuRef}
          className="deroule-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          aria-label={t('core.actionsFor', { label: menuItem.label })}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={onMenuKeyDown}
        >
          <div className="ctx-title" title={menuItem.label}>{menuItem.label}</div>
          <button role="menuitem" onClick={() => runContextAction(() => previewItem(menuItem))}><i aria-hidden="true" className="ti ti-eye" /> {t('core.preview')}</button>
          <button role="menuitem" className="primary" onClick={() => runContextAction(() => projectItem(menuItem))}><i aria-hidden="true" className="ti ti-device-tv" /> {t('core.project')}</button>
          <div className="ctx-select-row">
            <label htmlFor={`deroule-per-page-${menuItem.id}`}><i aria-hidden="true" className="ti ti-layout-rows" /> {t('core.versesPerPageShort')}</label>
            <select
              id={`deroule-per-page-${menuItem.id}`}
              value={String(perPage)}
              onChange={(e) => onPerPageChange(e.target.value === 'auto' ? 'auto' : Number(e.target.value))}
              aria-label={t('core.versesPerPage')}
            >
              {PER_PAGE_OPTIONS.map((value) => (
                <option key={String(value)} value={value}>{value === 'auto' ? t('core.perPageAuto') : t('core.perPage', { count: value })}</option>
              ))}
            </select>
          </div>
          <button role="menuitem" disabled={!menuCanEdit} onClick={() => runContextAction(() => editEmphasis(menuItem))}><i aria-hidden="true" className="ti ti-highlight" /> {t('core.editEmphasis')}</button>
          <button role="menuitem" onClick={() => runContextAction(() => setBgPickFor(bgPickFor === menuItem.id ? null : menuItem.id))}><i aria-hidden="true" className="ti ti-photo" /> {t('core.ownBackground')}</button>
          <div className="ctx-sep" />
          <button role="menuitem" disabled={mutationDisabled} onClick={() => runContextAction(() => duplicate(menuItem))}><i aria-hidden="true" className="ti ti-copy" /> {t('core.duplicate')}</button>
          <button role="menuitem" disabled={mutationDisabled || menuIndex <= 0} onClick={() => runContextAction(() => move(menuIndex, -1))}><i aria-hidden="true" className="ti ti-chevron-up" /> {t('core.moveUp')}</button>
          <button role="menuitem" disabled={mutationDisabled || menuIndex < 0 || menuIndex >= items.length - 1} onClick={() => runContextAction(() => move(menuIndex, 1))}><i aria-hidden="true" className="ti ti-chevron-down" /> {t('core.moveDown')}</button>
          <div className="ctx-sep" />
          <button role="menuitem" className="danger" disabled={mutationDisabled} onClick={() => runContextAction(() => remove(menuItem.id))}><i aria-hidden="true" className="ti ti-trash" /> {t('core.delete')}</button>
        </div>
      )}
    </div>
  )
}
