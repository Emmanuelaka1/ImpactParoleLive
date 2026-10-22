// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import type { AppSettingsView, BibleBook, BibleImportStatus, VerseResult } from '@shared/types'

const importEvents = vi.hoisted(() => ({ listeners: new Set<(status: BibleImportStatus) => void>() }))
vi.mock('@/lib/api', () => ({
  api: {
    bible: {
      versions: vi.fn(),
      searchReference: vi.fn(),
      search: vi.fn(),
      compare: vi.fn(),
      books: vi.fn(),
      chapterVerses: vi.fn(),
      importStatus: vi.fn(),
      onImportStatus: vi.fn((listener: (status: BibleImportStatus) => void) => {
        importEvents.listeners.add(listener)
        return () => { importEvents.listeners.delete(listener) }
      })
    },
    deroule: { current: vi.fn(), document: vi.fn(), save: vi.fn() },
    media: { list: vi.fn() },
    settings: { get: vi.fn() },
    projection: { setBackground: vi.fn() }
  }
}))

import { api } from '@/lib/api'
import { BIBLES_READY, bibleImportPercent, useBibleImportStatus } from '@/lib/bibleImport'
import BibleImportBanner from '@/operator/BibleImportBanner'
import BibleScreen from '@/operator/screens/BibleScreen'
import type { Stage } from '@/operator/stage'

const importStatus = vi.mocked(api.bible.importStatus)
const status = (patch: Partial<BibleImportStatus>): BibleImportStatus => ({ state: 'running', done: 0, total: 14, current: null, revision: 1, ...patch })
const emit = (next: BibleImportStatus): void => {
  act(() => { for (const listener of [...importEvents.listeners]) listener(next) })
}
const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  importEvents.listeners.clear()
  importStatus.mockResolvedValue(BIBLES_READY)
})

describe('préparation des Bibles : avancement', () => {
  it('computes a bounded whole percentage', () => {
    expect(bibleImportPercent(status({ done: 3, total: 14 }))).toBe(21)
    expect(bibleImportPercent(status({ done: 20, total: 14 }))).toBe(100)
    expect(bibleImportPercent(status({ done: -1, total: 14 }))).toBe(0)
    expect(bibleImportPercent(status({ total: 0 }))).toBe(0)
    expect(bibleImportPercent(BIBLES_READY)).toBe(100)
  })

  it('keeps the most recent state, whatever the order of the initial read and the events', async () => {
    let answer!: (value: BibleImportStatus) => void
    importStatus.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    const { result, unmount } = renderHook(() => useBibleImportStatus())
    expect(result.current).toEqual(BIBLES_READY)
    emit(status({ done: 2, revision: 4 }))
    await act(async () => answer(status({ done: 1, revision: 3 })))
    expect(result.current).toMatchObject({ done: 2, revision: 4 })
    emit(status({ state: 'done', done: 14, revision: 5 }))
    expect(result.current).toMatchObject({ state: 'done', done: 14 })
    unmount()
    expect(importEvents.listeners.size).toBe(0)
  })

  it('treats the Bibles as ready when the API cannot report an import (partial mock, older preload)', async () => {
    const bible = api.bible as Partial<typeof api.bible>
    const saved = bible.importStatus
    delete bible.importStatus
    try {
      const { result } = renderHook(() => useBibleImportStatus())
      await flush()
      expect(result.current).toEqual(BIBLES_READY)
      expect(api.bible.onImportStatus).not.toHaveBeenCalled()
    } finally {
      bible.importStatus = saved
    }
  })

  it('shows the progress while running, an alert on failure and nothing once ready', () => {
    const { container, rerender } = render(<BibleImportBanner status={status({ done: 3, current: 'KJV' })} />)
    expect(screen.getByRole('status')).toHaveTextContent('Préparation des Bibles…')
    expect(screen.getByText(/3 \/ 14 versions prêtes/)).toHaveTextContent('3 / 14 versions prêtes · import de KJV')
    expect(screen.getByRole('progressbar', { name: 'Préparation des Bibles…' })).toHaveAttribute('aria-valuenow', '21')
    rerender(<BibleImportBanner status={status({ state: 'error' })} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Elle reprendra au prochain lancement')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    rerender(<BibleImportBanner status={status({ state: 'done', done: 14 })} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('écran Bible pendant la préparation des Bibles', () => {
  const settings = { defaultVersion: 'LSG', visibleBibleVersionCodes: undefined } as unknown as AppSettingsView
  const verse: VerseResult = { reference: 'Jean 3:16', versionCode: 'LSG', text: 'Car Dieu a tant aimé le monde', book: 'Jean', chapter: 3, verse: 16, score: 100 }
  const stage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(api.bible.versions).mockResolvedValue([{ id: 1, code: 'LSG', name: 'Louis Segond 1910', language: 'fr' }])
    vi.mocked(api.bible.books).mockResolvedValue([])
    vi.mocked(api.bible.searchReference).mockResolvedValue([])
    vi.mocked(api.deroule.current).mockResolvedValue([])
    vi.mocked(api.deroule.document).mockResolvedValue({ id: 1, title: 'Culte', date: '2026-10-21', items: [] })
    vi.mocked(api.media.list).mockResolvedValue([])
    vi.mocked(api.settings.get).mockResolvedValue(settings)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the banner above the search, then runs the typed search again by itself at the end', async () => {
    importStatus.mockResolvedValue(status({ done: 0, total: 2, current: 'LSG' }))
    render(<BibleScreen stage={stage()} />)
    await flush()
    const banner = document.querySelector('.bible-import')
    expect(banner).not.toBeNull()
    expect(within(banner as HTMLElement).getByRole('status')).toHaveTextContent('Préparation des Bibles…')
    // Le bandeau est inséré avant la carte de recherche, sans la remplacer.
    expect(banner?.nextElementSibling).toHaveClass('bible-search-layout')
    const input = screen.queryByRole('textbox') ?? screen.getByRole('combobox')
    expect(input).toBeEnabled()

    fireEvent.change(input, { target: { value: 'Jean 3:16' } })
    act(() => vi.advanceTimersByTime(0))
    await flush()
    expect(api.bible.searchReference).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Aucun résultat/)).toBeInTheDocument()

    // Une version terminée ne relance rien : la recherche attend la fin de la préparation.
    const booksCalls = vi.mocked(api.bible.books).mock.calls.length
    emit(status({ done: 1, total: 2, revision: 2 }))
    act(() => vi.advanceTimersByTime(0))
    await flush()
    expect(api.bible.searchReference).toHaveBeenCalledTimes(1)

    vi.mocked(api.bible.searchReference).mockResolvedValue([verse])
    emit(status({ state: 'done', done: 2, total: 2, revision: 3 }))
    act(() => vi.advanceTimersByTime(0))
    await flush()
    expect(api.bible.searchReference).toHaveBeenCalledTimes(2)
    expect(api.bible.searchReference).toHaveBeenLastCalledWith('Jean 3:16', 1)
    expect(screen.getByText('Car Dieu a tant aimé le monde')).toBeInTheDocument()
    expect(vi.mocked(api.bible.books).mock.calls.length).toBe(booksCalls + 1)
    expect(document.querySelector('.bible-import')).toBeNull()
  })
})

describe('écran Bible à la fin de l’import : relecture sans démontage', () => {
  const settings = { defaultVersion: 'LSG', visibleBibleVersionCodes: undefined } as unknown as AppSettingsView
  const john: BibleBook = { id: 43, name: 'Jean', osis: 'John', chapters: 3, group: 'evangiles' }
  const chapterVerse = (n: number, text: string): VerseResult => ({
    reference: `Jean 3:${n}`, versionCode: 'LSG', text, book: 'Jean', chapter: 3, verse: n, score: 100
  })
  const deferred = <T,>() => {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((yes) => { resolve = yes })
    return { promise, resolve }
  }
  const stage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })
  const running = (): BibleImportStatus => status({ done: 0, total: 2, current: 'LSG', revision: 1 })
  const finished = (): BibleImportStatus => status({ state: 'done', done: 2, total: 2, current: null, revision: 2 })
  const searchField = (): HTMLElement => screen.queryByRole('textbox') ?? screen.getByRole('combobox')
  /** Laisse les promesses simulées et les minuteries courtes (recherche, focus) se résoudre. */
  const settle = (): Promise<void> => act(async () => { await vi.advanceTimersByTimeAsync(50) })
  const type = async (value: string): Promise<void> => {
    fireEvent.change(searchField(), { target: { value } })
    await settle()
  }

  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    vi.mocked(api.bible.versions).mockResolvedValue([{ id: 1, code: 'LSG', name: 'Louis Segond 1910', language: 'fr' }])
    vi.mocked(api.bible.books).mockResolvedValue([john])
    vi.mocked(api.bible.chapterVerses).mockImplementation(async () => [
      chapterVerse(1, 'Au commencement'), chapterVerse(2, 'Dieu dit'), chapterVerse(3, 'Et la lumière fut')
    ])
    // mockReset : une réponse « once » non consommée (test échoué en route) ne doit pas fuir sur le suivant.
    vi.mocked(api.bible.searchReference).mockReset().mockResolvedValue([])
    vi.mocked(api.deroule.current).mockResolvedValue([])
    vi.mocked(api.deroule.document).mockResolvedValue({ id: 1, title: 'Culte', date: '2026-10-21', items: [] })
    vi.mocked(api.media.list).mockResolvedValue([])
    vi.mocked(api.settings.get).mockResolvedValue(settings)
    importStatus.mockResolvedValue(running())
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('relance une recherche par référence déjà affichée sans « Recherche en cours… », en gardant la liste et son focus', async () => {
    vi.mocked(api.bible.searchReference).mockResolvedValueOnce([
      chapterVerse(1, 'Au commencement'), chapterVerse(2, 'Dieu dit'), chapterVerse(3, 'Et la lumière fut')
    ])
    render(<BibleScreen stage={stage()} />)
    await settle()
    await type('Jean 3:1-3')
    const list = screen.getByRole('listbox', { name: 'Jean 3' })
    expect(list).toHaveClass('chapterread')
    list.focus()
    expect(list).toHaveFocus()
    expect(api.bible.searchReference).toHaveBeenCalledTimes(1)

    // Fin de l'import : la relance ne passe que par le changement de biblesReady.
    const relaunch = deferred<VerseResult[]>()
    vi.mocked(api.bible.searchReference).mockReturnValueOnce(relaunch.promise)
    emit(finished())
    expect(screen.queryByText(/Recherche en cours/)).not.toBeInTheDocument()
    expect(list).toBeInTheDocument()
    expect(list).toHaveFocus()

    await settle()
    expect(api.bible.searchReference).toHaveBeenCalledTimes(2)
    expect(api.bible.searchReference).toHaveBeenLastCalledWith('Jean 3:1-3', 1)
    // Relecture en cours : les résultats d'avant restent affichés et gardent le focus.
    expect(screen.queryByText(/Recherche en cours/)).not.toBeInTheDocument()
    expect(screen.getByRole('listbox', { name: 'Jean 3' })).toBe(list)
    expect(list).toHaveFocus()

    await act(async () => relaunch.resolve([
      chapterVerse(1, 'Au commencement'), chapterVerse(2, 'Dieu dit : que la lumière soit'), chapterVerse(3, 'Et la lumière fut')
    ]))
    expect(screen.getByRole('listbox', { name: 'Jean 3' })).toBe(list)
    expect(list).toHaveFocus()
    expect(within(list).getByText(/que la lumière soit/)).toBeInTheDocument()
    expect(screen.queryByText(/Recherche en cours/)).not.toBeInTheDocument()
  })

  it('affiche toujours « Recherche en cours… » quand la saisie change après la fin de l’import', async () => {
    const firstTwo = [chapterVerse(1, 'Au commencement'), chapterVerse(2, 'Dieu dit')]
    vi.mocked(api.bible.searchReference).mockResolvedValueOnce(firstTwo).mockResolvedValueOnce(firstTwo)
    render(<BibleScreen stage={stage()} />)
    await settle()
    await type('Jean 3:1-2')
    emit(finished())
    await settle()
    expect(api.bible.searchReference).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('listbox', { name: 'Jean 3' })).toBeInTheDocument()

    const next = deferred<VerseResult[]>()
    vi.mocked(api.bible.searchReference).mockReturnValueOnce(next.promise)
    await type('Jean 3:2-3')
    expect(screen.getByText(/Recherche en cours/)).toBeInTheDocument()
    expect(screen.queryByRole('listbox', { name: 'Jean 3' })).not.toBeInTheDocument()

    await act(async () => next.resolve([chapterVerse(2, 'Dieu dit'), chapterVerse(3, 'Et la lumière fut')]))
    expect(screen.queryByText(/Recherche en cours/)).not.toBeInTheDocument()
    expect(screen.getByRole('listbox', { name: 'Jean 3' })).toBeInTheDocument()
  })

  it('garde le livre, le chapitre et les versets sélectionnés du navigateur quand l’import se termine', async () => {
    render(<BibleScreen stage={stage()} />)
    await settle()
    fireEvent.click(screen.getByRole('button', { name: /Parcourir/ }))
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Jean' }))
    fireEvent.click(within(document.querySelector('.bcol.nums') as HTMLElement).getByRole('button', { name: '3' }))
    await settle()
    fireEvent.click(screen.getByText('Dieu dit'))
    fireEvent.click(screen.getByText('Et la lumière fut'), { shiftKey: true })
    const selected = (): (string | null)[] =>
      within(screen.getByRole('listbox', { name: 'Verset' })).getAllByRole('option', { selected: true }).map((option) => option.textContent)
    expect(selected()).toEqual(['2', '3'])
    const booksCalls = vi.mocked(api.bible.books).mock.calls.length

    emit(finished())
    await settle()

    // Livres relus (l'écran lui-même et le navigateur), position et sélection intactes.
    expect(vi.mocked(api.bible.books).mock.calls.length).toBeGreaterThan(booksCalls)
    expect(screen.getByRole('button', { name: 'Jean' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(document.querySelector('.bcol.nums') as HTMLElement).getByRole('button', { name: '3' })).toBeInTheDocument()
    expect(api.bible.chapterVerses).toHaveBeenLastCalledWith(1, 43, 3)
    expect(screen.queryByText('Choisis un chapitre.')).not.toBeInTheDocument()
    expect(selected()).toEqual(['2', '3'])
  })
})
