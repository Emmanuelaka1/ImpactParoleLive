import { Fragment, useEffect, useState } from 'react'
import type { DerouleItem, MediaItem } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { projectDerouleItem, type Stage } from '../stage'

type DType = DerouleItem['type']
const ICON: Record<DType, string> = {
  verse: 'ti-book', song: 'ti-music', image: 'ti-photo', video: 'ti-video',
  announcement: 'ti-speakerphone', timer: 'ti-hourglass', black: 'ti-square-x'
}
const ADD: { type: DType; label: string }[] = [
  { type: 'verse', label: 'Nouveau verset' },
  { type: 'song', label: 'Nouveau chant' },
  { type: 'image', label: 'Image' },
  { type: 'video', label: 'Vidéo' },
  { type: 'announcement', label: 'Annonce' },
  { type: 'timer', label: 'Compte à rebours' },
  { type: 'black', label: 'Écran noir' }
]

export default function DerouleScreen({ stage, refreshKey }: { stage: Stage; refreshKey?: number }): JSX.Element {
  const t = useT()
  const [items, setItems] = useState<DerouleItem[]>([])
  const [active, setActive] = useState<number | null>(null)
  const [newType, setNewType] = useState<DType>('verse')
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)
  const [fonds, setFonds] = useState<MediaItem[]>([])
  const [bgPickFor, setBgPickFor] = useState<number | null>(null)

  // Recharge à l'ouverture et à chaque mutation externe (ex. « Mettre à jour » depuis l'aperçu).
  useEffect(() => {
    api.deroule.current().then(setItems)
  }, [refreshKey])
  useEffect(() => { api.media.list('Tous').then((m) => setFonds(m.filter((x) => x.type === 'image' || x.type === 'video'))) }, [])

  /** Affecte (ou retire) un fond propre à un élément du déroulé. */
  const setItemBg = (d: DerouleItem, m: MediaItem | null): void => {
    const background = m ? { src: m.src, mediaType: m.type === 'video' ? ('video' as const) : ('image' as const), scrim: 0.45 } : undefined
    commit(items.map((it) => (it.id === d.id ? { ...it, background } : it)))
    if (active === d.id && background) void api.projection.setBackground(background)
    setBgPickFor(null)
  }

  const commit = (next: DerouleItem[]): void => {
    const renum = next.map((it, i) => ({ ...it, order: i + 1 }))
    setItems(renum)
    void api.deroule.save(renum)
  }

  const move = (i: number, dir: -1 | 1): void => {
    const j = i + dir
    if (j < 0 || j >= items.length) return
    const next = items.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    commit(next)
  }
  const remove = (id: number): void => commit(items.filter((it) => it.id !== id))
  const duplicate = (it: DerouleItem): void => {
    const i = items.findIndex((x) => x.id === it.id)
    const copy = { ...it, id: Math.max(0, ...items.map((x) => x.id)) + 1 }
    const next = items.slice()
    next.splice(i + 1, 0, copy)
    commit(next)
  }
  const add = (): void => {
    const def = ADD.find((a) => a.type === newType)!
    commit([...items, { id: Math.max(0, ...items.map((x) => x.id)) + 1, order: items.length + 1, type: newType, label: def.label }])
  }
  const projectItem = (d: DerouleItem): void => {
    setActive(d.id)
    projectDerouleItem(d, stage)
  }

  // --- réordonnancement par glisser-déposer (poignée) ---
  const onDragStart = (i: number) => (e: React.DragEvent): void => {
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
    if (from == null || from === i) return
    const next = items.slice()
    const [moved] = next.splice(from, 1)
    next.splice(i, 0, moved)
    commit(next)
  }
  const onDragEnd = (): void => { setDragIdx(null); setOverIdx(null) }

  return (
    <div className="card deroule-card">
      <div className="ch deroule-head">
        <span className="ch-main"><i className="ti ti-list-check" /> {t('deroule.title')}</span>
        <span className="deroule-count" title="Nombre">{items.length}</span>
        <span className="ch-r">
          <button className="btn" onClick={() => active != null && duplicate(items.find((x) => x.id === active)!)} disabled={active == null}><i className="ti ti-copy" /> {t('deroule.duplicate')}</button>
          <button className="btn primary" onClick={() => items[0] && projectItem(items[0])}><i className="ti ti-device-tv" /> {t('btn.project')}</button>
        </span>
      </div>
      {items.length === 0 ? (
        <div className="empty">{t('deroule.empty')}</div>
      ) : (
        <div className="dlist">
          {items.map((d, i) => (
            <Fragment key={d.id}>
              <div
                className={`drow${active === d.id ? ' on' : ''}${overIdx === i && dragIdx !== i ? ' over' : ''}${dragIdx === i ? ' dragging' : ''}`}
                onDragOver={onDragOver(i)}
                onDrop={onDrop(i)}
              >
                <i className="ti ti-grip-vertical grip" draggable onDragStart={onDragStart(i)} onDragEnd={onDragEnd} title="Glisser pour réordonner" />
                <span className="n">{d.order}</span>
                <span className="lab" style={{ cursor: 'pointer' }} onClick={() => projectItem(d)} title={d.label}>
                  <i className={`ti ${ICON[d.type]}`} /> <span>{d.label}</span>
                </span>
                {d.duration && <span className="dur">{d.duration}</span>}
                <span className="ord">
                  <button className={`iconbtn${d.background ? ' on' : ''}`} onClick={() => setBgPickFor(bgPickFor === d.id ? null : d.id)} aria-label="Fond de projection" title="Fond de projection propre à cet élément"><i className="ti ti-photo" /></button>
                  {(d.payload?.kind === 'verse' || d.payload?.kind === 'song') && (
                    <button className="iconbtn" onClick={() => d.payload && stage.loadForEdit(d.payload, d.id)} aria-label="Éditer l'emphase" title="Éditer l'emphase (ouvrir dans l'aperçu)"><i className="ti ti-highlight" /></button>
                  )}
                  <button className="iconbtn" onClick={() => move(i, -1)} aria-label="Monter"><i className="ti ti-chevron-up" /></button>
                  <button className="iconbtn" onClick={() => move(i, 1)} aria-label="Descendre"><i className="ti ti-chevron-down" /></button>
                  <button className="iconbtn" onClick={() => remove(d.id)} aria-label="Supprimer"><i className="ti ti-trash" /></button>
                </span>
              </div>
              {bgPickFor === d.id && (
                <div className="bgrow">
                  <button className={`bgmini none${!d.background ? ' on' : ''}`} onClick={() => setItemBg(d, null)} title="Aucun fond propre"><i className="ti ti-ban" /></button>
                  {fonds.map((m) => (
                    <button key={m.id} className={`bgmini${d.background?.src === m.src ? ' on' : ''}`} onClick={() => setItemBg(d, m)} title={m.title}>
                      {m.type === 'video' ? <video src={m.src} poster={m.poster} muted preload="metadata" /> : <img src={m.src} alt={m.title} />}
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
      <div className="dadd">
        <select className="fselect" value={newType} onChange={(e) => setNewType(e.target.value as DType)}>
          {ADD.map((a) => <option key={a.type} value={a.type}>{a.label}</option>)}
        </select>
        <button className="btn" onClick={add}><i className="ti ti-plus" /> {t('deroule.addItem')}</button>
      </div>
    </div>
  )
}
