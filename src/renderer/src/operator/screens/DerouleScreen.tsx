import { useEffect, useState } from 'react'
import type { DerouleItem } from '@shared/types'
import { api } from '@/lib/api'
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
  const [items, setItems] = useState<DerouleItem[]>([])
  const [active, setActive] = useState<number | null>(null)
  const [newType, setNewType] = useState<DType>('verse')
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)

  // Recharge à l'ouverture et à chaque mutation externe (ex. « Mettre à jour » depuis l'aperçu).
  useEffect(() => {
    api.deroule.current().then(setItems)
  }, [refreshKey])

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
    <div className="card">
      <div className="ch"><i className="ti ti-list-check" /> Déroulé — Culte du dimanche
        <span className="ch-r">
          <button className="btn" onClick={() => active != null && duplicate(items.find((x) => x.id === active)!)} disabled={active == null}><i className="ti ti-copy" /> Dupliquer</button>
          <button className="btn primary" onClick={() => items[0] && projectItem(items[0])}><i className="ti ti-player-play" /> Lancer</button>
        </span>
      </div>
      {items.length === 0 ? (
        <div className="empty">Aucun élément. Ajoute-en ci-dessous.</div>
      ) : (
        items.map((d, i) => (
          <div
            className={`drow${active === d.id ? ' on' : ''}${overIdx === i && dragIdx !== i ? ' over' : ''}${dragIdx === i ? ' dragging' : ''}`}
            key={d.id}
            onDragOver={onDragOver(i)}
            onDrop={onDrop(i)}
          >
            <i className="ti ti-grip-vertical grip" draggable onDragStart={onDragStart(i)} onDragEnd={onDragEnd} title="Glisser pour réordonner" />
            <span className="n">{d.order}</span>
            <span className="lab" style={{ cursor: 'pointer' }} onClick={() => projectItem(d)}>
              <i className={`ti ${ICON[d.type]}`} /> {d.label}
            </span>
            {d.duration && <span className="dur">{d.duration}</span>}
            <span className="ord">
              {(d.payload?.kind === 'verse' || d.payload?.kind === 'song') && (
                <button className="iconbtn" onClick={() => d.payload && stage.loadForEdit(d.payload, d.id)} aria-label="Éditer l'emphase" title="Éditer l'emphase (ouvrir dans l'aperçu)"><i className="ti ti-highlight" /></button>
              )}
              <button className="iconbtn" onClick={() => move(i, -1)} aria-label="Monter"><i className="ti ti-chevron-up" /></button>
              <button className="iconbtn" onClick={() => move(i, 1)} aria-label="Descendre"><i className="ti ti-chevron-down" /></button>
              <button className="iconbtn" onClick={() => remove(d.id)} aria-label="Supprimer"><i className="ti ti-trash" /></button>
            </span>
          </div>
        ))
      )}
      <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
        <select className="fselect" style={{ maxWidth: 180 }} value={newType} onChange={(e) => setNewType(e.target.value as DType)}>
          {ADD.map((a) => <option key={a.type} value={a.type}>{a.label}</option>)}
        </select>
        <button className="btn" onClick={add}><i className="ti ti-plus" /> Ajouter un élément</button>
      </div>
    </div>
  )
}
