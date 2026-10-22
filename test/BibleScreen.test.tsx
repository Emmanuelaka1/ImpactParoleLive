// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { AppSettingsView, BibleBook, DerouleItem, VerseComparison, VerseResult } from '@shared/types'

vi.mock('@/lib/api', () => ({
  api: {
    bible: {
      versions: vi.fn(),
      searchReference: vi.fn(),
      search: vi.fn(),
      compare: vi.fn(),
      books: vi.fn(),
      chapterVerses: vi.fn()
    },
    deroule: {
      current: vi.fn(),
      document: vi.fn(),
      save: vi.fn()
    },
    media: {
      list: vi.fn()
    },
    settings: {
      get: vi.fn()
    },
    projection: {
      setBackground: vi.fn()
    }
  }
}))

import { LangContext } from '@/lib/i18n'
import { api } from '@/lib/api'
import BibleScreen, { RECENT_REFERENCE_DELAY_MS } from '@/operator/screens/BibleScreen'
import { readRecentReferences, writeRecentReferences } from '@/lib/bibleRecent'
import { addToDeroule } from '@/lib/deroule'
import type { Stage } from '@/operator/stage'
import { activeStatuses, getActiveStatus } from './liveRegion'

const versions = [
  { id: 2, code: 'DRB', name: 'Darby', language: 'fr' },
  { id: 1, code: 'LSG', name: 'Louis Segond 1910', language: 'fr' }
]
const books: BibleBook[] = [
  { id: 43, osis: 'John', name: 'Jean', chapters: 21, group: 'evangiles' },
  { id: 49, osis: 'Eph', name: 'Éphésiens', chapters: 6, group: 'epitres' },
  { id: 62, osis: '1John', name: '1 Jean', chapters: 5, group: 'epitres' }
]
const bibleVersions = api.bible.versions as ReturnType<typeof vi.fn>
const bibleSearchReference = api.bible.searchReference as ReturnType<typeof vi.fn>
const bibleSearch = api.bible.search as ReturnType<typeof vi.fn>
const bibleCompare = api.bible.compare as ReturnType<typeof vi.fn>
const bibleBooks = api.bible.books as ReturnType<typeof vi.fn>
const bibleChapterVerses = api.bible.chapterVerses as ReturnType<typeof vi.fn>
const derouleCurrent = api.deroule.current as ReturnType<typeof vi.fn>
const derouleSave = api.deroule.save as ReturnType<typeof vi.fn>
const mediaList = api.media.list as ReturnType<typeof vi.fn>
const settingsGet = api.settings.get as ReturnType<typeof vi.fn>
const projectionSetBackground = api.projection.setBackground as ReturnType<typeof vi.fn>
const settings: AppSettingsView = {
  appLanguage: 'fr',
  bibleLanguage: 'fr',
  defaultVersion: 'LSG',
  theme: 'Studio',
  projectionScreen: '',
  returnScreen: null,
  mediaFolder: '',
  defaultProjectionBackgroundId: null,
  defaultProjectionScrim: 0.45,
  defaultReturnBackgroundId: null,
  defaultReturnScrim: 0.45,
  verseLineBreak: false
}

const fakeStage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })
const verse = (text: string): VerseResult => ({
  reference: 'Jean 14:6',
  versionCode: 'LSG',
  text,
  book: 'Jean',
  chapter: 14,
  verse: 6,
  score: 90
})
const chapterVerse = (n: number, text: string): VerseResult => ({
  reference: `Jean 3:${n}`,
  versionCode: 'LSG',
  text,
  book: 'Jean',
  chapter: 3,
  verse: n,
  score: 100
})
const keywordVerse = (reference: string, score: number, text: string): VerseResult => {
  const [, book, chapter, verseNumber] = reference.match(/^(.+) (\d+):(\d+)$/) ?? []
  return {
    reference,
    versionCode: 'LSG',
    text,
    book: book ?? 'Jean',
    chapter: Number(chapter ?? 3),
    verse: Number(verseNumber ?? 16),
    score
  }
}

const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}
const searchInput = (): HTMLElement => screen.queryByRole('textbox') ?? screen.getByRole('combobox')
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  // L'historique des recherches vit dans le localStorage jsdom : chaque test repart d'un accueil vierge.
  window.localStorage.clear()
  bibleVersions.mockResolvedValue(versions)
  bibleSearchReference.mockResolvedValue([])
  bibleSearch.mockResolvedValue([])
  bibleCompare.mockResolvedValue([])
  bibleBooks.mockResolvedValue(books)
  bibleChapterVerses.mockResolvedValue([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
  derouleCurrent.mockResolvedValue([])
  derouleSave.mockResolvedValue(undefined)
  vi.mocked(api.deroule.document).mockImplementation(async () => ({ id: 1, title: 'Culte', date: '2026-10-19', items: await derouleCurrent() }))
  mediaList.mockResolvedValue([])
  settingsGet.mockResolvedValue(settings)
  projectionSetBackground.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('BibleScreen — recherche mots-clés', () => {
  it('conserve uniquement la dernière comparaison quand les réponses arrivent hors ordre', async () => {
    const older = deferred<VerseComparison[]>()
    const newer = deferred<VerseComparison[]>()
    bibleCompare.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const controls = fakeStage()
    render(<BibleScreen stage={controls} />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /^comparer$/i }))
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
    act(() => vi.advanceTimersByTime(200))
    fireEvent.change(searchInput(), { target: { value: 'Jean 14:6' } })
    expect(screen.queryByRole('button', { name: 'Projeter cette version' })).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(200))
    await act(async () => newer.resolve([{ reference: 'Jean 14:6', rows: [{ versionCode: 'LSG', language: 'fr', text: 'Dernière comparaison' }] }]))
    await act(async () => older.resolve([{ reference: 'Jean 3:16', rows: [{ versionCode: 'LSG', language: 'fr', text: 'Ancienne comparaison' }] }]))

    expect(screen.queryByText('Ancienne comparaison')).not.toBeInTheDocument()
    expect(screen.getByText('Dernière comparaison')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Projeter cette version' }))
    expect(controls.go).toHaveBeenCalledWith(
      { kind: 'verse', text: 'Dernière comparaison', reference: 'Jean 14:6 · LSG' },
      { title: 'Jean 14:6 · LSG', text: 'Dernière comparaison' }
    )
  })

  it('annule une comparaison en cours si la référence est effacée', async () => {
    const pending = deferred<VerseComparison[]>()
    bibleCompare.mockReturnValueOnce(pending.promise)
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /^comparer$/i }))
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
    act(() => vi.advanceTimersByTime(200))
    fireEvent.change(searchInput(), { target: { value: '' } })
    await act(async () => pending.resolve([{ reference: 'Jean 3:16', rows: [{ versionCode: 'LSG', language: 'fr', text: 'Ancienne comparaison' }] }]))
    expect(screen.queryByText('Ancienne comparaison')).not.toBeInTheDocument()
    expect(screen.queryByText('Recherche en cours…')).not.toBeInTheDocument()
  })

  it('permet de relancer la comparaison après une erreur sans modifier la référence', async () => {
    bibleCompare.mockRejectedValueOnce(new Error('busy')).mockResolvedValueOnce([
      { reference: 'Jean 3:16', rows: [{ versionCode: 'LSG', language: 'fr', text: 'Comparaison rétablie' }] }
    ])
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /^comparer$/i }))
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
    act(() => vi.advanceTimersByTime(200))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Recherche interrompue')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    act(() => vi.advanceTimersByTime(200))
    await flush()
    expect(screen.getByText('Comparaison rétablie')).toBeInTheDocument()
    expect(searchInput()).toHaveValue('Jean 3:16')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('utilise LSG comme version biblique par défaut sans préremplir de verset', async () => {
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await flush()

    const chips = [...container.querySelectorAll('.bible-head .chips .cp')].map((b) => b.textContent?.trim())
    expect(chips).toEqual(['LSG', 'DRB'])
    expect(searchInput()).toHaveValue('')
    act(() => vi.advanceTimersByTime(200))
    expect(bibleSearchReference).not.toHaveBeenCalled()
    expect(bibleSearch).not.toHaveBeenCalled()
  })

  it('ouvre le menu clic droit sur les lignes de comparaison', async () => {
    bibleCompare.mockResolvedValueOnce([
      {
        reference: 'Jean 3:16',
        rows: [
          { versionCode: 'LSG', language: 'fr', text: 'Car Dieu a tant aime le monde' },
          { versionCode: 'DRB', language: 'fr', text: 'Car Dieu a tant aime le monde' }
        ]
      }
    ])
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await flush()

    fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
    fireEvent.click(screen.getByRole('button', { name: /^comparer$/i }))
    act(() => vi.advanceTimersByTime(250))
    await flush()

    const row = container.querySelector('.cmp-row')
    expect(row).not.toBeNull()
    fireEvent.contextMenu(row!, { clientX: 320, clientY: 260 })

    expect(screen.getByRole('menu', { name: /actions pour jean 3:16/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /aper/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /projeter/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /parcourir le chapitre/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /comparer/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('menuitem', { name: /projeter/i }))
    expect(stage.go).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'verse', text: 'Car Dieu a tant aime le monde' }),
      expect.objectContaining({ title: expect.stringContaining('Jean 3:16') })
    )
  })

  it('filtre les versions affichées selon les paramètres', async () => {
    settingsGet.mockResolvedValueOnce({ ...settings, defaultVersion: 'DRB', visibleBibleVersionCodes: ['DRB'] })
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await flush()

    const chips = [...container.querySelectorAll('.bible-head .chips .cp')].map((b) => b.textContent?.trim())
    expect(chips).toEqual(['DRB'])
    act(() => vi.advanceTimersByTime(200))
    expect(bibleSearchReference).not.toHaveBeenCalled()
  })

  it('affiche les références multi-versets en liste compacte', async () => {
    bibleSearchReference.mockResolvedValueOnce([
      chapterVerse(1, 'Premier verset'),
      chapterVerse(2, 'Deuxième verset')
    ])
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await flush()

    fireEvent.change(searchInput(), { target: { value: 'Jean 3:1-2' } })
    act(() => vi.advanceTimersByTime(200))
    await flush()

    expect(container.querySelector('.ref-results')).not.toBeNull()
    expect(container.querySelector('.ref-results .selcount')?.textContent).toContain('2 versets')
    expect([...container.querySelectorAll('.ref-results .vline')].map((r) => r.textContent)).toEqual([
      expect.stringContaining('Premier verset'),
      expect.stringContaining('Deuxième verset')
    ])
    expect(container.querySelectorAll('.res')).toHaveLength(0)

    const lines = [...container.querySelectorAll('.ref-results .vline')]
    fireEvent.contextMenu(lines[0], { clientX: 320, clientY: 260 })
    expect(screen.getByRole('menu', { name: /actions pour jean 3:1/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /aperçu/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /projeter/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /parcourir le chapitre/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /comparer/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: /aperçu/i }))
    expect(stage.preview).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Jean 3:1 · LSG' }),
      expect.objectContaining({ reference: 'Jean 3:1 · LSG' })
    )
    vi.mocked(stage.preview).mockClear()

    expect(container.querySelectorAll('.ref-results .vline.on')).toHaveLength(2)
    fireEvent.click(lines[0])
    expect(container.querySelector('.ref-results .selcount')?.textContent).toContain('1 verset')
    expect(container.querySelectorAll('.ref-results .vline.on')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /aperçu de la sélection/i }))
    expect(stage.preview).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Jean 3:2 · LSG' }),
      expect.objectContaining({ reference: 'Jean 3:2 · LSG', verses: [{ n: 2, text: 'Deuxième verset' }] })
    )
    fireEvent.click(lines[0])
    expect(container.querySelector('.ref-results .selcount')?.textContent).toContain('2 versets')
    expect(container.querySelectorAll('.ref-results .vline.on')).toHaveLength(2)
  })

  it('affiche le deroule actualise dans le panneau Bible', async () => {
    const items: DerouleItem[] = [
      { id: 1, order: 1, type: 'image', label: "Image d'accueil" },
      { id: 2, order: 2, type: 'timer', label: 'Compte a rebours', duration: '10:00' }
    ]
    derouleCurrent.mockResolvedValueOnce(items)
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await flush()

    expect(container.querySelector('.bible-deroule-card .deroule-count')?.textContent).toBe('2')
    const rows = container.querySelectorAll('.bible-deroule-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain("Image d'accueil")
    expect(rows[1].textContent).toContain('10:00')

    fireEvent.click(rows[0])
    expect(rows[0]).toHaveClass('on')
    expect(rows[0]).toHaveAttribute('aria-current', 'true')
    expect(stage.go).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'text', text: "Image d'accueil" }),
      expect.objectContaining({ text: "Image d'accueil" })
    )

    fireEvent.contextMenu(rows[0], { clientX: 420, clientY: 260 })
    const menu = screen.getByRole('menu', { name: /actions pour image d'accueil/i })
    expect(menu).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /aperçu/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /projeter/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Versets par page')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /fond propre/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: /aperçu/i }))
    expect(stage.preview).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Image d'accueil" }),
      expect.objectContaining({ kind: 'text', text: "Image d'accueil" })
    )
  })

  it("ne lance pas les mots-clés dans le mode référence par défaut", async () => {
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearch.mockClear()
    bibleSearchReference.mockClear()

    fireEvent.change(searchInput(), { target: { value: 'Jésus chemin vérité vie' } })

    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearchReference).not.toHaveBeenCalled()
    expect(bibleSearch).not.toHaveBeenCalled()
    expect(screen.getByText(/mode référence/i)).toBeInTheDocument()
  })

  it('autocomplete les noms de livres sans imposer une référence complète', async () => {
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await flush()
    await flush()
    vi.clearAllTimers()
    bibleSearchReference.mockClear()

    const options = [...container.querySelectorAll('#bible-reference-suggestions option')].map((option) => option.getAttribute('value'))
    expect(options).toContain('Jean')
    expect(options).toContain('1 Jean')
    expect(options).toContain('Éphésiens')
    expect(options).toContain('Ephesiens')
    expect(options).not.toContain('Jean 3v16')

    const input = searchInput()
    fireEvent.change(input, { target: { value: 'Ephesiens' } })
    act(() => vi.advanceTimersByTime(250))
    expect(bibleSearchReference).not.toHaveBeenCalled()
    expect(screen.getByText(/livre reconnu/i)).toBeInTheDocument()
    expect(screen.getByText('Éphésiens')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '1 Jean' } })
    act(() => vi.advanceTimersByTime(250))
    expect(bibleSearchReference).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '1 Jean 4' } })
    act(() => vi.advanceTimersByTime(250))
    expect(bibleSearchReference).toHaveBeenCalledWith('1 Jean 4', 1)
  })

  it('vide le texte existant quand on change de mode de recherche', async () => {
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()

    const input = searchInput() as HTMLInputElement
    expect(input.value).toBe('')
    fireEvent.change(input, { target: { value: 'Jean 3:16' } })

    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    expect(input.value).toBe('')
    expect(screen.getByText(/saisis un mot ou une expression/i)).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'car Dieu tant' } })
    expect(input.value).toBe('car Dieu tant')

    fireEvent.click(screen.getByRole('button', { name: /références/i }))
    expect(input.value).toBe('')
    expect(screen.getByText(/mode référence par défaut/i)).toBeInTheDocument()
  })

  it.each(['amour', 'foi', 'Jésus chemin'])("recherche « %s » dès un ou deux mots en mode mots-clés", async (query) => {
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearch.mockClear()
    bibleSearchReference.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: query } })
    act(() => vi.advanceTimersByTime(100))
    expect(bibleSearch).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(50))
    await flush()
    expect(bibleSearch).toHaveBeenCalledWith(query, 1)
    expect(bibleSearchReference).not.toHaveBeenCalled()
  })

  it('lance une référence sans attente de debounce avant le résultat', async () => {
    bibleSearchReference.mockResolvedValueOnce([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(bibleSearchReference).toHaveBeenCalledWith('Jean 3:16', 1)
    expect(screen.getByText('Car Dieu a tant aimé le monde')).toBeInTheDocument()
  })

  it.each(['', '   ', '… --', "a'", 'a b'])("ne recherche pas la saisie insuffisante « %s »", async (query) => {
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    bibleSearch.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: query } })
    act(() => vi.advanceTimersByTime(500))
    await flush()
    expect(bibleSearch).not.toHaveBeenCalled()
    expect(screen.getByText(/saisis un mot ou une expression/i)).toBeInTheDocument()
  })

  it('affiche les mots-clés en liste triée par score à partir de 20%', async () => {
    bibleSearch.mockResolvedValueOnce([
      keywordVerse('Jean 3:18', 42, 'Résultat moyen'),
      keywordVerse('Jean 3:16', 96, 'Résultat fort'),
      keywordVerse('Romains 8:28', 19, 'Résultat trop faible'),
      keywordVerse('Jean 14:6', 20, 'Résultat limite')
    ])
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearchReference.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: 'car Dieu tant' } })
    act(() => vi.advanceTimersByTime(500))
    await flush()

    const lines = [...container.querySelectorAll('.keyword-results .keyword-hit')].map((line) => line.textContent)
    expect(lines).toHaveLength(3)
    expect(lines[0]).toContain('Jean 3:16')
    expect(lines[0]).toContain('96%')
    expect(lines[1]).toContain('Jean 3:18')
    expect(lines[1]).toContain('42%')
    expect(lines[2]).toContain('Jean 14:6')
    expect(lines[2]).toContain('20%')
    expect(screen.queryByText('Résultat trop faible')).not.toBeInTheDocument()
    expect(screen.getByText(/1 résultat sous 20 % masqué/i)).toBeInTheDocument()
  })

  it('garde les actions mots-clés dans la ligne et le clic droit sans boutons visibles', async () => {
    bibleSearch.mockResolvedValue([keywordVerse('Jean 3:16', 96, 'Résultat fort')])
    bibleChapterVerses.mockResolvedValueOnce([
      chapterVerse(15, 'Verset précédent'),
      chapterVerse(16, 'Résultat fort')
    ])
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await flush()
    vi.clearAllTimers()
    bibleSearchReference.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: 'car Dieu tant' } })
    act(() => vi.advanceTimersByTime(500))
    await flush()

    const mainHit = container.querySelector('.keyword-hit-main')
    expect(mainHit).not.toBeNull()
    expect(container.querySelectorAll('.keyword-actions .iconbtn')).toHaveLength(0)

    fireEvent.click(mainHit!)
    act(() => vi.advanceTimersByTime(180))
    expect(stage.preview).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Jean 3:16 · LSG' }),
      expect.objectContaining({ reference: 'Jean 3:16 · LSG' })
    )

    vi.mocked(stage.preview).mockClear()
    fireEvent.doubleClick(mainHit!)
    act(() => vi.advanceTimersByTime(180))
    expect(stage.go).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'verse', reference: 'Jean 3:16 · LSG' }),
      expect.objectContaining({ title: 'Jean 3:16 · LSG' })
    )
    expect(stage.preview).not.toHaveBeenCalled()

    const hit = container.querySelector('.keyword-results .keyword-hit')
    expect(hit).not.toBeNull()
    fireEvent.contextMenu(hit!, { clientX: 320, clientY: 260 })
    expect(screen.getByRole('menu', { name: /actions pour jean 3:16/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /comparer/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: /aperçu/i }))
    expect(stage.preview).toHaveBeenCalledTimes(1)

    fireEvent.contextMenu(hit!, { clientX: 320, clientY: 260 })
    fireEvent.click(screen.getByRole('menuitem', { name: /parcourir le chapitre/i }))
    await flush()
    await flush()
    await flush()

    expect(bibleBooks).toHaveBeenCalledWith(1)
    expect(bibleChapterVerses).toHaveBeenCalledWith(1, 43, 3)
    expect(screen.getByText('Jean 3')).toBeInTheDocument()
    const selectedNumbers = [...container.querySelectorAll('.bcol.nums .num.on')].map((node) => node.textContent?.trim())
    expect(selectedNumbers).toContain('3')
    expect(selectedNumbers).toContain('16')

    fireEvent.click(screen.getByRole('button', { name: /^recherche$/i }))
    act(() => vi.advanceTimersByTime(500))
    await flush()
    const hitAfterBrowse = container.querySelector('.keyword-results .keyword-hit')
    expect(hitAfterBrowse).not.toBeNull()
    fireEvent.contextMenu(hitAfterBrowse!, { clientX: 320, clientY: 260 })
    fireEvent.click(screen.getByRole('menuitem', { name: /comparer/i }))
    act(() => vi.advanceTimersByTime(250))
    await flush()
    expect(bibleCompare).toHaveBeenCalledWith('Jean 3:16')
    expect(screen.getByText(/comparer un verset entre versions/i)).toBeInTheDocument()
  })

  it('ignore les anciens résultats quand une nouvelle recherche est lancée', async () => {
    const pending = new Map<string, (r: VerseResult[]) => void>()
    bibleSearch.mockImplementation((q: string) => new Promise<VerseResult[]>((resolve) => pending.set(q, resolve)))
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearch.mockClear()
    bibleSearchReference.mockClear()

    const input = searchInput()
    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(input, { target: { value: 'Jésus chemin vérité vie nul vient père' } })
    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).toHaveBeenCalledWith('Jésus chemin vérité vie nul vient père', 1)

    fireEvent.change(input, { target: { value: 'amour patient bonté joie paix foi espérance' } })
    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).toHaveBeenCalledWith('amour patient bonté joie paix foi espérance', 1)

    await act(async () => {
      pending.get('amour patient bonté joie paix foi espérance')?.([verse('Amour patient')])
      await Promise.resolve()
    })
    expect(screen.getByText('Amour patient')).toBeInTheDocument()

    await act(async () => {
      pending.get('Jésus chemin vérité vie nul vient père')?.([verse('Ancien résultat Jésus')])
      await Promise.resolve()
    })
    expect(screen.queryByText('Ancien résultat Jésus')).not.toBeInTheDocument()
    expect(screen.getByText('Amour patient')).toBeInTheDocument()
  })
})


describe('BibleScreen — interface anglaise', () => {
  it('traduit résultats, menu contextuel et navigateur sans traduire le texte biblique', async () => {
    bibleSearch.mockResolvedValue([keywordVerse('Jean 3:16', 92, 'Car Dieu a tant aimé le monde')])
    render(<LangContext.Provider value="en"><BibleScreen stage={fakeStage()} /></LangContext.Provider>)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Reference mode active. Click to switch to keywords.' }))
    fireEvent.change(screen.getByPlaceholderText('Search for a word or phrase…'), { target: { value: 'amour' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    expect(screen.getByText('Keyword results')).toBeInTheDocument()
    expect(screen.getByText('Highest to lowest score.')).toBeInTheDocument()
    expect(screen.getByText('Car Dieu a tant aimé le monde')).toBeInTheDocument()
    fireEvent.contextMenu(screen.getByRole('listitem', { name: 'Jean 3:16 · score 92%' }))
    expect(screen.getByRole('menu', { name: 'Actions for Jean 3:16 · LSG' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Add to service plan' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Browse chapter' }))
    await flush()
    expect(screen.getByText('Books')).toBeInTheDocument()
    expect(screen.getByText('Chapter')).toBeInTheDocument()
    expect(screen.getByText('Verse')).toBeInTheDocument()
    expect(screen.getByTitle('Jean · 21 chapters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Project' })).toBeInTheDocument()
  })

  it('traduit les erreurs de recherche dans la langue courante', async () => {
    bibleSearch.mockRejectedValueOnce(new Error('database unavailable'))
    render(<LangContext.Provider value="en"><BibleScreen stage={fakeStage()} /></LangContext.Provider>)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Reference mode active. Click to switch to keywords.' }))
    fireEvent.change(screen.getByPlaceholderText('Search for a word or phrase…'), { target: { value: 'faith' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    expect(screen.getByText('Search interrupted. Shorten the query or retry.')).toBeInTheDocument()
  })
})

/** Déroulé en mémoire relu à chaque écriture, comme la base. */
const useDerouleStore = (initial: DerouleItem[]) => {
  let items = structuredClone(initial)
  vi.mocked(api.deroule.document).mockImplementation(async () => ({ id: 1, title: 'Culte', date: '2026-10-19', items: structuredClone(items) }))
  derouleSave.mockImplementation(async (next: DerouleItem[]) => { items = structuredClone(next) })
  return { labels: () => items.map((item) => item.label), get: () => items, set: (next: DerouleItem[]) => { items = structuredClone(next) } }
}
/** Laisse s'écouler la file de lib/deroule (relecture, sauvegarde, rechargement du panneau). */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await flush()
}
const planItem = (id: number, label: string, type: DerouleItem['type'] = 'image'): DerouleItem => ({ id, order: id, type, label })

describe('BibleScreen — panneau Déroulé', () => {
  it('conserve un verset ajouté depuis Parcourir quand on remonte ensuite un élément du panneau', async () => {
    const store = useDerouleStore([planItem(1, 'Accueil'), planItem(2, 'Compte à rebours', 'timer')])
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await settle()

    fireEvent.click(screen.getByRole('button', { name: /^parcourir$/i }))
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Jean' }))
    fireEvent.click(within(container.querySelector('.bcol.nums') as HTMLElement).getByRole('button', { name: '3' }))
    await settle()
    fireEvent.click(screen.getByRole('option', { name: '16' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter au déroulé' }))
    await settle()
    expect(store.labels()).toEqual(['Accueil', 'Compte à rebours', 'Jean 3:16 (LSG)'])

    fireEvent.click(screen.getByRole('button', { name: /^recherche$/i }))
    await settle()
    const rows = container.querySelectorAll('.bible-deroule-row')
    expect(rows).toHaveLength(3)
    fireEvent.contextMenu(rows[1], { clientX: 420, clientY: 260 })
    fireEvent.click(screen.getByRole('menuitem', { name: /monter/i }))
    await settle()
    expect(store.labels()).toEqual(['Compte à rebours', 'Accueil', 'Jean 3:16 (LSG)'])
  })

  it('relit le déroulé avant chaque action : un élément ajouté hors du panneau n’est jamais effacé', async () => {
    const store = useDerouleStore([planItem(1, 'Accueil'), planItem(2, 'Annonces')])
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await settle()
    // Écriture que le panneau n'a pas vue (autre écran, autre fenêtre).
    store.set([...store.get(), planItem(3, 'Psaume 23 (LSG)', 'verse')])

    fireEvent.contextMenu(container.querySelectorAll('.bible-deroule-row')[1], { clientX: 420, clientY: 260 })
    fireEvent.click(screen.getByRole('menuitem', { name: /monter/i }))
    await settle()
    expect(store.labels()).toEqual(['Annonces', 'Accueil', 'Psaume 23 (LSG)'])
    expect(container.querySelectorAll('.bible-deroule-row')).toHaveLength(3)

    // Un ajout de l'aperçu (App) passe par lib/deroule : le panneau se recharge seul.
    await act(async () => { await addToDeroule('Jean 3:16 (LSG)', 'verse') })
    await settle()
    expect(container.querySelectorAll('.bible-deroule-row')).toHaveLength(4)
    expect(container.querySelector('.bible-deroule-card .deroule-count')?.textContent).toBe('4')
  })

  it('affiche un échec de chargement en erreur, sans masquer les actions de la sélection, puis réessaie', async () => {
    vi.mocked(api.deroule.document).mockRejectedValueOnce(new Error('busy'))
    bibleSearchReference.mockResolvedValueOnce([chapterVerse(1, 'Premier verset'), chapterVerse(2, 'Deuxième verset')])
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await settle()

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Impossible de charger le déroulé.')
    expect(alert).toHaveClass('danger')
    expect(alert.querySelector('.ti-alert-triangle')).not.toBeNull()
    expect(container.querySelector('.flashline')).toBeNull()

    fireEvent.change(searchInput(), { target: { value: 'Jean 3:1-2' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les 2 versets sélectionnés' }))
    expect(stage.go).toHaveBeenCalledWith(
      expect.objectContaining({ reference: 'Jean 3:1-2 · LSG', text: '1 Premier verset 2 Deuxième verset' }),
      expect.objectContaining({ title: 'Jean 3:1-2 · LSG' })
    )

    fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }))
    await settle()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('garde une erreur d’ajout jusqu’au prochain succès, dont le message s’efface seul', async () => {
    useDerouleStore([])
    bibleSearchReference.mockResolvedValue([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
    derouleSave.mockRejectedValueOnce(new Error('disk full'))
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await settle()
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })

    const add = screen.getByRole('button', { name: 'Ajouter au déroulé' })
    fireEvent.click(add)
    await settle()
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible d’ajouter au déroulé.')
    expect(container.querySelector('.flashline')).toBeNull()
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByRole('alert')).toBeInTheDocument()

    fireEvent.click(add)
    await settle()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(getActiveStatus()).toHaveTextContent('Ajouté au déroulé : Jean 3:16 (LSG)')
    act(() => vi.advanceTimersByTime(1000))
    fireEvent.click(add)
    await settle()
    act(() => vi.advanceTimersByTime(1000))
    // La minuterie du premier succès ne coupe pas le second message.
    expect(getActiveStatus()).toHaveTextContent('Ajouté au déroulé')
    act(() => vi.advanceTimersByTime(800))
    expect(activeStatuses()).toEqual([])
  })

  it('signale un fond propre enregistré mais non appliqué à la projection', async () => {
    const store = useDerouleStore([planItem(1, 'Accueil')])
    mediaList.mockResolvedValue([{ id: 5, type: 'image', title: 'Aube', category: 'Fonds', color: '#000', src: 'media://m/5' }])
    projectionSetBackground.mockRejectedValueOnce(new Error('no projection window'))
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await settle()

    const row = container.querySelector('.bible-deroule-row') as HTMLElement
    fireEvent.click(row)
    fireEvent.contextMenu(row, { clientX: 420, clientY: 260 })
    fireEvent.click(screen.getByRole('menuitem', { name: /fond propre/i }))
    fireEvent.click(screen.getByTitle('Aube'))
    await settle()
    expect(store.get()[0].background).toEqual({ src: 'media://m/5', mediaType: 'image', scrim: 0.45 })
    expect(projectionSetBackground).toHaveBeenCalledWith({ src: 'media://m/5', mediaType: 'image', scrim: 0.45 })
    expect(screen.getByRole('alert')).toHaveTextContent('Le fond est enregistré, mais son application à la projection a échoué.')
  })

  describe('fond propre : seul l’élément réellement projeté change le direct', () => {
    const aube = { id: 5, type: 'image', title: 'Aube', category: 'Fonds', color: '#000', src: 'media://m/5' } as const
    const aubeBackground = { src: 'media://m/5', mediaType: 'image', scrim: 0.45 }
    const planRows = (container: HTMLElement): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('.bible-deroule-row')]
    /** Menu contextuel de la ligne puis choix du fond « Aube » : l'élément est ciblé, pas projeté. */
    const giveOwnBackground = (row: HTMLElement): void => {
      fireEvent.contextMenu(row, { clientX: 420, clientY: 260 })
      fireEvent.click(screen.getByRole('menuitem', { name: /fond propre/i }))
      fireEvent.click(screen.getByTitle('Aube'))
    }

    beforeEach(() => {
      mediaList.mockResolvedValue([aube])
    })

    it('n’applique pas à l’écran le fond propre donné à un élément seulement ciblé', async () => {
      const store = useDerouleStore([planItem(1, 'Accueil'), planItem(2, 'Annonces')])
      const { container } = render(<BibleScreen stage={fakeStage()} />)
      await settle()

      const target = planRows(container)[1]
      giveOwnBackground(target)
      await settle()

      expect(target).toHaveClass('on')
      expect(store.get()[1].background).toEqual(aubeBackground)
      expect(projectionSetBackground).not.toHaveBeenCalled()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('n’applique pas non plus le fond d’un élément ciblé quand un autre élément est à l’écran', async () => {
      const store = useDerouleStore([planItem(1, 'Accueil'), planItem(2, 'Annonces')])
      const stage = fakeStage()
      const { container } = render(<BibleScreen stage={stage} />)
      await settle()

      fireEvent.click(planRows(container)[0])
      expect(stage.go).toHaveBeenCalledTimes(1)
      giveOwnBackground(planRows(container)[1])
      await settle()

      expect(store.get()[1].background).toEqual(aubeBackground)
      expect(projectionSetBackground).not.toHaveBeenCalled()
    })

    it('applique à l’écran le fond propre donné à l’élément projeté depuis le panneau', async () => {
      const store = useDerouleStore([planItem(1, 'Accueil'), planItem(2, 'Annonces')])
      const { container } = render(<BibleScreen stage={fakeStage()} />)
      await settle()

      fireEvent.click(planRows(container)[1])
      giveOwnBackground(planRows(container)[1])
      await settle()

      expect(store.get()[1].background).toEqual(aubeBackground)
      expect(projectionSetBackground).toHaveBeenCalledTimes(1)
      expect(projectionSetBackground).toHaveBeenCalledWith(aubeBackground)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('n’applique plus le fond de l’élément précédemment projeté après un verset projeté depuis la recherche', async () => {
      const store = useDerouleStore([planItem(1, 'Accueil')])
      bibleSearchReference.mockResolvedValue([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
      const stage = fakeStage()
      const { container } = render(<BibleScreen stage={stage} />)
      await settle()

      fireEvent.click(planRows(container)[0])
      fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
      await act(async () => { await vi.advanceTimersByTimeAsync(1) })
      fireEvent.click(within(container.querySelector('.res') as HTMLElement).getByRole('button', { name: 'Projeter' }))
      expect(stage.go).toHaveBeenCalledTimes(2)
      expect(stage.go).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'verse' }), expect.objectContaining({ title: 'Jean 3:16 · LSG' }))

      giveOwnBackground(planRows(container)[0])
      await settle()

      expect(store.get()[0].background).toEqual(aubeBackground)
      expect(projectionSetBackground).not.toHaveBeenCalled()
    })

    it('n’applique plus le fond de l’élément précédemment projeté après un verset projeté depuis Parcourir', async () => {
      const store = useDerouleStore([planItem(1, 'Accueil')])
      const stage = fakeStage()
      const { container } = render(<BibleScreen stage={stage} />)
      await settle()

      fireEvent.click(planRows(container)[0])
      fireEvent.click(screen.getByRole('button', { name: /^parcourir$/i }))
      await settle()
      fireEvent.click(screen.getByRole('button', { name: 'Jean' }))
      fireEvent.click(within(container.querySelector('.bcol.nums') as HTMLElement).getByRole('button', { name: '3' }))
      await settle()
      fireEvent.click(screen.getByRole('option', { name: '16' }))
      fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
      expect(stage.go).toHaveBeenCalledTimes(2)
      expect(stage.go).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'verse' }), expect.anything())

      fireEvent.click(screen.getByRole('button', { name: /^recherche$/i }))
      await settle()
      giveOwnBackground(planRows(container)[0])
      await settle()

      expect(store.get()[0].background).toEqual(aubeBackground)
      expect(projectionSetBackground).not.toHaveBeenCalled()
    })

    it('garde l’élément projeté après un simple aperçu depuis la recherche : son fond s’applique encore', async () => {
      useDerouleStore([planItem(1, 'Accueil')])
      bibleSearchReference.mockResolvedValue([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
      const stage = fakeStage()
      const { container } = render(<BibleScreen stage={stage} />)
      await settle()

      fireEvent.click(planRows(container)[0])
      fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
      await act(async () => { await vi.advanceTimersByTimeAsync(1) })
      fireEvent.click(within(container.querySelector('.res') as HTMLElement).getByRole('button', { name: 'Aperçu' }))
      expect(stage.preview).toHaveBeenCalledTimes(1)
      expect(stage.go).toHaveBeenCalledTimes(1)

      giveOwnBackground(planRows(container)[0])
      await settle()

      expect(projectionSetBackground).toHaveBeenCalledWith(aubeBackground)
    })
  })

  it('rend le menu du déroulé utilisable au clavier et rend le focus à la ligne', async () => {
    useDerouleStore([planItem(1, 'Accueil'), planItem(2, 'Annonces')])
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await settle()
    const row = container.querySelectorAll<HTMLElement>('.bible-deroule-row')[1]
    row.focus()
    fireEvent.keyDown(row, { key: 'F10', shiftKey: true })

    const menu = screen.getByRole('menu', { name: 'Actions pour Annonces' })
    expect(within(menu).getByRole('menuitem', { name: /aperçu/i })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(within(menu).getByRole('menuitem', { name: /projeter/i })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    expect(within(menu).getByRole('menuitem', { name: /supprimer/i })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(within(menu).getByRole('menuitem', { name: /aperçu/i })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(within(menu).getByLabelText('Versets par page')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(row).toHaveFocus()
  })
})

describe('BibleScreen — robustesse et clavier', () => {
  it('présente les versions comme un groupe radio à un seul arrêt de tabulation', async () => {
    const scrolled: string[] = []
    const scrollIntoView = vi.fn(function (this: HTMLElement) { scrolled.push(this.textContent ?? '') })
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
    try {
      render(<BibleScreen stage={fakeStage()} />)
      await flush()
      const group = screen.getByRole('radiogroup', { name: 'Version de la Bible' })
      const radios = within(group).getAllByRole('radio')
      expect(radios.map((radio) => radio.textContent)).toEqual(['LSG', 'DRB'])
      expect(radios.map((radio) => radio.getAttribute('title'))).toEqual(['Louis Segond 1910', 'Darby'])
      // Un seul arrêt de tabulation : la version active.
      expect(radios.filter((radio) => radio.tabIndex === 0)).toEqual([radios[0]])
      expect(radios[0]).toHaveAttribute('aria-checked', 'true')
      expect(radios[0]).toHaveClass('cp', 'on')
      expect(scrolled).toEqual(['LSG'])
      bibleBooks.mockClear()

      act(() => radios[0].focus())
      fireEvent.keyDown(radios[0], { key: 'ArrowRight' })
      await flush()
      const [lsg, drb] = within(group).getAllByRole('radio')
      expect(drb).toHaveAttribute('aria-checked', 'true')
      expect(drb).toHaveClass('on')
      expect(drb).toHaveFocus()
      expect(drb.tabIndex).toBe(0)
      expect(lsg.tabIndex).toBe(-1)
      expect(bibleBooks).toHaveBeenCalledWith(2)
      // La version active reste ramenée dans la partie visible de la rangée.
      expect(scrolled.at(-1)).toBe('DRB')
    } finally {
      delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  it('nomme le groupe Recherche / Parcourir / Comparer « Mode de la Bible »', async () => {
    const view = render(<BibleScreen stage={fakeStage()} />)
    await flush()
    const group = screen.getByRole('group', { name: 'Mode de la Bible' })
    expect(within(group).getAllByRole('button').map((button) => button.textContent?.trim())).toEqual(['Recherche', 'Parcourir', 'Comparer'])
    view.rerender(<LangContext.Provider value="en"><BibleScreen stage={fakeStage()} /></LangContext.Provider>)
    await flush()
    expect(screen.getByRole('group', { name: 'Bible mode' })).toBeInTheDocument()
  })

  it('signale un échec de chargement des versions et permet de réessayer', async () => {
    bibleVersions.mockRejectedValueOnce(new Error('database locked'))
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de charger les versions bibliques.')
    expect(container.querySelectorAll('.bible-head .cp')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await flush()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect([...container.querySelectorAll('.bible-head .chips .cp')].map((b) => b.textContent?.trim())).toEqual(['LSG', 'DRB'])
  })

  it('sélectionne une plage au clavier dans la liste multi-versets puis projette avec Entrée', async () => {
    bibleSearchReference.mockResolvedValueOnce([
      chapterVerse(1, 'Premier'),
      chapterVerse(2, 'Deuxième'),
      chapterVerse(3, 'Troisième')
    ])
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await flush()
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:1-3' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })

    const list = screen.getByRole('listbox', { name: 'Jean 3' })
    const options = within(list).getAllByRole('option')
    expect(list).toHaveAttribute('tabindex', '0')
    const selected = (): string[] => options.filter((option) => option.getAttribute('aria-selected') === 'true').map((option) => option.id)
    expect(selected()).toHaveLength(3)

    fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(list).toHaveAttribute('aria-activedescendant', options[0].id)
    fireEvent.keyDown(list, { key: ' ' })
    expect(selected()).toEqual([options[1].id, options[2].id])
    fireEvent.keyDown(list, { key: 'ArrowDown', shiftKey: true })
    expect(selected()).toEqual([options[0].id, options[1].id])
    fireEvent.keyDown(list, { key: 'ArrowDown', shiftKey: true })
    expect(list).toHaveAttribute('aria-activedescendant', options[2].id)
    expect(selected()).toHaveLength(3)
    fireEvent.keyDown(list, { key: ' ' })
    expect(container.querySelector('.ref-results .selcount')?.textContent).toContain('2 versets · 1-2')

    fireEvent.keyDown(list, { key: 'Enter' })
    expect(stage.go).toHaveBeenCalledWith(
      { kind: 'verse', reference: 'Jean 3:1-2 · LSG', text: '1 Premier 2 Deuxième', verses: [{ n: 1, text: 'Premier' }, { n: 2, text: 'Deuxième' }] },
      { title: 'Jean 3:1-2 · LSG', text: '1 Premier 2 Deuxième', verses: [{ n: 1, text: 'Premier' }, { n: 2, text: 'Deuxième' }] }
    )
  })

  it('projette un résultat mots-clés avec Entrée et ouvre son menu au clavier', async () => {
    bibleSearch.mockResolvedValue([keywordVerse('Jean 3:16', 96, 'Résultat fort')])
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: 'car Dieu tant' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })

    const main = container.querySelector<HTMLElement>('.keyword-hit-main')!
    fireEvent.keyDown(main, { key: 'Enter' })
    expect(stage.go).toHaveBeenCalledWith(
      { kind: 'verse', text: 'Résultat fort', reference: 'Jean 3:16 · LSG' },
      { title: 'Jean 3:16 · LSG', text: 'Résultat fort' }
    )

    main.focus()
    fireEvent.keyDown(main, { key: 'ContextMenu' })
    const menu = screen.getByRole('menu', { name: 'Actions pour Jean 3:16 · LSG' })
    expect(within(menu).getAllByRole('menuitem')[0]).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' })
    expect(within(menu).getByRole('menuitem', { name: 'Ajouter au déroulé' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(main).toHaveFocus()
  })

  it('n’applique « Parcourir le chapitre » qu’une fois : revenir ensuite en Parcourir ne rejoue pas la cible', async () => {
    bibleSearch.mockResolvedValue([keywordVerse('Jean 3:16', 96, 'Résultat fort')])
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: 'car Dieu tant' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })

    fireEvent.contextMenu(screen.getByRole('listitem', { name: 'Jean 3:16 · score 96%' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Parcourir le chapitre' }))
    await settle()
    expect(bibleChapterVerses).toHaveBeenCalledTimes(1)
    expect(bibleChapterVerses).toHaveBeenLastCalledWith(1, 43, 3)
    expect(screen.getByRole('option', { name: '16' })).toHaveAttribute('aria-selected', 'true')

    // Le navigateur est démonté puis remonté : la cible consommée ne doit pas le ramener sur Jean 3.
    fireEvent.click(screen.getByRole('button', { name: /^recherche$/i }))
    fireEvent.click(screen.getByRole('button', { name: /^parcourir$/i }))
    await settle()
    expect(screen.getByRole('button', { name: 'Jean' })).toHaveAttribute('aria-pressed', 'false')
    expect(bibleChapterVerses).toHaveBeenCalledTimes(1)
  })
})
describe('BibleScreen — accueil de la recherche', () => {
  const recentRegion = (): HTMLElement => screen.getByRole('region', { name: 'Recherches récentes' })
  const resultCard = (text: string): HTMLElement => screen.getByText(text).closest('.res') as HTMLElement

  it('propose des exemples qui remplissent le champ et lancent la recherche', async () => {
    bibleSearchReference.mockResolvedValue([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    const examples = screen.getByRole('region', { name: 'Exemples' })
    expect(within(examples).getAllByRole('button').map((button) => button.textContent)).toEqual(['Jean 3:16', 'Psaumes 23', 'Romains 8:28-39'])
    expect(screen.getByRole('region', { name: /Raccourcis/ })).toHaveTextContent('Maj+F10')

    fireEvent.click(within(examples).getByRole('button', { name: 'Jean 3:16' }))
    expect(searchInput()).toHaveValue('Jean 3:16')
    expect(searchInput()).toHaveFocus()
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(bibleSearchReference).toHaveBeenCalledWith('Jean 3:16', 1)
    expect(screen.getByText('Car Dieu a tant aimé le monde')).toBeInTheDocument()
    // Une requête saisie remplace l'accueil par les résultats.
    expect(screen.queryByRole('region', { name: 'Exemples' })).not.toBeInTheDocument()
  })

  it('mémorise la référence trouvée après une pause, sans les étapes de la frappe, puis la relance', async () => {
    bibleSearchReference.mockImplementation(async (query: string) => (
      query === 'Jean 3:1' ? [chapterVerse(1, 'Il y eut un homme')]
        : query === 'Jean 3:16' ? [chapterVerse(16, 'Car Dieu a tant aimé le monde')]
          : []
    ))
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    expect(within(recentRegion()).getByText('Les références trouvées s’afficheront ici.')).toBeInTheDocument()
    expect(within(recentRegion()).queryByRole('button')).not.toBeInTheDocument()

    // Chaque act() rend puis lance les effets : la pause démarre à l'affichage des résultats.
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:1' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(screen.getByText('Il y eut un homme')).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(RECENT_REFERENCE_DELAY_MS - 300) })
    fireEvent.change(searchInput(), { target: { value: 'Jean 3:16' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    // « Jean 3:1 » se serait inscrit pendant cette attente si la frappe ne relançait pas la pause.
    await act(async () => { await vi.advanceTimersByTimeAsync(RECENT_REFERENCE_DELAY_MS - 100) })
    expect(readRecentReferences()).toEqual([])
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(readRecentReferences()).toEqual(['Jean 3:16'])

    fireEvent.change(searchInput(), { target: { value: '' } })
    await flush()
    expect(within(recentRegion()).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Jean 3:16'])
    bibleSearchReference.mockClear()
    fireEvent.click(within(recentRegion()).getByRole('button', { name: 'Jean 3:16' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(searchInput()).toHaveValue('Jean 3:16')
    expect(bibleSearchReference).toHaveBeenCalledWith('Jean 3:16', 1)
  })

  it('inscrit tout de suite une référence projetée puis efface l’historique sur demande', async () => {
    bibleSearchReference.mockResolvedValue([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
    const stage = fakeStage()
    const view = render(<BibleScreen stage={stage} />)
    await flush()
    fireEvent.change(searchInput(), { target: { value: 'jean 3v16' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    fireEvent.click(within(resultCard('Car Dieu a tant aimé le monde')).getByRole('button', { name: 'Projeter' }))
    expect(stage.go).toHaveBeenCalledTimes(1)
    // Onglet quitté avant la pause : la référence projetée est déjà inscrite, sous sa forme résolue.
    view.unmount()
    expect(readRecentReferences()).toEqual(['Jean 3:16'])

    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    expect(within(recentRegion()).getByRole('button', { name: 'Jean 3:16' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Effacer l’historique des recherches' }))
    expect(readRecentReferences()).toEqual([])
    expect(within(recentRegion()).getByText('Les références trouvées s’afficheront ici.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Effacer l’historique des recherches' })).not.toBeInTheDocument()
  })

  it('rend le focus clavier au champ quand « Effacer » disparaît avec l’historique', async () => {
    writeRecentReferences(['Jean 3:16'])
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    const clear = screen.getByRole('button', { name: 'Effacer l’historique des recherches' })
    clear.focus()
    fireEvent.click(clear)
    expect(screen.queryByRole('button', { name: 'Effacer l’historique des recherches' })).not.toBeInTheDocument()
    // Sans retour explicite, le focus tomberait sur <body> avec le bouton retiré.
    expect(searchInput()).toHaveFocus()
  })

  it('garde l’historique de la session quand le stockage local est bloqué', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('QuotaExceededError') },
      clear: () => undefined
    })
    try {
      bibleSearchReference.mockImplementation(async (query: string) => (
        query === 'Jean 3:16' ? [chapterVerse(16, 'Car Dieu a tant aimé le monde')]
          : query === 'Jean 3:17' ? [chapterVerse(17, 'Dieu, en effet, n’a pas envoyé son Fils')]
            : []
      ))
      render(<BibleScreen stage={fakeStage()} />)
      await flush()
      for (const query of ['Jean 3:16', 'Jean 3:17']) {
        fireEvent.change(searchInput(), { target: { value: query } })
        await act(async () => { await vi.advanceTimersByTimeAsync(1) })
        await act(async () => { await vi.advanceTimersByTimeAsync(RECENT_REFERENCE_DELAY_MS) })
      }
      fireEvent.change(searchInput(), { target: { value: '' } })
      await flush()
      // Relire le stockage (vide) à chaque ajout ne garderait que la dernière référence.
      expect(within(recentRegion()).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Jean 3:17', 'Jean 3:16'])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('n’inscrit pas les recherches par mots-clés et repasse en mode référence pour une recherche récente', async () => {
    writeRecentReferences(['Romains 8:28-39'])
    bibleSearch.mockResolvedValue([keywordVerse('Jean 8:12', 90, 'Je suis la lumière du monde')])
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    const examples = screen.getByRole('region', { name: 'Exemples' })
    fireEvent.click(within(examples).getByRole('button', { name: 'lumière du monde' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(bibleSearch).toHaveBeenCalledWith('lumière du monde', 1)
    expect(screen.getByText('Je suis la lumière du monde')).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(RECENT_REFERENCE_DELAY_MS + 100) })
    expect(readRecentReferences()).toEqual(['Romains 8:28-39'])

    fireEvent.change(searchInput(), { target: { value: '' } })
    await flush()
    fireEvent.click(within(recentRegion()).getByRole('button', { name: 'Romains 8:28-39' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(bibleSearchReference).toHaveBeenCalledWith('Romains 8:28-39', 1)
    expect(screen.getByRole('button', { name: /mots-clés/i })).toHaveAttribute('aria-pressed', 'false')
  })

  it('traduit l’accueil en anglais, avec des exemples dans la langue de la Bible active', async () => {
    render(<LangContext.Provider value="en"><BibleScreen stage={fakeStage()} /></LangContext.Provider>)
    await flush()
    // Libellés dans la langue de l'interface, exemples dans celle de la Bible (LSG, française) :
    // « John 3:16 » ne trouverait rien dans les noms de livres de LSG.
    expect(within(screen.getByRole('region', { name: 'Examples' })).getByRole('button', { name: 'Jean 3:16' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Recent searches' })).getByText('References you find will appear here.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: /Shortcuts/ })).toHaveTextContent('Shift+F10')
  })

  it('propose des exemples anglais quand la Bible active est anglaise, même en interface française', async () => {
    bibleVersions.mockResolvedValue([{ id: 3, code: 'KJV', name: 'King James Version', language: 'en' }])
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    const examples = within(screen.getByRole('region', { name: 'Exemples' }))
    expect(examples.getByRole('button', { name: 'John 3:16' })).toBeInTheDocument()
    expect(examples.queryByRole('button', { name: 'Jean 3:16' })).toBeNull()
  })
})
