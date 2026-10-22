import { useCallback, useEffect, useRef, useState } from 'react'
import type { Song, SongDetail, SongSection, SongCollection } from '@shared/types'
import { api } from '@/lib/api'
import { addToDeroule, derouleErrorKey } from '@/lib/deroule'
import { useT } from '@/lib/i18n'
import { parseStructuredSongText, sectionsToStructuredSongText, splitSongSections } from '@/lib/songText'
import { sameSongContent, updateSongDraftSession, useSongDraftSession } from '@/lib/songDraftSession'
import { paginateSongItem } from '@/lib/songPagination'
import type { Stage, SongNavigator } from '../stage'
import { errorDetail } from './images/helpers'
import { LiveStatus, useSettled } from '../LiveStatus'

const clone = (s: SongDetail): SongDetail => ({ ...s, sections: s.sections.map((x) => ({ ...x })) })
const withOrders = (sections: SongSection[]): SongSection[] => sections.map((section, i) => ({ ...section, order: i + 1 }))
const splitSong = (song: SongDetail): SongDetail => ({ ...song, sections: splitSongSections(song.sections) })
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
  const { song, draft, editMode, structuredText, saving, working, saveIssue } = useSongDraftSession()
  const setDraft = (next: SongDetail | null): void => updateSongDraftSession({ draft: next })
  const setStructuredText = (next: string): void => updateSongDraftSession({ structuredText: next })
  const setEditMode = (next: 'structured' | 'sections'): void => updateSongDraftSession({ editMode: next })
  const [flash, setFlash] = useState('')
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingSong, setLoadingSong] = useState(false)
  const busy = working || saving
  const listRequest = useRef(0)
  const songRequest = useRef(0)
  const selectedId = useRef<number | null>(song?.id ?? null)
  useEffect(() => { selectedId.current = song?.id ?? null }, [song?.id])
  const queryRef = useRef(query)
  queryRef.current = query
  const busyRef = useRef(false)
  busyRef.current = busy
  const flashTimer = useRef<ReturnType<typeof setTimeout>>()
  // recueils
  const [collections, setCollections] = useState<SongCollection[]>([])
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [colSongs, setColSongs] = useState<Record<number, Song[]>>({})
  const [newRecueil, setNewRecueil] = useState('')
  const [songCols, setSongCols] = useState<number[]>([])
  const [songColsReady, setSongColsReady] = useState(false)
  const [dzColl, setDzColl] = useState<number | null>(null) // recueil survolé en glisser-déposer
  const [refocusRow, setRefocusRow] = useState<string | null>(null) // ligne « recueil:chant » à refocaliser après Alt+↑/↓
  const collectionsRef = useRef<HTMLDivElement>(null)

  const notify = (m: string): void => {
    clearTimeout(flashTimer.current)
    setFlash(m)
    flashTimer.current = setTimeout(() => setFlash(''), 3000)
  }
  useEffect(() => () => {
    listRequest.current++
    songRequest.current++
    clearTimeout(flashTimer.current)
  }, [])

  /** Exécute une action exclusive ; en cas d'échec, affiche `message` en rouge, suivi du détail venu du main si demandé. */
  const run = async (message: string, action: () => Promise<void>, withDetail = false): Promise<void> => {
    if (busyRef.current) return
    busyRef.current = true
    updateSongDraftSession({ working: true })
    setError('')
    try { await action() } catch (reason) { setError(withDetail ? `${message} (${errorDetail(reason)})` : message) }
    finally { busyRef.current = false; updateSongDraftSession({ working: false }) }
  }
  const addDer = (title: string, lyrics: string): void => {
    void addToDeroule(title, 'song', { kind: 'song', text: lyrics, title })
      .then(() => notify(t('core.addedToPlan', { label: title })))
      .catch((reason: unknown) => setError(t(derouleErrorKey(reason, 'songs.addSectionError'))))
  }
  const sectionTitle = (source: SongDetail, section: SongSection, index: number): string =>
    `${source.title} — ${section.type || t('songs.verseNumber', { count: index + 1 })}`
  const songNavigator = (source: SongDetail, idx: number): SongNavigator => ({
    idx,
    items: source.sections.map((section, index) => ({
      title: sectionTitle(source, section, index),
      text: section.lyrics
    }))
  })

  const loadCollections = async (): Promise<void> => setCollections(await api.collections.list())
  useEffect(() => { void loadCollections().catch(() => setError(t('songs.collectionsError'))) }, [])

  const loadSong = useCallback(async (id: number): Promise<void> => {
    const request = ++songRequest.current
    const previousId = selectedId.current
    selectedId.current = id
    setLoadingSong(true)
    setError('')
    try {
      const next = await api.songs.get(id)
      if (request !== songRequest.current) return
      if (!next) throw new Error('missing-song')
      updateSongDraftSession({ song: splitSong(next), draft: null, structuredText: '', saveIssue: null })
    } catch {
      if (request !== songRequest.current) return
      selectedId.current = previousId
      setError(t('songs.openError'))
    } finally {
      if (request === songRequest.current) setLoadingSong(false)
    }
  }, [t])

  const refresh = useCallback(async (): Promise<Song[] | undefined> => {
    const request = ++listRequest.current
    setLoading(true)
    setListError('')
    try {
      const list = await api.songs.list(queryRef.current.trim())
      if (request !== listRequest.current) return
      setSongs(list)
      if (selectedId.current === null && list[0] && !busyRef.current) void loadSong(list[0].id)
      return list
    } catch {
      if (request === listRequest.current) setListError(t('songs.listError'))
      return undefined
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }, [loadSong, t])
  useEffect(() => {
    listRequest.current++
    setLoading(true)
    const timer = setTimeout(() => void refresh(), 150)
    return () => { clearTimeout(timer); listRequest.current++ }
  }, [query, refresh])
  const wasSaving = useRef(saving)
  useEffect(() => {
    // A save may have started in the previous mounting of this tab.
    if (wasSaving.current && !saving && !draft) void refresh()
    wasSaving.current = saving
  }, [saving, draft, refresh])

  // charge les recueils du chant sélectionné
  useEffect(() => {
    let active = true
    setSongCols([])
    setSongColsReady(false)
    if (song) void api.songs.collections(song.id)
      .then((ids) => { if (active) { setSongCols(ids); setSongColsReady(true) } })
      .catch(() => { if (active) setError(t('songs.songCollectionsError')) })
    return () => { active = false }
  }, [song?.id])

  const dirty = !!draft && !!song && JSON.stringify(draft) !== JSON.stringify(starterSong(song))
  const canLeaveDraft = (): boolean => !dirty || window.confirm(t('songs.discardConfirm'))

  const beginDraft = (source: SongDetail, nextMode: 'structured' | 'sections' = 'structured'): void => {
    const next = starterSong(source)
    const emptyStarter = next.sections.length === 1 && !next.sections[0].lyrics.trim()
    updateSongDraftSession({
      draft: next, editMode: nextMode, saveIssue: null,
      structuredText: emptyStarter ? '' : sectionsToStructuredSongText(next.sections)
    })
  }

  const select = async (id: number): Promise<void> => {
    if (busyRef.current || (song?.id === id && !loadingSong) || !canLeaveDraft()) return
    await loadSong(id)
  }
  const create = async (): Promise<void> => {
    if (!canLeaveDraft()) return
    await run(t('songs.createError'), async () => {
      songRequest.current++
      const s = await api.songs.create(t('songs.newTitle'))
      selectedId.current = s.id
      updateSongDraftSession({ song: splitSong(s) }); beginDraft(s)
      await refresh()
    })
  }
  const startEdit = (): void => { if (song) beginDraft(song) }
  const cancel = (): void => {
    if (!canLeaveDraft()) return
    updateSongDraftSession({ draft: null, structuredText: '', saveIssue: null })
    setError('')
    if (saveIssue === 'conflict' && song) void loadSong(song.id)
  }
  const saveEdit = async (asCopy = false): Promise<void> => {
    if (!draft?.title.trim() || !song || busyRef.current) return
    busyRef.current = true
    setError('')
    updateSongDraftSession({ saving: true, saveIssue: null })
    try {
      let candidate = draft
      if (asCopy) {
        const copy = await api.songs.create(draft.title.trim())
        candidate = { ...draft, id: copy.id }
        // If the next write fails, retry this copy rather than creating another.
        selectedId.current = copy.id
        updateSongDraftSession({ song: splitSong(copy), draft: candidate })
      } else {
        const latest = await api.songs.get(song.id)
        if (!latest || !sameSongContent(splitSong(latest), song)) {
          updateSongDraftSession({ saveIssue: 'conflict' })
          return
        }
      }
      const saved = await api.songs.save({ ...candidate, title: candidate.title.trim(), sections: splitSongSections(candidate.sections) })
      updateSongDraftSession({ draft: null, song: splitSong(saved), structuredText: '', saveIssue: null })
      notify(t('songs.saved'))
      await refreshExpanded().catch(() => setError(t('songs.savedCollectionsError')))
    } catch {
      updateSongDraftSession({ saveIssue: 'failed' })
    } finally {
      busyRef.current = false
      updateSongDraftSession({ saving: false })
    }
  }
  const del = async (): Promise<void> => {
    if (!song || !window.confirm(t('songs.deleteConfirm', { title: song.title }))) return
    await run(t('songs.deleteError'), async () => {
      await api.songs.remove(song.id)
      selectedId.current = null
      updateSongDraftSession({ song: null, draft: null, structuredText: '', saveIssue: null })
      const list = await refresh()
      if (list?.[0]) await loadSong(list[0].id)
      await loadCollections()
      await refreshExpanded()
      notify(t('songs.deleted'))
    })
  }

  const importFile = async (): Promise<void> => {
    if (!canLeaveDraft()) return
    await run(t('songs.importError'), async () => {
      const s = await api.songs.importFile()
      // null = boîte de dialogue annulée : rien à signaler. Un échec lève une erreur (message rouge).
      if (!s) return
      songRequest.current++
      selectedId.current = s.id
      updateSongDraftSession({ song: splitSong(s), draft: null, structuredText: '', saveIssue: null })
      await refresh()
      notify(t('songs.imported', { title: s.title }))
    }, true)
  }
  const exportFile = async (): Promise<void> => {
    if (!song) return
    await run(t('songs.exportError'), async () => {
      const r = await api.songs.exportFile(song.id)
      if (r.ok) notify(r.message)
      else setError(r.message)
    })
  }

  const syncSections = (sections: SongSection[]): void => {
    if (!draft) return
    const nextSections = withOrders(sections)
    setDraft({ ...draft, sections: nextSections })
    setStructuredText(sectionsToStructuredSongText(nextSections))
  }
  const updStructuredText = (value: string): void => {
    setStructuredText(value)
    // Les noms libres du chant (« Solo », « Refrain final »…) restent des titres au re-parse du texte complet.
    const knownHeadings = [...(song?.sections ?? []), ...(draft?.sections ?? [])].map((section) => section.type)
    if (draft) setDraft({ ...draft, sections: parseStructuredSongText(value, knownHeadings) })
  }
  const switchEditMode = (nextMode: 'structured' | 'sections'): void => {
    setEditMode(nextMode)
  }
  const upd = (patch: Partial<SongDetail>): void => { if (draft) setDraft({ ...draft, ...patch }) }
  const updSec = (i: number, patch: Partial<SongSection>): void => {
    if (draft) syncSections(draft.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)))
  }
  const addSec = (): void => {
    if (draft) syncSections([...draft.sections, { type: t('songs.verseNumber', { count: draft.sections.length + 1 }), order: draft.sections.length + 1, lyrics: '' }])
  }
  const rmSec = (i: number): void => { if (draft) syncSections(draft.sections.filter((_, k) => k !== i)) }

  // --- recueils ---
  const toggleExpand = (id: number): void => {
    setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
    if (colSongs[id] === undefined) void api.collections.songs(id)
      .then((list) => setColSongs((m) => ({ ...m, [id]: list })))
      .catch(() => { setError(t('songs.openCollectionError')); setExpanded((s) => { const next = new Set(s); next.delete(id); return next }) })
  }
  const createRecueil = async (): Promise<void> => {
    if (!newRecueil.trim()) return
    await run(t('songs.createCollectionError'), async () => {
      const c = await api.collections.create(newRecueil.trim())
      setNewRecueil(''); await loadCollections()
      setColSongs((m) => ({ ...m, [c.id]: [] }))
      setExpanded((s) => new Set(s).add(c.id))
    })
  }
  const removeRecueil = async (id: number): Promise<void> => {
    const name = collections.find((c) => c.id === id)?.name ?? t('songs.thisCollection')
    if (!window.confirm(t('songs.deleteCollectionConfirm', { name }))) return
    await run(t('songs.deleteCollectionError'), async () => {
      await api.collections.remove(id); await loadCollections()
      setSongCols((ids) => ids.filter((cid) => cid !== id))
      setExpanded((s) => { const n = new Set(s); n.delete(id); return n })
      setColSongs((m) => { const n = { ...m }; delete n[id]; return n })
    })
  }
  const toggleSongCol = async (cid: number): Promise<void> => {
    if (!song || !songColsReady) return
    const next = songCols.includes(cid) ? songCols.filter((x) => x !== cid) : [...songCols, cid]
    await run(t('songs.updateCollectionError'), async () => {
      await api.songs.setCollections(song.id, next)
      setSongCols(next)
      await loadCollections()
      await refreshExpanded()
    })
  }

  // --- glisser-déposer ---
  const refreshExpanded = async (): Promise<void> => {
    await Promise.all([...expanded].map(async (eid) => {
      const list = await api.collections.songs(eid)
      setColSongs((m) => ({ ...m, [eid]: list }))
    }))
  }
  const dragData = (e: React.DragEvent, songId: number, fromColl: number | null): void => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ songId, fromColl }))
    e.dataTransfer.effectAllowed = 'move'
  }
  const readDrag = (e: React.DragEvent): { songId: number; fromColl: number | null } | null => {
    try {
      const data = JSON.parse(e.dataTransfer.getData('text/plain'))
      return data && Number.isSafeInteger(data.songId) && data.songId > 0
        && (data.fromColl === null || (Number.isSafeInteger(data.fromColl) && data.fromColl > 0)) ? data : null
    } catch { return null }
  }
  const addToColl = async (cid: number, songId: number): Promise<void> => {
    await run(t('songs.addCollectionError'), async () => {
      await api.collections.add(cid, songId)
      await loadCollections()
      await refreshExpanded()
      if (song?.id === songId) setSongCols(await api.songs.collections(songId))
    })
  }
  /** Place le chant à la position de la cible : après elle en descendant, avant elle en montant (`null` = fin du recueil). */
  const reorderInColl = async (cid: number, draggedId: number, targetId: number | null): Promise<void> => {
    const list = colSongs[cid] ?? []
    const from = list.findIndex((s) => s.id === draggedId)
    const to = targetId === null ? list.length - 1 : list.findIndex((s) => s.id === targetId)
    if (from < 0 || to < 0 || from === to) return
    const ids = list.map((s) => s.id)
    ids.splice(from, 1)
    ids.splice(to, 0, draggedId)
    await run(t('songs.reorderError'), async () => {
      await api.collections.reorder(cid, ids)
      setColSongs((m) => ({ ...m, [cid]: ids.map((id) => list.find((s) => s.id === id)).filter((s): s is Song => !!s) }))
    })
  }
  const dropOnColl = (e: React.DragEvent, cid: number): void => {
    e.preventDefault(); setDzColl(null)
    const d = readDrag(e)
    if (!d) return
    // Déposé sur l'en-tête de son propre recueil : le chant passe en dernière position.
    if (d.fromColl === cid) void reorderInColl(cid, d.songId, null)
    else void addToColl(cid, d.songId)
  }
  const dropOnRow = (e: React.DragEvent, cid: number, targetSongId: number): void => {
    e.preventDefault(); e.stopPropagation(); setDzColl(null)
    const d = readDrag(e)
    if (!d) return
    if (d.fromColl === cid) void reorderInColl(cid, d.songId, targetSongId)
    else void addToColl(cid, d.songId)
  }
  // Alternative clavier au glisser-déposer : Alt+↑/↓, comme dans le déroulé.
  const onRowKeyDown = (cid: number, index: number) => (e: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    const list = colSongs[cid] ?? []
    const moved = list[index]
    const target = list[index + (e.key === 'ArrowUp' ? -1 : 1)]
    if (!moved || !target || busyRef.current) return
    setRefocusRow(`${cid}:${moved.id}`)
    void reorderInColl(cid, moved.id, target.id)
  }
  // Les lignes sont désactivées pendant l'enregistrement : le focus revient au chant déplacé ensuite.
  useEffect(() => {
    if (!refocusRow || busy) return
    collectionsRef.current?.querySelector<HTMLButtonElement>(`[data-row="${refocusRow}"]`)?.focus()
    setRefocusRow(null)
  }, [refocusRow, busy])
  const songCount = t(query.trim() ? (songs.length > 1 ? 'songs.matches' : 'songs.match') : (songs.length > 1 ? 'songs.countMany' : 'songs.countOne'), { count: songs.length })
  // Le compteur suit la frappe : il n'est annoncé qu'une fois la recherche stable. Le contenu
  // entier de la région est retenu (conditions comprises) : à la fin d'un chargement, elle ne
  // reçoit jamais le compte du montage (« 0 chant ») ni celui de la recherche précédente.
  const announcedSongCount = useSettled(!loading && !listError && songs.length > 0 ? songCount : '')

  return (
    <div className="grid2 songs-screen">
      <div className="card song-library">
        <div className="ch"><i className="ti ti-music" /> {t('songs.title')}
          <span className="ch-r">
            <div className="seg">
              <button className={mode === 'lib' ? 'on' : ''} aria-pressed={mode === 'lib'} onClick={() => setMode('lib')}><i className="ti ti-list" /> {t('songs.library')}</button>
              <button className={mode === 'browse' ? 'on' : ''} aria-pressed={mode === 'browse'} onClick={() => setMode('browse')}><i className="ti ti-books" /> {t('bible.browse')}</button>
            </div>
          </span>
        </div>

        {mode === 'lib' ? (
          <>
            <div className="search">
              <i className="ti ti-search" />
              <input value={query} aria-label={t('songs.searchLabel')} placeholder={t('songs.placeholder')} onChange={(e) => setQuery(e.target.value)} />
              {query && <button className="iconbtn" aria-label={t('core.clearSearch')} onClick={() => setQuery('')}><i className="ti ti-x" /></button>}
            </div>
            <div className="song-library-actions">
              <button className="btn" disabled={busy || loadingSong} onClick={() => void importFile()}><i className="ti ti-file-import" /> {t('songs.importOL')}</button>
              <button className="btn primary" disabled={busy || loadingSong} onClick={() => void create()}><i className="ti ti-plus" /> {t('songs.newSong')}</button>
            </div>
            <LiveStatus className="sr-only">{announcedSongCount}</LiveStatus>
            <div className="song-library-list" aria-busy={loading}>
              {loading ? <div className="empty" role="status">{t('songs.loading')}</div> : listError ? (
                <div className="empty"><p role="alert">{listError}</p><button className="btn" onClick={() => void refresh()}>{t('core.retry')}</button></div>
              ) : songs.length === 0 ? (
                <div className="empty">{query.trim() ? t('songs.noMatches', { query: query.trim() }) : t('songs.emptyLibrary')}</div>
              ) : <>
                <div className="hintline">{songCount}</div>
                {songs.map((s) => (
                  <button key={s.id} className={`row clk${song?.id === s.id ? ' on' : ''}`} aria-label={s.title} aria-pressed={song?.id === s.id} disabled={busy} onClick={() => void select(s.id)}>
                    <i aria-hidden="true" className="ti ti-music" /> <span className="song-row-title">{s.title}</span> <span className="meta">{s.language?.toUpperCase()}</span>
                  </button>
                ))}
              </>}
            </div>
          </>
        ) : (
          <>
            <div className="search">
              <i className="ti ti-folder-plus" />
              <input value={newRecueil} aria-label={t('songs.collectionName')} disabled={busy} placeholder={t('songs.collectionPlaceholder')} onChange={(e) => setNewRecueil(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void createRecueil()} />
              <button className="btn" disabled={busy || !newRecueil.trim()} onClick={() => void createRecueil()}><i className="ti ti-plus" /> {t('core.create')}</button>
            </div>
            <div className="song-collections" ref={collectionsRef}>
              {collections.length === 0 ? (
                <div className="empty">{t('songs.noCollections')}</div>
              ) : (
                collections.map((c) => (
                  <div key={c.id}>
                    <div
                      className={`crow${dzColl === c.id ? ' dz' : ''}`}
                      onDragOver={(e) => { e.preventDefault(); setDzColl(c.id) }}
                      onDragLeave={() => setDzColl((x) => (x === c.id ? null : x))}
                      onDrop={(e) => dropOnColl(e, c.id)}
                    >
                      <button className="crow-toggle" aria-label={c.name} aria-expanded={expanded.has(c.id)} onClick={() => toggleExpand(c.id)}>
                        <i className={`ti ti-chevron-${expanded.has(c.id) ? 'down' : 'right'}`} />
                        <i className="ti ti-books" /> <span className="cname">{c.name}</span>
                        <span className="meta">{t(c.count > 1 ? 'songs.countMany' : 'songs.countOne', { count: c.count })}</span>
                      </button>
                      <button className="iconbtn" disabled={busy} onClick={(e) => { e.stopPropagation(); void removeRecueil(c.id) }} aria-label={t('songs.deleteCollectionLabel', { name: c.name })}><i className="ti ti-trash" /></button>
                    </div>
                    {expanded.has(c.id) && (
                      colSongs[c.id] === undefined ? <div className="csub-empty" role="status">{t('songs.collectionLoading')}</div> : colSongs[c.id].length === 0 ? (
                        <div className="csub-empty">{t('songs.collectionEmpty')}</div>
                      ) : (
                        (colSongs[c.id] ?? []).map((s, index) => (
                          <button
                            key={s.id}
                            className={`row sub${song?.id === s.id ? ' on' : ''}`}
                            data-row={`${c.id}:${s.id}`}
                            aria-label={s.title}
                            aria-pressed={song?.id === s.id}
                            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                            title={t('songs.reorderHint')}
                            disabled={busy}
                            onClick={() => void select(s.id)}
                            onKeyDown={onRowKeyDown(c.id, index)}
                            draggable
                            onDragStart={(e) => dragData(e, s.id, c.id)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => dropOnRow(e, c.id, s.id)}
                          >
                            <i aria-hidden="true" className="ti ti-grip-vertical grip" /> <i aria-hidden="true" className="ti ti-music" /> <span className="song-row-title">{s.title}</span>
                          </button>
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

      <div className="card song-workspace">
        {error && <div className="flashline danger" role="alert"><i className="ti ti-alert-triangle" /> {error}</div>}
        {saveIssue && <div className="flashline danger" role="alert"><i className="ti ti-alert-triangle" /> {t(saveIssue === 'conflict' ? 'songs.draftConflict' : 'songs.saveError')}
          {saveIssue === 'conflict' && <button className="btn" disabled={busy || !draft?.title.trim()} onClick={() => void saveEdit(true)}>{t('songs.saveCopy')}</button>}
        </div>}
        <LiveStatus className="flashline">{flash && <><i className="ti ti-check" /> {flash}</>}</LiveStatus>
        {loadingSong ? <div className="empty" role="status">{t('songs.songLoading')}</div> : !song ? (
          <div className="empty">{t('songs.empty')}</div>
        ) : draft ? (
          <fieldset className="song-edit-fieldset" disabled={busy}>
            <div className="ch"><i className="ti ti-edit" /> {t('songs.editTitle')}
              <span className="ch-r">
                <button className="btn" onClick={cancel}>{t('core.cancel')}</button>
                <button className="btn primary" disabled={!draft.title.trim()} onClick={() => void saveEdit()}><i aria-hidden="true" className="ti ti-device-floppy" /> {busy ? t('core.saving') : t('core.save')}</button>
              </span>
            </div>
            <input className="ftitle" aria-label={t('songs.titleLabel')} aria-invalid={!draft.title.trim()} value={draft.title} placeholder={t('songs.titleLabel')} onChange={(e) => upd({ title: e.target.value })} />
            {!draft.title.trim() && <div className="flashline warn">{t('songs.titleRequired')}</div>}
            {dirty && <div className="hint">{t('songs.draftKept')}</div>}
            <div className="song-metadata-fields">
              <input className="finput song-author-input" aria-label={t('songs.author')} value={draft.author ?? ''} placeholder={t('songs.author')} onChange={(e) => upd({ author: e.target.value || null })} />
              <input className="finput song-ccli-input" aria-label="CCLI" value={draft.ccli ?? ''} placeholder="CCLI" onChange={(e) => upd({ ccli: e.target.value || null })} />
            </div>
            <div className="song-editbar">
              <div className="seg">
                <button className={editMode === 'structured' ? 'on' : ''} aria-pressed={editMode === 'structured'} onClick={() => switchEditMode('structured')}><i className="ti ti-file-text" /> {t('songs.fullText')}</button>
                <button className={editMode === 'sections' ? 'on' : ''} aria-pressed={editMode === 'sections'} onClick={() => switchEditMode('sections')}><i className="ti ti-list-details" /> {t('songs.sections')}</button>
              </div>
              <span className="song-section-count">{t(draft.sections.length > 1 ? 'songs.sectionCountMany' : 'songs.sectionCountOne', { count: draft.sections.length })}</span>
            </div>
            {editMode === 'structured' ? (
              <>
              <p id="song-text-help" className="hintline song-text-help">
                {t('songs.paragraphHelp')}
              </p>
              <div className="song-structured-grid">
                <textarea
                  className="ftext song-bulk-text"
                  aria-label={t('songs.lyricsLabel')}
                  aria-describedby="song-text-help"
                  value={structuredText}
                  placeholder={t('songs.lyricsPlaceholder')}
                  onChange={(e) => updStructuredText(e.target.value)}
                />
                <div className="song-parse-preview" aria-label={t('songs.detectedSections')}>
                  <div className="song-preview-title"><i className="ti ti-list-check" /> {t('songs.detectedSections')}</div>
                  {draft.sections.length === 0 ? (
                    <div className="empty">{t('songs.noSections')}</div>
                  ) : (
                    draft.sections.map((sec, i) => (
                      <div className="song-preview-section" key={`${sec.type}-${i}`}>
                        <div className="song-preview-label">{sec.type || t('songs.verseNumber', { count: i + 1 })}</div>
                        <div className="song-preview-lines">{sec.lyrics || <span>{t('songs.emptySection')}</span>}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
              </>
            ) : (
              draft.sections.map((sec, i) => (
              <div className="res" key={i}>
                <div className="song-section-head">
                  <input className="finput song-section-name" aria-label={t('songs.sectionName', { count: i + 1 })} value={sec.type} onChange={(e) => updSec(i, { type: e.target.value })} />
                  <button className="iconbtn" onClick={() => rmSec(i)} aria-label={t('songs.removeSection')}><i className="ti ti-trash" /></button>
                </div>
                <textarea className="ftext" aria-label={t('songs.sectionLyrics', { count: i + 1 })} value={sec.lyrics} placeholder={t('songs.sectionPlaceholder')} onChange={(e) => updSec(i, { lyrics: e.target.value })} />
              </div>
              ))
            )}
            <div className="song-edit-footer">
              <button className="btn" onClick={addSec}><i className="ti ti-plus" /> {t('songs.addSection')}</button>
              <button className="btn danger" onClick={() => void del()}><i className="ti ti-trash" /> {t('songs.deleteSong')}</button>
            </div>
          </fieldset>
        ) : (
          <>
            <div className="ch song-detail-head">
              <i className="ti ti-grip-vertical song-drag-handle" draggable onDragStart={(e) => dragData(e, song.id, null)} title={t('songs.dragCollection')} />
              <span className="song-detail-title">{song.title}</span>
              <span className="ch-r">
                <button className="btn" disabled={busy} onClick={() => void exportFile()}><i className="ti ti-file-export" /> {t('btn.export')}</button>
                <button className="btn" disabled={busy} onClick={startEdit}><i className="ti ti-edit" /> {t('btn.edit')}</button>
              </span>
              {(song.author || song.ccli) && <span className="song-detail-meta">{[song.author, song.ccli && `CCLI ${song.ccli}`].filter(Boolean).join(' · ')}</span>}
            </div>
            <div className="recueil-chips">
              <span className="rc-lbl"><i className="ti ti-books" /> {t('songs.collections')}</span>
              {collections.length === 0 ? (
                <span className="hint">{t('songs.noAssignedCollections')}</span>
              ) : (
                collections.map((c) => (
                  <button key={c.id} className={`cp${songCols.includes(c.id) ? ' on' : ''}`} aria-pressed={songCols.includes(c.id)} disabled={busy || !songColsReady} onClick={() => void toggleSongCol(c.id)}>{c.name}</button>
                ))
              )}
            </div>
            {song.sections.length === 0 ? (
              <div className="empty">{t('songs.addSectionsHint')}</div>
            ) : (
              <div className="song-reader">
                {song.sections.map((sec, i) => {
                const title = sectionTitle(song, sec, i)
                const nav = songNavigator(song, i)
                const pages = paginateSongItem({ title, text: sec.lyrics }).length
                return (
                  <section className={`song-display-section${sectionKindClass(sec.type)}`} key={i}>
                    <div className="song-display-heading">
                      <span className="song-display-label">{sec.type || t('songs.verseNumber', { count: i + 1 })}</span>
                      {pages > 1 && <span className="hintline">{t('songs.projectionPages', { count: pages })}</span>}
                      <div className="song-display-actions">
                      <button className="btn icon-only" title={t('core.preview')} aria-label={t('core.preview')} onClick={() => stage.preview({ title, text: sec.lyrics }, { kind: 'song', text: sec.lyrics, title }, nav)}><i className="ti ti-eye" /></button>
                      <button className="btn icon-only" title={t('core.addToPlan')} aria-label={t('core.addToPlan')} onClick={() => addDer(title, sec.lyrics)}><i className="ti ti-list-check" /></button>
                      <button className="btn primary icon-only" title={t('core.project')} aria-label={t('core.project')} onClick={() => stage.go({ kind: 'song', text: sec.lyrics, title }, { title, text: sec.lyrics }, nav)}><i className="ti ti-device-tv" /></button>
                      </div>
                    </div>
                    <div className="song-display-lines">{sec.lyrics || <span>{t('songs.emptySection')}</span>}</div>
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
