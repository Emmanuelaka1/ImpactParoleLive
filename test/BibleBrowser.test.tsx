// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BibleBook, VerseResult } from '@shared/types'
import type { Stage } from '@/operator/stage'

vi.mock('@/lib/api', () => ({
  api: { bible: { books: vi.fn(), chapterVerses: vi.fn() } }
}))
vi.mock('@/lib/deroule', () => ({ addToDeroule: vi.fn() }))

import { api } from '@/lib/api'
import BibleBrowser from '@/operator/screens/BibleBrowser'

const books: BibleBook[] = [{ id: 43, name: 'Jean', osis: 'John', chapters: 3, group: 'evangiles' }]
const verse = (chapter: number, n = 1): VerseResult => ({
  reference: `Jean ${chapter}:${n}`, versionCode: 'LSG', text: `Texte du chapitre ${chapter}, verset ${n}`,
  book: 'Jean', chapter, verse: n
})
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const stage = (): Stage => ({ go: vi.fn(), preview: vi.fn(), loadForEdit: vi.fn() })
const chooseChapter = (container: HTMLElement, chapter: number): void => {
  const column = container.querySelector('.bcol.nums') as HTMLElement
  fireEvent.click(within(column).getByRole('button', { name: String(chapter), exact: true }))
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.bible.books).mockResolvedValue(books)
  vi.mocked(api.bible.chapterVerses).mockImplementation(async (_version, _book, chapter) => [verse(chapter)])
})

describe('BibleBrowser — navigation asynchrone', () => {
  it('retire l’ancien passage pendant le chargement et ne projette que le dernier chapitre choisi', async () => {
    const controls = stage()
    const { container } = render(<BibleBrowser versionId={1} stage={controls} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean', exact: true }))
    chooseChapter(container, 1)
    fireEvent.click(await screen.findByText(verse(1).text))
    expect(screen.getByRole('button', { name: 'Projeter' })).toBeInTheDocument()

    const older = deferred<VerseResult[]>()
    const newer = deferred<VerseResult[]>()
    vi.mocked(api.bible.chapterVerses).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    chooseChapter(container, 2)
    expect(screen.queryByText(verse(1).text)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Projeter' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Chargement du chapitre')
    chooseChapter(container, 3)
    await act(async () => newer.resolve([verse(3), verse(3, 2)]))
    await act(async () => older.resolve([verse(2)]))

    expect(screen.queryByText(verse(2).text)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText(verse(3).text))
    fireEvent.click(screen.getByText(verse(3, 2).text), { shiftKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    expect(controls.go).toHaveBeenCalledWith(
      expect.objectContaining({ reference: 'Jean 3:1-2 · LSG', verses: [{ n: 1, text: verse(3).text }, { n: 2, text: verse(3, 2).text }] }),
      expect.objectContaining({ title: 'Jean 3:1-2 · LSG' })
    )
  })

  it('ignore les livres d’une ancienne version et attend les livres de la nouvelle avant la cible initiale', async () => {
    const older = deferred<BibleBook[]>()
    const newer = deferred<BibleBook[]>()
    vi.mocked(api.bible.books).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const controls = stage()
    const target = { book: 'Jean', chapter: 3, verse: 1, key: 1 }
    const view = render(<BibleBrowser versionId={1} stage={controls} initialTarget={target} />)
    view.rerender(<BibleBrowser versionId={2} stage={controls} initialTarget={target} />)
    await act(async () => newer.resolve([{ ...books[0], id: 143 }]))
    expect(api.bible.chapterVerses).toHaveBeenCalledWith(2, 143, 3)
    await act(async () => older.resolve([{ ...books[0], name: 'Ancienne version', id: 43 }]))

    expect(screen.queryByRole('button', { name: 'Ancienne version' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jean', exact: true })).toBeInTheDocument()
    expect(api.bible.chapterVerses).not.toHaveBeenCalledWith(2, 43, expect.anything())
    expect(screen.getByText(verse(3).text)).toBeInTheDocument()
  })

  it('permet de relire les livres après un échec sans laisser une promesse rejetée', async () => {
    vi.mocked(api.bible.books).mockRejectedValueOnce(new Error('database busy'))
    render(<BibleBrowser versionId={1} stage={stage()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('button', { name: 'Jean', exact: true })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('réessaie le même chapitre après un échec et ignore un échec tardif du chapitre précédent', async () => {
    const older = deferred<VerseResult[]>()
    vi.mocked(api.bible.chapterVerses).mockReturnValueOnce(older.promise).mockRejectedValueOnce(new Error('busy'))
    const { container } = render(<BibleBrowser versionId={1} stage={stage()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean', exact: true }))
    chooseChapter(container, 1)
    chooseChapter(container, 2)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText(verse(2).text)).toBeInTheDocument()
    await act(async () => older.reject(new Error('stale failure')))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(api.bible.chapterVerses).toHaveBeenLastCalledWith(1, 43, 2)
  })
})
