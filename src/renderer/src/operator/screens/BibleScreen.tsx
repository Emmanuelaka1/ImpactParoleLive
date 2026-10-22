import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { BibleVersion, BibleBook, VerseResult, VerseComparison } from '@shared/types'
import { bibleBookMatchesReference, normalizeBibleBookLookup } from '@shared/bibleReferences'
import { api } from '@/lib/api'
import { buildVerseSelection, refRange, singleVerseSelection, verseTitle, type VerseSelection } from '@/lib/verses'
import { addToDeroule, derouleErrorKey } from '@/lib/deroule'
import type { PerPage } from '@/lib/derouleUi'
import { toLang, useT } from '@/lib/i18n'
import { filterVisibleBibleVersions, orderBibleVersions, pickDefaultBibleVersion } from '@/lib/bibleVersions'
import { readRecentReferences, recentReferenceLabel, withRecentReference, writeRecentReferences } from '@/lib/bibleRecent'
import type { Stage } from '../stage'
import BibleBrowser, { type BibleBrowseTarget } from './BibleBrowser'
import BiblePlanPanel from './BiblePlanPanel'
import BibleSelectionHeader from '../BibleSelectionHeader'
import BibleSearchWelcome from '../BibleSearchWelcome'
import BibleImportBanner from '../BibleImportBanner'
import { useBibleImportStatus } from '@/lib/bibleImport'
import { isContextMenuKey, menuFocusTarget, useContextMenuA11y } from '../useContextMenuA11y'
import { RadioChoices } from '../settings/RadioChoices'
import { LiveStatus } from '../LiveStatus'

const MIN_SEARCH_CHARS = 2
const MIN_KEYWORD_SCORE = 20
const MAX_RENDERED_RESULTS = 40
/** Pause après laquelle une référence trouvée entre dans l'historique (pas chaque étape de la frappe). */
export const RECENT_REFERENCE_DELAY_MS = 1500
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
  const listId = useId()
  const [versions, setVersions] = useState<BibleVersion[]>([])
  const [versionsError, setVersionsError] = useState(false)
  const [versionsRetry, setVersionsRetry] = useState(0)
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
  const [activeDerouleId, setActiveDerouleId] = useState<number | null>(null)
  // Élément du déroulé réellement envoyé à l'écran depuis ce panneau (distinct de l'élément seulement
  // ciblé) : seul lui reçoit tout de suite un fond propre. Un verset projeté depuis la recherche ou
  // le navigateur le remplace à l'écran, donc l'efface.
  const [projectedDerouleId, setProjectedDerouleId] = useState<number | null>(null)
  const [keywordMenu, setKeywordMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const keywordMenuRef = useRef<HTMLDivElement>(null)
  const keywordMenuTrigger = useRef<HTMLElement | null>(null)
  const [browseTarget, setBrowseTarget] = useState<BibleBrowseTarget | null>(null)
  const [flash, setFlash] = useState('')
  // Clé i18n de la dernière erreur d'ajout au déroulé ('' = aucune).
  const [addError, setAddError] = useState('')
  const flashTimer = useRef<number | undefined>(undefined)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [searchHelpOpen, setSearchHelpOpen] = useState(false)
  const [refSelection, setRefSelection] = useState<Set<number>>(new Set())
  const [refAnchor, setRefAnchor] = useState<number | null>(null)
  const [refCursor, setRefCursor] = useState<number | null>(null) // curseur clavier de la liste multi-versets
  const [recentReferences, setRecentReferences] = useState<string[]>(readRecentReferences)
  const searchField = useRef<HTMLInputElement>(null)
  const searchSeq = useRef(0)
  // Dernière recherche affichée : une relance due à la seule fin de l'import se fait en silence
  // (résultats et focus clavier conservés pendant la relecture).
  const lastSearchKey = useRef('')
  const browseTargetSeq = useRef(0)
  // Premier lancement : à la fin de l'import des Bibles, recherche, comparaison, livres et
  // navigateur se relisent d'eux-mêmes (une seule fois, sans ressaisie).
  const bibleImport = useBibleImportStatus()
  const biblesReady = bibleImport.state !== 'running'
  const keywordPreviewTimer = useRef<number | null>(null)
  const clearKeywordPreviewTimer = (): void => {
    if (keywordPreviewTimer.current == null) return
    window.clearTimeout(keywordPreviewTimer.current)
    keywordPreviewTimer.current = null
  }
  /** Succès éphémère (1,8 s) : un nouveau message remplace le précédent et sa minuterie. */
  const showFlash = (message: string): void => {
    window.clearTimeout(flashTimer.current)
    setFlash(message)
    flashTimer.current = window.setTimeout(() => setFlash(''), 1800)
  }
  /**
   * Historique local des références trouvées. La liste en mémoire (lue au montage) fait foi :
   * un stockage indisponible ne la ramène pas à la seule dernière référence pendant la session.
   */
  const recentRef = useRef(recentReferences)
  const updateRecentReferences = (next: string[]): void => {
    recentRef.current = next
    writeRecentReferences(next)
    setRecentReferences(next)
  }
  const rememberReference = (label: string): void => {
    updateRecentReferences(withRecentReference(recentRef.current, label))
  }
  const clearRecentReferences = (): void => {
    updateRecentReferences([])
    // Le bouton « Effacer » disparaît avec la liste : le focus clavier revient au champ de recherche.
    searchField.current?.focus()
  }
  /** Utiliser un résultat de référence (aperçu, projection, déroulé) l'inscrit sans attendre la pause. */
  const rememberShownReference = (): void => {
    if (mode === 'search' && searchKind === 'reference' && !searching && results.length) {
      rememberReference(recentReferenceLabel(results, query))
    }
  }
  /** Ajout au déroulé via la file partagée : l'erreur reste affichée jusqu'au prochain ajout réussi. */
  const addDer = ({ label, payload }: Pick<VerseSelection, 'label' | 'payload'>): void => {
    rememberShownReference()
    void addToDeroule(label, 'verse', payload).then(() => {
      setAddError('')
      showFlash(t('core.addedToPlan', { label }))
    }).catch((reason: unknown) => {
      window.clearTimeout(flashTimer.current)
      setFlash('')
      setAddError(derouleErrorKey(reason, 'core.addPlanError'))
    })
  }
  const previewSelection = (selection: VerseSelection | null): void => {
    if (!selection) return
    rememberShownReference()
    stage.preview(selection.slide, selection.payload)
  }
  const projectSelection = (selection: VerseSelection | null): void => {
    if (!selection) return
    rememberShownReference()
    setProjectedDerouleId(null)
    stage.go(selection.payload, selection.slide)
  }
  const browseStage = useMemo<Stage>(() => ({
    ...stage,
    go: (...args) => {
      setProjectedDerouleId(null)
      stage.go(...args)
    }
  }), [stage])

  useEffect(() => () => {
    clearKeywordPreviewTimer()
    window.clearTimeout(flashTimer.current)
  }, [])

  useEffect(() => {
    let cancelled = false
    setVersionsError(false)
    Promise.all([api.bible.versions(), api.settings.get().catch(() => null)]).then(([v, settings]) => {
      if (cancelled) return
      const ordered = orderBibleVersions(v)
      const visible = filterVisibleBibleVersions(ordered, settings?.visibleBibleVersionCodes, settings?.defaultVersion)
      setVersions(visible)
      setActive(pickDefaultBibleVersion(visible, settings?.defaultVersion)?.id ?? null)
    }).catch(() => {
      if (!cancelled) setVersionsError(true)
    })
    return () => { cancelled = true }
  }, [versionsRetry])

  // La rangée de versions défile horizontalement : la version active (y compris celle par défaut
  // au chargement) est ramenée dans la partie visible, sans faire défiler la page verticalement.
  // Repère posé sur .bible-head : RadioChoices ne transmet pas de ref, et une enveloppe autour
  // des puces casserait la mise en page en ligne de l'en-tête.
  const chipsRef = useRef<HTMLDivElement>(null)
  // Puces de version en groupe radio : RadioChoices attend des chaînes, les identifiants sont numériques.
  const versionChoices = useMemo(() => versions.map((v) => String(v.id)), [versions])
  const versionById = useMemo(() => new Map(versions.map((v) => [String(v.id), v])), [versions])
  useEffect(() => {
    const chip = chipsRef.current?.querySelector<HTMLElement>('.cp.on')
    chip?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [active, versions])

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
  }, [active, biblesReady])

  useEffect(() => {
    if (mode !== 'search') return
    const seq = ++searchSeq.current
    const trimmed = query.trim()
    const ready = searchKind === 'reference' ? hasReferenceSignal(trimmed) : hasKeywordSignal(trimmed)
    if (active == null || !ready) {
      lastSearchKey.current = ''
      setResults([])
      setSearching(false)
      setSearchError('')
      return
    }
    const searchKey = `${searchKind}|${active}|${trimmed}`
    if (searchKey !== lastSearchKey.current) setSearching(true)
    lastSearchKey.current = searchKey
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
  }, [query, active, mode, searchKind, biblesReady])

  // Une référence trouvée entre dans l'historique après une courte pause : « Jean 3:1 », étape de la
  // frappe de « Jean 3:16 », n'y figure pas. Un nouveau résultat ou une nouvelle recherche relance la pause.
  useEffect(() => {
    if (mode !== 'search' || searchKind !== 'reference' || searching || !results.length) return undefined
    const label = recentReferenceLabel(results, query)
    const id = window.setTimeout(() => rememberReference(label), RECENT_REFERENCE_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [results, searching, mode, searchKind])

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
  }, [query, mode, comparisonRetry, biblesReady])

  /** Ligne de comparaison vue comme un verset (pour l'aperçu, la projection et le menu). */
  const comparisonResult = (reference: string, versionCode: string, text: string): VerseResult => ({
    reference, versionCode, text, ...referenceParts(reference)
  })
  const keywordResultKey = (result: VerseResult): string => `${result.reference}::${result.versionCode}`
  const previewKeywordResult = (result: VerseResult): void => previewSelection(singleVerseSelection(result))
  const projectKeywordResult = (result: VerseResult): void => projectSelection(singleVerseSelection(result))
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
  const showKeywordMenu = (result: VerseResult, x: number, y: number, trigger: HTMLElement): void => {
    clearKeywordPreviewTimer()
    keywordMenuTrigger.current = menuFocusTarget(trigger)
    const width = 230
    const height = 270
    setKeywordMenu({
      id: keywordResultKey(result),
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - height - 8))
    })
  }
  const openKeywordMenu = (result: VerseResult) => (event: MouseEvent<HTMLElement>): void => {
    event.preventDefault()
    showKeywordMenu(result, event.clientX, event.clientY, event.currentTarget)
  }
  /** Touche Menu / Maj+F10 sur une ligne (ou l'un de ses boutons) : même menu qu'au clic droit. */
  const onKeywordMenuKey = (result: VerseResult) => (event: KeyboardEvent<HTMLElement>): void => {
    if (!isContextMenuKey(event)) return
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    showKeywordMenu(result, rect.left, rect.bottom, event.target instanceof HTMLElement ? event.target : event.currentTarget)
  }
  const onKeywordMenuKeyDown = useContextMenuA11y(keywordMenuRef, keywordMenuTrigger, keywordMenu, () => setKeywordMenu(null))
  const runKeywordAction = (action: () => void): void => {
    action()
    setKeywordMenu(null)
    if (keywordMenuTrigger.current?.isConnected) keywordMenuTrigger.current.focus({ preventScroll: true })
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
    setRefCursor(null)
  }, [multiReference, refGroupKey])

  const selectedGroupResults = multiReference ? groupResults.filter((r) => refSelection.has(r.verse)) : []
  const groupSelection = buildVerseSelection(selectedGroupResults)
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
    setRefCursor(null)
    setKeywordMenu(null)
    setSearchKind((kind) => (kind === 'reference' ? 'keywords' : 'reference'))
  }
  /** Exemple ou recherche récente : remplit le champ (dans le bon mode) et lance la recherche. */
  const runWelcomeSearch = (text: string, kind: SearchKind): void => {
    clearKeywordPreviewTimer()
    setKeywordMenu(null)
    if (kind !== searchKind) {
      setResults([])
      setSearchError('')
      setRefSelection(new Set())
      setRefAnchor(null)
      setRefCursor(null)
      setSearchKind(kind)
    }
    setQuery(text)
    searchField.current?.focus()
  }
  const verseOptionId = (verse: number): string => `${listId}-verse-${verse}`
  const selectReferenceRange = (from: number, to: number): void => {
    const ai = groupResults.findIndex((r) => r.verse === from)
    const bi = groupResults.findIndex((r) => r.verse === to)
    if (ai < 0 || bi < 0) return
    const [lo, hi] = ai < bi ? [ai, bi] : [bi, ai]
    setRefSelection(new Set(groupResults.slice(lo, hi + 1).map((r) => r.verse)))
  }
  /** Clic / Espace bascule un verset ; Maj étend la plage depuis l'ancre, qui reste fixe. */
  const chooseReferenceVerse = (verse: number, shift: boolean): void => {
    if (!multiReference) return
    setRefCursor(verse)
    if (shift && refAnchor != null && groupResults.some((r) => r.verse === refAnchor)) {
      selectReferenceRange(refAnchor, verse)
      return
    }
    setRefSelection((current) => {
      const next = new Set(current)
      if (next.has(verse)) next.delete(verse)
      else next.add(verse)
      return next
    })
    setRefAnchor(verse)
  }
  /** Clavier de la liste multi-versets : flèches / Début / Fin (curseur), Maj (plage),
   * Espace (bascule), Ctrl+A (tout), Entrée (projeter la sélection), Menu / Maj+F10. */
  const onReferenceListKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!groupResults.length) return
    const index = refCursor == null ? -1 : groupResults.findIndex((r) => r.verse === refCursor)
    const current = groupResults[Math.max(0, index)]
    if (isContextMenuKey(event)) {
      event.preventDefault()
      event.stopPropagation()
      const rect = (document.getElementById(verseOptionId(current.verse)) ?? event.currentTarget).getBoundingClientRect()
      setRefCursor(current.verse)
      showKeywordMenu(current, rect.left, rect.bottom, event.currentTarget)
      return
    }
    if ((event.key === 'a' || event.key === 'A') && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      setRefSelection(new Set(groupResults.map((r) => r.verse)))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      projectSelection(groupSelection)
      return
    }
    if (event.key === ' ') {
      event.preventDefault()
      chooseReferenceVerse(current.verse, false)
      return
    }
    const last = groupResults.length - 1
    const next =
      event.key === 'ArrowDown' ? (index < 0 ? 0 : Math.min(last, index + 1))
        : event.key === 'ArrowUp' ? (index < 0 ? 0 : Math.max(0, index - 1))
          : event.key === 'Home' ? 0
            : event.key === 'End' ? last
              : null
    if (next == null) return
    event.preventDefault()
    const verse = groupResults[next].verse
    setRefCursor(verse)
    if (event.shiftKey) {
      const anchor = refAnchor ?? current.verse
      setRefAnchor(anchor)
      selectReferenceRange(anchor, verse)
    }
    document.getElementById(verseOptionId(verse))?.scrollIntoView?.({ block: 'nearest' })
  }
  const contextResultItems = multiReference ? groupResults : visibleResults
  const comparisonResultItems = comparison.flatMap((c) => c.rows.map((row) => comparisonResult(c.reference, row.versionCode, row.text)))
  const keywordMenuItems = mode === 'compare' ? comparisonResultItems : contextResultItems
  const keywordMenuItem = keywordMenu ? keywordMenuItems.find((item) => keywordResultKey(item) === keywordMenu.id) : null
  const selectionCount = selectedGroupResults.length
  const selectionSummary = `${t(selectionCount > 1 ? 'bible.verses' : 'bible.verse')}${selectionCount ? ` · ${refRange(selectedGroupResults.map((r) => r.verse))}` : t('bible.selectedSuffix')}`
  const addErrorLine = addError && (
    <div className="hintline danger" role="alert"><i className="ti ti-alert-triangle" aria-hidden="true" /> {t(addError)}</div>
  )

  return (
    <div className="bible-screen">
      <div className="bible-head" ref={chipsRef}>
        {versionsError ? (
          <div className="hintline danger" role="alert">
            <i className="ti ti-alert-triangle" aria-hidden="true" /> {t('bible.versionsError')}{' '}
            <button className="btn" onClick={() => setVersionsRetry((value) => value + 1)}>{t('core.retry')}</button>
          </div>
        ) : (
          // Choix exclusif : un seul arrêt de tabulation, les flèches changent de version.
          <RadioChoices
            label={t('refstyle.version')}
            className="chips"
            optionClassName="cp"
            options={versionChoices}
            value={active == null ? '' : String(active)}
            onChange={(id) => setActive(Number(id))}
            renderOption={(id) => versionById.get(id)?.code ?? id}
            titleOf={(id) => versionById.get(id)?.name ?? id}
          />
        )}
        <div className="seg" role="group" aria-label={`${t('bible.search')} · ${t('bible.browse')} · ${t('bible.compare')}`}>
          <button className={mode === 'search' ? 'on' : ''} aria-pressed={mode === 'search'} onClick={() => setMode('search')}><i aria-hidden="true" className="ti ti-search" /> {t('bible.search')}</button>
          <button className={mode === 'browse' ? 'on' : ''} aria-pressed={mode === 'browse'} onClick={() => setMode('browse')}><i aria-hidden="true" className="ti ti-books" /> {t('bible.browse')}</button>
          <button className={mode === 'compare' ? 'on' : ''} aria-pressed={mode === 'compare'} onClick={() => setMode('compare')}><i aria-hidden="true" className="ti ti-columns" /> {t('bible.compare')}</button>
        </div>
      </div>
      <BibleImportBanner status={bibleImport} />

      {mode === 'browse' ? (
        active != null && <BibleBrowser refreshKey={biblesReady} versionId={active} stage={browseStage} initialTarget={browseTarget} onTargetConsumed={() => setBrowseTarget(null)} />
      ) : mode === 'compare' ? (
        <div className="card">
          <div className="ch"><i className="ti ti-columns" /> {t('bible.compareTitle')}</div>
          <div className="search">
            <i className="ti ti-search" />
            <input autoFocus value={query} placeholder={t('bible.comparePlaceholder')} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {addErrorLine}
          <LiveStatus className="flashline">{flash && <><i className="ti ti-check" /> {flash}</>}</LiveStatus>
          {comparing ? (
            <div className="empty" role="status">{t('bible.searching')}</div>
          ) : comparisonError ? (
            <div className="hintline danger" role="alert">{t('bible.searchError')} <button className="btn" onClick={() => setComparisonRetry((value) => value + 1)}>{t('core.retry')}</button></div>
          ) : comparison.length === 0 ? (
            <div className="empty">{t('bible.compareEmpty')}</div>
          ) : (
            comparison.map((c) => (
              <div className="cmp" key={c.reference}>
                <div className="cmp-h">{c.reference} <span className="badge">{t('bible.versionCount', { count: c.rows.length })}</span></div>
                {c.rows.map((row) => {
                  const result = comparisonResult(c.reference, row.versionCode, row.text)
                  return (
                    <div className="cmp-row" key={row.versionCode} onContextMenu={openKeywordMenu(result)} onKeyDown={onKeywordMenuKey(result)}>
                      <span className="cmp-v" data-lang={row.language} title={row.language === 'en' ? t('core.english') : t('core.french')}>{row.versionCode}</span>
                      <span className="cmp-t">{row.text}</span>
                      <button className="btn icon-only" title={t('bible.projectVersion')} aria-label={t('bible.projectVersion')} onClick={() => projectKeywordResult(result)}><i className="ti ti-device-tv" /></button>
                    </div>
                  )
                })}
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
              <input ref={searchField} autoFocus value={query} list={searchKind === 'reference' ? 'bible-reference-suggestions' : undefined} placeholder={searchPlaceholder} onChange={(e) => setQuery(e.target.value)} />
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
            {addErrorLine}
            <LiveStatus className="flashline">{flash && <><i className="ti ti-check" /> {flash}</>}</LiveStatus>
            {flash ? null : searchError ? (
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

            {!query.trim() && (
              <BibleSearchWelcome kind={searchKind} bibleLang={toLang(versions.find((v) => v.id === active)?.language)} recent={recentReferences} onRun={runWelcomeSearch} onClearRecent={clearRecentReferences} />
            )}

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
                      <span className="selcount" title={`${selectionCount} ${selectionSummary}`}>
                        <b>{selectionCount}</b> {selectionSummary}
                      </span>
                      <span className="selacts">
                        <button className="btn icon-only" title={t('bible.previewSelection')} aria-label={t('bible.previewSelection')} disabled={!groupSelection} onClick={() => previewSelection(groupSelection)}><i className="ti ti-eye" /></button>
                        <button className="btn icon-only" title={t('bible.addSelection')} aria-label={t('bible.addSelection')} disabled={!groupSelection} onClick={() => groupSelection && addDer(groupSelection)}><i className="ti ti-list-check" /></button>
                        <button className="btn primary icon-only" title={t('bible.projectSelection', { count: selectionCount })} aria-label={t('bible.projectSelection', { count: selectionCount })} disabled={!groupSelection} onClick={() => projectSelection(groupSelection)}><i className="ti ti-device-tv" /></button>
                      </span>
                    </>
                  )}
                </BibleSelectionHeader>
                <div
                  className="chapterread"
                  role="listbox"
                  aria-multiselectable="true"
                  aria-label={`${groupResults[0].book} ${groupResults[0].chapter}`}
                  aria-activedescendant={refCursor != null ? verseOptionId(refCursor) : undefined}
                  tabIndex={0}
                  title={t('bible.selectionHint')}
                  onKeyDown={onReferenceListKeyDown}
                >
                  {groupResults.map((r) => (
                    <p
                      key={`${r.reference}-${r.verse}`}
                      id={verseOptionId(r.verse)}
                      role="option"
                      className={`vline${refSelection.has(r.verse) ? ' on' : ''}${refCursor === r.verse ? ' cur' : ''}`}
                      aria-selected={refSelection.has(r.verse)}
                      onClick={(e) => chooseReferenceVerse(r.verse, e.shiftKey)}
                      onContextMenu={openKeywordMenu(r)}
                      onDoubleClick={() => projectSelection(singleVerseSelection(r))}
                    >
                      <span className="vn">{r.verse}</span> {r.text}
                    </p>
                  ))}
                </div>
              </div>
            ) : searchKind === 'keywords' ? (
              <div className="ref-results keyword-results">
                <div className="bch"><i className="ti ti-list-search" /> {t('bible.keywordResults')}</div>
                <div className="selbar">
                  <span className="selcount">
                    <b>{keywordResults.length}</b> {t(keywordResults.length > 1 ? 'bible.results' : 'bible.result')} · {t('bible.scoreAtLeast', { score: MIN_KEYWORD_SCORE })}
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
                        role="listitem"
                        aria-label={t('bible.keywordHitLabel', { reference: r.reference, score })}
                        onContextMenu={openKeywordMenu(r)}
                        onKeyDown={onKeywordMenuKey(r)}
                      >
                        <button
                          type="button"
                          className="keyword-hit-main"
                          title={t('bible.previewDoubleClick')}
                          onClick={() => scheduleKeywordPreview(r)}
                          onDoubleClick={() => activateKeywordProjection(r)}
                          onKeyDown={(event) => {
                            // Entrée projette (équivalent clavier du double-clic) ; Espace garde l'aperçu.
                            if (event.key !== 'Enter') return
                            event.preventDefault()
                            activateKeywordProjection(r)
                          }}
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
                const selection = singleVerseSelection(r)
                return (
                  <div className="res" key={`${r.reference}-${i}`} onContextMenu={openKeywordMenu(r)} onKeyDown={onKeywordMenuKey(r)}>
                    <div className="r">
                      {r.reference} — {r.versionCode}
                      {r.score != null && <span className="badge">{t('bible.scoreBadge', { score: Math.round(r.score) })}</span>}
                    </div>
                    <div className="t">{r.text}</div>
                    <div className="acts">
                      <button className="btn icon-only" title={t('core.preview')} aria-label={t('core.preview')} onClick={() => previewSelection(selection)}><i className="ti ti-eye" /></button>
                      <button className="btn icon-only" title={t('core.addToPlan')} aria-label={t('core.addToPlan')} onClick={() => addDer(selection)}><i className="ti ti-list-check" /></button>
                      <button className="btn primary icon-only" title={t('core.project')} aria-label={t('core.project')} onClick={() => projectSelection(selection)}><i className="ti ti-device-tv" /></button>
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
          </div>

          <BiblePlanPanel stage={stage} perPage={perPage} onPerPageChange={onPerPageChange} activeId={activeDerouleId} onActiveChange={setActiveDerouleId} projectedId={projectedDerouleId} onProjectedChange={setProjectedDerouleId} />
        </div>
      )}
      {keywordMenu && keywordMenuItem && (
        <div
          ref={keywordMenuRef}
          className="deroule-context-menu keyword-context-menu"
          style={{ left: keywordMenu.x, top: keywordMenu.y }}
          role="menu"
          aria-label={t('core.actionsFor', { label: verseTitle(keywordMenuItem) })}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={onKeywordMenuKeyDown}
        >
          <div className="ctx-title" title={verseTitle(keywordMenuItem)}>{verseTitle(keywordMenuItem)}</div>
          <button role="menuitem" onClick={() => runKeywordAction(() => previewKeywordResult(keywordMenuItem))}><i className="ti ti-eye" /> {t('core.preview')}</button>
          <button role="menuitem" className="primary" onClick={() => runKeywordAction(() => projectKeywordResult(keywordMenuItem))}><i className="ti ti-device-tv" /> {t('core.project')}</button>
          <button role="menuitem" onClick={() => runKeywordAction(() => browseKeywordChapter(keywordMenuItem))}><i className="ti ti-book-2" /> {t('bible.browseChapter')}</button>
          <button role="menuitem" onClick={() => runKeywordAction(() => compareKeywordResult(keywordMenuItem))}><i className="ti ti-columns" /> {t('bible.compareAction')}</button>
          <button role="menuitem" onClick={() => runKeywordAction(() => addDer(singleVerseSelection(keywordMenuItem)))}><i className="ti ti-list-check" /> {t('core.addToPlan')}</button>
        </div>
      )}
    </div>
  )
}
