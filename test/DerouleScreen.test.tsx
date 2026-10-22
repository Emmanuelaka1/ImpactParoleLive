// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DerouleDocument, DerouleItem, DerouleLibrary } from '@shared/types'
import type { Stage } from '@/operator/stage'

const { current, document, library, selectService, duplicateService, saveTemplate, createFromTemplate, removeTemplate, save, mediaList, setBackground } = vi.hoisted(() => ({
  current: vi.fn(), document: vi.fn(), library: vi.fn(), selectService: vi.fn(), duplicateService: vi.fn(), saveTemplate: vi.fn(), createFromTemplate: vi.fn(), removeTemplate: vi.fn(),
  save: vi.fn(), mediaList: vi.fn(), setBackground: vi.fn()
}))
vi.mock('@/lib/api', () => ({
  api: { deroule: { current, document, library, selectService, duplicateService, saveTemplate, createFromTemplate, removeTemplate, save }, media: { list: mediaList }, projection: { setBackground } }
}))

import { LangContext } from '@/lib/i18n'
import DerouleScreen, { UNDO_DELAY_MS } from '@/operator/screens/DerouleScreen'
import { recordAnnouncements } from './liveRegion'

const items: DerouleItem[] = [
  { id: 1, order: 1, type: 'verse', label: 'Jean 3:16', payload: { kind: 'verse', reference: 'Jean 3:16', text: 'Car Dieu a tant aimé le monde.' } },
  { id: 2, order: 2, type: 'song', label: 'Grâce infinie', payload: { kind: 'song', title: 'Grâce infinie', text: 'Grâce infinie de notre Dieu.' } }
]
const makeStage = (): Stage => ({ go: vi.fn(), preview: vi.fn(), loadForEdit: vi.fn() })
const initialLibrary: DerouleLibrary = {
  currentServiceId: 1,
  services: [
    { id: 1, title: 'Culte du dimanche', date: '2026-10-19', itemCount: 2 },
    { id: 2, title: 'Réunion de prière', date: '2026-10-20', itemCount: 1 }
  ],
  templates: []
}
const secondDocument: DerouleDocument = {
  id: 2, title: 'Réunion de prière', date: '2026-10-20',
  items: [{ id: 1, order: 1, type: 'announcement', label: 'Prière du soir' }]
}
const renderScreen = (stage = makeStage(), onServiceChange = vi.fn()): ReturnType<typeof render> => render(
  <DerouleScreen stage={stage} perPage="auto" onPerPageChange={vi.fn()} onServiceChange={onServiceChange} />
)
const row = (label: string): HTMLElement => screen.getByRole('button', { name: `Projeter ${label}` }).closest('.drow') as HTMLElement

beforeEach(() => {
  vi.resetAllMocks()
  current.mockResolvedValue(items)
  document.mockImplementation(async () => ({ id: 1, title: 'Culte du dimanche', date: '2026-10-19', items: await current() }))
  library.mockResolvedValue(initialLibrary)
  selectService.mockResolvedValue(secondDocument)
  save.mockResolvedValue(undefined)
  mediaList.mockResolvedValue([])
  setBackground.mockResolvedValue(undefined)
})

describe('Déroulé — sélection, projection et clavier', () => {
  it('garde le direct sur le contenu projeté lors du choix et de l’aperçu d’un autre élément', async () => {
    const stage = makeStage()
    renderScreen(stage)
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Jean 3:16' }))
    fireEvent.contextMenu(row('Grâce infinie'), { clientX: 50, clientY: 100 })
    expect(within(row('Jean 3:16')).getByText('En direct')).toBeInTheDocument()
    expect(within(row('Grâce infinie')).queryByText('En direct')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Aperçu' }))
    expect(stage.preview).toHaveBeenCalledWith(expect.objectContaining({ title: 'Grâce infinie' }), items[1].payload)
    expect(stage.go).toHaveBeenCalledTimes(1)
    expect(within(row('Jean 3:16')).getByText('En direct')).toBeInTheDocument()
    expect(within(row('Grâce infinie')).getByText('À suivre')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    expect(stage.go).toHaveBeenLastCalledWith(items[1].payload, expect.objectContaining({ title: 'Grâce infinie' }))
    expect(within(row('Grâce infinie')).getByText('En direct')).toBeInTheDocument()
  })

  it('donne un aperçu directement depuis la ligne sans déclencher de projection', async () => {
    const stage = makeStage()
    renderScreen(stage)
    fireEvent.click(await screen.findByRole('button', { name: 'Aperçu Jean 3:16' }))
    expect(stage.preview).toHaveBeenCalledTimes(1)
    expect(stage.go).not.toHaveBeenCalled()
    expect(screen.queryByText('En direct')).not.toBeInTheDocument()
  })

  it('navigue et réordonne au clavier sans projeter, puis rend le focus après le menu', async () => {
    const stage = makeStage()
    renderScreen(stage)
    const first = await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    const second = screen.getByRole('button', { name: 'Projeter Grâce infinie' })
    act(() => first.focus())
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(second).toHaveFocus()
    expect(stage.go).not.toHaveBeenCalled()
    fireEvent.keyDown(second, { key: 'ArrowUp', altKey: true })
    await waitFor(() => expect(save).toHaveBeenCalledWith([
      { ...items[1], order: 1 }, { ...items[0], order: 2 }
    ], 1))
    await waitFor(() => expect(within(row('Grâce infinie')).getByRole('button', { name: 'Monter' })).toBeDisabled())
    expect(second).toHaveFocus()

    fireEvent.keyDown(second, { key: 'F10', shiftKey: true })
    expect(screen.getByRole('menuitem', { name: 'Aperçu' })).toHaveFocus()
    fireEvent.keyDown(window.document.activeElement as HTMLElement, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Projeter' })).toHaveFocus()
    fireEvent.keyDown(window.document.activeElement as HTMLElement, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(second).toHaveFocus()
    expect(stage.go).not.toHaveBeenCalled()
  })

  it('ignore le défilement déjà terminé à l’ouverture du menu, mais le ferme sur un nouveau mouvement', async () => {
    renderScreen()
    const trigger = await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    const list = trigger.closest('.dlist') as HTMLElement
    list.scrollTop = 100
    fireEvent.contextMenu(row('Grâce infinie'), { clientX: 50, clientY: 100 })
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.scroll(list)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    list.scrollTop = 140
    fireEvent.scroll(list)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('désactive la duplication après suppression de la sélection', async () => {
    renderScreen()
    const selected = await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    act(() => selected.focus())
    expect(screen.getByRole('button', { name: 'Dupliquer' })).toBeEnabled()
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Projeter Jean 3:16' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Dupliquer' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dupliquer' })).toHaveAttribute('title', 'Sélectionne un élément pour le dupliquer')
    expect(save).toHaveBeenCalledWith([{ ...items[1], order: 1 }], 1)
  })

  it('annule une suppression dans la liste courante sans écraser un ajout fait entre-temps', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    const trash = within(row('Grâce infinie')).getByRole('button', { name: 'Supprimer' })
    expect(trash).toHaveAttribute('title', 'Supprimer')
    fireEvent.click(trash)
    expect(await screen.findByText('« Grâce infinie » retiré du déroulé.', { selector: '.deroule-undo span' })).toBeInTheDocument()
    // L'ajout reprend l'identifiant libéré (2) : l'élément restauré en reçoit un nouveau.
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un élément' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(save).toHaveBeenLastCalledWith([
      { ...items[0], order: 1 },
      { ...items[1], id: 3, order: 2 },
      { id: 2, order: 3, type: 'verse', label: 'Nouveau verset' }
    ], 1))
    expect(await screen.findByRole('button', { name: 'Projeter Grâce infinie' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()
  })

  it('oublie l’annulation d’une suppression quand un autre déroulé est ouvert', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByRole('button', { name: 'Annuler' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Déroulé courant' }), { target: { value: '2' } })
    expect(await screen.findByRole('button', { name: 'Projeter Prière du soir' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('garde l’annulation proposée si la réinsertion échoue', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Supprimer' }))
    const undo = await screen.findByRole('button', { name: 'Annuler' })
    save.mockRejectedValueOnce(new Error('disk full'))
    fireEvent.click(undo)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible d’enregistrer les modifications')
    // Nouvel essai possible : l'élément supprimé n'est pas perdu.
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(save).toHaveBeenLastCalledWith([{ ...items[0], order: 1 }, { ...items[1], order: 2 }], 1))
    expect(await screen.findByRole('button', { name: 'Projeter Jean 3:16' })).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(3)
  })
})

describe('Déroulé — annulation d’une suppression de l’élément en direct', () => {
  const threeItems: DerouleItem[] = [
    ...items,
    { id: 3, order: 3, type: 'announcement', label: 'Annonces de la semaine' }
  ]
  const remove = (label: string): void => { fireEvent.click(within(row(label)).getByRole('button', { name: 'Supprimer' })) }

  beforeEach(() => {
    current.mockResolvedValue(threeItems)
  })

  it('rétablit le badge EN DIRECT sur l’élément restauré et le marqueur « À suivre » sur son suivant', async () => {
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Grâce infinie' }))
    expect(within(row('Grâce infinie')).getByText('En direct')).toBeInTheDocument()
    expect(within(row('Annonces de la semaine')).getByText('À suivre')).toBeInTheDocument()

    remove('Grâce infinie')
    expect(await screen.findByText('« Grâce infinie » retiré du déroulé.', { selector: '.deroule-undo span' })).toBeInTheDocument()
    // Plus rien n'est en direct dans la liste : le marqueur retombe sur le premier élément.
    expect(screen.queryByText('En direct')).not.toBeInTheDocument()
    expect(within(row('Jean 3:16')).getByText('À suivre')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(within(row('Grâce infinie')).getByText('En direct')).toBeInTheDocument())
    expect(screen.getAllByText('En direct')).toHaveLength(1)
    expect(within(row('Annonces de la semaine')).getByText('À suivre')).toBeInTheDocument()
    expect(within(row('Jean 3:16')).queryByText('À suivre')).not.toBeInTheDocument()
    expect(screen.getAllByText('À suivre')).toHaveLength(1)
  })

  it('rend aussi à l’élément restauré sa sélection, pour que « Projeter » le reprenne', async () => {
    const stage = makeStage()
    renderScreen(stage)
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Grâce infinie' }))
    remove('Grâce infinie')
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(row('Grâce infinie')).toHaveClass('on'))
    expect(row('Jean 3:16')).not.toHaveClass('on')

    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    expect(stage.go).toHaveBeenLastCalledWith(items[1].payload, expect.objectContaining({ title: 'Grâce infinie' }))
  })

  it('ne reprend pas l’état EN DIRECT à un autre élément projeté entre-temps', async () => {
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Grâce infinie' }))
    remove('Grâce infinie')
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Jean 3:16' }))
    expect(within(row('Jean 3:16')).getByText('En direct')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Projeter Grâce infinie' })).toBeInTheDocument())
    expect(within(row('Jean 3:16')).getByText('En direct')).toBeInTheDocument()
    expect(within(row('Grâce infinie')).queryByText('En direct')).not.toBeInTheDocument()
    expect(screen.getAllByText('En direct')).toHaveLength(1)
    expect(within(row('Grâce infinie')).getByText('À suivre')).toBeInTheDocument()
  })

  it('ne rend pas l’état EN DIRECT à un élément qui n’était pas projeté avant sa suppression', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Annonces de la semaine' })
    remove('Annonces de la semaine')
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Projeter Annonces de la semaine' })).toBeInTheDocument())
    expect(screen.queryByText('En direct')).not.toBeInTheDocument()
    expect(within(row('Jean 3:16')).getByText('À suivre')).toBeInTheDocument()
    expect(screen.getAllByText('À suivre')).toHaveLength(1)
  })
})

describe('Déroulé — suppression au clavier et annulation accessible', () => {
  const threeItems: DerouleItem[] = [
    ...items,
    { id: 3, order: 3, type: 'announcement', label: 'Annonces de la semaine' }
  ]
  const trash = (label: string): HTMLElement => within(row(label)).getByRole('button', { name: 'Supprimer' })
  /** Le bouton « Supprimer » prend le focus puis est activé, comme avec Entrée. */
  const removeWithKeyboard = (label: string): void => {
    const button = trash(label)
    act(() => button.focus())
    fireEvent.click(button)
  }
  const liveRegion = (): HTMLElement => window.document.querySelector('.deroule-undo-live') as HTMLElement

  beforeEach(() => {
    current.mockResolvedValue(threeItems)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('place le focus sur la ligne suivante sans la sélectionner ni projeter', async () => {
    const stage = makeStage()
    renderScreen(stage)
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    removeWithKeyboard('Grâce infinie')
    await waitFor(() => expect(trash('Annonces de la semaine')).toHaveFocus())
    expect(row('Annonces de la semaine')).not.toHaveClass('on')
    expect(stage.go).not.toHaveBeenCalled()
  })

  it('place le focus sur la ligne précédente après la suppression de la dernière', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Annonces de la semaine' })
    removeWithKeyboard('Annonces de la semaine')
    await waitFor(() => expect(trash('Grâce infinie')).toHaveFocus())
  })

  it('place le focus sur « Ajouter » quand la liste devient vide', async () => {
    current.mockResolvedValue([items[0]])
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    removeWithKeyboard('Jean 3:16')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toHaveFocus())
  })

  it('garde le focus après une suppression depuis le menu contextuel', async () => {
    renderScreen()
    const lab = await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    act(() => lab.focus())
    fireEvent.keyDown(lab, { key: 'F10', shiftKey: true })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }))
    await waitFor(() => expect(trash('Grâce infinie')).toHaveFocus())
  })

  it('annonce la suppression dans une région live montée avant elle', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    const region = liveRegion()
    expect(region).toHaveAttribute('role', 'status')
    expect(region).toBeEmptyDOMElement()
    const recorder = recordAnnouncements(region)
    removeWithKeyboard('Grâce infinie')
    await waitFor(() => expect(region).toHaveTextContent('« Grâce infinie » retiré du déroulé.'))
    expect(liveRegion()).toBe(region)
    expect(await screen.findByRole('button', { name: 'Annuler' })).toBeInTheDocument()
    recorder.stop()
    expect(recorder.announcements).toEqual(['« Grâce infinie » retiré du déroulé.'])
  })

  it('n’annonce pas de nouveau la suppression après un déplacement fait pendant le délai d’annulation', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    const recorder = recordAnnouncements(liveRegion())
    fireEvent.click(trash('Jean 3:16'))
    await screen.findByRole('button', { name: 'Annuler' })

    // Bouton « Descendre », puis Alt+Flèche bas : le bandeau est masqué pendant chaque enregistrement.
    fireEvent.click(within(row('Grâce infinie')).getByRole('button', { name: 'Descendre' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled())
    const lab = screen.getByRole('button', { name: 'Projeter Grâce infinie' })
    fireEvent.keyDown(lab, { key: 'ArrowUp', altKey: true })
    await waitFor(() => expect(save).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled())
    recorder.stop()

    expect(recorder.announcements).toEqual(['« Jean 3:16 » retiré du déroulé.'])
  })

  it('annonce chaque nouvelle suppression, même d’un élément au libellé identique', async () => {
    current.mockResolvedValue([...threeItems, { id: 4, order: 4, type: 'announcement', label: 'Annonces de la semaine' }])
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    const region = liveRegion()
    const removeFirstAnnouncement = (): void => {
      const lab = screen.getAllByRole('button', { name: 'Projeter Annonces de la semaine' })[0]
      fireEvent.click(within(lab.closest('.drow') as HTMLElement).getByRole('button', { name: 'Supprimer' }))
    }
    removeFirstAnnouncement()
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled())
    const first = region.firstElementChild
    expect(first).toHaveTextContent('« Annonces de la semaine » retiré du déroulé.')
    // Un texte identique laissé en place ne serait pas annoncé : le nœud doit être remplacé.
    const added: Node[] = []
    const observer = new MutationObserver((records) => records.forEach((record) => added.push(...Array.from(record.addedNodes))))
    observer.observe(region, { childList: true, subtree: true })
    removeFirstAnnouncement()
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled())
    observer.disconnect()
    expect(region.firstElementChild).not.toBe(first)
    expect(region).toHaveTextContent('« Annonces de la semaine » retiré du déroulé.')
    expect(added).toHaveLength(1)
  })

  it('rend le focus à « Annuler » si l’annulation au clavier échoue, pour qu’Entrée ne projette pas', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    removeWithKeyboard('Grâce infinie')
    const undo = await screen.findByRole('button', { name: 'Annuler' })
    act(() => undo.focus())
    save.mockRejectedValueOnce(new Error('database is locked'))
    fireEvent.click(undo)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible d’enregistrer les modifications')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus())
    expect(window.document.activeElement).not.toBe(window.document.body)
  })

  it('suspend le délai d’annulation tant que le bandeau a le focus ou le survol', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    removeWithKeyboard('Grâce infinie')
    const undo = await screen.findByRole('button', { name: 'Annuler' })
    act(() => undo.focus())
    act(() => { vi.advanceTimersByTime(UNDO_DELAY_MS * 2) })
    expect(undo).toBeInTheDocument()
    expect(undo).toHaveFocus()

    // Le survol prend le relais quand le focus s'en va.
    const banner = undo.closest('.deroule-undo') as HTMLElement
    fireEvent.mouseEnter(banner)
    act(() => trash('Jean 3:16').focus())
    act(() => { vi.advanceTimersByTime(UNDO_DELAY_MS * 2) })
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeInTheDocument()

    // Ni focus ni survol : le délai repart en entier, puis le bandeau disparaît.
    fireEvent.mouseLeave(banner)
    act(() => { vi.advanceTimersByTime(UNDO_DELAY_MS - 100) })
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(200) })
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()
  })

  it('fait disparaître le bandeau après le délai sans focus ni survol', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    removeWithKeyboard('Grâce infinie')
    await screen.findByRole('button', { name: 'Annuler' })
    act(() => { vi.advanceTimersByTime(UNDO_DELAY_MS + 10) })
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()
    expect(liveRegion()).toBeEmptyDOMElement()
  })

  it('annule la suppression avec Ctrl+Z tant que le bandeau est visible', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    removeWithKeyboard('Grâce infinie')
    await waitFor(() => expect(trash('Annonces de la semaine')).toHaveFocus())
    await screen.findByRole('button', { name: 'Annuler' })
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })
    act(() => { window.document.activeElement?.dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(true)
    await waitFor(() => expect(save).toHaveBeenLastCalledWith([
      { ...threeItems[0], order: 1 }, { ...threeItems[1], order: 2 }, { ...threeItems[2], order: 3 }
    ], 1))
    expect(await screen.findByRole('button', { name: 'Projeter Grâce infinie' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()

    // Bandeau parti : Ctrl+Z n'a plus d'effet.
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('laisse Ctrl+Z aux champs de saisie', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    removeWithKeyboard('Grâce infinie')
    await screen.findByRole('button', { name: 'Annuler' })
    fireEvent.click(screen.getByRole('button', { name: /^Modèles/ }))
    const field = screen.getByRole('textbox', { name: 'Nom du modèle' })
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true })
    expect(save).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeInTheDocument()
  })

  it('rend le focus à l’élément restauré après « Annuler » au clavier', async () => {
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Grâce infinie' })
    removeWithKeyboard('Grâce infinie')
    const undo = await screen.findByRole('button', { name: 'Annuler' })
    act(() => undo.focus())
    fireEvent.click(undo)
    await waitFor(() => expect(trash('Grâce infinie')).toHaveFocus())
    expect(row('Grâce infinie')).not.toHaveClass('on')
  })
})

describe('Déroulé — persistance et erreurs', () => {
  it('bloque les mutations avant le chargement et permet de réessayer après un échec', async () => {
    let failLoad!: (error: Error) => void
    current.mockReturnValueOnce(new Promise<DerouleItem[]>((_resolve, reject) => { failLoad = reject }))
    renderScreen()
    expect(screen.getByText('Chargement du déroulé…', { selector: '[role=status]' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Projeter' })).toBeDisabled()
    await waitFor(() => expect(current).toHaveBeenCalled())
    await act(async () => failLoad(new Error('database unavailable')))
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de charger le déroulé')
    expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('button', { name: 'Projeter Jean 3:16' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeEnabled())
  })

  it('conserve le déroulé et la sélection si l’enregistrement échoue', async () => {
    save.mockRejectedValueOnce(new Error('disk full'))
    renderScreen()
    const selected = await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    act(() => selected.focus())
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Le déroulé précédent est conservé')
    expect(screen.getByRole('button', { name: 'Projeter Jean 3:16' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dupliquer' })).toBeEnabled()
  })

  it('attend la sauvegarde avant de modifier la liste et interdit les écritures concurrentes', async () => {
    let finishSave!: () => void
    save.mockReturnValueOnce(new Promise<void>((resolve) => { finishSave = resolve }))
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Descendre' }))
    expect(screen.getByText('Enregistrement…', { selector: '[role=status]' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un élément' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(within(row('Jean 3:16')).getByText('1')).toBeInTheDocument()
    await act(async () => finishSave())
    expect(within(row('Jean 3:16')).getByText('2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeEnabled()
  })

  it('ne change pas le fond en direct lorsqu’un autre élément est seulement prévisualisé', async () => {
    mediaList.mockResolvedValue([{ id: 9, type: 'image', src: 'media://fond', title: 'Ciel', category: 'Fonds', color: '#000' }])
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Jean 3:16' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aperçu Grâce infinie' }))
    fireEvent.click(within(row('Grâce infinie')).getByRole('button', { name: 'Fond de projection' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ciel' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith([
      items[0], { ...items[1], background: { src: 'media://fond', mediaType: 'image', scrim: 0.45 } }
    ], 1))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ciel' })).not.toBeInTheDocument())
    expect(setBackground).not.toHaveBeenCalled()
  })

  it('ne monte aucun lecteur vidéo dans le choix du fond', async () => {
    mediaList.mockResolvedValue([
      { id: 9, type: 'video', src: 'media://m/9', poster: 'media://poster/9', title: 'Boucle', category: 'Fonds', color: '#000' },
      { id: 10, type: 'video', src: 'media://m/10', title: 'Sans vignette', category: 'Fonds', color: '#000' }
    ])
    const { container } = renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Fond de projection' }))
    expect(await screen.findByRole('button', { name: 'Boucle' })).toBeInTheDocument()
    expect(container.querySelector('.bgrow video')).toBeNull()
    expect(within(screen.getByRole('button', { name: 'Boucle' })).getByRole('img')).toHaveAttribute('src', 'media://poster/9')
    expect(screen.getByRole('button', { name: 'Sans vignette' }).querySelector('.ti-video')).not.toBeNull()
  })

  it('ne remplace pas le fond d’un nouvel élément projeté pendant une sauvegarde', async () => {
    let finishSave!: () => void
    save.mockReturnValueOnce(new Promise<void>((resolve) => { finishSave = resolve }))
    mediaList.mockResolvedValue([{ id: 9, type: 'image', src: 'media://fond', title: 'Ciel', category: 'Fonds', color: '#000' }])
    renderScreen()
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Jean 3:16' }))
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Fond de projection' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ciel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter Grâce infinie' }))
    await act(async () => finishSave())
    expect(within(row('Grâce infinie')).getByText('En direct')).toBeInTheDocument()
    expect(setBackground).not.toHaveBeenCalled()
  })
})

describe('Déroulé — bibliothèque et modèles', () => {
  it('ouvre un autre déroulé et réinitialise les commandes locales sans modifier la projection', async () => {
    const stage = makeStage()
    const onServiceChange = vi.fn()
    renderScreen(stage, onServiceChange)
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter Jean 3:16' }))
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: "Éditer l'emphase" }))
    expect(stage.loadForEdit).toHaveBeenCalledWith(items[0].payload, 1)
    fireEvent.change(screen.getByRole('combobox', { name: 'Déroulé courant' }), { target: { value: '2' } })
    expect(await screen.findByRole('button', { name: 'Projeter Prière du soir' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Déroulé courant' })).toHaveValue('2')
    expect(screen.queryByText('En direct')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dupliquer' })).toBeDisabled()
    expect(stage.go).toHaveBeenCalledTimes(1)
    expect(setBackground).not.toHaveBeenCalled()
    expect(onServiceChange).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
  })

  it('duplique tout le déroulé dans une copie nommée et garde l’original accessible', async () => {
    const copied: DerouleDocument = { id: 3, title: 'Culte du 26 octobre', date: '2026-10-19', items }
    duplicateService.mockImplementation(async () => {
      library.mockResolvedValue({ ...initialLibrary, currentServiceId: 3, services: [...initialLibrary.services, { ...copied, itemCount: 2 }] })
      return copied
    })
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(screen.getByRole('button', { name: 'Dupliquer le déroulé' }))
    const form = screen.getByRole('form', { name: 'Dupliquer le déroulé' })
    fireEvent.change(within(form).getByRole('textbox', { name: 'Nom du nouveau déroulé' }), { target: { value: '  Culte du 26 octobre  ' } })
    fireEvent.submit(form)
    await waitFor(() => expect(duplicateService).toHaveBeenCalledWith('Culte du 26 octobre'))
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Déroulé courant' })).toHaveValue('3'))
    expect(screen.getByRole('option', { name: /Culte du dimanche/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Culte du 26 octobre/ })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Dupliquer le déroulé' })).not.toBeInTheDocument()
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith([{ ...items[1], order: 1 }], 3))
  })

  it('enregistre un modèle puis crée un nouveau déroulé nommé depuis ce modèle', async () => {
    const template = { id: 8, name: 'Culte habituel', itemCount: 2 }
    saveTemplate.mockResolvedValue(template)
    createFromTemplate.mockResolvedValue({ id: 4, title: 'Culte de Noël', date: '2026-10-19', items })
    const stage = makeStage()
    renderScreen(stage)
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(screen.getByRole('button', { name: /^Modèles/ }))
    expect(screen.getByText(/Aucun modèle enregistré/)).toBeInTheDocument()
    const saveForm = screen.getByRole('form', { name: 'Enregistrer comme modèle' })
    fireEvent.change(within(saveForm).getByRole('textbox', { name: 'Nom du modèle' }), { target: { value: '  Culte habituel  ' } })
    fireEvent.submit(saveForm)
    await waitFor(() => expect(saveTemplate).toHaveBeenCalledWith('Culte habituel'))
    expect(await screen.findByText('Culte habituel', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom du modèle' })).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Créer depuis le modèle Culte habituel' }))
    const createForm = screen.getByRole('form', { name: 'Créer depuis le modèle' })
    fireEvent.change(within(createForm).getByRole('textbox', { name: 'Nom du nouveau déroulé' }), { target: { value: 'Culte de Noël' } })
    fireEvent.submit(createForm)
    await waitFor(() => expect(createFromTemplate).toHaveBeenCalledWith(8, 'Culte de Noël'))
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Déroulé courant' })).toHaveValue('4'))
    expect(screen.getByText('Culte habituel', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Culte du dimanche/ })).toBeInTheDocument()
    expect(stage.go).not.toHaveBeenCalled()
  })

  it('demande une confirmation locale et conserve le modèle si la suppression échoue', async () => {
    library.mockResolvedValue({ ...initialLibrary, templates: [{ id: 8, name: 'Culte habituel', itemCount: 2 }] })
    removeTemplate.mockRejectedValueOnce(new Error('disk locked')).mockResolvedValueOnce(undefined)
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(screen.getByRole('button', { name: /^Modèles/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le modèle Culte habituel' }))
    const confirm = screen.getByRole('group', { name: 'Confirmer la suppression du modèle' })
    expect(within(confirm).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    expect(removeTemplate).not.toHaveBeenCalled()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('group', { name: 'Confirmer la suppression du modèle' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le modèle Culte habituel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le modèle' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de supprimer le modèle')
    expect(screen.getByText('Culte habituel', { exact: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le modèle' }))
    await waitFor(() => expect(screen.queryByText('Culte habituel', { exact: true })).not.toBeInTheDocument())
    expect(removeTemplate).toHaveBeenCalledTimes(2)
    expect(save).not.toHaveBeenCalled()
  })

  it('garde le nom saisi et le déroulé d’origine après un échec de duplication', async () => {
    duplicateService.mockRejectedValue(new Error('disk full'))
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(screen.getByRole('button', { name: 'Dupliquer le déroulé' }))
    const form = screen.getByRole('form', { name: 'Dupliquer le déroulé' })
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: '  ' } })
    fireEvent.submit(form)
    expect(screen.getByRole('alert')).toHaveTextContent('entre 1 et 120 caractères')
    expect(duplicateService).not.toHaveBeenCalled()
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Prochain dimanche' } })
    fireEvent.submit(form)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de dupliquer le déroulé')
    expect(within(form).getByRole('textbox')).toHaveValue('Prochain dimanche')
    expect(screen.getByRole('combobox', { name: 'Déroulé courant' })).toHaveValue('1')
    expect(screen.getByRole('button', { name: 'Projeter Jean 3:16' })).toBeInTheDocument()
  })

  it('conserve le déroulé affiché et sa sélection lorsque l’ouverture échoue', async () => {
    selectService.mockRejectedValue(new Error('missing service'))
    const onServiceChange = vi.fn()
    renderScreen(makeStage(), onServiceChange)
    const selected = await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    act(() => selected.focus())
    fireEvent.change(screen.getByRole('combobox', { name: 'Déroulé courant' }), { target: { value: '2' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible d’ouvrir ce déroulé')
    expect(screen.getByRole('combobox', { name: 'Déroulé courant' })).toHaveValue('1')
    expect(selected).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dupliquer' })).toBeEnabled()
    expect(onServiceChange).not.toHaveBeenCalled()
  })

  it('préserve les noms saisis et la source lorsque l’enregistrement ou la création depuis un modèle échoue', async () => {
    const template = { id: 8, name: 'Culte habituel', itemCount: 2 }
    library.mockResolvedValue({ ...initialLibrary, templates: [template] })
    saveTemplate.mockRejectedValue(new Error('disk full'))
    createFromTemplate.mockRejectedValue(new Error('disk full'))
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(screen.getByRole('button', { name: /^Modèles/ }))
    const saveForm = screen.getByRole('form', { name: 'Enregistrer comme modèle' })
    fireEvent.change(within(saveForm).getByRole('textbox'), { target: { value: '  ' } })
    fireEvent.submit(saveForm)
    expect(screen.getByRole('alert')).toHaveTextContent('Le nom du modèle doit contenir entre 1 et 120 caractères')
    expect(saveTemplate).not.toHaveBeenCalled()
    fireEvent.change(within(saveForm).getByRole('textbox'), { target: { value: 'Nouveau modèle' } })
    fireEvent.submit(saveForm)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible d’enregistrer le modèle')
    expect(within(saveForm).getByRole('textbox')).toHaveValue('Nouveau modèle')
    fireEvent.click(screen.getByRole('button', { name: 'Créer depuis le modèle Culte habituel' }))
    const createForm = screen.getByRole('form', { name: 'Créer depuis le modèle' })
    fireEvent.change(within(createForm).getByRole('textbox'), { target: { value: 'Culte spécial' } })
    fireEvent.submit(createForm)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de créer le déroulé depuis ce modèle')
    expect(within(createForm).getByRole('textbox')).toHaveValue('Culte spécial')
    expect(screen.getByRole('combobox', { name: 'Déroulé courant' })).toHaveValue('1')
    expect(screen.getByText('Culte habituel', { exact: true })).toBeInTheDocument()
  })

  it('bloque le changement de service pendant une sauvegarde', async () => {
    let finishSave!: () => void
    save.mockReturnValueOnce(new Promise<void>((resolve) => { finishSave = resolve }))
    renderScreen()
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Descendre' }))
    const serviceSelect = screen.getByRole('combobox', { name: 'Déroulé courant' })
    expect(serviceSelect).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dupliquer le déroulé' })).toBeDisabled()
    fireEvent.change(serviceSelect, { target: { value: '2' } })
    expect(selectService).not.toHaveBeenCalled()
    await act(async () => finishSave())
    expect(serviceSelect).toBeEnabled()
    expect(serviceSelect).toHaveValue('1')
    expect(save).toHaveBeenCalledWith([{ ...items[1], order: 1 }, { ...items[0], order: 2 }], 1)
  })

  it('refuse d’écrire si le service actif a changé ailleurs, puis recharge sans perdre de données', async () => {
    const onServiceChange = vi.fn()
    renderScreen(makeStage(), onServiceChange)
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    library.mockResolvedValue({ ...initialLibrary, currentServiceId: 2 })
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Le déroulé courant a changé')
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Projeter Jean 3:16' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeDisabled()
    document.mockResolvedValue(secondDocument)
    fireEvent.click(screen.getByRole('button', { name: 'Recharger le déroulé' }))
    expect(await screen.findByRole('button', { name: 'Projeter Prière du soir' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeEnabled())
    expect(onServiceChange).toHaveBeenCalledTimes(1)
  })

  it('refuse un chargement dont le document et la bibliothèque appartiennent à deux services différents', async () => {
    library.mockResolvedValue({ ...initialLibrary, currentServiceId: 2 })
    renderScreen()
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger le déroulé')
    expect(screen.queryByRole('button', { name: 'Projeter Jean 3:16' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeDisabled()
    expect(save).not.toHaveBeenCalled()
  })

  it('sérialise un rechargement externe après une sauvegarde en cours', async () => {
    let finishSave!: () => void
    save.mockReturnValueOnce(new Promise<void>((resolve) => { finishSave = resolve }))
    const stage = makeStage()
    const props = { stage, perPage: 'auto' as const, onPerPageChange: vi.fn() }
    const view = render(<DerouleScreen {...props} refreshKey={0} />)
    await screen.findByRole('button', { name: 'Projeter Jean 3:16' })
    fireEvent.click(within(row('Jean 3:16')).getByRole('button', { name: 'Descendre' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    view.rerender(<DerouleScreen {...props} refreshKey={1} />)
    expect(document).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('combobox', { name: 'Déroulé courant' })).toBeDisabled()
    document.mockResolvedValue({ id: 1, title: 'Culte du dimanche', date: '2026-10-19', items: [{ ...items[0], label: 'Texte actualisé' }] })
    await act(async () => finishSave())
    expect(await screen.findByRole('button', { name: 'Projeter Texte actualisé' })).toBeInTheDocument()
    expect(document).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Projeter Grâce infinie' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter un élément' })).toBeEnabled())
  })
})


describe('Déroulé — interface anglaise', () => {
  it('traduit actions, menu et types tout en gardant les noms des contenus enregistrés', async () => {
    render(<LangContext.Provider value="en"><DerouleScreen stage={makeStage()} perPage="auto" onPerPageChange={vi.fn()} /></LangContext.Provider>)
    const first = await screen.findByRole('button', { name: 'Project Jean 3:16' })
    expect(screen.getByRole('button', { name: 'Duplicate service plan' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Item type to add' })).toHaveDisplayValue('New verse')
    expect(screen.getByRole('option', { name: 'Announcement' })).toBeInTheDocument()
    fireEvent.contextMenu(first.closest('.drow') as HTMLElement)
    expect(screen.getByRole('menu', { name: 'Actions for Jean 3:16' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Edit emphasis' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Preview' }))
    fireEvent.click(screen.getByRole('button', { name: /^Templates/ }))
    expect(screen.getByRole('textbox', { name: 'Template name' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save as template' })).toBeInTheDocument()
  })
})
