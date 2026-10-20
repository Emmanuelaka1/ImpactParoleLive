// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettingsView, DerouleItem, MediaItem, ProjectionPayload } from '@shared/types'
import type { Slide, Stage } from '@/operator/stage'

// Écran Bible simulé : chaque bouton déclenche un flux de la coquille via `stage`.
const h = vi.hoisted(() => ({ saved: null as AppSettingsView | null }))
vi.mock('@/operator/screens/BibleScreen', async () => {
  const { projectDerouleItem } = await import('@/operator/stage')
  const passage: ProjectionPayload = {
    kind: 'verse', reference: 'Jean 3:16-18 · LSG', text: 'Premier Deuxième Troisième',
    verses: [{ n: 16, text: 'Premier' }, { n: 17, text: 'Deuxième' }, { n: 18, text: 'Troisième' }]
  }
  const poll: ProjectionPayload = { kind: 'poll', question: 'Quel atelier ?', options: [{ label: 'Audio', votes: 1, pct: 100 }], total: 1, mode: 'live' }
  const media: ProjectionPayload = { kind: 'image', label: 'Fond bleu nuit', src: 'media://bleu', mediaType: 'image' }
  const mediaSlide: Slide = { title: 'Image · Fonds', text: 'Fond bleu nuit', media: { src: 'media://bleu', type: 'image' } }
  const item: DerouleItem = {
    id: 9, order: 1, type: 'announcement', label: 'Annonce',
    background: { src: 'media://deroule', mediaType: 'image', scrim: 0.3 }, payload: { kind: 'text', text: 'Annonce' }
  }
  return {
    default: ({ stage }: { stage: Stage }) => (
      <>
        <button onClick={() => stage.go(passage, { title: 'Passage', text: 'Premier Deuxième Troisième' })}>Charger un passage</button>
        <button onClick={() => stage.go({ kind: 'verse', reference: 'Jean 3:16', text: 'Car Dieu' }, { title: 'Jean 3:16', text: 'Car Dieu' })}>Projeter un verset</button>
        <button onClick={() => stage.preview({ title: 'Jean 3:16', text: 'Car Dieu' }, { kind: 'verse', reference: 'Jean 3:16', text: 'Car Dieu' })}>Préparer un verset</button>
        <button onClick={() => stage.go({ kind: 'black' }, { title: 'Écran noir', text: '' })}>Écran noir</button>
        <button onClick={() => stage.go(poll, { title: 'Quel atelier ?', text: 'Audio — 100%' })}>Projeter un sondage</button>
        <button onClick={() => stage.preview(mediaSlide, media)}>Préparer un média</button>
        <button onClick={() => projectDerouleItem(item, stage)}>Élément avec fond</button>
        <input aria-label="Curseur test" type="range" min={0} max={10} defaultValue={5} />
      </>
    )
  }
})
// Paramètres simulés : seul l'enregistrement (onSaved) intéresse la coquille.
vi.mock('@/operator/screens/ParametresScreen', () => ({
  default: ({ onSaved }: { onSaved?: (settings: AppSettingsView) => void }) => (
    <button onClick={() => h.saved && onSaved?.({ ...h.saved, verseLineBreak: true })}>Enregistrer les réglages simulés</button>
  )
}))

import { api } from '@/lib/api'
import App, { derouleTypeOf, isTextEntryEvent } from '@/operator/App'

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

const media: MediaItem[] = [
  { id: 1, title: 'Fond projection', type: 'image', category: 'Fonds', color: '#000', src: 'media://projection' },
  { id: 2, title: 'Fond accueil', type: 'image', category: 'Fonds', color: '#000', src: 'media://home' },
  { id: 3, title: 'Fond pasteur', type: 'image', category: 'Fonds', color: '#000', src: 'media://pastor' }
]

async function start(overrides: Partial<AppSettingsView> = {}) {
  const settings: AppSettingsView = {
    ...await api.settings.get(),
    appLanguage: 'fr',
    returnScreen: '3',
    defaultProjectionBackgroundId: 1,
    defaultProjectionScrim: 0.5,
    defaultHomeBackgroundId: 2,
    defaultHomeScrim: 0.3,
    defaultReturnBackgroundId: 3,
    defaultReturnScrim: 0.4,
    ...overrides
  }
  h.saved = settings
  vi.spyOn(api.settings, 'get').mockResolvedValue(settings)
  vi.spyOn(api.media, 'list').mockResolvedValue(media)
  vi.spyOn(api.projection, 'setBackground').mockResolvedValue(undefined)
  vi.spyOn(api.returnScreen, 'setBackground').mockResolvedValue(undefined)
  const show = vi.spyOn(api.projection, 'show').mockResolvedValue(true)
  const view = await act(async () => render(<App />))
  return { show, view }
}

const liveAssembly = (): HTMLElement => document.querySelector('.monitor-assembly .monitor-live') as HTMLElement
const livePastor = (): HTMLElement => document.querySelector('.monitor-pastor .monitor-live') as HTMLElement

describe('moniteurs « En direct » fidèles aux sorties', () => {
  it('montre un écran noir sans fond ni texte, comme la salle', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Écran noir' }))
    const frame = liveAssembly().querySelector('.slidebox') as HTMLElement
    expect(frame).toHaveClass('black')
    expect(frame.querySelector('.slidebox-bg')).toBeNull()
    expect(frame).not.toHaveTextContent('rien projeté')
    expect(livePastor().querySelector('.rprev.black')).not.toBeNull()
  })

  it('montre l’accueil (H) sur le fond d’accueil, sans « rien projeté », avec un signal', async () => {
    await start()
    fireEvent.keyDown(window, { key: 'h' })
    expect(liveAssembly()).toHaveClass('has-signal')
    expect(liveAssembly().querySelector('img.slidebox-bg')).toHaveAttribute('src', 'media://home')
    expect(liveAssembly()).not.toHaveTextContent('rien projeté')
    // La fenêtre pasteur affiche le fond du payload d'accueil reçu en miroir (règle de ReturnView).
    expect(livePastor().querySelector('img.rprev-bg')).toHaveAttribute('src', 'media://home')
  })

  it('n’affiche au pasteur que ce que sa fenêtre affiche réellement (rien pour un sondage)', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Projeter un verset' }))
    expect(livePastor().querySelector('.rprev-text')).toHaveTextContent('Car Dieu')
    expect(livePastor().querySelector('img.rprev-bg')).toHaveAttribute('src', 'media://pastor')
    fireEvent.click(screen.getByRole('button', { name: 'Projeter un sondage' }))
    expect(livePastor().querySelector('.rprev-text')).toBeNull()
    expect(livePastor()).toHaveClass('is-idle')
  })

  it('reflète le fond propre d’un élément du déroulé projeté', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Projeter un verset' }))
    expect(liveAssembly().querySelector('img.slidebox-bg')).toHaveAttribute('src', 'media://projection')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Élément avec fond' })) })
    expect(api.projection.setBackground).toHaveBeenLastCalledWith({ src: 'media://deroule', mediaType: 'image', scrim: 0.3 })
    expect(liveAssembly().querySelector('img.slidebox-bg')).toHaveAttribute('src', 'media://deroule')
  })

  it('signale un contenu pasteur sans écran de retour assigné', async () => {
    await start({ returnScreen: null })
    fireEvent.click(screen.getByRole('button', { name: 'Projeter un verset' }))
    const badge = screen.getByRole('tab', { name: /Pasteur/ }).querySelector('.monitor-signal') as HTMLElement
    expect(badge).toHaveTextContent('Non assigné')
    expect(badge).not.toHaveClass('on')
  })

  it('garde « Live » quand un écran de retour est assigné', async () => {
    await start()
    await waitFor(() => expect(screen.getByText(/Retour · Moniteur 3/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Projeter un verset' }))
    const badge = screen.getByRole('tab', { name: /Pasteur/ }).querySelector('.monitor-signal') as HTMLElement
    expect(badge).toHaveTextContent('Live')
    expect(badge).toHaveClass('on')
  })
})

describe('ajout au déroulé et messages de la régie', () => {
  it('enregistre un aperçu média comme image avec son titre', async () => {
    await start()
    const save = vi.spyOn(api.deroule, 'save').mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un média' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '+ Déroulé' })) })
    const items = save.mock.calls.at(-1)![0] as DerouleItem[]
    expect(items.at(-1)).toMatchObject({ type: 'image', label: 'Fond bleu nuit', payload: { kind: 'image', src: 'media://bleu' } })
    await waitFor(() => expect(screen.getByText('Ajouté au déroulé : Fond bleu nuit')).toBeInTheDocument())
  })

  it('affiche une erreur traduite comme alerte, sans le message technique brut', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await start()
    vi.spyOn(api.deroule, 'save').mockRejectedValue(new Error('Le déroulé courant a changé.'))
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un verset' }))
    // Les régions live existent avant le message, pour que son arrivée soit annoncée.
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '+ Déroulé' })) })
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Impossible d’ajouter au déroulé.'))
    expect(screen.getByRole('alert').querySelector('.hlhint.err')).not.toBeNull()
    expect(screen.queryByText('Le déroulé courant a changé.')).not.toBeInTheDocument()
    expect(errorLog).toHaveBeenCalled()
  })

  it('associe chaque contenu projetable à un type de déroulé', () => {
    expect(derouleTypeOf({ kind: 'song', title: 'T', text: 'x' })).toBe('song')
    expect(derouleTypeOf({ kind: 'image', label: 'Clip', mediaType: 'video' })).toBe('video')
    expect(derouleTypeOf({ kind: 'image', label: 'Photo' })).toBe('image')
    expect(derouleTypeOf({ kind: 'text', text: 'Annonce' })).toBe('announcement')
    expect(derouleTypeOf({ kind: 'black' })).toBe('black')
    expect(derouleTypeOf({ kind: 'timer', text: '05:00' })).toBe('timer')
    expect(derouleTypeOf({ kind: 'verse', reference: 'Jean 3:16', text: 'x' })).toBe('verse')
  })
})

describe('raccourcis clavier', () => {
  it('garde H actif depuis un curseur, mais pas Entrée', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un verset' }))
    const slider = screen.getByRole('slider', { name: 'Curseur test' })
    fireEvent.keyDown(slider, { key: 'Enter' })
    expect(show).not.toHaveBeenCalled()
    fireEvent.keyDown(slider, { key: 'h' })
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ kind: 'home' }))
  })

  it('ignore la répétition automatique d’Entrée et de H', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un verset' }))
    fireEvent.keyDown(window, { key: 'Enter', repeat: true })
    fireEvent.keyDown(window, { key: 'h', repeat: true })
    expect(show).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(show).toHaveBeenCalledTimes(1)
  })

  it('laisse PageDown défiler nativement sans pagination en direct', async () => {
    await start()
    expect(fireEvent.keyDown(window, { key: 'PageDown' })).toBe(true)
  })

  it('pagine avec la mise en page des versets enregistrée entre-temps', async () => {
    const { show } = await start()
    fireEvent.change(screen.getByLabelText('Versets par page'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Charger un passage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer les réglages simulés' }, { timeout: 5000 }))
    show.mockClear()
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ verses: [{ n: 17, text: 'Deuxième' }], verseLineBreak: true }))
  }, 15_000)

  it('ne traite pas un curseur comme une saisie pour les raccourcis lettres', () => {
    const slider = document.createElement('input')
    slider.type = 'range'
    document.body.append(slider)
    let letter = true
    let enter = false
    slider.addEventListener('keydown', (event) => {
      letter = isTextEntryEvent(event, { letterShortcut: true })
      enter = isTextEntryEvent(event)
    })
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, composed: true }))
    expect(letter).toBe(false)
    expect(enter).toBe(true)
    slider.remove()
  })
})
