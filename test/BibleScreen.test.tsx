// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { AppSettingsView, BibleBook, DerouleItem, VerseResult } from '@shared/types'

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

import { api } from '@/lib/api'
import BibleScreen from '@/operator/screens/BibleScreen'
import type { Stage } from '@/operator/stage'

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

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  bibleVersions.mockResolvedValue(versions)
  bibleSearchReference.mockResolvedValue([])
  bibleSearch.mockResolvedValue([])
  bibleCompare.mockResolvedValue([])
  bibleBooks.mockResolvedValue(books)
  bibleChapterVerses.mockResolvedValue([chapterVerse(16, 'Car Dieu a tant aimé le monde')])
  derouleCurrent.mockResolvedValue([])
  derouleSave.mockResolvedValue(undefined)
  mediaList.mockResolvedValue([])
  settingsGet.mockResolvedValue(settings)
  projectionSetBackground.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('BibleScreen — recherche mots-clés', () => {
  it('utilise LSG comme version biblique par défaut', async () => {
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await flush()

    const chips = [...container.querySelectorAll('.bible-head .chips .cp')].map((b) => b.textContent?.trim())
    expect(chips).toEqual(['LSG', 'DRB'])
    act(() => vi.advanceTimersByTime(200))
    expect(bibleSearchReference).toHaveBeenCalledWith('Jean 3:16', 1)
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
    expect(bibleSearchReference).toHaveBeenCalledWith('Jean 3:16', 2)
  })

  it('affiche les références multi-versets en liste compacte', async () => {
    bibleSearchReference.mockResolvedValueOnce([
      chapterVerse(1, 'Premier verset'),
      chapterVerse(2, 'Deuxième verset')
    ])
    const stage = fakeStage()
    const { container } = render(<BibleScreen stage={stage} />)
    await flush()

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
    expect(input.value).toBe('Jean 3:16')

    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    expect(input.value).toBe('')
    expect(screen.getByText(/0\/3/i)).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'car Dieu tant' } })
    expect(input.value).toBe('car Dieu tant')

    fireEvent.click(screen.getByRole('button', { name: /références/i }))
    expect(input.value).toBe('')
    expect(screen.getByText(/mode référence par défaut/i)).toBeInTheDocument()
  })

  it("attend l'activation du mode mots-clés et au moins 3 mots", async () => {
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearch.mockClear()
    bibleSearchReference.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: 'Jésus chemin' } })

    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).not.toHaveBeenCalled()
    expect(screen.getByText(/2\/3/i)).toBeInTheDocument()

    fireEvent.change(searchInput(), { target: { value: 'Jésus chemin vérité' } })
    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).toHaveBeenCalledWith('Jésus chemin vérité', 1)
    expect(bibleSearchReference).not.toHaveBeenCalled()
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
