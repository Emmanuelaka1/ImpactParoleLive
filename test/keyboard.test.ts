// @vitest-environment jsdom
import { createElement } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { Stage } from '@/operator/stage'
import type { AppSettingsView, MediaItem } from '@shared/types'

vi.mock('@/operator/screens/BibleScreen', () => ({
  default: ({ stage }: { stage: Stage }) => createElement('div', null,
    createElement('button', {
      onClick: () => stage.go({
        kind: 'verse',
        reference: 'Jean 3:16-18 · LSG',
        text: 'Premier Deuxième Troisième',
        verses: [{ n: 16, text: 'Premier' }, { n: 17, text: 'Deuxième' }, { n: 18, text: 'Troisième' }]
      }, { title: 'Passage', text: 'Premier Deuxième Troisième' })
    }, 'Charger un passage'),
    createElement('button', {
      onClick: () => stage.preview({ title: 'Jean 3:16', text: 'Car Dieu' }, { kind: 'verse', reference: 'Jean 3:16', text: 'Car Dieu' })
    }, 'Préparer un verset'),
    // Contrôles natifs ou à rôle interactif qui ne sont pas des boutons : Entrée leur revient.
    createElement('details', null, createElement('summary', null, 'Modèles de description'), 'Contenu du volet'),
    createElement('div', { role: 'tab', tabIndex: 0 }, 'Onglet maison'),
    createElement('div', { role: 'listbox', tabIndex: 0, 'aria-label': 'Résultats' }, createElement('div', { role: 'option', 'aria-selected': true }, 'Jean 3:16'))
  )
}))

import { api } from '@/lib/api'
import App, { isNativeEnterTarget, isTextEntryEvent } from '../src/renderer/src/operator/App'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('raccourcis clavier globaux', () => {
  it.each(['input', 'textarea', 'select'])('laisse la saisie atteindre un élément %s', (tag) => {
    const element = document.createElement(tag)
    document.body.append(element)
    let detected = false
    element.addEventListener('keydown', (event) => { detected = isTextEntryEvent(event) })

    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true, composed: true }))

    expect(detected).toBe(true)
    element.remove()
  })

  it('laisse également la saisie atteindre un éditeur contenteditable', () => {
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    document.body.append(editor)
    let detected = false
    editor.addEventListener('keydown', (event) => { detected = isTextEntryEvent(event) })

    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, composed: true }))

    expect(detected).toBe(true)
    editor.remove()
  })
})

describe('Entrée sur un contrôle natif', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
  })

  it('reconnaît les contrôles qui gardent leur action pour Entrée', () => {
    const host = document.createElement('div')
    host.innerHTML = '<details><summary>Volet</summary></details><a href="#x">Lien</a><audio></audio><video></video>'
      + '<div role="tab">Onglet</div><div role="switch">Bascule</div><span role="button"><i>icône</i></span>'
      + '<div role="listbox" tabindex="0"><div role="option">Verset</div></div><div class="zone">Zone</div>'
    document.body.append(host)
    const at = (selector: string): Element => host.querySelector(selector) as Element
    for (const selector of ['summary', 'a', 'audio', 'video', '[role=tab]', '[role=switch]', '[role=button] i']) {
      expect(isNativeEnterTarget(at(selector)), selector).toBe(true)
    }
    // Une liste de versets (focus sur la liste) ou une zone neutre gardent « Entrée = Projeter ».
    for (const selector of ['[role=listbox]', '.zone']) expect(isNativeEnterTarget(at(selector)), selector).toBe(false)
    expect(isNativeEnterTarget(window)).toBe(false)
    host.remove()
  })

  it('n’envoie rien à la salle depuis un summary ou un onglet, et laisse leur action native', async () => {
    const show = vi.spyOn(api.projection, 'show').mockResolvedValue(true)
    await act(async () => { render(createElement(App)) })
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un verset' }))

    // fireEvent renvoie false si le raccourci a annulé l'événement (ce qui bloquerait l'ouverture du volet).
    expect(fireEvent.keyDown(screen.getByText('Modèles de description'), { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(screen.getByRole('tab', { name: 'Onglet maison' }), { key: 'Enter' })).toBe(true)
    expect(show).not.toHaveBeenCalled()

    // Hors contrôle (liste de versets), Entrée projette toujours l'aperçu.
    expect(fireEvent.keyDown(screen.getByRole('listbox', { name: 'Résultats' }), { key: 'Enter' })).toBe(false)
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ kind: 'verse', reference: 'Jean 3:16' }))
  })
})

describe('pagination clavier en direct', () => {
  beforeEach(() => {
    // Le stockage Node peut masquer celui de jsdom selon la version du runtime.
    vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
  })

  const startPagedProjection = async (): Promise<MockInstance<typeof api.projection.show>> => {
    const show = vi.spyOn(api.projection, 'show').mockResolvedValue(true)
    await act(async () => { render(createElement(App)) })
    fireEvent.change(screen.getByLabelText('Versets par page'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Charger un passage' }))
    // La page centrale permet de détecter une projection accidentelle dans les deux sens.
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ verses: [{ n: 17, text: 'Deuxième' }] }))
    show.mockClear()
    return show
  }

  it.each(['PageUp', 'PageDown'])('projette la page attendue avec %s seul', async (key) => {
    const show = await startPagedProjection()
    fireEvent.keyDown(window, { key })
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(expect.objectContaining({
      verses: [{ n: key === 'PageUp' ? 16 : 18, text: key === 'PageUp' ? 'Premier' : 'Troisième' }]
    }))
  })

  it.each(['ctrlKey', 'metaKey', 'altKey', 'isComposing'] as const)('ne modifie pas la projection pendant %s', async (guard) => {
    const show = await startPagedProjection()
    for (const key of ['PageUp', 'PageDown']) fireEvent.keyDown(window, { key, [guard]: true })
    expect(show).not.toHaveBeenCalled()
  })

  it('respecte un événement déjà consommé et la saisie dans un champ', async () => {
    const show = await startPagedProjection()
    for (const key of ['PageUp', 'PageDown']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      event.preventDefault()
      fireEvent(window, event)
      fireEvent.keyDown(screen.getByLabelText('Versets par page'), { key })
    }
    expect(show).not.toHaveBeenCalled()
  })
})

describe('actions rapides de la régie', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
  })

  const startApp = async (homeId: number | null = 2) => {
    const settings: AppSettingsView = {
      ...await api.settings.get(),
      appLanguage: 'fr',
      defaultProjectionBackgroundId: 1,
      defaultProjectionScrim: 0.75,
      defaultHomeBackgroundId: homeId,
      defaultHomeScrim: 0.3
    }
    const media: MediaItem[] = [
      { id: 1, title: 'Fond projection', type: 'image', category: 'Fonds', color: '#000', src: 'media://projection' },
      { id: 2, title: 'Fond accueil', type: 'image', category: 'Fonds', color: '#000', src: 'media://home' },
      { id: 3, title: 'Accueil vidéo', type: 'video', category: 'Fonds', color: '#000', src: 'media://home-video' }
    ]
    vi.spyOn(api.settings, 'get').mockResolvedValue(settings)
    const save = vi.spyOn(api.settings, 'save').mockImplementation(async (patch) => Object.assign(settings, patch))
    vi.spyOn(api.media, 'list').mockResolvedValue(media)
    vi.spyOn(api.projection, 'setBackground').mockResolvedValue(undefined)
    vi.spyOn(api.returnScreen, 'setBackground').mockResolvedValue(undefined)
    const show = vi.spyOn(api.projection, 'show').mockResolvedValue(true)
    await act(async () => { render(createElement(App)) })
    return { show, save }
  }

  it.each(['bouton', 'clavier'])('ouvre la Bible et les minuteurs sans interrompre la projection via %s', async (action) => {
    const { show } = await startApp()
    fireEvent.click(screen.getByRole('button', { name: 'Charger un passage' }))
    show.mockClear()

    fireEvent.keyDown(screen.getByLabelText('Versets par page'), { key: 'm' })
    fireEvent.keyDown(window, { key: 'm', ctrlKey: true })
    expect(screen.getByRole('heading', { level: 1, name: 'Bible' })).toBeInTheDocument()

    if (action === 'bouton') fireEvent.click(screen.getByRole('button', { name: 'Ouvrir les minuteurs' }))
    else fireEvent.keyDown(window, { key: 'm' })

    expect(await screen.findByRole('button', { name: 'Démarrer' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Minuteurs' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument()

    if (action === 'bouton') fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la Bible' }))
    else fireEvent.keyDown(window, { key: 'b' })

    expect(screen.getByRole('heading', { level: 1, name: 'Bible' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Charger un passage' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'v' })
    expect(show).not.toHaveBeenCalled()
  })

  it.each(['bouton', 'H'])('utilise le fond et le voile d’accueil sans texte via %s', async (action) => {
    const { show } = await startApp()

    if (action === 'bouton') fireEvent.click(screen.getByRole('button', { name: 'Accueil assemblée · sans texte' }))
    else fireEvent.keyDown(window, { key: 'h' })

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith({
      kind: 'home',
      background: { src: 'media://home', mediaType: 'image', scrim: 0.3 }
    })
  })

  it('reprend immédiatement les changements d’accueil et le retrait du fond sans redémarrage', async () => {
    const { show, save } = await startApp()
    fireEvent.click(screen.getByRole('button', { name: /^Projection$/ }))
    // The first lazy import is transformed on demand by Vitest. Allow the
    // instrumented full suite time to finish it, without delaying a ready screen.
    fireEvent.click(await screen.findByRole('button', { name: /^Accueil$/ }, { timeout: 5000 }))
    fireEvent.click(await screen.findByRole('button', { name: 'Accueil vidéo' }, { timeout: 5000 }))
    fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } })
    // Le voile n'est enregistré qu'à la fin du geste (relâchement), pas à chaque cran.
    fireEvent.pointerUp(screen.getByRole('slider'))

    expect(save).toHaveBeenLastCalledWith({ defaultHomeBackgroundId: 3, defaultHomeScrim: 0.2 })
    fireEvent.click(screen.getByText('Accueil assemblée · sans texte'))
    const tilePayload = show.mock.calls.at(-1)?.[0]
    expect(tilePayload).toEqual({
      kind: 'home',
      background: { src: 'media://home-video', mediaType: 'video', scrim: 0.2 }
    })
    show.mockClear()
    fireEvent.keyDown(window, { key: 'h' })
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(tilePayload)

    fireEvent.click(screen.getByRole('button', { name: 'Aucun fond' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Accueil assemblée · sans texte' })[0])
    expect(show).toHaveBeenLastCalledWith({ kind: 'home', background: { scrim: 0.2 } })
  }, 15_000)

  it('garde un accueil sans média quand seul un fond de projection est configuré', async () => {
    const { show } = await startApp(null)

    fireEvent.keyDown(window, { key: 'h' })

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith({ kind: 'home', background: { scrim: 0.3 } })
  })

  it('ouvre les réglages du compte à rebours depuis Projection sans démarrer ni projeter', async () => {
    const { show } = await startApp()
    fireEvent.click(screen.getByRole('button', { name: /^Projection$/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Régler le compte à rebours' }, { timeout: 5000 }))

    expect(await screen.findByRole('button', { name: 'Démarrer' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Minuteurs' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument()
    expect(screen.queryByText('09:58')).not.toBeInTheDocument()
    expect(show).not.toHaveBeenCalled()
  }, 15_000)
})


describe('chrome opérateur en anglais', () => {
  it('traduit le bandeau, la pagination et les actions accessibles après lecture des paramètres', async () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
    const settings = { ...await api.settings.get(), appLanguage: 'en' }
    vi.spyOn(api.settings, 'get').mockResolvedValue(settings)
    await act(async () => { render(createElement(App)) })
    expect(screen.getByRole('toolbar', { name: 'Quick actions' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Room home · no text' })).toHaveAttribute('title', 'Room home · no text (H)')
    expect(screen.getByRole('button', { name: 'Open Bible' })).toHaveAttribute('title', 'Open Bible (B)')
    expect(screen.getByRole('button', { name: 'Open timers' })).toHaveAttribute('title', 'Open timers (M)')
    expect(screen.getByRole('button', { name: 'Project preview' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Verses per page' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument()
  })
})
