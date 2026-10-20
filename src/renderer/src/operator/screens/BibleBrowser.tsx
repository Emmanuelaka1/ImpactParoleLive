import { useEffect, useMemo, useRef, useState } from 'react'
import type { BibleBook, VerseResult, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { refRange } from '@/lib/verses'
import { addToDeroule } from '@/lib/deroule'
import type { Slide, Stage } from '../stage'
import BibleSelectionHeader from '../BibleSelectionHeader'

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
  const t = useT()
  const [books, setBooks] = useState<BibleBook[]>([])
  const [booksVersion, setBooksVersion] = useState<number | null>(null)
  const [booksLoading, setBooksLoading] = useState(true)
  const [booksError, setBooksError] = useState(false)
  const [booksRetry, setBooksRetry] = useState(0)
  const [bookId, setBookId] = useState<number | null>(null)
  const [chapter, setChapter] = useState<number | null>(null)
  const [verses, setVerses] = useState<VerseResult[]>([])
  const [chapterLoading, setChapterLoading] = useState(false)
  const [chapterError, setChapterError] = useState(false)
  const [chapterRetry, setChapterRetry] = useState(0)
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
    let cancelled = false
    setBooks([])
    setBooksVersion(null)
    setBooksLoading(true)
    setBooksError(false)
    setBookId(null)
    setChapter(null)
    setVerses([])
    setSel(new Set())
    void api.bible.books(versionId)
      .then((next) => {
        if (cancelled) return
        setBooks(next)
        setBooksVersion(versionId)
      })
      .catch(() => { if (!cancelled) setBooksError(true) })
      .finally(() => { if (!cancelled) setBooksLoading(false) })
    return () => { cancelled = true }
  }, [versionId, booksRetry])

  const book = useMemo(() => booksVersion === versionId ? books.find((b) => b.id === bookId) ?? null : null, [books, bookId, booksVersion, versionId])

  useEffect(() => {
    if (!initialTarget || !books.length || booksVersion !== versionId) return
    const targetBook = normalizeBookName(initialTarget.book)
    const nextBook = books.find((b) => normalizeBookName(b.name) === targetBook)
    if (!nextBook) return
    setBookId(nextBook.id)
    setChapter(Math.min(nextBook.chapters, Math.max(1, initialTarget.chapter)))
  }, [books, booksVersion, versionId, initialTarget?.book, initialTarget?.chapter, initialTarget?.key])

  useEffect(() => {
    let cancelled = false
    let focusFrame: number | undefined
    // A previous chapter must never remain actionable under the next heading.
    setVerses([])
    setSel(new Set())
    setAnchor(null)
    setCursor(null)
    setChapterError(false)
    setChapterLoading(false)
    if (!book || bookId == null || chapter == null) return
    setChapterLoading(true)
    void api.bible.chapterVerses(versionId, bookId, chapter).then((v) => {
      if (cancelled) return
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
      focusFrame = requestAnimationFrame(() => gridRef.current?.focus({ preventScroll: true }))
    })
      .catch(() => { if (!cancelled) setChapterError(true) })
      .finally(() => { if (!cancelled) setChapterLoading(false) })
    return () => {
      cancelled = true
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame)
    }
  }, [versionId, bookId, chapter, book, chapterRetry, initialTarget?.book, initialTarget?.chapter, initialTarget?.verse, initialTarget?.key])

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
    void addToDeroule(derouleLabel(list), 'verse', b.payload)
      .then(() => flashMsg(t('core.addedToPlan', { label: derouleLabel(list) })))
      .catch(() => flashMsg(t('core.addPlanError')))
  }

  const selList = selected()

  return (
    <div className="browser card">
      <div className="bcol books">
        <div className="bch"><i className="ti ti-books" /> {t('bible.books')}</div>
        <div className="blist" aria-busy={booksLoading}>
          {booksLoading && <div className="empty" role="status">{t('bible.loadingBooks')}</div>}
          {booksError && <div className="empty" role="alert">{t('bible.loadError')} <button className="btn" onClick={() => setBooksRetry((value) => value + 1)}>{t('core.retry')}</button></div>}
          {books.map((b) => (
            <button
              key={b.id}
              className={`bk g-${b.group}${b.id === bookId ? ' on' : ''}`}
              aria-pressed={b.id === bookId}
              onClick={() => {
                setBookId(b.id)
                setChapter(null)
              }}
              title={t('bible.bookChapters', { name: b.name, count: b.chapters })}
            >
              <i className={`ti ${b.id === bookId ? 'ti-check' : 'ti-book-2'}`} aria-hidden="true" />
              <span className="book-name">{b.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="bcol nums">
        <div className="bch">{t('bible.chapter')}</div>
        <div className="ngrid">
          {book ? (
            Array.from({ length: book.chapters }, (_, i) => i + 1).map((c) => (
              <button key={c} className={`num${c === chapter ? ' on' : ''}`} aria-pressed={c === chapter} onClick={() => setChapter(c)}>{c}</button>
            ))
          ) : (
            <div className="hint">{t('bible.chooseBook')}</div>
          )}
        </div>
      </div>

      <div className="bcol nums">
        <div className="bch">{t('bible.verseHeading')}</div>
        <div className="ngrid" tabIndex={0} ref={gridRef} onKeyDown={onKey} role="listbox" aria-multiselectable="true" aria-busy={chapterLoading}>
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
            <div className="hint">{t('bible.chooseChapter')}</div>
          )}
        </div>
      </div>

      <div className="bcol read">
        <BibleSelectionHeader title={book ? `${book.name}${chapter ? ` ${chapter}` : ''}` : t('bible.reading')}>
          {!chapterLoading && !chapterError && chapter != null && (
            flash ? (
              <span className="flash" role="status" title={flash}><i className="ti ti-check" /> {flash}</span>
            ) : selList.length > 0 ? (
              <>
                <span className="selcount" title={`${selList.length} ${t(selList.length > 1 ? 'bible.verses' : 'bible.verse')} · ${refRange(selList.map((v) => v.verse))}`}><b>{selList.length}</b> {t(selList.length > 1 ? 'bible.verses' : 'bible.verse')} · {refRange(selList.map((v) => v.verse))}</span>
                <span className="selacts">
                  <button className="btn icon-only" title={t('core.preview')} aria-label={t('core.preview')} onClick={() => preview(selList)}><i className="ti ti-eye" /></button>
                  <button className="btn icon-only" title={t('core.addToPlan')} aria-label={t('core.addToPlan')} onClick={() => addDer(selList)}><i className="ti ti-list-check" /></button>
                  <button className="btn primary icon-only" title={t('core.project')} aria-label={t('core.project')} onClick={() => project(selList)}><i className="ti ti-device-tv" /></button>
                </span>
              </>
            ) : null
          )}
        </BibleSelectionHeader>
        {chapterLoading ? (
          <div className="empty" role="status">{t('bible.loadingChapter')}</div>
        ) : chapterError ? (
          <div className="empty" role="alert">{t('bible.loadError')} <button className="btn" onClick={() => setChapterRetry((value) => value + 1)}>{t('core.retry')}</button></div>
        ) : chapter == null ? (
          <div className="empty">{t('bible.navigate')} <b>{t('bible.navigationPath')}</b>.</div>
        ) : (
          <>
            {!flash && selList.length === 0 && (
              <div className="hint browser-selection-hint">{t('bible.clickHint')} <b>{t('app.shiftClick')}</b> {t('bible.rangeHint')} <b>{t('bible.ctrlClick')}</b> {t('bible.multipleHint')} <b>Ctrl+A</b> {t('bible.allHint')} <b>↑↓←→</b> {t('bible.navigateHint')} <b>{t('bible.enterKey')}</b> {t('bible.projectHint')}</div>
            )}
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
