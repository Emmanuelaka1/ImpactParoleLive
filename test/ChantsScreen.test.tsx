// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Song, SongDetail } from '@shared/types'

vi.mock('@/lib/api', () => ({
  api: {
    songs: {
      list: vi.fn(), get: vi.fn(), create: vi.fn(), save: vi.fn(), remove: vi.fn(),
      importFile: vi.fn(), exportFile: vi.fn(), collections: vi.fn(), setCollections: vi.fn()
    },
    collections: {
      list: vi.fn(), create: vi.fn(), remove: vi.fn(), songs: vi.fn(), add: vi.fn(), reorder: vi.fn()
    }
  }
}))
vi.mock('@/lib/deroule', async (importOriginal) => ({ ...await importOriginal<typeof import('@/lib/deroule')>(), addToDeroule: vi.fn() }))

import { LangContext } from '@/lib/i18n'
import { api } from '@/lib/api'
import { addToDeroule } from '@/lib/deroule'
import ChantsScreen from '@/operator/screens/ChantsScreen'
import { clearSongDraftSession } from '@/lib/songDraftSession'
import type { Stage } from '@/operator/stage'
import { recordAnnouncements } from './liveRegion'

const first: SongDetail = {
  id: 1, title: 'À toi la gloire', author: 'Edmond Budry', language: 'fr', ccli: null,
  sections: [{ type: 'Strophe 1', order: 1, lyrics: 'À toi la victoire' }]
}
const second: SongDetail = {
  id: 2, title: 'Tu es digne', author: null, language: 'fr', ccli: null,
  sections: [{ type: 'Refrain', order: 1, lyrics: 'Saint est le Seigneur' }]
}
const third: SongDetail = {
  id: 3, title: 'Amazing Grace', author: null, language: 'en', ccli: null,
  sections: [{ type: 'Strophe 1', order: 1, lyrics: 'How sweet the sound' }]
}
const stage = (): Stage => ({ go: vi.fn(), preview: vi.fn(), loadForEdit: vi.fn() })
const deferred = <T,>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason?: unknown) => void } => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const flush = async (): Promise<void> => {
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
}
const search = async (value: string): Promise<void> => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Rechercher un chant' }), { target: { value } })
  await act(async () => { await vi.advanceTimersByTimeAsync(150) })
}
const open = async (controls = stage()): Promise<void> => {
  render(<ChantsScreen stage={controls} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(150) })
}

beforeEach(() => {
  clearSongDraftSession()
  vi.useFakeTimers()
  vi.resetAllMocks()
  const savedSongs = new Map([first, second, third].map((song) => [song.id, song]))
  vi.mocked(api.songs.list).mockResolvedValue([first, second, third])
  vi.mocked(api.songs.get).mockImplementation(async (id) => savedSongs.get(id) ?? null)
  vi.mocked(api.songs.collections).mockResolvedValue([])
  vi.mocked(api.songs.save).mockImplementation(async (song) => { savedSongs.set(song.id, song); return song })
  vi.mocked(api.songs.remove).mockResolvedValue(undefined)
  vi.mocked(api.songs.setCollections).mockResolvedValue(undefined)
  vi.mocked(api.collections.list).mockResolvedValue([])
  vi.mocked(api.collections.songs).mockResolvedValue([])
})

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('ChantsScreen — recherche et sélection', () => {
  it('ignore une recherche terminée après la recherche suivante', async () => {
    await open()
    const older = deferred<Song[]>()
    const newer = deferred<Song[]>()
    vi.mocked(api.songs.list).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    await search('À toi')
    await search('digne')
    await act(async () => newer.resolve([second]))
    expect(screen.getByRole('button', { name: second.title })).toBeInTheDocument()
    await act(async () => older.resolve([first]))
    expect(screen.queryByRole('button', { name: first.title })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: second.title })).toBeInTheDocument()
  })

  it('conserve la dernière sélection lorsque les réponses arrivent dans le désordre', async () => {
    await open()
    const older = deferred<SongDetail | null>()
    const newer = deferred<SongDetail | null>()
    vi.mocked(api.songs.get).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    fireEvent.click(screen.getByRole('button', { name: second.title }))
    expect(screen.queryByRole('button', { name: 'Projeter' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nouveau chant' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /OpenLyrics/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: third.title }))
    await act(async () => newer.resolve(third))
    await act(async () => older.resolve(second))
    expect(screen.getByText('How sweet the sound')).toBeInTheDocument()
    expect(screen.queryByText('Saint est le Seigneur')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: third.title })).toHaveAttribute('aria-pressed', 'true')
  })

  it('n’annonce le nombre de chants qu’une fois stable, sans compte vide ni périmé', async () => {
    // Par petits pas : les effets (dont le minuteur de useSettled) s'arment entre deux pas.
    const wait = async (ms: number): Promise<void> => {
      for (let elapsed = 0; elapsed < ms; elapsed += 50) await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    }
    render(<ChantsScreen stage={stage()} />)
    // Écoutées dès le montage : ni « 0 chant » (valeur du montage) ni l'ancien total ne doivent être lus.
    const recorders = screen.getAllByRole('status').map((region) => ({ region, ...recordAnnouncements(region) }))
    await wait(900)
    const counter = recorders.find(({ region }) => region.getAttribute('role') === 'status' && region.textContent === '3 chants')
    expect(counter).toBeDefined()
    expect(counter?.region).toHaveClass('sr-only')
    expect(counter?.announcements).toEqual(['3 chants'])

    vi.mocked(api.songs.list).mockResolvedValue([second])
    fireEvent.change(screen.getByRole('textbox', { name: 'Rechercher un chant' }), { target: { value: 'digne' } })
    await wait(300)
    // La liste a répondu : le nouveau compte s'affiche, mais n'est pas encore annoncé.
    expect(screen.getByText('1 chant trouvé')).toBeInTheDocument()
    expect(counter?.announcements).toEqual(['3 chants'])
    await wait(700)
    expect(counter?.region).toHaveTextContent('1 chant trouvé')
    expect(counter?.announcements).toEqual(['3 chants', '1 chant trouvé'])
    recorders.forEach(({ stop }) => stop())
  })

  it('propose de relancer une bibliothèque en erreur puis distingue une recherche vide', async () => {
    vi.mocked(api.songs.list).mockRejectedValueOnce(new Error('offline'))
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de charger les chants')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await flush()
    expect(screen.getByRole('button', { name: first.title })).toBeInTheDocument()
    vi.mocked(api.songs.list).mockResolvedValueOnce([])
    await search('inconnu')
    expect(screen.getByText('Aucun chant trouvé pour « inconnu ».')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }))
    expect(screen.getByRole('textbox', { name: 'Rechercher un chant' })).toHaveValue('')
  })

  it('garde le chant courant après un échec de sélection et autorise un nouvel essai', async () => {
    await open()
    vi.mocked(api.songs.get).mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: second.title }))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible d’ouvrir ce chant')
    expect(screen.getByText('À toi la victoire')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: second.title }))
    await flush()
    expect(screen.getByText('Saint est le Seigneur')).toBeInTheDocument()
  })
})

describe('ChantsScreen — édition', () => {
  it('crée exactement deux strophes séparées par une ligne vide et conserve la liste', async () => {
    const controls = stage()
    const created = {
      ...first, id: 4, title: 'Nouveau chant', sections: [{ type: 'Couplet 1', order: 1, lyrics: '' }]
    }
    vi.mocked(api.songs.create).mockResolvedValue(created)
    await open(controls)
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau chant' }))
    await flush()
    const text = screen.getByRole('textbox', { name: 'Paroles du chant' })
    expect(text).toHaveValue('')
    const introduction = 'Le mot édifier est le mot grecque "Oikodomeo"'
    const definition = 'Qui signifie :\n▪ Bâtir, construire (depuis les fondations)\n▪ Remettre en état, rebâtir, réparer\n▪ Fortifier'
    const source = `Strophe 1\n${introduction}\n\n${definition}\n`
    fireEvent.change(text, { target: { value: source } })
    expect(within(screen.getByLabelText('Sections détectées')).getByText('Strophe 2')).toBeInTheDocument()
    expect(within(screen.getByLabelText('Sections détectées')).queryByText('Strophe 3')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sections' }))
    expect(screen.getByRole('textbox', { name: 'Paroles de la section 2' })).toHaveValue(definition)
    fireEvent.click(screen.getByRole('button', { name: 'Texte complet' }))
    expect(screen.getByRole('textbox', { name: 'Paroles du chant' })).toHaveValue(source)
    vi.mocked(api.songs.get).mockResolvedValueOnce(created)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    const expectedSections = [
      { type: 'Strophe 1', order: 1, lyrics: introduction },
      { type: 'Strophe 2', order: 2, lyrics: definition }
    ]
    expect(api.songs.save).toHaveBeenCalledWith(expect.objectContaining({ sections: expectedSections }))
    const projectButtons = screen.getAllByRole('button', { name: 'Projeter' })
    expect(projectButtons).toHaveLength(2)
    fireEvent.click(projectButtons[1])
    expect(controls.go).toHaveBeenCalledWith(
      { kind: 'song', title: 'Nouveau chant — Strophe 2', text: definition },
      { title: 'Nouveau chant — Strophe 2', text: definition },
      expect.objectContaining({ idx: 1 })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    const reopenedText = screen.getByRole('textbox', { name: 'Paroles du chant' })
    expect(reopenedText).toHaveValue(`Strophe 1\n${introduction}\n\nStrophe 2\n${definition}`)
    fireEvent.change(reopenedText, { target: { value: `${source}\n` } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).toHaveBeenLastCalledWith(expect.objectContaining({ sections: expectedSections }))
  })

  it('affiche deux strophes pour un ancien chant enregistré en une section avec deux paragraphes', async () => {
    const controls = stage()
    vi.mocked(api.songs.get).mockResolvedValue({
      ...first,
      sections: [{ type: 'Strophe 1', order: 1, lyrics: 'Le mot édifier\n"Oikodomeo"\n\nQui signifie :\n▪ Fortifier' }]
    })
    await open(controls)
    const buttons = screen.getAllByRole('button', { name: 'Projeter' })
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[1])
    expect(controls.go).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Qui signifie :\n▪ Fortifier' }),
      expect.anything(), expect.objectContaining({ idx: 1 })
    )
    expect(api.songs.save).not.toHaveBeenCalled()
  })

  it('annonce les pages d’une longue strophe tout en gardant le chant et sa projection source entiers', async () => {
    const controls = stage()
    const lyrics = Array.from({ length: 13 }, (_, index) => `Ligne de louange ${index + 1}`).join('\n')
    vi.mocked(api.songs.get).mockResolvedValue({ ...first, sections: [{ type: 'Strophe 1', order: 1, lyrics }] })
    await open(controls)
    expect(screen.getByText('3 pages en projection')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Projeter' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    expect(controls.go).toHaveBeenCalledWith(
      expect.objectContaining({ text: lyrics }),
      expect.objectContaining({ text: lyrics }),
      expect.objectContaining({ items: [{ title: `${first.title} — Strophe 1`, text: lyrics }] })
    )
    expect(api.songs.save).not.toHaveBeenCalled()
  })

  it('retire les anciennes strophes lorsque tout le texte libre est effacé', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    const text = screen.getByRole('textbox', { name: 'Paroles du chant' })
    fireEvent.change(text, { target: { value: 'Ligne 1\nLigne 2' } })
    fireEvent.change(text, { target: { value: '' } })
    expect(within(screen.getByLabelText('Sections détectées')).getByText('Aucune section.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).toHaveBeenCalledWith(expect.objectContaining({ sections: [] }))
  })

  it('ajoute une section au texte complet sans la perdre à la saisie suivante', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une section' }))
    const text = screen.getByRole('textbox', { name: 'Paroles du chant' })
    expect(text).toHaveValue('Strophe 1\nÀ toi la victoire\n\nStrophe 2')
    fireEvent.change(text, { target: { value: 'Strophe 1\nÀ toi la victoire\n\nStrophe 2\nPour l’éternité' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).toHaveBeenCalledWith(expect.objectContaining({ sections: [
      { type: 'Strophe 1', order: 1, lyrics: 'À toi la victoire' },
      { type: 'Strophe 2', order: 2, lyrics: 'Pour l’éternité' }
    ] }))
    expect(screen.getByText('Pour l’éternité')).toBeInTheDocument()
  })

  it('garde les noms de section libres quand on modifie le texte complet', async () => {
    vi.mocked(api.songs.get).mockResolvedValue({
      ...first,
      sections: [
        { type: 'Solo', order: 1, lyrics: 'Amen\nAlléluia' },
        { type: 'Refrain final', order: 2, lyrics: 'Gloire' }
      ]
    })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    const text = screen.getByRole('textbox', { name: 'Paroles du chant' })
    expect(text).toHaveValue('Solo\nAmen\nAlléluia\n\nRefrain final\nGloire')
    fireEvent.change(text, { target: { value: 'Solo\nAmen\nAlléluia\n\nRefrain final\nGloire à Dieu' } })
    expect(within(screen.getByLabelText('Sections détectées')).getByText('Refrain final')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).toHaveBeenCalledWith(expect.objectContaining({ sections: [
      { type: 'Solo', order: 1, lyrics: 'Amen\nAlléluia' },
      { type: 'Refrain final', order: 2, lyrics: 'Gloire à Dieu' }
    ] }))
  })

  it('protège le brouillon avant de sélectionner un autre chant', async () => {
    await open()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Mon titre' } })
    fireEvent.click(screen.getByRole('button', { name: second.title }))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('non enregistrées'))
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('Mon titre')
    expect(api.songs.get).not.toHaveBeenCalledWith(second.id)
    confirm.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: second.title }))
    await flush()
    expect(screen.queryByRole('textbox', { name: 'Titre du chant' })).not.toBeInTheDocument()
    expect(screen.getByText('Saint est le Seigneur')).toBeInTheDocument()
  })

  it('conserve les modifications après un échec d’enregistrement et permet de réessayer', async () => {
    await open()
    vi.mocked(api.songs.save).mockRejectedValueOnce(new Error('disk full'))
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: '  Nouveau titre  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Tes modifications sont conservées')
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('  Nouveau titre  ')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Nouveau titre' }))
    expect(screen.queryByRole('textbox', { name: 'Titre du chant' })).not.toBeInTheDocument()
    expect(screen.getByText('Chant enregistré.')).toBeInTheDocument()
  })

  it('refuse un titre vide et bloque les interactions concurrentes pendant une sauvegarde', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: '  ' } })
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Titre' } })
    const pending = deferred<SongDetail>()
    vi.mocked(api.songs.save).mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toBeDisabled()
    expect(screen.getByRole('button', { name: second.title })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    await act(async () => pending.resolve({ ...first, title: 'Titre' }))
    expect(api.songs.save).toHaveBeenCalledTimes(1)
  })

  it('demande confirmation avant de supprimer un chant', async () => {
    await open()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le chant' }))
    expect(api.songs.remove).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    vi.mocked(api.songs.list).mockResolvedValue([second, third])
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le chant' }))
    await flush()
    expect(api.songs.remove).toHaveBeenCalledWith(first.id)
    expect(screen.queryByRole('button', { name: first.title })).not.toBeInTheDocument()
    expect(screen.getByText('Saint est le Seigneur')).toBeInTheDocument()
  })
})

describe('ChantsScreen — brouillon entre onglets', () => {
  it('retrouve un nouveau chant avec son titre, ses métadonnées, ses paroles et le mode Sections', async () => {
    const created = { ...first, id: 4, title: 'Nouveau chant', sections: [{ type: 'Couplet 1', order: 1, lyrics: '' }] }
    vi.mocked(api.songs.create).mockResolvedValue(created)
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau chant' }))
    await flush()
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Mon nouveau chant' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Auteur' }), { target: { value: 'Auteur du brouillon' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'CCLI' }), { target: { value: '123456' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Paroles du chant' }), { target: { value: 'Première ligne\nSuite\n\nRefrain\nSeconde partie' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sections' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Nom de la section 2' }), { target: { value: 'Refrain final' } })
    view.unmount()
    vi.mocked(api.songs.list).mockResolvedValue([third, first])
    await open()
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('Mon nouveau chant')
    expect(screen.getByRole('textbox', { name: 'Auteur' })).toHaveValue('Auteur du brouillon')
    expect(screen.getByRole('textbox', { name: 'CCLI' })).toHaveValue('123456')
    expect(screen.getByRole('button', { name: 'Sections' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('textbox', { name: 'Nom de la section 2' })).toHaveValue('Refrain final')
    expect(screen.getByRole('textbox', { name: 'Paroles de la section 2' })).toHaveValue('Seconde partie')
    expect(api.songs.create).toHaveBeenCalledTimes(1)
    expect(api.songs.save).not.toHaveBeenCalled()
  })

  it('conserve le texte exact même si la bibliothèque ne charge pas au retour', async () => {
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    const text = '  Première ligne\nSuite\n\n\nDeuxième partie\n\n'
    fireEvent.change(screen.getByRole('textbox', { name: 'Paroles du chant' }), { target: { value: text } })
    view.unmount()
    vi.mocked(api.songs.list).mockRejectedValueOnce(new Error('offline'))
    await open()
    expect(screen.getByRole('textbox', { name: 'Paroles du chant' })).toHaveValue(text)
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue(first.title)
    expect(screen.getByText(/Brouillon conservé quand tu changes d’onglet/)).toBeInTheDocument()
    expect(api.songs.save).not.toHaveBeenCalled()
  })

  it('respecte Annuler et ne restaure plus les modifications abandonnées', async () => {
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'À abandonner' } })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('À abandonner')
    confirm.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    view.unmount()
    await open()
    expect(screen.queryByRole('textbox', { name: 'Titre du chant' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue(first.title)
  })

  it('termine une sauvegarde pendant une autre page sans ressusciter l’ancien brouillon', async () => {
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Titre enregistré ailleurs' } })
    const pending = deferred<SongDetail>()
    vi.mocked(api.songs.save).mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    view.unmount()
    await act(async () => pending.resolve({ ...first, title: 'Titre enregistré ailleurs' }))
    await open()
    expect(screen.queryByRole('textbox', { name: 'Titre du chant' })).not.toBeInTheDocument()
    expect(screen.getByText('Titre enregistré ailleurs')).toBeInTheDocument()
    expect(api.songs.save).toHaveBeenCalledTimes(1)
  })

  it('reste verrouillé au retour pendant la sauvegarde puis affiche son résultat', async () => {
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Dernier titre' } })
    const pending = deferred<SongDetail>()
    vi.mocked(api.songs.save).mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    view.unmount()
    await open()
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Nouveau chant' })).toBeDisabled()
    await act(async () => pending.resolve({ ...first, title: 'Dernier titre' }))
    expect(screen.queryByRole('textbox', { name: 'Titre du chant' })).not.toBeInTheDocument()
    expect(screen.getByText('Dernier titre')).toBeInTheDocument()
  })

  it('conserve un échec de sauvegarde survenu hors de l’onglet et permet de réessayer', async () => {
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'À conserver' } })
    const pending = deferred<SongDetail>()
    vi.mocked(api.songs.save).mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    view.unmount()
    await act(async () => pending.reject(new Error('disk full')))
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('Tes modifications sont conservées')
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('À conserver')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('textbox', { name: 'Titre du chant' })).not.toBeInTheDocument()
  })

  it('empêche d’écraser une version modifiée entre deux onglets et propose une copie', async () => {
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Mon brouillon' } })
    view.unmount()
    const external = { ...first, title: 'Version modifiée dans la bibliothèque' }
    vi.mocked(api.songs.get).mockResolvedValue(external)
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Ce chant a été modifié ou supprimé')
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('Mon brouillon')
    vi.mocked(api.songs.create).mockResolvedValue({ ...first, id: 4, title: 'Mon brouillon', sections: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer une copie' }))
    await flush()
    expect(api.songs.save).toHaveBeenCalledTimes(1)
    expect(api.songs.save).toHaveBeenCalledWith({ ...first, id: 4, title: 'Mon brouillon' })
    expect(api.songs.remove).not.toHaveBeenCalled()
    expect(external.title).toBe('Version modifiée dans la bibliothèque')
  })

  it('ne recrée pas silencieusement un chant supprimé pendant l’édition', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Brouillon du chant supprimé' } })
    vi.mocked(api.songs.get).mockResolvedValueOnce(null)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).not.toHaveBeenCalled()
    expect(api.songs.create).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Enregistrer une copie' })).toBeInTheDocument()
  })

  it('protège aussi une modification externe des paroles sans changement de titre', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Paroles du chant' }), { target: { value: 'Mes nouvelles paroles' } })
    vi.mocked(api.songs.get).mockResolvedValueOnce({
      ...first, sections: [{ ...first.sections[0], lyrics: 'Paroles enregistrées ailleurs' }]
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.save).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'Paroles du chant' })).toHaveValue('Mes nouvelles paroles')
    expect(screen.getByRole('alert')).toHaveTextContent('Ton brouillon est conservé')
  })

  it('réessaie la même copie si son écriture échoue sans créer plusieurs chants', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre du chant' }), { target: { value: 'Copie à garder' } })
    vi.mocked(api.songs.get).mockResolvedValueOnce(null)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    const copy = { ...first, id: 4, title: 'Copie à garder', sections: [] }
    vi.mocked(api.songs.create).mockResolvedValue(copy)
    vi.mocked(api.songs.save).mockRejectedValueOnce(new Error('disk full'))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer une copie' }))
    await flush()
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('Copie à garder')
    vi.mocked(api.songs.get).mockResolvedValueOnce(copy)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await flush()
    expect(api.songs.create).toHaveBeenCalledTimes(1)
    expect(api.songs.save).toHaveBeenLastCalledWith({ ...first, id: 4, title: 'Copie à garder' })
  })

  it('retrouve la création terminée après avoir quitté l’onglet', async () => {
    const pending = deferred<SongDetail>()
    vi.mocked(api.songs.create).mockReturnValueOnce(pending.promise)
    const view = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau chant' }))
    view.unmount()
    await open()
    expect(screen.getByRole('button', { name: 'Nouveau chant' })).toBeDisabled()
    await act(async () => pending.resolve({ ...first, id: 4, title: 'Nouveau chant', sections: [] }))
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toHaveValue('Nouveau chant')
    expect(screen.getByRole('textbox', { name: 'Titre du chant' })).toBeEnabled()
    expect(api.songs.create).toHaveBeenCalledTimes(1)
  })
})

describe('ChantsScreen — recueils', () => {
  it('attend la lecture des appartenances et ignore celles d’un ancien chant', async () => {
    vi.mocked(api.collections.list).mockResolvedValue([{ id: 4, name: 'Dimanche', count: 1 }])
    const old = deferred<number[]>()
    const current = deferred<number[]>()
    vi.mocked(api.songs.collections).mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    await open()
    expect(screen.getByRole('button', { name: 'Dimanche' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: second.title }))
    await flush()
    await act(async () => current.resolve([]))
    await act(async () => old.resolve([4]))
    expect(screen.getByRole('button', { name: 'Dimanche' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Dimanche' })).toBeEnabled()
  })

  it('ne marque pas un recueil comme ajouté si l’enregistrement a échoué', async () => {
    vi.mocked(api.collections.list).mockResolvedValue([{ id: 4, name: 'Dimanche', count: 1 }])
    vi.mocked(api.songs.setCollections).mockRejectedValueOnce(new Error('offline'))
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Dimanche' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Dimanche' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de modifier les recueils')
  })

  it('expose un bouton natif pour ouvrir un recueil et affiche son chargement', async () => {
    vi.mocked(api.collections.list).mockResolvedValue([{ id: 4, name: 'Dimanche', count: 1 }])
    const pending = deferred<Song[]>()
    vi.mocked(api.collections.songs).mockReturnValueOnce(pending.promise)
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Parcourir' }))
    const collection = screen.getByRole('button', { name: 'Dimanche', expanded: false })
    expect(collection.tagName).toBe('BUTTON')
    fireEvent.click(collection)
    expect(collection).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Chargement du recueil…')).toBeInTheDocument()
    await act(async () => pending.resolve([second]))
    expect(within(collection.parentElement!.parentElement!).getByRole('button', { name: second.title })).toBeInTheDocument()
  })

  it('réordonne un recueil jusqu’en dernière position, à la souris comme au clavier', async () => {
    vi.mocked(api.collections.list).mockResolvedValue([{ id: 4, name: 'Dimanche', count: 3 }])
    vi.mocked(api.collections.songs).mockResolvedValue([first, second, third])
    vi.mocked(api.collections.reorder).mockResolvedValue(undefined)
    const { container } = render(<ChantsScreen stage={stage()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Parcourir' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dimanche', expanded: false }))
    await flush()
    const order = (): string[] => [...container.querySelectorAll('.row.sub')].map((row) => row.getAttribute('aria-label') ?? '')
    const dragOf = (songId: number): object => ({ dataTransfer: { getData: () => JSON.stringify({ songId, fromColl: 4 }) } })

    // Glissé sur le dernier chant en descendant : il passe après lui.
    fireEvent.drop(screen.getByRole('button', { name: third.title }), dragOf(first.id))
    await flush()
    expect(api.collections.reorder).toHaveBeenLastCalledWith(4, [second.id, third.id, first.id])
    expect(order()).toEqual([second.title, third.title, first.title])

    // Déposé sur l'en-tête de son propre recueil : il passe en fin de liste.
    fireEvent.drop(screen.getByRole('button', { name: 'Dimanche', expanded: true }).parentElement!, dragOf(second.id))
    await flush()
    expect(api.collections.reorder).toHaveBeenLastCalledWith(4, [third.id, first.id, second.id])

    // Alt+↓ descend d'un cran et rend le focus au chant déplacé une fois l'enregistrement terminé.
    const moved = screen.getByRole('button', { name: third.title })
    act(() => moved.focus())
    fireEvent.keyDown(moved, { key: 'ArrowDown', altKey: true })
    await flush()
    expect(api.collections.reorder).toHaveBeenLastCalledWith(4, [first.id, third.id, second.id])
    expect(order()).toEqual([first.title, third.title, second.title])
    expect(screen.getByRole('button', { name: third.title })).toHaveFocus()
    // Sans Alt, ni en bout de liste, rien n'est enregistré.
    fireEvent.keyDown(screen.getByRole('button', { name: second.title }), { key: 'ArrowDown' })
    fireEvent.keyDown(screen.getByRole('button', { name: second.title }), { key: 'ArrowDown', altKey: true })
    await flush()
    expect(api.collections.reorder).toHaveBeenCalledTimes(3)
  })
})


describe('ChantsScreen — interface anglaise', () => {
  it('traduit édition, confirmation et erreur sans modifier le contenu du chant', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<LangContext.Provider value="en"><ChantsScreen stage={stage()} /></LangContext.Provider>)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    expect(screen.getByRole('textbox', { name: 'Search songs' })).toBeInTheDocument()
    expect(screen.getByText('3 songs')).toBeInTheDocument()
    expect(screen.getByText('À toi la victoire')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to service plan' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('textbox', { name: 'Song title' })).toHaveValue(first.title)
    expect(screen.getByRole('textbox', { name: 'Song lyrics' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sections' }))
    expect(screen.getByRole('textbox', { name: 'Section 1 name' })).toHaveValue('Strophe 1')
    expect(screen.getByRole('textbox', { name: 'Section 1 lyrics' })).toHaveValue('À toi la victoire')
    fireEvent.click(screen.getByRole('button', { name: 'Delete song' }))
    expect(confirm).toHaveBeenCalledWith('Permanently delete “À toi la gloire” and its lyrics?')
    vi.mocked(api.songs.save).mockRejectedValueOnce(new Error('disk full'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to save the song. Your changes are preserved; retry.')
  })

  it('emploie la nouvelle langue pour les erreurs asynchrones après changement FR/EN', async () => {
    const controls = stage()
    const view = render(<LangContext.Provider value="fr"><ChantsScreen stage={controls} /></LangContext.Provider>)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    view.rerender(<LangContext.Provider value="en"><ChantsScreen stage={controls} /></LangContext.Provider>)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    vi.mocked(api.songs.get).mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: second.title }))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to open this song. Select it again to retry.')
    vi.mocked(api.songs.list).mockResolvedValueOnce([])
    fireEvent.change(screen.getByRole('textbox', { name: 'Search songs' }), { target: { value: 'missing' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    expect(screen.getByText('No songs found for “missing”.')).toBeInTheDocument()
  })

  it('traduit le changement de déroulé survenu pendant un ajout au lieu d’afficher le code brut', async () => {
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('service-changed'))
    render(<LangContext.Provider value="en"><ChantsScreen stage={stage()} /></LangContext.Provider>)
    await act(async () => { await vi.advanceTimersByTimeAsync(150) })
    fireEvent.click(screen.getByRole('button', { name: 'Add to service plan' }))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('The current service plan has changed.')
    expect(screen.getByRole('alert')).not.toHaveTextContent('service-changed')
  })
})

describe('ChantsScreen — import OpenLyrics', () => {
  const importButton = (): HTMLElement => screen.getByRole('button', { name: 'Importer (OpenLyrics)' })

  it('ne signale rien quand l’opérateur annule la boîte de dialogue', async () => {
    await open()
    vi.mocked(api.songs.importFile).mockResolvedValueOnce(null)
    fireEvent.click(importButton())
    await flush()
    expect(api.songs.importFile).toHaveBeenCalledOnce()
    expect(document.querySelector('.flashline')).toBeNull()
    expect(screen.queryByText(/Import annulé/)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('affiche en rouge l’échec d’un fichier non reconnu avec le détail français du main', async () => {
    await open()
    vi.mocked(api.songs.importFile).mockRejectedValueOnce(new Error('Fichier OpenLyrics non reconnu : aucun chant (titre ou couplet) trouvé.'))
    fireEvent.click(importButton())
    await flush()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Impossible d’importer le chant. Vérifie le fichier OpenLyrics et réessaie.')
    expect(alert).toHaveTextContent('(Fichier OpenLyrics non reconnu : aucun chant (titre ou couplet) trouvé.)')
    expect(screen.queryByText(/Import annulé/)).not.toBeInTheDocument()
  })

  it('sélectionne et confirme un chant importé', async () => {
    await open()
    const imported: SongDetail = { ...second, id: 9, title: 'Grâce infinie' }
    vi.mocked(api.songs.importFile).mockResolvedValueOnce(imported)
    fireEvent.click(importButton())
    await flush()
    expect(screen.getByText('Chant importé : Grâce infinie')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
