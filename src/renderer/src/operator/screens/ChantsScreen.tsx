import { useEffect, useState } from 'react'
import type { Song, SongDetail, SongSection, SongCollection } from '@shared/types'
import { api } from '@/lib/api'
import { addToDeroule } from '@/lib/deroule'
import { useT } from '@/lib/i18n'
import { parseStructuredSongText, sectionsToStructuredSongText } from '@/lib/songText'
import type { Stage, SongNavigator } from '../stage'

const clone = (s: SongDetail): SongDetail => ({ ...s, sections: s.sections.map((x) => ({ ...x })) })
const withOrders = (sections: SongSection[]): SongSection[] => sections.map((section, i) => ({ ...section, order: i + 1 }))
const starterSong = (song: SongDetail): SongDetail => {
  const next = clone(song)
  if (next.sections.length === 1 && !next.sections[0].lyrics.trim()) next.sections[0] = { ...next.sections[0], type: 'Strophe 1' }
  return next
}
const sectionKindClass = (type: string): string => {
  const normalized = type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (normalized.includes('refrain')) return ' refrain'
  if (normalized.includes('pont')) return ' bridge'
  return ''
}

export default function ChantsScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [mode, setMode] = useState<'lib' | 'browse'>('lib')
  const [songs, setSongs] = useState<Song[]>([])
  const [query, setQuery] = useState('')
  const [song, setSong] = useState<SongDetail | null>(null)
  const [draft, setDraft] = useState<SongDetail | null>(null)
  const [editMode, setEditMode] = useState<'structured' | 'sections'>('structured')
  const [structuredText, setStructuredText] = useState('')
  const [flash, setFlash] = useState('')
  // recueils
  const [collections, setCollections] = useState<SongCollection[]>([])
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [colSongs, setColSongs] = useState<Record<number, Song[]>>({})
  const [newRecueil, setNewRecueil] = useState('')
  const [songCols, setSongCols] = useState<number[]>([])
  const [dzColl, setDzColl] = useState<number | null>(null) // recueil survolé en glisser-déposer

  const notify = (m: string): void => {
    setFlash(m)
    window.setTimeout(() => setFlash(''), 1800)
  }
  const addDer = (title: string, lyrics: string): void => {
    void addToDeroule(title, 'song', { kind: 'song', text: lyrics, title }).then(() => notify(`Ajouté au déroulé : ${title}`))
  }
  const sectionTitle = (source: SongDetail, section: SongSection, index: number): string =>
    `${source.title} — ${section.type || `Strophe ${index + 1}`}`
  const songNavigator = (source: SongDetail, idx: number): SongNavigator => ({
    idx,
    items: source.sections.map((section, index) => ({
      title: sectionTitle(source, section, index),
      text: section.lyrics
    }))
  })

  const loadCollections = async (): Promise<void> => setCollections(await api.collections.list())
  useEffect(() => { void loadCollections() }, [])

  const refresh = async (): Promise<void> => setSongs(await api.songs.list(query))
  useEffect(() => {
    const t = setTimeout(() => {
      api.songs.list(query).then((list) => {
        setSongs(list)
        setSong((cur) => {
          if (!cur && list[0]) void api.songs.get(list[0].id).then(setSong)
          return cur
        })
      })
    }, 150)
    return () => clearTimeout(t)
  }, [query])

  // charge les recueils du chant sélectionné
  useEffect(() => {
    if (song) void api.songs.collections(song.id).then(setSongCols)
    else setSongCols([])
  }, [song?.id])

  const beginDraft = (source: SongDetail, nextMode: 'structured' | 'sections' = 'structured'): void => {
    const next = starterSong(source)
    setDraft(next)
    setEditMode(nextMode)
    setStructuredText(sectionsToStructuredSongText(next.sections))
  }

  const select = async (id: number): Promise<void> => {
    setDraft(null)
    setStructuredText('')
    setSong(await api.songs.get(id))
  }
  const create = async (): Promise<void> => {
    const s = await api.songs.create('Nouveau chant')
    await refresh()
    const next = starterSong(s)
    setSong(next); beginDraft(next)
  }
  const startEdit = (): void => { if (song) beginDraft(song) }
  const cancel = (): void => { setDraft(null); setStructuredText('') }
  const saveEdit = async (): Promise<void> => {
    if (!draft) return
    const saved = await api.songs.save({ ...draft, sections: withOrders(draft.sections) })
    setDraft(null); setSong(saved); await refresh()
  }
  const del = async (): Promise<void> => {
    if (!song) return
    await api.songs.remove(song.id)
    setSong(null); setDraft(null)
    const list = await api.songs.list(query); setSongs(list)
    if (list[0]) void select(list[0].id)
  }

  const importFile = async (): Promise<void> => {
    const s = await api.songs.importFile()
    if (!s) { notify('Import annulé ou fichier OpenLyrics non reconnu.'); return }
    await refresh()
    setSong(s); setDraft(null)
    notify(`Chant importé : ${s.title}`)
  }
  const exportFile = async (): Promise<void> => {
    if (!song) return
    const r = await api.songs.exportFile(song.id)
    notify(r.message)
  }

  const syncSections = (sections: SongSection[]): void => {
    if (!draft) return
    const nextSections = withOrders(sections)
    setDraft({ ...draft, sections: nextSections })
    if (editMode === 'sections') setStructuredText(sectionsToStructuredSongText(nextSections))
  }
  const updStructuredText = (value: string): void => {
    setStructuredText(value)
    if (draft) setDraft({ ...draft, sections: parseStructuredSongText(value) })
  }
  const switchEditMode = (nextMode: 'structured' | 'sections'): void => {
    if (nextMode === 'structured' && draft) setStructuredText(sectionsToStructuredSongText(draft.sections))
    setEditMode(nextMode)
  }
  const upd = (patch: Partial<SongDetail>): void => { if (draft) setDraft({ ...draft, ...patch }) }
  const updSec = (i: number, patch: Partial<SongSection>): void => {
    if (draft) syncSections(draft.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)))
  }
  const addSec = (): void => {
    if (draft) syncSections([...draft.sections, { type: `Strophe ${draft.sections.length + 1}`, order: draft.sections.length + 1, lyrics: '' }])
  }
  const rmSec = (i: number): void => { if (draft) syncSections(draft.sections.filter((_, k) => k !== i)) }

  // --- recueils ---
  const toggleExpand = (id: number): void => {
    setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
    if (colSongs[id] === undefined) void api.collections.songs(id).then((list) => setColSongs((m) => ({ ...m, [id]: list })))
  }
  const createRecueil = async (): Promise<void> => {
    if (!newRecueil.trim()) return
    const c = await api.collections.create(newRecueil)
    setNewRecueil(''); await loadCollections()
    setExpanded((s) => new Set(s).add(c.id))
  }
  const removeRecueil = async (id: number): Promise<void> => {
    await api.collections.remove(id); await loadCollections()
    setColSongs((m) => { const n = { ...m }; delete n[id]; return n })
  }
  const toggleSongCol = async (cid: number): Promise<void> => {
    if (!song) return
    const next = songCols.includes(cid) ? songCols.filter((x) => x !== cid) : [...songCols, cid]
    setSongCols(next)
    await api.songs.setCollections(song.id, next)
    await loadCollections()
    for (const eid of expanded) void api.collections.songs(eid).then((list) => setColSongs((m) => ({ ...m, [eid]: list })))
  }

  // --- glisser-déposer ---
  const refreshExpanded = (): void => {
    for (const eid of expanded) void api.collections.songs(eid).then((list) => setColSongs((m) => ({ ...m, [eid]: list })))
  }
  const dragData = (e: React.DragEvent, songId: number, fromColl: number | null): void => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ songId, fromColl }))
    e.dataTransfer.effectAllowed = 'move'
  }
  const readDrag = (e: React.DragEvent): { songId: number; fromColl: number | null } | null => {
    try { return JSON.parse(e.dataTransfer.getData('text/plain')) } catch { return null }
  }
  const addToColl = async (cid: number, songId: number): Promise<void> => {
    await api.collections.add(cid, songId)
    await loadCollections()
    refreshExpanded()
    if (song?.id === songId) void api.songs.collections(songId).then(setSongCols)
  }
  const reorderInColl = async (cid: number, draggedId: number, targetId: number): Promise<void> => {
    if (draggedId === targetId) return
    const list = colSongs[cid] ?? []
    const ids = list.map((s) => s.id).filter((id) => id !== draggedId)
    const ti = ids.indexOf(targetId)
    ids.splice(ti < 0 ? ids.length : ti, 0, draggedId)
    setColSongs((m) => ({ ...m, [cid]: ids.map((id) => list.find((s) => s.id === id)).filter((s): s is Song => !!s) }))
    await api.collections.reorder(cid, ids)
  }
  const dropOnColl = (e: React.DragEvent, cid: number): void => {
    e.preventDefault(); setDzColl(null)
    const d = readDrag(e)
    if (d && d.fromColl !== cid) void addToColl(cid, d.songId)
  }
  const dropOnRow = (e: React.DragEvent, cid: number, targetSongId: number): void => {
    e.preventDefault(); e.stopPropagation(); setDzColl(null)
    const d = readDrag(e)
    if (!d) return
    if (d.fromColl === cid) void reorderInColl(cid, d.songId, targetSongId)
    else void addToColl(cid, d.songId)
  }

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-music" /> {t('songs.title')}
          <span className="ch-r">
            <div className="seg">
              <button className={mode === 'lib' ? 'on' : ''} onClick={() => setMode('lib')}><i className="ti ti-list" /> {t('songs.library')}</button>
              <button className={mode === 'browse' ? 'on' : ''} onClick={() => setMode('browse')}><i className="ti ti-books" /> {t('bible.browse')}</button>
            </div>
          </span>
        </div>

        {mode === 'lib' ? (
          <>
            <div className="search">
              <i className="ti ti-search" />
              <input value={query} placeholder={t('songs.placeholder')} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
              <button className="btn" onClick={() => void importFile()}><i className="ti ti-file-import" /> {t('songs.importOL')}</button>
              <button className="btn" onClick={() => void create()}><i className="ti ti-plus" /> {t('songs.newSong')}</button>
            </div>
            <div style={{ marginTop: 8 }}>
              {songs.map((s) => (
                <div key={s.id} className={`row${song?.id === s.id ? ' on' : ''}`} style={{ cursor: 'pointer' }} onClick={() => void select(s.id)}>
                  <i className="ti ti-music" /> {s.title} <span className="meta">{s.language?.toUpperCase()}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="search">
              <i className="ti ti-folder-plus" />
              <input value={newRecueil} placeholder="Nom du nouveau recueil…" onChange={(e) => setNewRecueil(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void createRecueil()} />
              <button className="btn" onClick={() => void createRecueil()}><i className="ti ti-plus" /> Créer</button>
            </div>
            <div style={{ marginTop: 10 }}>
              {collections.length === 0 ? (
                <div className="empty">Aucun recueil. Crée-en un ci-dessus, puis ajoute des chants depuis leur fiche.</div>
              ) : (
                collections.map((c) => (
                  <div key={c.id}>
                    <div
                      className={`crow${dzColl === c.id ? ' dz' : ''}`}
                      onClick={() => toggleExpand(c.id)}
                      onDragOver={(e) => { e.preventDefault(); setDzColl(c.id) }}
                      onDragLeave={() => setDzColl((x) => (x === c.id ? null : x))}
                      onDrop={(e) => dropOnColl(e, c.id)}
                    >
                      <i className={`ti ti-chevron-${expanded.has(c.id) ? 'down' : 'right'}`} />
                      <i className="ti ti-books" /> <span className="cname">{c.name}</span>
                      <span className="meta">{c.count} chant{c.count > 1 ? 's' : ''}</span>
                      <button className="iconbtn" onClick={(e) => { e.stopPropagation(); void removeRecueil(c.id) }} aria-label="Supprimer le recueil"><i className="ti ti-trash" /></button>
                    </div>
                    {expanded.has(c.id) && (
                      (colSongs[c.id] ?? []).length === 0 ? (
                        <div className="csub-empty">Glisse un chant ici, ou ouvre un chant et coche ce recueil.</div>
                      ) : (
                        (colSongs[c.id] ?? []).map((s) => (
                          <div
                            key={s.id}
                            className={`row sub${song?.id === s.id ? ' on' : ''}`}
                            style={{ cursor: 'pointer' }}
                            onClick={() => void select(s.id)}
                            draggable
                            onDragStart={(e) => dragData(e, s.id, c.id)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => dropOnRow(e, c.id, s.id)}
                          >
                            <i className="ti ti-grip-vertical grip" /> <i className="ti ti-music" /> {s.title}
                          </div>
                        ))
                      )
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>

      <div className="card">
        {!song ? (
          <div className="empty">{t('songs.empty')}</div>
        ) : draft ? (
          <>
            <div className="ch"><i className="ti ti-edit" /> Édition du chant
              <span className="ch-r">
                <button className="btn" onClick={cancel}>Annuler</button>
                <button className="btn primary" onClick={() => void saveEdit()}><i className="ti ti-device-floppy" /> Enregistrer</button>
              </span>
            </div>
            <input className="ftitle" value={draft.title} placeholder="Titre du chant" onChange={(e) => upd({ title: e.target.value })} />
            <div style={{ display: 'flex', gap: 8, margin: '10px 0' }}>
              <input className="finput" style={{ maxWidth: 220, fontFamily: 'var(--font)' }} value={draft.author ?? ''} placeholder="Auteur" onChange={(e) => upd({ author: e.target.value || null })} />
              <input className="finput" style={{ maxWidth: 120 }} value={draft.ccli ?? ''} placeholder="CCLI" onChange={(e) => upd({ ccli: e.target.value || null })} />
            </div>
            <div className="song-editbar">
              <div className="seg">
                <button className={editMode === 'structured' ? 'on' : ''} onClick={() => switchEditMode('structured')}><i className="ti ti-file-text" /> Texte complet</button>
                <button className={editMode === 'sections' ? 'on' : ''} onClick={() => switchEditMode('sections')}><i className="ti ti-list-details" /> Sections</button>
              </div>
              <span className="song-section-count">{draft.sections.length} section{draft.sections.length > 1 ? 's' : ''}</span>
            </div>
            {editMode === 'structured' ? (
              <div className="song-structured-grid">
                <textarea
                  className="ftext song-bulk-text"
                  value={structuredText}
                  placeholder={'Strophe 1\nÔ mon Dieu, mon Sauveur!\nTa céleste faveur\n\nStrophe 2\nToujours quand j’ai prié,\nToujours quand j’ai crié,'}
                  onChange={(e) => updStructuredText(e.target.value)}
                />
                <div className="song-parse-preview" aria-label="Sections détectées">
                  <div className="song-preview-title"><i className="ti ti-list-check" /> Sections détectées</div>
                  {draft.sections.length === 0 ? (
                    <div className="empty">Aucune section.</div>
                  ) : (
                    draft.sections.map((sec, i) => (
                      <div className="song-preview-section" key={`${sec.type}-${i}`}>
                        <div className="song-preview-label">{sec.type || `Strophe ${i + 1}`}</div>
                        <div className="song-preview-lines">{sec.lyrics || <span>(vide)</span>}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              draft.sections.map((sec, i) => (
              <div className="res" key={i}>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input className="finput" style={{ maxWidth: 160, fontFamily: 'var(--font)' }} value={sec.type} onChange={(e) => updSec(i, { type: e.target.value })} />
                  <button className="iconbtn" style={{ marginLeft: 'auto' }} onClick={() => rmSec(i)} aria-label="Supprimer la section"><i className="ti ti-trash" /></button>
                </div>
                <textarea className="ftext" value={sec.lyrics} placeholder="Paroles…" onChange={(e) => updSec(i, { lyrics: e.target.value })} />
              </div>
              ))
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>
              <button className="btn" onClick={addSec}><i className="ti ti-plus" /> Ajouter une section</button>
              <button className="btn" onClick={() => void del()} style={{ color: 'var(--danger, #e24b4a)' }}><i className="ti ti-trash" /> Supprimer le chant</button>
            </div>
          </>
        ) : (
          <>
            <div className="ch">
              <i className="ti ti-grip-vertical" draggable onDragStart={(e) => dragData(e, song.id, null)} title="Glisser vers un recueil pour l'ajouter" style={{ cursor: 'grab', color: 'var(--muted)', fontSize: 16 }} />
              <i className="ti ti-layout-list" /> {song.title}
              <span className="ch-r">
                {[song.author, song.ccli && `CCLI ${song.ccli}`].filter(Boolean).join(' · ')}
                <button className="btn" onClick={() => void exportFile()}><i className="ti ti-file-export" /> {t('btn.export')}</button>
                <button className="btn" onClick={startEdit}><i className="ti ti-edit" /> {t('btn.edit')}</button>
              </span>
            </div>
            <div className="recueil-chips">
              <span className="rc-lbl"><i className="ti ti-books" /> {t('songs.collections')}</span>
              {collections.length === 0 ? (
                <span className="hint">aucun — crée-en dans « Parcourir ».</span>
              ) : (
                collections.map((c) => (
                  <button key={c.id} className={`cp${songCols.includes(c.id) ? ' on' : ''}`} onClick={() => void toggleSongCol(c.id)}>{c.name}</button>
                ))
              )}
            </div>
            {flash && <div className="flashline"><i className="ti ti-check" /> {flash}</div>}
            {song.sections.length === 0 ? (
              <div className="empty">Aucune section. Clique « Modifier » pour en ajouter.</div>
            ) : (
              <div className="song-reader">
                {song.sections.map((sec, i) => {
                const title = sectionTitle(song, sec, i)
                const nav = songNavigator(song, i)
                return (
                  <section className={`song-display-section${sectionKindClass(sec.type)}`} key={i}>
                    <div className="song-display-heading">
                      <span className="song-display-label">{sec.type || `Strophe ${i + 1}`}</span>
                      <div className="song-display-actions">
                      <button className="btn icon-only" title="Aperçu" aria-label="Aperçu" onClick={() => stage.preview({ title, text: sec.lyrics }, { kind: 'song', text: sec.lyrics, title }, nav)}><i className="ti ti-eye" /></button>
                      <button className="btn icon-only" title="Ajouter au déroulé" aria-label="Ajouter au déroulé" onClick={() => addDer(title, sec.lyrics)}><i className="ti ti-list-check" /></button>
                      <button className="btn primary icon-only" title="Projeter" aria-label="Projeter" onClick={() => stage.go({ kind: 'song', text: sec.lyrics, title }, { title, text: sec.lyrics }, nav)}><i className="ti ti-device-tv" /></button>
                      </div>
                    </div>
                    <div className="song-display-lines">{sec.lyrics || <span>(vide)</span>}</div>
                  </section>
                )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
