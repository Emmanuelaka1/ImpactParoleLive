// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BibleBook, VerseResult } from '@shared/types'
import type { Stage } from '@/operator/stage'

vi.mock('@/lib/api', () => ({
  api: { bible: { books: vi.fn(), chapterVerses: vi.fn() } }
}))
vi.mock('@/lib/deroule', async (importOriginal) => ({ ...await importOriginal<typeof import('@/lib/deroule')>(), addToDeroule: vi.fn() }))

import { api } from '@/lib/api'
import { addToDeroule } from '@/lib/deroule'
import { translate } from '@/lib/i18n'
import BibleBrowser from '@/operator/screens/BibleBrowser'
import { findActiveStatus, getActiveStatus } from './liveRegion'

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
  fireEvent.click(within(column).getByRole('button', { name: String(chapter) }))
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
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(container, 1)
    fireEvent.click(await screen.findByText(verse(1).text))
    expect(screen.getByRole('button', { name: 'Projeter' })).toBeInTheDocument()

    const older = deferred<VerseResult[]>()
    const newer = deferred<VerseResult[]>()
    vi.mocked(api.bible.chapterVerses).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    chooseChapter(container, 2)
    expect(screen.queryByText(verse(1).text)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Projeter' })).not.toBeInTheDocument()
    expect(getActiveStatus()).toHaveTextContent('Chargement du chapitre')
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
    expect(screen.getByRole('button', { name: 'Jean' })).toBeInTheDocument()
    expect(api.bible.chapterVerses).not.toHaveBeenCalledWith(2, 43, expect.anything())
    expect(screen.getByText(verse(3).text)).toBeInTheDocument()
  })

  it('permet de relire les livres après un échec sans laisser une promesse rejetée', async () => {
    vi.mocked(api.bible.books).mockRejectedValueOnce(new Error('database busy'))
    render(<BibleBrowser versionId={1} stage={stage()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('button', { name: 'Jean' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('réessaie le même chapitre après un échec et ignore un échec tardif du chapitre précédent', async () => {
    const older = deferred<VerseResult[]>()
    vi.mocked(api.bible.chapterVerses).mockReturnValueOnce(older.promise).mockRejectedValueOnce(new Error('busy'))
    const { container } = render(<BibleBrowser versionId={1} stage={stage()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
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

describe('BibleBrowser — changement de version', () => {
  const threeVerses = async (_version: number, _book: number, chapter: number): Promise<VerseResult[]> =>
    [verse(chapter), verse(chapter, 2), verse(chapter, 3)]
  const selectedOptions = (): (string | null)[] =>
    screen.getAllByRole('option', { selected: true }).map((option) => option.textContent)

  it('garde le livre (par osis), le chapitre et les versets sélectionnés', async () => {
    vi.mocked(api.bible.books).mockImplementation(async (versionId) => [{ ...books[0], id: versionId === 2 ? 143 : 43, name: versionId === 2 ? 'John' : 'Jean' }])
    vi.mocked(api.bible.chapterVerses).mockImplementation(threeVerses)
    const controls = stage()
    const view = render(<BibleBrowser versionId={1} stage={controls} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(view.container, 3)
    fireEvent.click(await screen.findByText(verse(3, 2).text))
    fireEvent.click(screen.getByText(verse(3, 3).text), { shiftKey: true })
    expect(selectedOptions()).toEqual(['2', '3'])

    view.rerender(<BibleBrowser versionId={2} stage={controls} />)
    expect(await screen.findByText(verse(3, 2).text)).toBeInTheDocument()
    expect(api.bible.chapterVerses).toHaveBeenLastCalledWith(2, 143, 3)
    expect(screen.getByRole('button', { name: 'John' })).toHaveAttribute('aria-pressed', 'true')
    expect(selectedOptions()).toEqual(['2', '3'])
  })

  it('n’applique la cible « Parcourir le chapitre » qu’une fois, même après un changement de version', async () => {
    const onTargetConsumed = vi.fn()
    const target = { book: 'Jean', chapter: 3, verse: 1, key: 1 }
    const view = render(<BibleBrowser versionId={1} stage={stage()} initialTarget={target} onTargetConsumed={onTargetConsumed} />)
    expect(await screen.findByText(verse(3).text)).toBeInTheDocument()
    expect(onTargetConsumed).toHaveBeenCalledTimes(1)
    chooseChapter(view.container, 2)
    expect(await screen.findByText(verse(2).text)).toBeInTheDocument()

    vi.mocked(api.bible.books).mockResolvedValue([{ ...books[0], id: 143 }])
    view.rerender(<BibleBrowser versionId={2} stage={stage()} initialTarget={target} onTargetConsumed={onTargetConsumed} />)
    expect(await screen.findByText(verse(2).text)).toBeInTheDocument()
    expect(api.bible.chapterVerses).toHaveBeenLastCalledWith(2, 143, 2)
    expect(onTargetConsumed).toHaveBeenCalledTimes(1)
  })
})

describe('BibleBrowser — fin de l’import des Bibles (refreshKey)', () => {
  const threeVerses = async (_version: number, _book: number, chapter: number): Promise<VerseResult[]> =>
    [verse(chapter), verse(chapter, 2), verse(chapter, 3)]
  const selectedOptions = (): (string | null)[] =>
    screen.getAllByRole('option', { selected: true }).map((option) => option.textContent)
  const actes: BibleBook = { id: 44, name: 'Actes', osis: 'Acts', chapters: 28, group: 'evangiles' }

  it('relit les livres sans perdre le livre, le chapitre ni les versets sélectionnés quand refreshKey change', async () => {
    vi.mocked(api.bible.chapterVerses).mockImplementation(threeVerses)
    const controls = stage()
    const view = render(<BibleBrowser versionId={1} stage={controls} refreshKey={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(view.container, 3)
    fireEvent.click(await screen.findByText(verse(3, 2).text))
    fireEvent.click(screen.getByText(verse(3, 3).text), { shiftKey: true })
    expect(selectedOptions()).toEqual(['2', '3'])
    expect(api.bible.books).toHaveBeenCalledTimes(1)

    // L'import vient de finir : un livre de plus est disponible pour la version affichée.
    vi.mocked(api.bible.books).mockResolvedValue([...books, actes])
    view.rerender(<BibleBrowser versionId={1} stage={controls} refreshKey />)

    expect(await screen.findByRole('button', { name: 'Actes' })).toBeInTheDocument()
    expect(api.bible.books).toHaveBeenCalledTimes(2)
    expect(api.bible.books).toHaveBeenLastCalledWith(1)
    expect(await screen.findByText(verse(3, 2).text)).toBeInTheDocument()
    expect(api.bible.chapterVerses).toHaveBeenLastCalledWith(1, 43, 3)
    expect(screen.getByRole('button', { name: 'Jean' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '3' })).toBeInTheDocument()
    expect(selectedOptions()).toEqual(['2', '3'])
    expect(screen.queryByText('Choisis un chapitre.')).not.toBeInTheDocument()
  })

  it('relit aussi le chapitre ouvert et laisse le focus clavier sur la grille des versets', async () => {
    vi.mocked(api.bible.chapterVerses).mockImplementation(threeVerses)
    const view = render(<BibleBrowser versionId={1} stage={stage()} refreshKey={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(view.container, 2)
    fireEvent.click(await screen.findByText(verse(2).text))
    const grid = await screen.findByRole('listbox', { name: 'Verset' })
    await vi.waitFor(() => expect(grid).toHaveFocus())
    expect(api.bible.chapterVerses).toHaveBeenCalledTimes(1)

    view.rerender(<BibleBrowser versionId={1} stage={stage()} refreshKey />)
    await vi.waitFor(() => expect(api.bible.chapterVerses).toHaveBeenCalledTimes(2))
    expect(api.bible.chapterVerses).toHaveBeenLastCalledWith(1, 43, 2)
    expect(await screen.findByText(verse(2, 3).text)).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByRole('listbox', { name: 'Verset' })).toHaveFocus())
    expect(selectedOptions()).toEqual(['1'])
  })

  it('ne relit pas les livres tant que refreshKey ne change pas', async () => {
    const view = render(<BibleBrowser versionId={1} stage={stage()} refreshKey={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(view.container, 1)
    expect(await screen.findByText(verse(1).text)).toBeInTheDocument()

    view.rerender(<BibleBrowser versionId={1} stage={stage()} refreshKey={false} />)
    expect(api.bible.books).toHaveBeenCalledTimes(1)
    expect(api.bible.chapterVerses).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Jean' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('affiche les nouveaux livres sans rien ouvrir quand aucun livre n’était ouvert', async () => {
    const view = render(<BibleBrowser versionId={1} stage={stage()} refreshKey={false} />)
    expect(await screen.findByRole('button', { name: 'Jean' })).toBeInTheDocument()

    vi.mocked(api.bible.books).mockResolvedValue([...books, actes])
    view.rerender(<BibleBrowser versionId={1} stage={stage()} refreshKey />)

    expect(await screen.findByRole('button', { name: 'Actes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jean' })).toHaveAttribute('aria-pressed', 'false')
    expect(api.bible.chapterVerses).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('permet de réessayer après un échec de la relecture sans perdre la position', async () => {
    vi.mocked(api.bible.chapterVerses).mockImplementation(threeVerses)
    const view = render(<BibleBrowser versionId={1} stage={stage()} refreshKey={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(view.container, 3)
    fireEvent.click(await screen.findByText(verse(3, 2).text))

    vi.mocked(api.bible.books).mockRejectedValueOnce(new Error('database busy'))
    view.rerender(<BibleBrowser versionId={1} stage={stage()} refreshKey />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(await screen.findByText(verse(3, 2).text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jean' })).toHaveAttribute('aria-pressed', 'true')
    expect(selectedOptions()).toEqual(['2'])
  })
})

describe('BibleBrowser — accessibilité et retours', () => {
  it('expose les versets comme une listbox nommée à un seul arrêt de tabulation', async () => {
    vi.mocked(api.bible.chapterVerses).mockImplementation(async (_version, _book, chapter) => [verse(chapter), verse(chapter, 2)])
    const { container } = render(<BibleBrowser versionId={1} stage={stage()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    expect(screen.getByText('Choisis un chapitre.')).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    chooseChapter(container, 1)
    const list = await screen.findByRole('listbox', { name: 'Verset' })
    const options = await within(list).findAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options.map((option) => option.tabIndex)).toEqual([-1, -1])
    expect(list).not.toHaveAttribute('aria-activedescendant')
    fireEvent.keyDown(list, { key: 'ArrowRight' })
    expect(list).toHaveAttribute('aria-activedescendant', options[0].id)
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(list, { key: 'ArrowRight', shiftKey: true })
    expect(list).toHaveAttribute('aria-activedescendant', options[1].id)
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('affiche un ajout raté au déroulé comme une erreur, pas comme un succès', async () => {
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('disk full'))
    const { container } = render(<BibleBrowser versionId={1} stage={stage()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(container, 1)
    fireEvent.click(await screen.findByText(verse(1).text))
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter au déroulé' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Impossible d’ajouter au déroulé.')
    expect(alert).toHaveClass('flash', 'danger')
    expect(alert.querySelector('.ti-alert-triangle')).not.toBeNull()
    expect(alert.querySelector('.ti-check')).toBeNull()
  })

  it('explique un ajout refusé parce que le déroulé courant a changé', async () => {
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('service-changed'))
    const { container } = render(<BibleBrowser versionId={1} stage={stage()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(container, 1)
    fireEvent.click(await screen.findByText(verse(1).text))
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter au déroulé' }))

    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent('service-changed')
    expect(alert).toHaveTextContent(translate('fr', 'deroule.serviceChanged'))
  })

  it('ajoute au déroulé un groupe au même texte que la recherche (numéros en chiffres normaux)', async () => {
    vi.mocked(addToDeroule).mockResolvedValueOnce(undefined)
    vi.mocked(api.bible.chapterVerses).mockImplementation(async (_version, _book, chapter) => [verse(chapter), verse(chapter, 2)])
    const { container } = render(<BibleBrowser versionId={1} stage={stage()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Jean' }))
    chooseChapter(container, 1)
    fireEvent.click(await screen.findByText(verse(1).text))
    fireEvent.click(screen.getByText(verse(1, 2).text), { shiftKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter au déroulé' }))
    expect(addToDeroule).toHaveBeenCalledWith('Jean 1:1-2 (LSG)', 'verse', expect.objectContaining({
      reference: 'Jean 1:1-2 · LSG',
      text: `1 ${verse(1).text} 2 ${verse(1, 2).text}`
    }))
    expect(await findActiveStatus()).toHaveTextContent('Ajouté au déroulé : Jean 1:1-2 (LSG)')
  })
})
