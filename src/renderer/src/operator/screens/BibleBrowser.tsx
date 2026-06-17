import { useEffect, useMemo, useRef, useState } from 'react'
import type { BibleBook, VerseResult, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { refRange } from '@/lib/verses'
import { addToDeroule } from '@/lib/deroule'
import type { Slide, Stage } from '../stage'

export interface BibleBrowseTarget {
  book: string
  chapter: number
  verse?: number
  key: number
}

const normalizeBookName = (value: string): string =>
  value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()

/** Navigateur livre → chapitre → versets, avec sélection multiple (clavier + souris). */
export default function BibleBrowser({
  versionId,
  stage,
  initialTarget = null
}: {
  versionId: number
  stage: Stage
  initialTarget?: BibleBrowseTarget | null
}): JSX.Element {
  const [books, setBooks] = useState<BibleBook[]>([])
  const [bookId, setBookId] = useState<number | null>(null)
  const [chapter, setChapter] = useState<number | null>(null)
  const [verses, setVerses] = useState<VerseResult[]>([])
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [anchor, setAnchor] = useState<number | null>(null) // base des plages (Maj)
  const [cursor, setCursor] = useState<number | null>(null) // position courante (flèches)
  const [flash, setFlash] = useState('')
  const gridRef = useRef<HTMLDivElement>(null)
  const flashMsg = (m: string): void => {
    setFlash(m)
    window.setTimeout(() => setFlash(''), 1800)
  }

  useEffect(() => {
    api.bible.books(versionId).then(setBooks)
    setBookId(null)
    setChapter(null)
    setVerses([])
    setSel(new Set())
  }, [versionId])

  const book = useMemo(() => books.find((b) => b.id === bookId) ?? null, [books, bookId])

  useEffect(() => {
    if (!initialTarget || !books.length) return
    const targetBook = normalizeBookName(initialTarget.book)
    const nextBook = books.find((b) => normalizeBookName(b.name) === targetBook)
    if (!nextBook) return
    setBookId(nextBook.id)
    setChapter(Math.min(nextBook.chapters, Math.max(1, initialTarget.chapter)))
  }, [books, initialTarget?.book, initialTarget?.chapter, initialTarget?.key])

  useEffect(() => {
    if (bookId == null || chapter == null) {
      setVerses([])
      setSel(new Set())
      return
    }
    api.bible.chapterVerses(versionId, bookId, chapter).then((v) => {
      setVerses(v)
      const targetVerse: number | null =
        initialTarget &&
        book &&
        typeof initialTarget.verse === 'number' &&
        normalizeBookName(initialTarget.book) === normalizeBookName(book.name) &&
        initialTarget.chapter === chapter &&
        v.some((row) => row.verse === initialTarget.verse)
          ? initialTarget.verse
          : null
      setSel(targetVerse ? new Set([targetVerse]) : new Set())
      setAnchor(targetVerse)
      setCursor(targetVerse)
      // focus la grille pour activer tout de suite les raccourcis clavier
      requestAnimationFrame(() => gridRef.current?.focus({ preventScroll: true }))
    })
  }, [versionId, bookId, chapter, book, initialTarget?.book, initialTarget?.chapter, initialTarget?.verse, initialTarget?.key])

  const idxOf = (n: number): number => verses.findIndex((v) => v.verse === n)

  /** Sélection unifiée d'un verset (avec modificateurs Maj / Ctrl-Cmd). */
  function choose(n: number, shift: boolean, ctrl: boolean): void {
    setCursor(n)
    if (shift && anchor != null) {
      const a = idxOf(anchor)
      const b = idxOf(n)
      const [lo, hi] = a < b ? [a, b] : [b, a]
      const next = new Set<number>()
      for (let i = lo; i <= hi; i++) next.add(verses[i].verse)
      setSel(next)
    } else if (ctrl) {
      const next = new Set(sel)
      if (next.has(n)) next.delete(n)
      else next.add(n)
      setSel(next)
      setAnchor(n)
    } else {
      setSel(new Set([n]))
      setAnchor(n)
    }
  }

  function onKey(e: React.KeyboardEvent): void {
    if (!verses.length) return
    const ci = cursor != null ? idxOf(cursor) : -1
    const k = e.key
    if ((k === 'a' || k === 'A') && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      setSel(new Set(verses.map((v) => v.verse)))
      return
    }
    if (k === 'Escape') {
      setSel(new Set())
      return
    }
    if (k === 'Enter') {
      e.preventDefault()
      project(selected())
      return
    }
    let ni = ci
    if (k === 'ArrowRight') ni = ci < 0 ? 0 : Math.min(verses.length - 1, ci + 1)
    else if (k === 'ArrowLeft') ni = ci < 0 ? 0 : Math.max(0, ci - 1)
    else if (k === 'ArrowDown') ni = ci < 0 ? 0 : Math.min(verses.length - 1, ci + 2)
    else if (k === 'ArrowUp') ni = ci < 0 ? 0 : Math.max(0, ci - 2)
    else return
    e.preventDefault()
    choose(verses[ni].verse, e.shiftKey, false)
  }

  const selected = (): VerseResult[] => verses.filter((v) => sel.has(v.verse)).sort((a, b) => a.verse - b.verse)

  /** Construit Slide + payload (verset seul, ou groupe avec badges numérotés). */
  function build(list: VerseResult[]): { slide: Slide; payload: ProjectionPayload } | null {
    if (!list.length || !book || chapter == null) return null
    if (list.length === 1) {
      const v = list[0]
      const title = `${v.reference} · ${v.versionCode}`
      return { slide: { title, text: v.text }, payload: { kind: 'verse', text: v.text, reference: title } }
    }
    const ref = `${book.name} ${chapter}:${refRange(list.map((v) => v.verse))} · ${list[0].versionCode}`
    const vl = list.map((v) => ({ n: v.verse, text: v.text }))
    const text = vl.map((v) => `${v.n} ${v.text}`).join(' ')
    return { slide: { title: ref, text, verses: vl }, payload: { kind: 'verse', text, reference: ref, verses: vl } }
  }

  const preview = (list: VerseResult[]): void => {
    const b = build(list)
    if (b) stage.preview(b.slide, b.payload)
  }
  const project = (list: VerseResult[]): void => {
    const b = build(list)
    if (b) stage.go(b.payload, b.slide)
  }
  /** Libellé pour le déroulé : "Genèse 1:1-19 (LSG)" ou "Jean 3:16 (LSG)". */
  const derouleLabel = (list: VerseResult[]): string =>
    list.length === 1 || !book || chapter == null
      ? `${list[0].reference} (${list[0].versionCode})`
      : `${book.name} ${chapter}:${refRange(list.map((v) => v.verse))} (${list[0].versionCode})`
  const addDer = (list: VerseResult[]): void => {
    const b = build(list)
    if (!b) return
    void addToDeroule(derouleLabel(list), 'verse', b.payload).then(() => flashMsg(`Ajouté au déroulé : ${derouleLabel(list)}`))
  }

  const selList = selected()

  return (
    <div className="browser card">
      <div className="bcol books">
        <div className="bch"><i className="ti ti-books" /> Livres</div>
        <div className="blist">
          {books.map((b) => (
            <button
              key={b.id}
              className={`bk g-${b.group}${b.id === bookId ? ' on' : ''}`}
              onClick={() => {
                setBookId(b.id)
                setChapter(null)
              }}
              title={`${b.name} · ${b.chapters} chapitres`}
            >
              {b.name}
            </button>
          ))}
        </div>
      </div>

      <div className="bcol nums">
        <div className="bch">Chapitre</div>
        <div className="ngrid">
          {book ? (
            Array.from({ length: book.chapters }, (_, i) => i + 1).map((c) => (
              <button key={c} className={`num${c === chapter ? ' on' : ''}`} onClick={() => setChapter(c)}>{c}</button>
            ))
          ) : (
            <div className="hint">Choisis un livre.</div>
          )}
        </div>
      </div>

      <div className="bcol nums">
        <div className="bch">Verset</div>
        <div className="ngrid" tabIndex={0} ref={gridRef} onKeyDown={onKey} role="listbox" aria-multiselectable="true">
          {chapter != null ? (
            verses.map((v) => (
              <button
                key={v.verse}
                className={`num${sel.has(v.verse) ? ' on' : ''}${cursor === v.verse ? ' cur' : ''}`}
                onClick={(e) => choose(v.verse, e.shiftKey, e.ctrlKey || e.metaKey)}
                onDoubleClick={() => project([v])}
                aria-selected={sel.has(v.verse)}
              >
                {v.verse}
              </button>
            ))
          ) : (
            <div className="hint">Choisis un chapitre.</div>
          )}
        </div>
      </div>

      <div className="bcol read">
        <div className="bch">
          <i className="ti ti-book-2" /> {book ? `${book.name}${chapter ? ` ${chapter}` : ''}` : 'Lecture'}
        </div>
        {chapter == null ? (
          <div className="empty">Navigue : <b>livre → chapitre → versets</b>.</div>
        ) : (
          <>
            <div className="selbar">
              {flash ? (
                <span className="flash"><i className="ti ti-check" /> {flash}</span>
              ) : selList.length > 0 ? (
                <>
                  <span className="selcount"><b>{selList.length}</b> verset{selList.length > 1 ? 's' : ''} · {refRange(selList.map((v) => v.verse))}</span>
                  <span className="selacts">
                    <button className="btn icon-only" title="Aperçu" aria-label="Aperçu" onClick={() => preview(selList)}><i className="ti ti-eye" /></button>
                    <button className="btn icon-only" title="Ajouter au déroulé" aria-label="Ajouter au déroulé" onClick={() => addDer(selList)}><i className="ti ti-list-check" /></button>
                    <button className="btn primary icon-only" title="Projeter" aria-label="Projeter" onClick={() => project(selList)}><i className="ti ti-device-tv" /></button>
                  </span>
                </>
              ) : (
                <span className="hint">Clic = 1 · <b>Maj+clic</b> = plage · <b>Ctrl+clic</b> = multiple · <b>Ctrl+A</b> = tout · <b>↑↓←→</b> naviguer · <b>Entrée</b> projeter</span>
              )}
            </div>
            <div className="chapterread">
              {verses.map((v) => (
                <p
                  key={v.verse}
                  className={`vline${sel.has(v.verse) ? ' on' : ''}`}
                  onClick={(e) => choose(v.verse, e.shiftKey, e.ctrlKey || e.metaKey)}
                >
                  <span className="vn">{v.verse}</span> {v.text}
                </p>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
