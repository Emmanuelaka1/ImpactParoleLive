import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { DerouleItem, MediaItem } from '@shared/types'
import { api } from '@/lib/api'
import { setProjectionBackground } from '@/lib/outputBackgrounds'
import { duplicateDerouleItem, moveDerouleItem, removeDerouleItem, subscribeDeroule, updateDerouleItem } from '@/lib/deroule'
import { PER_PAGE_OPTIONS, derouleIcon, mediaBackground, perPageLabel, type PerPage } from '@/lib/derouleUi'
import { useT } from '@/lib/i18n'
import { previewDerouleItem, projectDerouleItem, type Stage } from '../stage'
import { isContextMenuKey, useContextMenuA11y } from '../useContextMenuA11y'

type PlanError = '' | 'bible.planLoadError' | 'bible.planSaveError' | 'deroule.backgroundApplyError'

/**
 * Panneau « Déroulé du culte » de l'écran Bible.
 * Chaque modification passe par la file de lib/deroule, par id et sur la liste relue en base :
 * une copie locale périmée ne peut plus effacer un élément ajouté ailleurs (navigateur, aperçu,
 * emphase mise à jour). La liste se recharge après chacune de ces écritures, d'où qu'elle vienne.
 */
export default function BiblePlanPanel({
  stage,
  perPage,
  onPerPageChange,
  activeId,
  onActiveChange,
  projectedId,
  onProjectedChange
}: {
  stage: Stage
  perPage: PerPage
  onPerPageChange: (value: PerPage) => void
  /** Dernier élément projeté ou ciblé, conservé par l'écran quand on change de mode. */
  activeId: number | null
  onActiveChange: (id: number | null) => void
  /** Élément projeté depuis ce panneau (jamais un élément seulement ciblé) : seul lui applique un fond en direct. */
  projectedId: number | null
  onProjectedChange: (id: number | null) => void
}): JSX.Element {
  const t = useT()
  const [items, setItems] = useState<DerouleItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<PlanError>('')
  const [fonds, setFonds] = useState<MediaItem[]>([])
  const [bgPickFor, setBgPickFor] = useState<number | null>(null)
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuTriggerRef = useRef<HTMLElement | null>(null)
  const loadSeq = useRef(0)
  const mounted = useRef(false)

  /** Relit le déroulé ; seule la dernière lecture lancée est appliquée. */
  const refresh = (): void => {
    const seq = ++loadSeq.current
    void api.deroule.document().then((document) => {
      if (seq !== loadSeq.current) return
      setItems(document.items)
      setLoaded(true)
      setError((current) => (current === 'bible.planLoadError' ? '' : current))
    }).catch(() => {
      if (seq === loadSeq.current) setError('bible.planLoadError')
    })
  }

  useEffect(() => {
    mounted.current = true
    refresh()
    const unsubscribe = subscribeDeroule(refresh)
    return () => {
      mounted.current = false
      loadSeq.current++
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void api.media.list('Tous')
      .then((media) => { if (!cancelled) setFonds(media.filter((item) => item.type === 'image' || item.type === 'video')) })
      .catch(() => { if (!cancelled) setFonds([]) })
    return () => { cancelled = true }
  }, [])

  // Un élément retiré ailleurs ne doit plus rester actif ni garder son sélecteur de fond ouvert.
  useEffect(() => {
    if (!loaded) return
    if (activeId != null && !items.some((item) => item.id === activeId)) onActiveChange(null)
    if (projectedId != null && !items.some((item) => item.id === projectedId)) onProjectedChange(null)
    if (bgPickFor != null && !items.some((item) => item.id === bgPickFor)) setBgPickFor(null)
  }, [items, loaded])

  /** Écrit via la file ; l'erreur reste affichée jusqu'à la prochaine écriture réussie. */
  const mutate = async (write: () => Promise<void>): Promise<boolean> => {
    try {
      await write()
      if (mounted.current) setError('')
      return true
    } catch {
      if (mounted.current) {
        setError('bible.planSaveError')
        refresh()
      }
      return false
    }
  }

  const projectItem = (item: DerouleItem): void => {
    onActiveChange(item.id)
    onProjectedChange(item.id)
    projectDerouleItem(item, stage)
  }
  const previewItem = (item: DerouleItem): void => {
    onActiveChange(item.id)
    previewDerouleItem(item, stage)
  }
  const editItem = (item: DerouleItem): void => {
    if (item.payload?.kind === 'verse' || item.payload?.kind === 'song') stage.loadForEdit(item.payload, item.id)
  }
  const removeItem = (id: number): void => {
    if (activeId === id) onActiveChange(null)
    if (projectedId === id) onProjectedChange(null)
    void mutate(() => removeDerouleItem(id))
  }
  const setItemBg = async (item: DerouleItem, media: MediaItem | null): Promise<void> => {
    const background = media ? mediaBackground(media) : undefined
    setBgPickFor(null)
    if (!await mutate(() => updateDerouleItem(item.id, { background }))) return
    // Un élément ciblé par le menu contextuel n'est pas à l'écran : seul l'élément projeté change le direct.
    if (projectedId !== item.id || !background) return
    try { await setProjectionBackground(background) }
    catch { if (mounted.current) setError('deroule.backgroundApplyError') }
  }

  const showMenu = (item: DerouleItem, x: number, y: number, trigger: HTMLElement): void => {
    onActiveChange(item.id)
    setBgPickFor(null)
    menuTriggerRef.current = trigger
    const width = 230
    const height = 376
    setMenu({
      id: item.id,
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - height - 8))
    })
  }
  const openMenu = (item: DerouleItem) => (event: MouseEvent<HTMLElement>): void => {
    event.preventDefault()
    showMenu(item, event.clientX, event.clientY, event.currentTarget)
  }
  const onRowKeyDown = (item: DerouleItem) => (event: KeyboardEvent<HTMLElement>): void => {
    if (!isContextMenuKey(event)) return
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    showMenu(item, rect.left, rect.bottom, event.currentTarget)
  }
  const onMenuKeyDown = useContextMenuA11y(menuRef, menuTriggerRef, menu, () => setMenu(null))
  const runMenuAction = (action: () => void): void => {
    action()
    setMenu(null)
    if (menuTriggerRef.current?.isConnected) menuTriggerRef.current.focus({ preventScroll: true })
  }

  const menuItem = menu ? items.find((item) => item.id === menu.id) : null
  const menuIndex = menuItem ? items.findIndex((item) => item.id === menuItem.id) : -1
  const menuCanEdit = menuItem?.payload?.kind === 'verse' || menuItem?.payload?.kind === 'song'

  return (
    <div className="card deroule-card bible-deroule-card">
      <div className="ch deroule-head">
        <span className="ch-main"><i className="ti ti-list-check" /> {t('bible.serviceList')}</span>
        <span className="deroule-count" title={t('core.itemCountTitle')}>{items.length}</span>
        <span className="ch-r">
          <button className="btn primary" onClick={() => items[0] && projectItem(items[0])} disabled={items.length === 0}><i className="ti ti-device-tv" /> {t('btn.project')}</button>
        </span>
      </div>
      {error && (
        <div className="hintline danger" role="alert">
          <i className="ti ti-alert-triangle" aria-hidden="true" /> {t(error)}
          {error === 'bible.planLoadError' && <> <button className="btn" onClick={refresh}>{t('core.retry')}</button></>}
        </div>
      )}
      {items.length === 0 ? (
        error === 'bible.planLoadError' && !loaded ? null : <div className="empty">{t('bible.planEmpty')}</div>
      ) : (
        <div className="dlist">
          {items.map((d) => (
            <Fragment key={d.id}>
              <button
                className={`drow bible-deroule-row${activeId === d.id ? ' on' : ''}`}
                title={t('bible.projectPlanItem', { label: d.label })}
                aria-current={activeId === d.id ? 'true' : undefined}
                onClick={() => projectItem(d)}
                onContextMenu={openMenu(d)}
                onKeyDown={onRowKeyDown(d)}
              >
                <i className="ti ti-grip-vertical grip" aria-hidden="true" />
                <span className="n">{d.order}</span>
                <span className="lab">
                  <i className={`ti ${derouleIcon(d.type)}`} />
                  <span>{d.label}</span>
                </span>
                {d.duration && <span className="dur">{d.duration}</span>}
                <span className="ord">
                  <span className={`iconbtn${d.background ? ' on' : ''}`} aria-hidden="true"><i className="ti ti-device-tv" /></span>
                </span>
              </button>
              {bgPickFor === d.id && (
                <div className="bgrow">
                  <button className={`bgmini none${!d.background ? ' on' : ''}`} onClick={() => { void setItemBg(d, null) }} title={t('core.noOwnBackground')}><i aria-hidden="true" className="ti ti-ban" /></button>
                  {fonds.map((media) => (
                    <button key={media.id} className={`bgmini${d.background?.src === media.src ? ' on' : ''}`} onClick={() => { void setItemBg(d, media) }} title={media.title}>
                      {media.type === 'video'
                        // Aucun lecteur vidéo par vignette : poster persistant ou icône de repli.
                        ? media.poster ? <img src={media.poster} alt={media.title} loading="lazy" decoding="async" /> : <i aria-hidden="true" className="ti ti-video" />
                        : <img src={media.src} alt={media.title} loading="lazy" decoding="async" />}
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
      {menu && menuItem && (
        <div
          ref={menuRef}
          className="deroule-context-menu"
          style={{ left: menu.x, top: menu.y }}
          role="menu"
          aria-label={t('core.actionsFor', { label: menuItem.label })}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={onMenuKeyDown}
        >
          <div className="ctx-title" title={menuItem.label}>{menuItem.label}</div>
          <button role="menuitem" onClick={() => runMenuAction(() => previewItem(menuItem))}><i className="ti ti-eye" /> {t('core.preview')}</button>
          <button role="menuitem" className="primary" onClick={() => runMenuAction(() => projectItem(menuItem))}><i className="ti ti-device-tv" /> {t('core.project')}</button>
          <div className="ctx-select-row">
            <label htmlFor={`bible-deroule-per-page-${menuItem.id}`}><i className="ti ti-layout-rows" /> {t('core.versesPerPageShort')}</label>
            <select
              id={`bible-deroule-per-page-${menuItem.id}`}
              value={String(perPage)}
              onChange={(event) => onPerPageChange(event.target.value === 'auto' ? 'auto' : Number(event.target.value))}
              aria-label={t('core.versesPerPage')}
            >
              {PER_PAGE_OPTIONS.map((value) => (
                <option key={String(value)} value={value}>{perPageLabel(value, t)}</option>
              ))}
            </select>
          </div>
          <button role="menuitem" disabled={!menuCanEdit} onClick={() => runMenuAction(() => editItem(menuItem))}><i className="ti ti-highlight" /> {t('core.editEmphasis')}</button>
          <button role="menuitem" onClick={() => runMenuAction(() => setBgPickFor(bgPickFor === menuItem.id ? null : menuItem.id))}><i className="ti ti-photo" /> {t('core.ownBackground')}</button>
          <div className="ctx-sep" />
          <button role="menuitem" onClick={() => runMenuAction(() => { void mutate(() => duplicateDerouleItem(menuItem.id)) })}><i className="ti ti-copy" /> {t('core.duplicate')}</button>
          <button role="menuitem" disabled={menuIndex <= 0} onClick={() => runMenuAction(() => { void mutate(() => moveDerouleItem(menuItem.id, -1)) })}><i className="ti ti-chevron-up" /> {t('core.moveUp')}</button>
          <button role="menuitem" disabled={menuIndex < 0 || menuIndex >= items.length - 1} onClick={() => runMenuAction(() => { void mutate(() => moveDerouleItem(menuItem.id, 1)) })}><i className="ti ti-chevron-down" /> {t('core.moveDown')}</button>
          <div className="ctx-sep" />
          <button role="menuitem" className="danger" onClick={() => runMenuAction(() => removeItem(menuItem.id))}><i className="ti ti-trash" /> {t('core.delete')}</button>
        </div>
      )}
    </div>
  )
}
