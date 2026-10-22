import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { BibleBook, VerseResult } from '@shared/types'
import { bibleBookMatchesReference, normalizeBibleBookLookup } from '@shared/bibleReferences'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { buildVerseSelection, refRange, singleVerseSelection, type VerseSelection } from '@/lib/verses'
import { addToDeroule, derouleErrorKey } from '@/lib/deroule'
import type { Stage } from '../stage'
import BibleSelectionHeader from '../BibleSelectionHeader'
import { LiveStatus } from '../LiveStatus'

export interface BibleBrowseTarget {
  book: string
  chapter: number
  verse?: number
  key: number
}

/** Position de lecture, repérée par l'osis du livre (stable d'une version à l'autre). */
interface BrowsePosition {
  osis: string
  chapter: number | null
  verses: number[]
}

/** Livre visé par une cible « Parcourir le chapitre » : nom exact d'abord, puis préfixe (« Psaume » → « Psaumes »). */
const findTargetBook = (books: BibleBook[], name: string): BibleBook | undefined => {
  const wanted = normalizeBibleBookLookup(name)
  return books.find((b) => normalizeBibleBookLookup(b.name) === wanted) ??
    books.find((b) => bibleBookMatchesReference({ name: b.name }, wanted))
}

/** Navigateur livre → chapitre → versets, avec sélection multiple (clavier + souris). */
export default function BibleBrowser({
  versionId,
  stage,
  initialTarget = null,
  onTargetConsumed,
  refreshKey
}: {
  versionId: number
  stage: Stage
  initialTarget?: BibleBrowseTarget | null
  /** Appelé dès que la cible est appliquée : l'écran l'oublie pour ne pas la rejouer à un remontage. */
  onTargetConsumed?: () => void
  /** Change à la fin de l'import des Bibles : livres relus, position et sélection restaurées (sans remontage). */
  refreshKey?: unknown
}): JSX.Element {
  const t = useT()
  const idPrefix = useId()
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
  const [flash, setFlash] = useState<{ message: string; error: boolean } | null>(null)
  const flashTimer = useRef<number | undefined>(undefined)
  const gridRef = useRef<HTMLDivElement>(null)
  // Dernière position connue, à restaurer quand les livres d'une autre version arrivent.
  const positionRef = useRef<BrowsePosition | null>(null)
  const restoreRef = useRef<BrowsePosition | null>(null)
  // Versets à resélectionner quand le chapitre visé (cible ou restauration) aura fini de charger.
  const pendingSelection = useRef<{ bookId: number; chapter: number; verses: number[] } | null>(null)
  const consumedTargetKey = useRef<number | null>(null)
  const onTargetConsumedRef = useRef(onTargetConsumed)
  onTargetConsumedRef.current = onTargetConsumed
  const flashMsg = (message: string, error = false): void => {
    window.clearTimeout(flashTimer.current)
    setFlash({ message, error })
    flashTimer.current = window.setTimeout(() => setFlash(null), 1800)
  }
  useEffect(() => () => window.clearTimeout(flashTimer.current), [])

  useEffect(() => {
    let cancelled = false
    restoreRef.current = positionRef.current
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
  }, [versionId, booksRetry, refreshKey])

  const book = useMemo(() => booksVersion === versionId ? books.find((b) => b.id === bookId) ?? null : null, [books, bookId, booksVersion, versionId])

  useEffect(() => {
    if (book) positionRef.current = { osis: book.osis, chapter, verses: [...sel] }
  }, [book, chapter, sel])

  /** Ouvre un livre / chapitre et prépare la sélection à rétablir après chargement. */
  const openPosition = (target: BibleBook, chapterNumber: number | null, verseNumbers: number[]): void => {
    const nextChapter = chapterNumber == null ? null : Math.min(target.chapters, Math.max(1, chapterNumber))
    setBookId(target.id)
    setChapter(nextChapter)
    pendingSelection.current = nextChapter == null ? null : { bookId: target.id, chapter: nextChapter, verses: verseNumbers }
  }

  // À l'arrivée des livres de la version courante : cible « Parcourir le chapitre » (une seule fois
  // par clé), sinon la position d'avant le changement de version.
  useEffect(() => {
    if (!books.length || booksVersion !== versionId) return
    if (initialTarget && consumedTargetKey.current !== initialTarget.key) {
      consumedTargetKey.current = initialTarget.key
      restoreRef.current = null
      const targetBook = findTargetBook(books, initialTarget.book)
      if (targetBook) openPosition(targetBook, initialTarget.chapter, typeof initialTarget.verse === 'number' ? [initialTarget.verse] : [])
      onTargetConsumedRef.current?.()
      return
    }
    const restore = restoreRef.current
    restoreRef.current = null
    const restoredBook = restore ? books.find((b) => b.osis === restore.osis) : undefined
    if (restore && restoredBook) openPosition(restoredBook, restore.chapter, restore.verses)
  }, [books, booksVersion, versionId, initialTarget?.key])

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
      const pending = pendingSelection.current
      const restored = pending?.bookId === bookId && pending.chapter === chapter
        ? pending.verses.filter((n) => v.some((row) => row.verse === n)).sort((a, b) => a - b)
        : []
      if (pending?.bookId === bookId && pending.chapter === chapter) pendingSelection.current = null
      setSel(new Set(restored))
      setAnchor(restored[0] ?? null)
      setCursor(restored[0] ?? null)
      // focus la grille pour activer tout de suite les raccourcis clavier
      focusFrame = requestAnimationFrame(() => gridRef.current?.focus({ preventScroll: true }))
    })
      .catch(() => { if (!cancelled) setChapterError(true) })
      .finally(() => { if (!cancelled) setChapterLoading(false) })
    return () => {
      cancelled = true
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame)
    }
  }, [versionId, bookId, chapter, book, chapterRetry])

  const idxOf = (n: number): number => verses.findIndex((v) => v.verse === n)
  const verseId = (n: number): string => `${idPrefix}-verse-${n}`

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

  /** Construit Slide + payload + libellé (verset seul, ou groupe avec badges numérotés). */
  const build = (list: VerseResult[]): VerseSelection | null =>
    list.length === 1 ? singleVerseSelection(list[0]) : buildVerseSelection(list)

  const preview = (list: VerseResult[]): void => {
    const b = build(list)
    if (b) stage.preview(b.slide, b.payload)
  }
  const project = (list: VerseResult[]): void => {
    const b = build(list)
    if (b) stage.go(b.payload, b.slide)
  }
  const addDer = (list: VerseResult[]): void => {
    const b = build(list)
    if (!b) return
    void addToDeroule(b.label, 'verse', b.payload)
      .then(() => flashMsg(t('core.addedToPlan', { label: b.label })))
      .catch((reason: unknown) => flashMsg(t(derouleErrorKey(reason, 'core.addPlanError')), true))
  }

  const selList = selected()
  const cursorInList = cursor != null && verses.some((v) => v.verse === cursor)

  return (
    <div className="browser card">
      <div className="bcol books">
        <div className="bch"><i className="ti ti-books" /> {t('bible.books')}</div>
        <div className="blist" aria-busy={booksLoading}>
          <LiveStatus className="empty">{booksLoading && t('bible.loadingBooks')}</LiveStatus>
          {booksError && <div className="empty" role="alert">{t('bible.loadError')} <button className="btn" onClick={() => setBooksRetry((value) => value + 1)}>{t('core.retry')}</button></div>}
          {books.map((b) => (
            <button
              key={b.id}
              className={`bk g-${b.group}${b.id === bookId ? ' on' : ''}`}
              aria-pressed={b.id === bookId}
              onClick={() => {
                pendingSelection.current = null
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
              <button key={c} className={`num${c === chapter ? ' on' : ''}`} aria-pressed={c === chapter} onClick={() => { pendingSelection.current = null; setChapter(c) }}>{c}</button>
            ))
          ) : (
            <div className="hint">{t('bible.chooseBook')}</div>
          )}
        </div>
      </div>

      <div className="bcol nums">
        <div className="bch">{t('bible.verseHeading')}</div>
        {/* Liste de versets : un seul arrêt de tabulation, le curseur clavier est annoncé
            via aria-activedescendant ; l'aide « Choisis un chapitre » reste hors listbox. */}
        <div
          className="ngrid"
          ref={gridRef}
          onKeyDown={onKey}
          tabIndex={chapter != null ? 0 : undefined}
          role={chapter != null ? 'listbox' : undefined}
          aria-multiselectable={chapter != null ? true : undefined}
          aria-label={chapter != null ? t('bible.verseHeading') : undefined}
          aria-activedescendant={chapter != null && cursor != null && cursorInList ? verseId(cursor) : undefined}
          aria-busy={chapterLoading}
        >
          {chapter != null ? (
            verses.map((v) => (
              <button
                key={v.verse}
                id={verseId(v.verse)}
                type="button"
                role="option"
                tabIndex={-1}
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
          {!chapterLoading && !chapterError && chapter != null && (<>
            {/* Succès : région toujours montée. Erreur : role=alert, annoncé dès son insertion. */}
            <LiveStatus as="span" className="flash" title={flash?.message}>
              {flash && !flash.error && <><i className="ti ti-check" aria-hidden="true" /> {flash.message}</>}
            </LiveStatus>
            {flash?.error && (
              <span className="flash danger" role="alert" title={flash.message}>
                <i className="ti ti-alert-triangle" aria-hidden="true" /> {flash.message}
              </span>
            )}
            {flash ? null : selList.length > 0 ? (
              <>
                <span className="selcount" title={`${selList.length} ${t(selList.length > 1 ? 'bible.verses' : 'bible.verse')} · ${refRange(selList.map((v) => v.verse))}`}><b>{selList.length}</b> {t(selList.length > 1 ? 'bible.verses' : 'bible.verse')} · {refRange(selList.map((v) => v.verse))}</span>
                <span className="selacts">
                  <button className="btn icon-only" title={t('core.preview')} aria-label={t('core.preview')} onClick={() => preview(selList)}><i className="ti ti-eye" /></button>
                  <button className="btn icon-only" title={t('core.addToPlan')} aria-label={t('core.addToPlan')} onClick={() => addDer(selList)}><i className="ti ti-list-check" /></button>
                  <button className="btn primary icon-only" title={t('core.project')} aria-label={t('core.project')} onClick={() => project(selList)}><i className="ti ti-device-tv" /></button>
                </span>
              </>
            ) : null}
          </>)}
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
