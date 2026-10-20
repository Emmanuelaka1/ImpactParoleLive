import { Fragment, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import type { BibleVersion, BibleBook, VerseResult, VerseComparison, DerouleItem, ProjectionPayload, MediaItem } from '@shared/types'
import { bibleBookMatchesReference, normalizeBibleBookLookup } from '@shared/bibleReferences'
import { api } from '@/lib/api'
import { refRange } from '@/lib/verses'
import { addToDeroule } from '@/lib/deroule'
import { useT } from '@/lib/i18n'
import { filterVisibleBibleVersions, orderBibleVersions, pickDefaultBibleVersion } from '@/lib/bibleVersions'
import { previewDerouleItem, projectDerouleItem, type Stage } from '../stage'
import BibleBrowser, { type BibleBrowseTarget } from './BibleBrowser'
import BibleSelectionHeader from '../BibleSelectionHeader'

/** Numéro de verset en exposant Unicode (16 → "¹⁶") pour la projection groupée. */
const sup = (n: number): string => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')
const MIN_SEARCH_CHARS = 2
const MIN_KEYWORD_SCORE = 20
const MAX_RENDERED_RESULTS = 40
const searchableLength = (q: string): number => q.replace(/[^\p{L}\p{N}]/gu, '').length
const stripBookAccents = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'Oe')
    .replace(/æ/g, 'ae')
    .replace(/Æ/g, 'Ae')
const referenceParts = (reference: string): { book: string; chapter: number; verse: number } => {
  const match = reference.trim().match(/^(.+?)\s+(\d+):(\d+)/u)
  return {
    book: match?.[1] ?? reference.replace(/\s+\d+:\d+.*$/u, '').trim(),
    chapter: Number(match?.[2] ?? 1),
    verse: Number(match?.[3] ?? 1)
  }
}
const hasKeywordSignal = (q: string): boolean => q.split(/\s+/).some((word) => searchableLength(word) >= MIN_SEARCH_CHARS)
const hasReferenceSignal = (q: string): boolean => {
  const trimmed = q.trim()
  if (searchableLength(trimmed) < MIN_SEARCH_CHARS) return false
  const numbers = [...trimmed.matchAll(/\d+/g)]
  if (!numbers.length) return false
  const onlyLeadingBookNumber =
    numbers.length === 1 &&
    numbers[0].index === 0 &&
    /^[1-3]\s+[\p{L}][\p{L}\s.'’-]*$/u.test(trimmed)
  return !onlyLeadingBookNumber
}
type SearchKind = 'reference' | 'keywords'
type PerPage = number | 'auto'
const DEROULE_ICON: Record<DerouleItem['type'], string> = {
  verse: 'ti-book',
  song: 'ti-music',
  image: 'ti-photo',
  video: 'ti-video',
  announcement: 'ti-speakerphone',
  timer: 'ti-hourglass',
  black: 'ti-square-x'
}
const PER_PAGE_OPTIONS: PerPage[] = ['auto', 1, 2, 3, 4, 5, 6]

export default function BibleScreen({
  stage,
  perPage = 'auto',
  onPerPageChange = () => undefined
}: {
  stage: Stage
  perPage?: PerPage
  onPerPageChange?: (value: PerPage) => void
}): JSX.Element {
  const t = useT()
  const [versions, setVersions] = useState<BibleVersion[]>([])
  const [active, setActive] = useState<number | null>(null)
  const [mode, setMode] = useState<'search' | 'browse' | 'compare'>('search')
  const [searchKind, setSearchKind] = useState<SearchKind>('reference')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<VerseResult[]>([])
  const [comparison, setComparison] = useState<VerseComparison[]>([])
  const [comparing, setComparing] = useState(false)
  const [comparisonError, setComparisonError] = useState(false)
  const [comparisonRetry, setComparisonRetry] = useState(0)
  const [referenceBooks, setReferenceBooks] = useState<BibleBook[]>([])
  const [deroule, setDeroule] = useState<DerouleItem[]>([])
  const derouleServiceId = useRef<number | null>(null)
  const derouleWriting = useRef(false)
  const [activeDerouleId, setActiveDerouleId] = useState<number | null>(null)
  const [fonds, setFonds] = useState<MediaItem[]>([])
  const [bgPickFor, setBgPickFor] = useState<number | null>(null)
  const [contextMenu, setContextMenu] = useState<{ id: number; x: number; y: number } | null>(null)
  const [keywordContextMenu, setKeywordContextMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [browseTarget, setBrowseTarget] = useState<BibleBrowseTarget | null>(null)
  const [flash, setFlash] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [searchHelpOpen, setSearchHelpOpen] = useState(false)
  const [refSelection, setRefSelection] = useState<Set<number>>(new Set())
  const [refAnchor, setRefAnchor] = useState<number | null>(null)
  const searchSeq = useRef(0)
  const browseTargetSeq = useRef(0)
  const keywordPreviewTimer = useRef<number | null>(null)
  const clearKeywordPreviewTimer = (): void => {
    if (keywordPreviewTimer.current == null) return
    window.clearTimeout(keywordPreviewTimer.current)
    keywordPreviewTimer.current = null
  }
  const refreshDeroule = (): void => {
    void api.deroule.document().then((document) => {
      derouleServiceId.current = document.id
      setDeroule(document.items)
    }).catch(() => setFlash(t('bible.planLoadError')))
  }
  const commitDeroule = (next: DerouleItem[]): void => {
    if (derouleWriting.current || derouleServiceId.current == null) return
    const renum = next.map((item, i) => ({ ...item, order: i + 1 }))
    derouleWriting.current = true
    void api.deroule.save(renum, derouleServiceId.current).then(() => setDeroule(renum))
      .catch(() => setFlash(t('bible.planSaveError')))
      .finally(() => { derouleWriting.current = false })
  }
  const addDer = (label: string, payload: ProjectionPayload): void => {
    if (derouleWriting.current) return
    derouleWriting.current = true
    void addToDeroule(label, 'verse', payload).then(() => {
      refreshDeroule()
      setFlash(t('core.addedToPlan', { label }))
      window.setTimeout(() => setFlash(''), 1800)
    }).catch(() => setFlash(t('core.addPlanError')))
      .finally(() => { derouleWriting.current = false })
  }
  const projectServiceItem = (item: DerouleItem): void => {
    setActiveDerouleId(item.id)
    projectDerouleItem(item, stage)
  }
  const previewServiceItem = (item: DerouleItem): void => {
    setActiveDerouleId(item.id)
    previewDerouleItem(item, stage)
  }
  const duplicateServiceItem = (item: DerouleItem): void => {
    const index = deroule.findIndex((d) => d.id === item.id)
    const copy = { ...item, id: Math.max(0, ...deroule.map((d) => d.id)) + 1 }
    const next = deroule.slice()
    next.splice(index + 1, 0, copy)
    commitDeroule(next)
  }
  const moveServiceItem = (index: number, dir: -1 | 1): void => {
    const target = index + dir
    if (index < 0 || target < 0 || target >= deroule.length) return
    const next = deroule.slice()
    ;[next[index], next[target]] = [next[target], next[index]]
    commitDeroule(next)
  }
  const removeServiceItem = (id: number): void => {
    commitDeroule(deroule.filter((item) => item.id !== id))
    if (activeDerouleId === id) setActiveDerouleId(null)
  }
  const setServiceItemBg = (item: DerouleItem, media: MediaItem | null): void => {
    const background = media ? { src: media.src, mediaType: media.type === 'video' ? ('video' as const) : ('image' as const), scrim: 0.45 } : undefined
    commitDeroule(deroule.map((d) => (d.id === item.id ? { ...d, background } : d)))
    if (activeDerouleId === item.id && background) void api.projection.setBackground(background)
    setBgPickFor(null)
  }
  const editServiceItem = (item: DerouleItem): void => {
    if (item.payload?.kind === 'verse' || item.payload?.kind === 'song') stage.loadForEdit(item.payload, item.id)
  }
  const openServiceContextMenu = (item: DerouleItem) => (event: MouseEvent): void => {
    event.preventDefault()
    setActiveDerouleId(item.id)
    setBgPickFor(null)
    setKeywordContextMenu(null)
    const width = 230
    const height = 376
    setContextMenu({
      id: item.id,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8))
    })
  }
  const runContextAction = (action: () => void): void => {
    action()
    setContextMenu(null)
    setKeywordContextMenu(null)
  }

  useEffect(() => clearKeywordPreviewTimer, [])

  useEffect(() => {
    Promise.all([api.bible.versions(), api.settings.get().catch(() => null)]).then(([v, settings]) => {
      const ordered = orderBibleVersions(v)
      const visible = filterVisibleBibleVersions(ordered, settings?.visibleBibleVersionCodes, settings?.defaultVersion)
      setVersions(visible)
      setActive(pickDefaultBibleVersion(visible, settings?.defaultVersion)?.id ?? null)
    })
    refreshDeroule()
  }, [])

  useEffect(() => {
    void api.media.list('Tous').then((media) => {
      setFonds(media.filter((item) => item.type === 'image' || item.type === 'video'))
    }).catch(() => setFonds([]))
  }, [])

  useEffect(() => {
    if (active == null) {
      setReferenceBooks([])
      return undefined
    }
    let cancelled = false
    void api.bible.books(active).then((books) => {
      if (!cancelled) setReferenceBooks(books)
    }).catch(() => {
      if (!cancelled) setReferenceBooks([])
    })
    return () => {
      cancelled = true
    }
  }, [active])

  useEffect(() => {
    if (!contextMenu && !keywordContextMenu) return undefined
    const close = (): void => {
      setContextMenu(null)
      setKeywordContextMenu(null)
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('click', close)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [contextMenu, keywordContextMenu])

  useEffect(() => {
    if (mode !== 'search') return
    const seq = ++searchSeq.current
    const trimmed = query.trim()
    const ready = searchKind === 'reference' ? hasReferenceSignal(trimmed) : hasKeywordSignal(trimmed)
    if (active == null || !ready) {
      setResults([])
      setSearching(false)
      setSearchError('')
      return
    }
    setSearching(true)
    setSearchError('')
    const id = setTimeout(() => {
      const search = searchKind === 'reference' ? api.bible.searchReference : api.bible.search
      search(trimmed, active)
        .then((r) => {
          if (seq === searchSeq.current) setResults(r)
        })
        .catch(() => {
          if (seq === searchSeq.current) {
            setResults([])
            setSearchError(t('bible.searchError'))
          }
        })
        .finally(() => {
          if (seq === searchSeq.current) setSearching(false)
        })
    }, searchKind === 'reference' ? 0 : 120)
    return () => clearTimeout(id)
  }, [query, active, mode, searchKind])

  useEffect(() => {
    if (mode !== 'compare') return
    let cancelled = false
    const trimmed = query.trim()
    setComparison([])
    setComparisonError(false)
    if (!hasReferenceSignal(trimmed)) {
      setComparing(false)
      return
    }
    setComparing(true)
    const id = setTimeout(() => {
      void api.bible.compare(trimmed)
        .then((next) => { if (!cancelled) setComparison(next) })
        .catch(() => { if (!cancelled) setComparisonError(true) })
        .finally(() => { if (!cancelled) setComparing(false) })
    }, 200)
    return () => { cancelled = true; clearTimeout(id) }
  }, [query, mode, comparisonRetry])

  /** Projette un verset d'une version donnée (depuis la comparaison). */
  const projectOne = (reference: string, code: string, text: string): void => {
    const title = `${reference} · ${code}`
    stage.go({ kind: 'verse', text, reference: title }, { title, text })
  }
  const keywordResultKey = (result: VerseResult): string => `${result.reference}::${result.versionCode}`
  const keywordResultTitle = (result: VerseResult): string => `${result.reference} · ${result.versionCode}`
  const previewKeywordResult = (result: VerseResult): void => {
    const title = keywordResultTitle(result)
    stage.preview({ title, text: result.text }, { kind: 'verse', text: result.text, reference: title })
  }
  const projectKeywordResult = (result: VerseResult): void => {
    const title = keywordResultTitle(result)
    stage.go({ kind: 'verse', text: result.text, reference: title }, { title, text: result.text })
  }
  const scheduleKeywordPreview = (result: VerseResult): void => {
    clearKeywordPreviewTimer()
    keywordPreviewTimer.current = window.setTimeout(() => {
      keywordPreviewTimer.current = null
      previewKeywordResult(result)
    }, 180)
  }
  const activateKeywordProjection = (result: VerseResult): void => {
    clearKeywordPreviewTimer()
    projectKeywordResult(result)
  }
  const compareKeywordResult = (result: VerseResult): void => {
    clearKeywordPreviewTimer()
    setQuery(result.reference)
    setMode('compare')
  }
  const browseKeywordChapter = (result: VerseResult): void => {
    setBrowseTarget({ book: result.book, chapter: result.chapter, verse: result.verse, key: ++browseTargetSeq.current })
    setMode('browse')
  }
  const openKeywordContextMenu = (result: VerseResult) => (event: MouseEvent): void => {
    event.preventDefault()
    clearKeywordPreviewTimer()
    setContextMenu(null)
    const width = 230
    const height = 270
    setKeywordContextMenu({
      id: keywordResultKey(result),
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8))
    })
  }

  // Versets d'un même chapitre (référence type "Jean 3:16-19" ou "Jean 3:16;18;20") → projection groupée possible.
  const multi =
    results.length > 1 && results.every((r) => r.book === results[0].book && r.chapter === results[0].chapter)
  const groupResults = multi ? [...results].sort((a, b) => a.verse - b.verse) : []
  const multiReference = searchKind === 'reference' && multi
  const refGroupKey = multiReference ? groupResults.map((r) => `${r.reference}:${r.verse}`).join('|') : ''

  useEffect(() => {
    if (multiReference) setRefSelection(new Set(groupResults.map((r) => r.verse)))
    else setRefSelection(new Set())
    setRefAnchor(null)
  }, [multiReference, refGroupKey])

  const selectedGroupResults = multiReference ? groupResults.filter((r) => refSelection.has(r.verse)) : []
  const selectedGroupRef = selectedGroupResults.length
    ? `${selectedGroupResults[0].book} ${selectedGroupResults[0].chapter}:${refRange(selectedGroupResults.map((r) => r.verse))} · ${selectedGroupResults[0].versionCode}`
    : ''
  const selectedGroupVerses = selectedGroupResults.map((r) => ({ n: r.verse, text: r.text }))
  const selectedGroupText = selectedGroupResults.map((r) => `${sup(r.verse)} ${r.text}`).join(' ')
  const selectedGroupLabel = selectedGroupResults.length
    ? `${selectedGroupResults[0].book} ${selectedGroupResults[0].chapter}:${refRange(selectedGroupResults.map((r) => r.verse))} (${selectedGroupResults[0].versionCode})`
    : ''
  const keywordResults = searchKind === 'keywords'
    ? [...results]
        .filter((r) => (r.score ?? 0) >= MIN_KEYWORD_SCORE)
        .sort((a, b) =>
          (b.score ?? 0) - (a.score ?? 0) ||
          a.book.localeCompare(b.book, 'fr') ||
          a.chapter - b.chapter ||
          a.verse - b.verse
        )
    : []
  const rankedResults = searchKind === 'keywords' ? keywordResults : results
  const visibleResults = rankedResults.slice(0, MAX_RENDERED_RESULTS)
  const hiddenResultCount = Math.max(0, rankedResults.length - visibleResults.length)
  const filteredKeywordCount = searchKind === 'keywords' ? Math.max(0, results.length - keywordResults.length) : 0
  const hasRenderableResults = searchKind === 'keywords' ? keywordResults.length > 0 : results.length > 0
  const searchReady = searchKind === 'reference' ? hasReferenceSignal(query.trim()) : hasKeywordSignal(query.trim())
  const referenceBookOptions = useMemo(() => {
    const seen = new Set<string>()
    const options: { value: string; label: string }[] = []
    const add = (value: string, label = value): void => {
      const key = value.trim()
      if (!key || seen.has(key)) return
      seen.add(key)
      options.push({ value, label })
    }
    for (const book of referenceBooks) {
      add(book.name)
      const withoutAccents = stripBookAccents(book.name)
      if (withoutAccents !== book.name) add(withoutAccents, book.name)
    }
    return options
  }, [referenceBooks])
  const matchedReferenceBook = useMemo(() => {
    if (searchKind !== 'reference' || searchReady) return null
    const trimmed = query.trim()
    if (!trimmed) return null
    const normalized = normalizeBibleBookLookup(trimmed)
    return referenceBooks.find((book) => bibleBookMatchesReference({ name: book.name }, normalized)) ?? null
  }, [query, referenceBooks, searchKind, searchReady])
  const searchPlaceholder = searchKind === 'reference'
    ? t('bible.referencePlaceholder')
    : t('bible.keywordPlaceholder')

  const searchModeLabel = searchKind === 'reference' ? t('bible.referenceMode') : t('bible.keywordMode')
  const searchModeIcon = searchKind === 'reference' ? 'ti-book' : 'ti-key'
  const searchModeTitle = searchKind === 'reference'
    ? t('bible.referenceModeHint')
    : t('bible.keywordModeHint')
  const toggleSearchKind = (): void => {
    clearKeywordPreviewTimer()
    setQuery('')
    setResults([])
    setSearchError('')
    setSearching(false)
    setRefSelection(new Set())
    setRefAnchor(null)
    setKeywordContextMenu(null)
    setContextMenu(null)
    setSearchKind((kind) => (kind === 'reference' ? 'keywords' : 'reference'))
  }
  const chooseReferenceVerse = (verse: number, shift: boolean): void => {
    if (!multiReference) return
    setRefSelection((current) => {
      if (shift && refAnchor != null) {
        const ai = groupResults.findIndex((r) => r.verse === refAnchor)
        const bi = groupResults.findIndex((r) => r.verse === verse)
        if (ai >= 0 && bi >= 0) {
          const [lo, hi] = ai < bi ? [ai, bi] : [bi, ai]
          return new Set(groupResults.slice(lo, hi + 1).map((r) => r.verse))
        }
      }
      const next = new Set(current)
      if (next.has(verse)) next.delete(verse)
      else next.add(verse)
      return next
    })
    setRefAnchor(verse)
  }
  const menuItem = contextMenu ? deroule.find((item) => item.id === contextMenu.id) : null
  const menuIndex = menuItem ? deroule.findIndex((item) => item.id === menuItem.id) : -1
  const menuCanEdit = menuItem?.payload?.kind === 'verse' || menuItem?.payload?.kind === 'song'
  const contextResultItems = multiReference ? groupResults : visibleResults
  const comparisonResultItems = comparison.flatMap((c) =>
    c.rows.map((row) => ({
      reference: c.reference,
      versionCode: row.versionCode,
      text: row.text,
      ...referenceParts(c.reference)
    }))
  )
  const keywordMenuItems = mode === 'compare' ? comparisonResultItems : contextResultItems
  const keywordMenuItem = keywordContextMenu ? keywordMenuItems.find((item) => keywordResultKey(item) === keywordContextMenu.id) : null

  return (
    <div className="bible-screen">
      <div className="bible-head">
        <div className="chips">
          {versions.map((v) => (
            <button key={v.id} className={`cp${v.id === active ? ' on' : ''}`} aria-pressed={v.id === active} onClick={() => setActive(v.id)} title={v.name}>{v.code}</button>
          ))}
        </div>
        <div className="seg">
          <button className={mode === 'search' ? 'on' : ''} aria-pressed={mode === 'search'} onClick={() => setMode('search')}><i aria-hidden="true" className="ti ti-search" /> {t('bible.search')}</button>
          <button className={mode === 'browse' ? 'on' : ''} aria-pressed={mode === 'browse'} onClick={() => setMode('browse')}><i aria-hidden="true" className="ti ti-books" /> {t('bible.browse')}</button>
          <button className={mode === 'compare' ? 'on' : ''} aria-pressed={mode === 'compare'} onClick={() => setMode('compare')}><i aria-hidden="true" className="ti ti-columns" /> {t('bible.compare')}</button>
        </div>
      </div>

      {mode === 'browse' ? (
        active != null && <BibleBrowser versionId={active} stage={stage} initialTarget={browseTarget} />
      ) : mode === 'compare' ? (
        <div className="card">
          <div className="ch"><i className="ti ti-columns" /> {t('bible.compareTitle')}</div>
          <div className="search">
            <i className="ti ti-search" />
            <input autoFocus value={query} placeholder={t('bible.comparePlaceholder')} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {comparing ? (
            <div className="empty" role="status">{t('bible.searching')}</div>
          ) : comparisonError ? (
            <div className="hintline danger" role="alert">{t('bible.searchError')} <button className="btn" onClick={() => setComparisonRetry((value) => value + 1)}>{t('core.retry')}</button></div>
          ) : comparison.length === 0 ? (
            <div className="empty">{t('bible.compareEmpty')}</div>
          ) : (
            comparison.map((c) => (
              <div className="cmp" key={c.reference}>
                <div className="cmp-h">{c.reference} <span className="badge">{c.rows.length} versions</span></div>
                {c.rows.map((row) => (
                  <div className="cmp-row" key={row.versionCode} onContextMenu={openKeywordContextMenu({ reference: c.reference, versionCode: row.versionCode, text: row.text, ...referenceParts(c.reference) })}>
                    <span className="cmp-v" data-lang={row.language} title={row.language === 'en' ? t('core.english') : t('core.french')}>{row.versionCode}</span>
                    <span className="cmp-t">{row.text}</span>
                    <button className="btn icon-only" title={t('bible.projectVersion')} aria-label={t('bible.projectVersion')} onClick={() => projectOne(c.reference, row.versionCode, row.text)}><i className="ti ti-device-tv" /></button>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className={`grid2 bible-search-layout${hasRenderableResults ? ' has-results' : ''}`}>
          <div className="card bible-search-card">
            <h2 className="sr-only">{t('bible.searchTitle')}</h2>
            <div className="search bible-search-field">
              <button type="button" className={`search-mode-toggle ${searchKind}`} aria-label={searchModeTitle} aria-pressed={searchKind === 'keywords'} title={searchModeTitle} onClick={toggleSearchKind}>
                <i className={`ti ${searchModeIcon}`} />
                <span>{searchModeLabel}</span>
              </button>
              <input autoFocus value={query} list={searchKind === 'reference' ? 'bible-reference-suggestions' : undefined} placeholder={searchPlaceholder} onChange={(e) => setQuery(e.target.value)} />
              <datalist id="bible-reference-suggestions">
                {referenceBookOptions.map((option) => (
                  <option key={option.value} value={option.value} label={option.label} />
                ))}
              </datalist>
              <button type="button" className="iconbtn search-help-toggle" aria-label={t('bible.searchHelp')} title={t('bible.searchHelp')} aria-expanded={searchHelpOpen} aria-controls="bible-search-help" onClick={() => setSearchHelpOpen((open) => !open)}>
                <i className="ti ti-help" aria-hidden="true" />
              </button>
            </div>
            {searchHelpOpen && (
              <div id="bible-search-help" className="hintline bible-search-help">
                {searchKind === 'keywords'
                  ? t('bible.keywordActiveHint')
                  : <>{t('bible.referenceRangeHint')}<code>3:17-19</code>{t('bible.referenceListHint')}<code>3:16;18;20</code>{t('bible.referenceFormatHint')} <code>{t('bible.referenceExample')}</code> {t('bible.referenceSupported')}</>}
              </div>
            )}
            {flash ? (
              <div className="flashline"><i className="ti ti-check" /> {flash}</div>
            ) : searchError ? (
              <div className="hintline danger"><i className="ti ti-alert-triangle" /> {searchError}</div>
            ) : searching ? (
              <div className="hintline"><i className="ti ti-loader-2 spin" /> {t('bible.searching')}</div>
            ) : searchKind === 'reference' && !searchReady ? (
              <div className="hintline">
                {matchedReferenceBook
                  ? <>{t('bible.bookRecognized')} <code>{matchedReferenceBook.name}</code>{t('bible.bookReferenceHint')} <code>{stripBookAccents(matchedReferenceBook.name)} 1</code>.</>
                  : <>{t('bible.referenceDefaultHint')} <code>{t('bible.referenceExample')}</code>.</>}
              </div>
            ) : searchKind === 'keywords' && !searchReady ? (
              <div className="hintline">{t('bible.keywordStartHint')}</div>
            ) : null}

            {searching || !searchReady ? null : !hasRenderableResults ? (
              <div className="empty">
                {searchKind === 'keywords' && results.length > 0
                  ? t('bible.noScoreResults', { score: MIN_KEYWORD_SCORE })
                  : t('bible.noResults')}
              </div>
            ) : multiReference ? (
              <div className="ref-results">
                <BibleSelectionHeader title={`${groupResults[0].book} ${groupResults[0].chapter}`}>
                  {flash ? (
                    <span className="flash"><i className="ti ti-check" /> {flash}</span>
                  ) : (
                    <>
                      <span className="selcount" title={`${selectedGroupResults.length} ${t(selectedGroupResults.length > 1 ? 'bible.verses' : 'bible.verse')}${selectedGroupResults.length ? ` · ${refRange(selectedGroupResults.map((r) => r.verse))}` : t('bible.selectedSuffix')}`}>
                        <b>{selectedGroupResults.length}</b> {t(selectedGroupResults.length > 1 ? 'bible.verses' : 'bible.verse')}
                        {selectedGroupResults.length ? ` · ${refRange(selectedGroupResults.map((r) => r.verse))}` : t('bible.selectedSuffix')}
                      </span>
                      <span className="selacts">
                        <button className="btn icon-only" title={t('bible.previewSelection')} aria-label={t('bible.previewSelection')} disabled={!selectedGroupResults.length} onClick={() => stage.preview({ title: selectedGroupRef, text: selectedGroupText, verses: selectedGroupVerses }, { kind: 'verse', text: selectedGroupText, reference: selectedGroupRef, verses: selectedGroupVerses })}><i className="ti ti-eye" /></button>
                        <button className="btn icon-only" title={t('bible.addSelection')} aria-label={t('bible.addSelection')} disabled={!selectedGroupResults.length} onClick={() => addDer(selectedGroupLabel, { kind: 'verse', text: selectedGroupText, reference: selectedGroupRef, verses: selectedGroupVerses })}><i className="ti ti-list-check" /></button>
                        <button className="btn primary icon-only" title={t('bible.projectSelection', { count: selectedGroupResults.length })} aria-label={t('bible.projectSelection', { count: selectedGroupResults.length })} disabled={!selectedGroupResults.length} onClick={() => stage.go({ kind: 'verse', text: selectedGroupText, reference: selectedGroupRef, verses: selectedGroupVerses }, { title: selectedGroupRef, text: selectedGroupText, verses: selectedGroupVerses })}><i className="ti ti-device-tv" /></button>
                      </span>
                    </>
                  )}
                </BibleSelectionHeader>
                <div className="chapterread" role="listbox" aria-multiselectable="true">
                  {groupResults.map((r) => {
                    const title = `${r.reference} · ${r.versionCode}`
                    return (
                      <p
                        key={`${r.reference}-${r.verse}`}
                        role="option"
                        className={`vline${refSelection.has(r.verse) ? ' on' : ''}`}
                        title={t('bible.selectionHint')}
                        aria-selected={refSelection.has(r.verse)}
                        onClick={(e) => chooseReferenceVerse(r.verse, e.shiftKey)}
                        onContextMenu={openKeywordContextMenu(r)}
                        onDoubleClick={() => stage.go({ kind: 'verse', text: r.text, reference: title }, { title, text: r.text })}
                      >
                        <span className="vn">{r.verse}</span> {r.text}
                      </p>
                    )
                  })}
                </div>
              </div>
            ) : searchKind === 'keywords' ? (
              <div className="ref-results keyword-results">
                <div className="bch"><i className="ti ti-list-search" /> {t('bible.keywordResults')}</div>
                <div className="selbar">
                  <span className="selcount">
                    <b>{keywordResults.length}</b> {t(keywordResults.length > 1 ? 'bible.results' : 'bible.result')} · score ≥ {MIN_KEYWORD_SCORE} %
                  </span>
                  <span className="hint">{t('bible.scoreOrder')}</span>
                </div>
                <div className="chapterread" role="list">
                  {visibleResults.map((r, i) => {
                    const score = Math.round(r.score ?? 0)
                    return (
                      <div
                        key={`${r.reference}-${i}`}
                        className="vline keyword-hit on"
                        role="group"
                        aria-label={`${r.reference} · score ${score}%`}
                        onContextMenu={openKeywordContextMenu(r)}
                      >
                        <button
                          type="button"
                          className="keyword-hit-main"
                          title={t('bible.previewDoubleClick')}
                          onClick={() => scheduleKeywordPreview(r)}
                          onDoubleClick={() => activateKeywordProjection(r)}
                        >
                          <span className="keyword-meta">
                            <span className="vn">{r.verse}</span>
                            <span className="keyword-ref">{r.reference}</span>
                          </span>
                          <span className="keyword-text">{r.text}</span>
                          <span className="keyword-score">{score}%</span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              visibleResults.map((r, i) => {
                const title = `${r.reference} · ${r.versionCode}`
                return (
                  <div className="res" key={`${r.reference}-${i}`} onContextMenu={openKeywordContextMenu(r)}>
                    <div className="r">
                      {r.reference} — {r.versionCode}
                      {r.score != null && <span className="badge">Score {Math.round(r.score)}</span>}
                    </div>
                    <div className="t">{r.text}</div>
                    <div className="acts">
                      <button className="btn icon-only" title={t('core.preview')} aria-label={t('core.preview')} onClick={() => stage.preview({ title, text: r.text }, { kind: 'verse', text: r.text, reference: title })}><i className="ti ti-eye" /></button>
                      <button className="btn icon-only" title={t('core.addToPlan')} aria-label={t('core.addToPlan')} onClick={() => addDer(`${r.reference} (${r.versionCode})`, { kind: 'verse', text: r.text, reference: title })}><i className="ti ti-list-check" /></button>
                      <button className="btn primary icon-only" title={t('core.project')} aria-label={t('core.project')} onClick={() => stage.go({ kind: 'verse', text: r.text, reference: title }, { title, text: r.text })}><i className="ti ti-device-tv" /></button>
                    </div>
                  </div>
                )
              })
            )}
            {!multiReference && hiddenResultCount > 0 && (
              <div className="hintline">{t('bible.limitResults', { count: visibleResults.length })}</div>
            )}
            {filteredKeywordCount > 0 && (
              <div className="hintline">{t(filteredKeywordCount > 1 ? 'bible.hiddenResults' : 'bible.hiddenResult', { count: filteredKeywordCount, score: MIN_KEYWORD_SCORE })}</div>
            )}
            {keywordContextMenu && keywordMenuItem && (
              <div
                className="deroule-context-menu keyword-context-menu"
                style={{ left: keywordContextMenu.x, top: keywordContextMenu.y }}
                role="menu"
                aria-label={t('core.actionsFor', { label: keywordResultTitle(keywordMenuItem) })}
                onClick={(event) => event.stopPropagation()}
                onContextMenu={(event) => event.preventDefault()}
              >
                <div className="ctx-title" title={keywordResultTitle(keywordMenuItem)}>{keywordResultTitle(keywordMenuItem)}</div>
                <button role="menuitem" onClick={() => runContextAction(() => previewKeywordResult(keywordMenuItem))}><i className="ti ti-eye" /> {t('core.preview')}</button>
                <button role="menuitem" className="primary" onClick={() => runContextAction(() => projectKeywordResult(keywordMenuItem))}><i className="ti ti-device-tv" /> {t('core.project')}</button>
                <button role="menuitem" onClick={() => runContextAction(() => browseKeywordChapter(keywordMenuItem))}><i className="ti ti-book-2" /> {t('bible.browseChapter')}</button>
                <button role="menuitem" onClick={() => runContextAction(() => compareKeywordResult(keywordMenuItem))}><i className="ti ti-columns" /> {t('bible.compareAction')}</button>
                <button role="menuitem" onClick={() => runContextAction(() => addDer(`${keywordMenuItem.reference} (${keywordMenuItem.versionCode})`, { kind: 'verse', text: keywordMenuItem.text, reference: keywordResultTitle(keywordMenuItem) }))}><i className="ti ti-list-check" /> {t('core.addToPlan')}</button>
              </div>
            )}
          </div>

          <div className="card deroule-card bible-deroule-card">
            <div className="ch deroule-head">
              <span className="ch-main"><i className="ti ti-list-check" /> {t('bible.serviceList')}</span>
              <span className="deroule-count" title={t('core.itemCountTitle')}>{deroule.length}</span>
              <span className="ch-r">
                <button className="btn primary" onClick={() => deroule[0] && projectServiceItem(deroule[0])} disabled={deroule.length === 0}><i className="ti ti-device-tv" /> {t('btn.project')}</button>
              </span>
            </div>
            {deroule.length === 0 ? (
              <div className="empty">{t('bible.planEmpty')}</div>
            ) : (
              <div className="dlist">
                {deroule.map((d) => (
                  <Fragment key={d.id}>
                    <button
                      className={`drow bible-deroule-row${activeDerouleId === d.id ? ' on' : ''}`}
                      title={`Projeter : ${d.label}`}
                      aria-current={activeDerouleId === d.id ? 'true' : undefined}
                      onClick={() => projectServiceItem(d)}
                      onContextMenu={openServiceContextMenu(d)}
                    >
                      <i className="ti ti-grip-vertical grip" aria-hidden="true" />
                      <span className="n">{d.order}</span>
                      <span className="lab">
                        <i className={`ti ${DEROULE_ICON[d.type]}`} />
                        <span>{d.label}</span>
                      </span>
                      {d.duration && <span className="dur">{d.duration}</span>}
                      <span className="ord">
                        <span className={`iconbtn${d.background ? ' on' : ''}`} aria-hidden="true"><i className="ti ti-device-tv" /></span>
                      </span>
                    </button>
                    {bgPickFor === d.id && (
                      <div className="bgrow">
                        <button className={`bgmini none${!d.background ? ' on' : ''}`} onClick={() => setServiceItemBg(d, null)} title={t('core.noOwnBackground')}><i className="ti ti-ban" /></button>
                        {fonds.map((media) => (
                          <button key={media.id} className={`bgmini${d.background?.src === media.src ? ' on' : ''}`} onClick={() => setServiceItemBg(d, media)} title={media.title}>
                            {media.type === 'video' ? <video src={media.src} poster={media.poster} muted preload="metadata" /> : <img src={media.src} alt={media.title} />}
                          </button>
                        ))}
                      </div>
                    )}
                  </Fragment>
                ))}
              </div>
            )}
            {contextMenu && menuItem && (
              <div
                className="deroule-context-menu"
                style={{ left: contextMenu.x, top: contextMenu.y }}
                role="menu"
                aria-label={t('core.actionsFor', { label: menuItem.label })}
                onClick={(event) => event.stopPropagation()}
                onContextMenu={(event) => event.preventDefault()}
              >
                <div className="ctx-title" title={menuItem.label}>{menuItem.label}</div>
                <button role="menuitem" onClick={() => runContextAction(() => previewServiceItem(menuItem))}><i className="ti ti-eye" /> {t('core.preview')}</button>
                <button role="menuitem" className="primary" onClick={() => runContextAction(() => projectServiceItem(menuItem))}><i className="ti ti-device-tv" /> {t('core.project')}</button>
                <div className="ctx-select-row">
                  <label htmlFor={`bible-deroule-per-page-${menuItem.id}`}><i className="ti ti-layout-rows" /> {t('core.versesPerPageShort')}</label>
                  <select
                    id={`bible-deroule-per-page-${menuItem.id}`}
                    value={String(perPage)}
                    onChange={(event) => onPerPageChange(event.target.value === 'auto' ? 'auto' : Number(event.target.value))}
                    aria-label={t('core.versesPerPage')}
                  >
                    {PER_PAGE_OPTIONS.map((value) => (
                      <option key={String(value)} value={value}>{value === 'auto' ? 'Auto' : `${value}/page`}</option>
                    ))}
                  </select>
                </div>
                <button role="menuitem" disabled={!menuCanEdit} onClick={() => runContextAction(() => editServiceItem(menuItem))}><i className="ti ti-highlight" /> {t('core.editEmphasis')}</button>
                <button role="menuitem" onClick={() => runContextAction(() => setBgPickFor(bgPickFor === menuItem.id ? null : menuItem.id))}><i className="ti ti-photo" /> {t('core.ownBackground')}</button>
                <div className="ctx-sep" />
                <button role="menuitem" onClick={() => runContextAction(() => duplicateServiceItem(menuItem))}><i className="ti ti-copy" /> {t('core.duplicate')}</button>
                <button role="menuitem" disabled={menuIndex <= 0} onClick={() => runContextAction(() => moveServiceItem(menuIndex, -1))}><i className="ti ti-chevron-up" /> {t('core.moveUp')}</button>
                <button role="menuitem" disabled={menuIndex < 0 || menuIndex >= deroule.length - 1} onClick={() => runContextAction(() => moveServiceItem(menuIndex, 1))}><i className="ti ti-chevron-down" /> {t('core.moveDown')}</button>
                <div className="ctx-sep" />
                <button role="menuitem" className="danger" onClick={() => runContextAction(() => removeServiceItem(menuItem.id))}><i className="ti ti-trash" /> {t('core.delete')}</button>
              </div>
            )}
          </div>
        </div>
      )}
      {mode === 'compare' && keywordContextMenu && keywordMenuItem && (
        <div
          className="deroule-context-menu keyword-context-menu"
          style={{ left: keywordContextMenu.x, top: keywordContextMenu.y }}
          role="menu"
          aria-label={t('core.actionsFor', { label: keywordResultTitle(keywordMenuItem) })}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="ctx-title" title={keywordResultTitle(keywordMenuItem)}>{keywordResultTitle(keywordMenuItem)}</div>
          <button role="menuitem" onClick={() => runContextAction(() => previewKeywordResult(keywordMenuItem))}><i className="ti ti-eye" /> {t('core.preview')}</button>
          <button role="menuitem" className="primary" onClick={() => runContextAction(() => projectKeywordResult(keywordMenuItem))}><i className="ti ti-device-tv" /> {t('core.project')}</button>
          <button role="menuitem" onClick={() => runContextAction(() => browseKeywordChapter(keywordMenuItem))}><i className="ti ti-book-2" /> {t('bible.browseChapter')}</button>
          <button role="menuitem" onClick={() => runContextAction(() => compareKeywordResult(keywordMenuItem))}><i className="ti ti-columns" /> {t('bible.compareAction')}</button>
          <button role="menuitem" onClick={() => runContextAction(() => addDer(`${keywordMenuItem.reference} (${keywordMenuItem.versionCode})`, { kind: 'verse', text: keywordMenuItem.text, reference: keywordResultTitle(keywordMenuItem) }))}><i className="ti ti-list-check" /> {t('core.addToPlan')}</button>
        </div>
      )}
    </div>
  )
}
