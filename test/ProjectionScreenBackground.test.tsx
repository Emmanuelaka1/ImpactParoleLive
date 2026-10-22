// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { LangContext } from '@/lib/i18n'
import type { ProjectionBackground, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import type { Stage } from '@/operator/stage'

const h = vi.hoisted(() => ({
  setProjectionBackground: vi.fn<(_: ProjectionBackground) => Promise<void>>(() => Promise.resolve()),
  setReturnBackground: vi.fn<(_: ProjectionBackground) => Promise<void>>(() => Promise.resolve()),
  setReturnContent: vi.fn<(_: unknown) => Promise<void>>(() => Promise.resolve()),
  saveSettings: vi.fn<(_: unknown) => Promise<unknown>>((patch) => Promise.resolve(patch)),
  // Fonds publiés sur le bus des sorties (moniteurs de la régie).
  projectionBus: vi.fn<(_: ProjectionBackground) => void>(),
  returnBus: vi.fn<(_: ProjectionBackground) => void>(),
  onReturnContentChange: vi.fn<(_: unknown) => void>(),
  onOpenTimers: vi.fn<() => void>(),
  media: [
    { id: 1, title: 'Fond principal', type: 'image', src: 'media://main-bg' },
    { id: 2, title: 'Fond pasteur', type: 'image', src: 'media://pastor-bg' }
  ]
}))

vi.mock('@/lib/api', () => ({
  api: {
    media: { list: vi.fn(async () => h.media) },
    settings: {
      get: vi.fn(async () => ({
        appLanguage: 'fr',
        bibleLanguage: 'fr',
        defaultVersion: 'LSG',
        theme: 'Studio',
        projectionScreen: 'Moniteur 2',
        returnScreen: null,
        mediaFolder: '',
        defaultProjectionBackgroundId: null,
        defaultProjectionScrim: 0.45,
        defaultHomeBackgroundId: null,
        defaultHomeScrim: 0.45,
        defaultReturnBackgroundId: null,
        defaultReturnScrim: 0.45,
        defaultReturnHomeBackgroundId: null,
        defaultReturnHomeScrim: 0.45,
        verseLineBreak: false
      })),
      save: h.saveSettings
    },
    projection: { setBackground: h.setProjectionBackground },
    returnScreen: { setBackground: h.setReturnBackground, setContent: h.setReturnContent }
  }
}))

import ProjectionScreen from '@/operator/screens/ProjectionScreen'
import { publishChurchBrand } from '@/lib/churchBrandBus'
import { projectionBackgroundBus, returnBackgroundBus } from '@/lib/outputBackgrounds'
import { DEFAULT_CHURCH_BRAND, DEFAULT_MONTH_THEME } from '@shared/churchBrand'

const stage: Stage = {
  preview: vi.fn(),
  go: vi.fn(),
  loadForEdit: vi.fn()
}

const original: ProjectionPayload = { kind: 'verse', text: 'Texte original', reference: 'Jean 3:16' }

describe('ProjectionScreen - fonds par ecran', () => {
  let unsubscribe: (() => void)[] = []
  beforeEach(() => {
    // Le bus rappelle aussitôt avec son dernier fond : on ne garde que les publications du test.
    unsubscribe = [
      projectionBackgroundBus.subscribe((bg) => { if (bg) h.projectionBus(bg) }),
      returnBackgroundBus.subscribe((bg) => { if (bg) h.returnBus(bg) })
    ]
    h.setProjectionBackground.mockClear()
    h.setReturnBackground.mockClear()
    h.setReturnContent.mockClear()
    h.saveSettings.mockClear()
    h.projectionBus.mockClear()
    h.returnBus.mockClear()
    h.onReturnContentChange.mockClear()
    h.onOpenTimers.mockClear()
    stage.preview = vi.fn()
    stage.go = vi.fn()
    stage.loadForEdit = vi.fn()
  })
  afterEach(() => {
    for (const off of unsubscribe) off()
  })

  it('n’affiche et ne projette aucun verset par défaut', async () => {
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)

    expect(await screen.findByRole('status')).toHaveTextContent('Aucun contenu sélectionné')
    expect(screen.queryByText(/Jean 3:16/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Projeter ce texte/i })).toBeDisabled()
    expect(stage.go).not.toHaveBeenCalled()
  })

  it('garde un fond distinct pour la projection et le retour pasteur', async () => {
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)

    const mainBg = await screen.findByRole('button', { name: /Fond principal/ })
    const pastorBg = await screen.findByRole('button', { name: /Fond pasteur/ })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(mainBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultProjectionBackgroundId: 1, defaultProjectionScrim: 0.45 })
    await waitFor(() =>
      expect(h.setProjectionBackground).toHaveBeenLastCalledWith({
        src: 'media://main-bg',
        mediaType: 'image',
        scrim: 0.45
      })
    )
    // Les moniteurs de la régie suivent le fond par le bus, une fois l'envoi réussi.
    await waitFor(() => expect(h.projectionBus).toHaveBeenLastCalledWith({
      src: 'media://main-bg',
      mediaType: 'image',
      scrim: 0.45
    }))
    expect(h.setReturnBackground).not.toHaveBeenCalled()
    h.setProjectionBackground.mockClear()
    h.projectionBus.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /Pasteur/ }))
    await waitFor(() => expect(h.setReturnBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    await waitFor(() => expect(h.returnBus).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setReturnBackground.mockClear()
    h.returnBus.mockClear()

    fireEvent.click(pastorBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultReturnBackgroundId: 2, defaultReturnScrim: 0.45 })
    await waitFor(() =>
      expect(h.setReturnBackground).toHaveBeenLastCalledWith({
        src: 'media://pastor-bg',
        mediaType: 'image',
        scrim: 0.45
      })
    )
    await waitFor(() => expect(h.returnBus).toHaveBeenLastCalledWith({
      src: 'media://pastor-bg',
      mediaType: 'image',
      scrim: 0.45
    }))
    expect(h.projectionBus).not.toHaveBeenCalled()
    expect(h.setProjectionBackground).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /^Projection$/ }))
    expect(mainBg).toHaveClass('on')
  })

  it('renvoie l’accueil sans texte vers la cible active', async () => {
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} onReturnContentChange={h.onReturnContentChange} />)

    await screen.findByRole('button', { name: /Fond principal/ })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(screen.getByText(/Accueil assembl/))
    expect(stage.go).toHaveBeenCalledWith({ kind: 'home', background: { scrim: 0.45 } }, { title: '', text: '' })
    expect(h.setReturnContent).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Pasteur/ }))
    await waitFor(() => expect(h.setReturnBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setReturnBackground.mockClear()
    h.onReturnContentChange.mockClear()

    fireEvent.click(screen.getByText(/sans texte/))
    expect(h.setReturnContent).toHaveBeenCalledWith({ kind: 'home', background: { scrim: 0.45 } })
    expect(h.onReturnContentChange).toHaveBeenCalledWith({ kind: 'home', background: { scrim: 0.45 } })
    expect(stage.go).toHaveBeenCalledTimes(1)
  })

  it('sépare le fond d’accueil du fond de projection', async () => {
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)

    const mainBg = await screen.findByRole('button', { name: /Fond principal/ })
    const pastorBg = await screen.findByRole('button', { name: /Fond pasteur/ })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(mainBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultProjectionBackgroundId: 1, defaultProjectionScrim: 0.45 })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenLastCalledWith({ src: 'media://main-bg', mediaType: 'image', scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /^Accueil$/ }))
    fireEvent.click(pastorBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultHomeBackgroundId: 2, defaultHomeScrim: 0.45 })
    expect(h.setProjectionBackground).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText(/Accueil assembl/))
    expect(stage.go).toHaveBeenCalledWith({
      kind: 'home',
      background: { src: 'media://pastor-bg', mediaType: 'image', scrim: 0.45 }
    }, { title: '', text: '' })
  })

  it('traduit les cibles sans changer leur fond enregistré ni le contenu', async () => {
    const view = render(<LangContext.Provider value="fr"><ProjectionScreen stage={stage} live={{ title: 'Jean 3:16', text: 'Texte original' }} livePayload={original} onOpenTimers={h.onOpenTimers} /></LangContext.Provider>)
    await screen.findByRole('button', { name: /Fond principal/ })
    fireEvent.click(screen.getByRole('button', { name: 'Accueil' }))
    fireEvent.click(screen.getByRole('button', { name: /Fond principal/ }))
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultHomeBackgroundId: 1, defaultHomeScrim: 0.45 })
    const saved = h.saveSettings.mock.calls.length
    view.rerender(<LangContext.Provider value="en"><ProjectionScreen stage={stage} live={{ title: 'Jean 3:16', text: 'Texte original' }} livePayload={original} onOpenTimers={h.onOpenTimers} /></LangContext.Provider>)
    expect(screen.getByRole('button', { name: 'Home' })).toHaveClass('on')
    expect(screen.getByRole('button', { name: /Fond principal/ })).toHaveClass('on')
    fireEvent.click(screen.getByText('Room home · no text'))
    expect(stage.go).toHaveBeenLastCalledWith({ kind: 'home', background: { src: 'media://main-bg', mediaType: 'image', scrim: 0.45 } }, { title: '', text: '' })
    expect(h.saveSettings).toHaveBeenCalledTimes(saved)
    fireEvent.click(screen.getByRole('button', { name: 'Projection' }))
    expect(screen.getByText('Texte original')).toBeInTheDocument()
  })

  it.each([
    ['fr', 'Régler le compte à rebours'],
    ['en', 'Set up the countdown']
  ] as const)('ouvre les minuteurs sans projeter un décompte figé (%s)', async (lang, label) => {
    render(<LangContext.Provider value={lang}><ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} /></LangContext.Provider>)
    await screen.findByRole('button', { name: /Fond principal/ })

    fireEvent.click(screen.getByRole('button', { name: label }))

    expect(h.onOpenTimers).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('09:58')).not.toBeInTheDocument()
    expect(stage.go).not.toHaveBeenCalled()
    expect(h.setReturnContent).not.toHaveBeenCalled()
  })

  it('envoie le chant exact et l’écran noir au pasteur sans modifier l’assemblée', async () => {
    const payload: ProjectionPayload = { kind: 'song', text: 'Un chant', title: 'Strophe 2', emphasis: ['0:0'], emphasisColor: '#ffffff' }
    render(<ProjectionScreen stage={stage} live={{ text: payload.text, title: payload.title }} livePayload={payload} onReturnContentChange={h.onReturnContentChange} onOpenTimers={h.onOpenTimers} />)
    await screen.findByRole('button', { name: /Fond principal/ })
    fireEvent.click(screen.getByRole('button', { name: 'Pasteur' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter ce texte' }))
    expect(h.setReturnContent).toHaveBeenLastCalledWith(payload)
    expect(h.onReturnContentChange).toHaveBeenLastCalledWith(payload)
    fireEvent.click(screen.getByRole('button', { name: 'Écran noir' }))
    expect(h.setReturnContent).toHaveBeenLastCalledWith({ kind: 'black' })
    expect(stage.go).not.toHaveBeenCalled()
  })

  it('conserve les versets, leur disposition et l’emphase en renvoyant le texte', async () => {
    const payload: ProjectionPayload = { kind: 'verse', text: 'Dieu est amour', reference: '1 Jean 4:8', verses: [{ n: 8, text: 'Dieu est amour' }], verseLineBreak: true, emphasis: ['8:0'] }
    const live = { text: payload.text, title: payload.reference, verses: payload.verses }
    render(<ProjectionScreen stage={stage} live={live} livePayload={payload} onOpenTimers={h.onOpenTimers} />)
    await screen.findByRole('button', { name: /Fond principal/ })
    fireEvent.click(screen.getByRole('button', { name: 'Projeter ce texte' }))
    expect(stage.go).toHaveBeenCalledWith(payload, live)
  })

  it('ne transforme pas le titre d’un média en texte projetable', async () => {
    render(<ProjectionScreen stage={stage} live={{ title: 'Vidéo', text: 'Vidéo' }} livePayload={{ kind: 'image', label: 'Vidéo', src: 'media://video', mediaType: 'video' }} onOpenTimers={h.onOpenTimers} />)
    await screen.findByRole('button', { name: /Fond principal/ })
    expect(screen.getByRole('button', { name: 'Projeter ce texte' })).toBeDisabled()
  })

  it('attend les fonds avant de modifier les réglages ou de projeter l’accueil', async () => {
    const original = await api.settings.get()
    let resolve!: (value: typeof original) => void
    vi.mocked(api.settings.get).mockReturnValueOnce(new Promise((done) => { resolve = done }))
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)
    expect(screen.getByRole('slider')).toBeDisabled()
    expect(screen.getByRole('button', { name: /Accueil assemblée/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Aucun fond' }))
    expect(h.saveSettings).not.toHaveBeenCalled()
    await act(async () => { resolve(original) })
    expect(screen.getByRole('slider')).toBeEnabled()
  })

  it('permet de réessayer après une erreur initiale sans enregistrer de faux réglages', async () => {
    vi.mocked(api.settings.get).mockRejectedValueOnce(new Error('Offline'))
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger')
    expect(h.saveSettings).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await screen.findByRole('button', { name: /Fond principal/ })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('slider')).toBeEnabled()
  })

  it('signale une erreur de sauvegarde', async () => {
    h.saveSettings.mockRejectedValueOnce(new Error('Disk full'))
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)
    fireEvent.click(await screen.findByRole('button', { name: /Fond principal/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('n’a pas pu être enregistré')
  })

  it('signale un fond que la sortie refuse, sans le montrer aux moniteurs de la régie', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)
      await waitFor(() => expect(h.projectionBus).toHaveBeenCalledWith({ scrim: 0.45 }))
      h.projectionBus.mockClear()
      h.setProjectionBackground.mockRejectedValueOnce(new Error('Sortie fermée'))

      fireEvent.click(await screen.findByRole('button', { name: /Fond principal/ }))

      expect(await screen.findByRole('alert')).toHaveTextContent('La sortie n’a pas répondu')
      expect(consoleError).toHaveBeenCalledWith('[sorties]', expect.any(Error))
      expect(h.projectionBus).not.toHaveBeenCalled()
    } finally {
      consoleError.mockRestore()
    }
  })

  it('signale un contenu que l’écran pasteur refuse', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)
      await screen.findByRole('button', { name: /Fond principal/ })
      fireEvent.click(screen.getByRole('button', { name: 'Pasteur' }))
      h.setReturnContent.mockRejectedValueOnce(new Error('Sortie fermée'))

      fireEvent.click(screen.getByRole('button', { name: 'Écran noir' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('La sortie n’a pas répondu')
      expect(consoleError).toHaveBeenCalledWith('[sorties]', expect.any(Error))
    } finally {
      consoleError.mockRestore()
    }
  })

  it('n’enregistre le voile qu’à la fin du geste, pour la cible active', async () => {
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)
    await screen.findByRole('button', { name: /Fond principal/ })
    const slider = screen.getByRole('slider', { name: 'Voile de lisibilité' })
    fireEvent.change(slider, { target: { value: '55' } })
    fireEvent.change(slider, { target: { value: '60' } })
    expect(h.saveSettings).not.toHaveBeenCalled()
    expect(slider).toHaveAttribute('aria-valuetext', '60 %')

    fireEvent.pointerUp(slider)
    expect(h.saveSettings).toHaveBeenCalledTimes(1)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultProjectionBackgroundId: null, defaultProjectionScrim: 0.6 })
    fireEvent.blur(slider)
    expect(h.saveSettings).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Accueil' }))
    fireEvent.change(slider, { target: { value: '30' } })
    fireEvent.keyUp(slider, { key: 'ArrowLeft' })
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultHomeBackgroundId: null, defaultHomeScrim: 0.3 })
    expect(h.saveSettings).toHaveBeenCalledTimes(2)
  })

  it('expose l’état des cibles et du fond vide aux technologies d’assistance', async () => {
    render(<ProjectionScreen stage={stage} live={null} livePayload={null} onOpenTimers={h.onOpenTimers} />)
    await screen.findByRole('button', { name: 'Fond principal' })
    expect(screen.getByRole('button', { name: 'Projection' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Accueil' })).toHaveAttribute('aria-pressed', 'false')
    const noBackground = screen.getByRole('button', { name: 'Aucun fond' })
    expect(noBackground).toHaveAttribute('aria-pressed', 'true')
    expect(noBackground).toHaveAttribute('type', 'button')
    expect(screen.getByRole('group', { name: 'Fonds par défaut' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pasteur' }))
    expect(screen.getByRole('button', { name: 'Pasteur' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('montre l’identité de l’église dans l’aperçu de la projection assemblée, jamais pour le pasteur ni l’accueil', async () => {
    act(() => {
      publishChurchBrand({ name: 'Église de la Grâce', logoMediaId: 1, display: 'both', position: 'top-left', size: 'small', showOnHome: true, monthTheme: DEFAULT_MONTH_THEME }, h.media as never)
    })
    try {
      const verse: ProjectionPayload = { kind: 'verse', text: 'Car Dieu a tant aimé le monde', reference: 'Jean 3:16' }
      const { container } = render(<ProjectionScreen stage={stage} live={{ title: 'Jean 3:16', text: 'Car Dieu a tant aimé le monde' }} livePayload={verse} onOpenTimers={h.onOpenTimers} />)
      await screen.findByRole('button', { name: /Fond principal/ })
      const mark = (): Element | null => container.querySelector('.pslide > .church-brand')
      // Référence d'un verset en haut à gauche (style par défaut) : l'identité passe en bas à gauche.
      expect(mark()).toHaveAttribute('data-brand-position', 'bottom-left')
      expect(mark()?.querySelector('img')).toHaveAttribute('src', 'media://main-bg')
      expect(mark()).toHaveTextContent('Église de la Grâce')
      fireEvent.click(screen.getByRole('button', { name: 'Pasteur' }))
      expect(mark()).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Accueil' }))
      expect(mark()).toBeNull()
    } finally {
      act(() => { publishChurchBrand(DEFAULT_CHURCH_BRAND, []) })
    }
  })
})
