// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettingsView, DerouleItem, MediaItem, ProjectionPayload } from '@shared/types'
import type { Slide, Stage } from '@/operator/stage'

// Écran Bible simulé : chaque bouton déclenche un flux de la coquille via `stage`.
const h = vi.hoisted(() => ({ saved: null as AppSettingsView | null, bibleRenders: 0, chantsCommits: 0 }))
vi.mock('@/operator/screens/BibleScreen', async () => {
  const { projectDerouleItem } = await import('@/operator/stage')
  const passage: ProjectionPayload = {
    kind: 'verse', reference: 'Jean 3:16-18 · LSG', text: 'Premier Deuxième Troisième',
    verses: [{ n: 16, text: 'Premier' }, { n: 17, text: 'Deuxième' }, { n: 18, text: 'Troisième' }]
  }
  const longVerses = [{ n: 16, text: 'Car Dieu a tant aimé le monde' }, { n: 17, text: 'qu’il a donné son Fils unique' }]
  const longPassage: ProjectionPayload = { kind: 'verse', reference: 'Jean 3:16-17 · LSG', text: 'Car Dieu…', verses: longVerses }
  const poll: ProjectionPayload = { kind: 'poll', question: 'Quel atelier ?', options: [{ label: 'Audio', votes: 1, pct: 100 }], total: 1, mode: 'live' }
  const media: ProjectionPayload = { kind: 'image', label: 'Fond bleu nuit', src: 'media://bleu', mediaType: 'image' }
  const mediaSlide: Slide = { title: 'Image · Fonds', text: 'Fond bleu nuit', media: { src: 'media://bleu', type: 'image' } }
  const video: ProjectionPayload = { kind: 'image', label: 'Clip', src: 'media://clip', mediaType: 'video' }
  const videoSlide: Slide = { title: 'Clip', text: '', media: { src: 'media://clip', type: 'video' } }
  const item: DerouleItem = {
    id: 9, order: 1, type: 'announcement', label: 'Annonce',
    background: { src: 'media://deroule', mediaType: 'image', scrim: 0.3 }, payload: { kind: 'text', text: 'Annonce' }
  }
  return {
    default: ({ stage }: { stage: Stage }) => {
      h.bibleRenders++
      return (
        <>
          <button onClick={() => stage.go(passage, { title: 'Passage', text: 'Premier Deuxième Troisième' })}>Charger un passage</button>
          <button onClick={() => stage.preview({ title: 'Jean 3:16-17 · LSG', text: 'Car Dieu…', verses: longVerses }, longPassage)}>Préparer un passage</button>
          <button onClick={() => stage.go({ kind: 'verse', reference: 'Jean 3:16', text: 'Car Dieu' }, { title: 'Jean 3:16', text: 'Car Dieu' })}>Projeter un verset</button>
          <button onClick={() => stage.preview({ title: 'Jean 3:16', text: 'Car Dieu' }, { kind: 'verse', reference: 'Jean 3:16', text: 'Car Dieu' })}>Préparer un verset</button>
          <button onClick={() => stage.go({ kind: 'black' }, { title: 'Écran noir', text: '' })}>Écran noir</button>
          <button onClick={() => stage.go({ kind: 'clear' }, { title: 'Masquer', text: '' })}>Masquer</button>
          <button onClick={() => stage.go(poll, { title: 'Quel atelier ?', text: 'Audio — 100%' })}>Projeter un sondage</button>
          <button onClick={() => stage.preview(mediaSlide, media)}>Préparer un média</button>
          <button onClick={() => stage.go(video, videoSlide)}>Projeter une vidéo</button>
          <button onClick={() => projectDerouleItem(item, stage)}>Élément avec fond</button>
          <input aria-label="Curseur test" type="range" min={0} max={10} defaultValue={5} />
        </>
      )
    }
  }
})
// Écran différé simulé : le Profiler compte ses rendus (un par commit qui le traverse).
vi.mock('@/operator/screens/ChantsScreen', async () => {
  const { Profiler } = await import('react')
  return {
    default: () => (
      <Profiler id="chants" onRender={() => { h.chantsCommits++ }}>
        <p>Écran Chants simulé</p>
      </Profiler>
    )
  }
})
// Paramètres simulés : seul l'enregistrement (onSaved) intéresse la coquille.
vi.mock('@/operator/screens/ParametresScreen', () => ({
  default: ({ onSaved }: { onSaved?: (settings: AppSettingsView) => void }) => (
    <>
      <button onClick={() => h.saved && onSaved?.({ ...h.saved, verseLineBreak: true })}>Enregistrer les réglages simulés</button>
      <button onClick={() => h.saved && onSaved?.({ ...h.saved, appLanguage: 'English' })}>Passer en anglais</button>
      <button onClick={() => h.saved && onSaved?.({ ...h.saved, theme: 'custom:n1', customThemes: [{ id: 'n1', name: 'Nouveau', base: 'Lumière', vars: {} }] })}>Enregistrer un thème personnalisé</button>
    </>
  )
}))

import { api } from '@/lib/api'
import { setCustomThemes, THEMES } from '@/lib/theme'
import App, { derouleTypeOf, isTextEntryEvent } from '@/operator/App'
import { getReferenceStyle, publishReferenceStyle } from '@/lib/referenceStyleBus'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'
import { getTimerStyle, publishTimerStyle } from '@/lib/timerStyleBus'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { getChurchBrand, publishChurchBrand } from '@/lib/churchBrandBus'
import { DEFAULT_CHURCH_BRAND, DEFAULT_MONTH_THEME } from '@shared/churchBrand'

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

  it('garde « Direct » quand un écran de retour est assigné', async () => {
    await start()
    await waitFor(() => expect(screen.getByText(/Retour · Moniteur 3/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Projeter un verset' }))
    const badge = screen.getByRole('tab', { name: /Pasteur/ }).querySelector('.monitor-signal') as HTMLElement
    expect(badge).toHaveTextContent('Direct')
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

describe('dock des sorties repliable', () => {
  it('replie les moniteurs en gardant les actions, mémorise le choix et se déplie depuis un onglet', async () => {
    await start()
    const store = localStorage.setItem as ReturnType<typeof vi.fn>
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un verset' }))
    const toggle = screen.getByRole('button', { name: 'Replier les sorties' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAttribute('aria-controls', 'monitor-panel-assembly monitor-panel-pastor')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Déplier les sorties' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.querySelector('.content-preview-grid')).toHaveClass('dock-collapsed')
    expect(document.getElementById('monitor-panel-assembly')).not.toBeVisible()
    expect(document.getElementById('monitor-panel-pastor')).not.toBeVisible()
    expect(screen.getByRole('button', { name: 'Projection (assemblée)' })).toBeVisible()
    expect(store).toHaveBeenLastCalledWith('ipl.dock.collapsed', '1')
    fireEvent.click(screen.getByRole('tab', { name: /Pasteur/ }))
    expect(document.querySelector('.content-preview-grid')).not.toHaveClass('dock-collapsed')
    expect(document.getElementById('monitor-panel-pastor')).toBeVisible()
    expect(store).toHaveBeenLastCalledWith('ipl.dock.collapsed', '0')
  })

  it('démarre replié si l’opérateur l’avait replié', async () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn((key: string) => key === 'ipl.dock.collapsed' ? '1' : null), setItem: vi.fn() })
    await start()
    expect(screen.getByRole('button', { name: 'Déplier les sorties' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById('monitor-panel-assembly')).not.toBeVisible()
  })
})

describe('textes de la régie traduits', () => {
  it('affiche l’écran de bienvenue que la salle montre après « Masquer »', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Masquer' }))
    expect(liveAssembly()).toHaveTextContent('Bienvenue')
  })

  it('traduit le poste opérateur, les options de pagination et le volume', async () => {
    const { show } = await start({ appLanguage: 'en' })
    expect(screen.getByText('Operator station')).toBeInTheDocument()
    expect(screen.queryByText(/Jean —/)).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: '2/page' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Auto' })).toBeInTheDocument()
    // Langue du document tenue à jour (lecteurs d'écran, repli de la console après une erreur).
    expect(document.documentElement.lang).toBe('en')
    expect(show).not.toHaveBeenCalled()
    // Le curseur de volume de la vidéo en direct porte un nom accessible, pas seulement un title.
    fireEvent.click(screen.getByRole('button', { name: 'Projeter une vidéo' }))
    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveAttribute('aria-label', 'Volume')
  })

  it('relaie le style de référence enregistré et le montre en miniature pour un verset seulement', async () => {
    const relay = vi.spyOn(api.projection, 'setReferenceStyle').mockResolvedValue(undefined)
    const capsule = { preset: 'capsule', position: 'bottom-right', size: 'large', version: 'text', transform: 'none', colors: 'theme' } as const
    try {
      await start({ referenceStyle: capsule })
      expect(relay).toHaveBeenCalledWith(capsule)
      expect(getReferenceStyle()).toEqual(capsule)
      fireEvent.click(screen.getByRole('button', { name: 'Préparer un verset' }))
      const preview = document.querySelector('.monitor-assembly .monitor-preview .mref.verse-ref')
      expect(preview).toHaveAttribute('data-ref-style', 'capsule')
      expect(preview).toHaveAttribute('data-ref-position', 'bottom-right')
      expect(document.querySelector('.monitor-pastor .monitor-preview .mref .verse-ref-label')).toHaveTextContent('Jean 3:16')
      fireEvent.click(screen.getByRole('button', { name: 'Projeter un verset' }))
      expect(liveAssembly().querySelector('.mref .verse-ref-label')).toHaveTextContent('Jean 3:16')
      expect(livePastor().querySelector('.mref.verse-ref')).toHaveAttribute('data-ref-size', 'large')
      // Un sondage ou un chant n'a pas de référence biblique.
      fireEvent.click(screen.getByRole('button', { name: 'Projeter un sondage' }))
      expect(liveAssembly().querySelector('.mref')).toBeNull()
      expect(livePastor().querySelector('.mref')).toBeNull()
    } finally {
      act(() => { publishReferenceStyle(DEFAULT_REFERENCE_STYLE) })
    }
  })

  it('relaie l’identité de l’église enregistrée, logo résolu, et la montre dans les moniteurs assemblée seulement', async () => {
    const relay = vi.spyOn(api.projection, 'setChurchBrand').mockResolvedValue(undefined)
    const brand = { name: 'Église de la Grâce', logoMediaId: 1, display: 'both', position: 'top-left', size: 'medium', showOnHome: false, monthTheme: DEFAULT_MONTH_THEME } as const
    try {
      await start({ churchBrand: brand })
      await waitFor(() => expect(relay).toHaveBeenCalledWith({ ...brand, logoSrc: 'media://projection' }))
      expect(getChurchBrand()).toEqual({ ...brand, logoSrc: 'media://projection' })
      // Rien tant que rien n'est préparé ni projeté.
      expect(document.querySelector('.monitor-assembly .church-brand')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Préparer un verset' }))
      expect(document.querySelector('.monitor-assembly .monitor-preview .church-brand')).toHaveAttribute('data-brand-position', 'bottom-left')
      fireEvent.click(screen.getByRole('button', { name: 'Projeter un verset' }))
      const mark = liveAssembly().querySelector('.slidebox > .church-brand')
      // Référence du verset en haut à gauche : l'identité descend, comme dans la salle.
      expect(mark).toHaveAttribute('data-brand-position', 'bottom-left')
      expect(mark?.querySelector('img')).toHaveAttribute('src', 'media://projection')
      expect(mark).toHaveTextContent('Église de la Grâce')
      expect(livePastor().querySelector('.church-brand')).toBeNull()
      // Sans référence (sondage), le coin choisi ; jamais sur l'écran noir.
      fireEvent.click(screen.getByRole('button', { name: 'Projeter un sondage' }))
      expect(liveAssembly().querySelector('.church-brand')).toHaveAttribute('data-brand-position', 'top-left')
      fireEvent.click(screen.getByRole('button', { name: 'Écran noir' }))
      expect(liveAssembly().querySelector('.church-brand')).toBeNull()
    } finally {
      act(() => { publishChurchBrand(DEFAULT_CHURCH_BRAND, []) })
    }
  })

  it('relaie les styles de l’horloge et des minuteurs enregistrés et les montre dans la miniature pasteur', async () => {
    const relay = vi.spyOn(api.projection, 'setTimerStyle').mockResolvedValue(undefined)
    const saved = { ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'neon', format: 'hh:mm' } } as const
    try {
      await start({ timerStyle: saved })
      expect(relay).toHaveBeenCalledWith(saved)
      expect(getTimerStyle()).toEqual(saved)
      expect(document.querySelector('.monitor-pastor .rprev-clock.td')).toHaveAttribute('data-td-style', 'neon')
    } finally {
      act(() => { publishTimerStyle(DEFAULT_TIMER_STYLE) })
    }
  })

  it('renvoie le thème aux sorties quand la langue change, pour qu’elles la relisent', async () => {
    await start()
    const setTheme = vi.spyOn(api.projection, 'setTheme').mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Passer en anglais' }, { timeout: 5000 }))
    await waitFor(() => expect(setTheme).toHaveBeenCalledWith({ name: 'Studio', vars: THEMES.Studio }))
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  }, 15_000)
})

describe('entête et thème de démarrage', () => {
  it('affiche le culte et sa date sur deux lignes, sans séparateur orphelin, texte complet en infobulle', async () => {
    vi.spyOn(api.service, 'current').mockResolvedValue({ title: 'Culte du dimanche', date: 'mercredi 21 octobre' })
    await start()
    const copy = screen.getByRole('heading', { level: 1, name: 'Bible' }).parentElement as HTMLElement
    expect(copy.querySelector('.day-name')).toHaveTextContent(/^Culte du dimanche$/)
    expect(copy.querySelector('.day-date')).toHaveTextContent(/^mercredi 21 octobre$/)
    expect(copy.querySelector('.day')?.textContent).not.toContain('·')
    expect(copy).toHaveAttribute('title', 'Bible — Culte du dimanche · mercredi 21 octobre')
  })

  it('garde un tiret quand le culte courant est illisible', async () => {
    vi.spyOn(api.service, 'current').mockRejectedValue(new Error('base indisponible'))
    await start()
    const copy = screen.getByRole('heading', { level: 1, name: 'Bible' }).parentElement as HTMLElement
    expect(copy.querySelector('.day')).toHaveTextContent(/^—$/)
    expect(copy).toHaveAttribute('title', 'Bible')
  })

  it('démarre sur le dernier thème mémorisé, puis suit le thème des réglages une fois lus', async () => {
    const store = new Map<string, string>([['ipl.theme', 'Daylight']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) }
    })
    const base = await api.settings.get()
    let resolveSettings!: (settings: AppSettingsView) => void
    vi.spyOn(api.settings, 'get').mockReturnValue(new Promise((resolve) => { resolveSettings = resolve }))
    vi.spyOn(api.media, 'list').mockResolvedValue(media)
    vi.spyOn(api.projection, 'setBackground').mockResolvedValue(undefined)
    vi.spyOn(api.returnScreen, 'setBackground').mockResolvedValue(undefined)
    const setTheme = vi.spyOn(api.projection, 'setTheme').mockResolvedValue(undefined)
    await act(async () => { render(<App />) })

    // Réglages pas encore lus : ni la console ni les sorties ne repassent par Studio.
    expect(document.documentElement.dataset.theme).toBe('Daylight')
    expect(screen.getByRole('combobox', { name: 'Thème' })).toHaveValue('Daylight')
    expect(setTheme).toHaveBeenCalledWith({ name: 'Daylight', vars: THEMES.Daylight })
    expect(setTheme).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Studio' }))

    await act(async () => { resolveSettings({ ...base, appLanguage: 'fr', theme: 'Brume' }) })
    expect(document.documentElement.dataset.theme).toBe('Brume')
    expect(screen.getByRole('combobox', { name: 'Thème' })).toHaveValue('Brume')
    expect(store.get('ipl.theme')).toBe('Brume')
  })
})

describe('thèmes personnalisés dans la régie', () => {
  const bordeaux = { id: 'a1', name: 'Bordeaux du dimanche', base: 'Bordeaux', vars: { '--accent': '#c2185b' } }
  const themeSelect = (): HTMLSelectElement => screen.getByRole('combobox', { name: 'Thème' })
  const rootVar = (name: string): string => document.documentElement.style.getPropertyValue(name)
  afterEach(() => {
    setCustomThemes([])
    document.documentElement.removeAttribute('style')
  })

  it('liste les thèmes intégrés puis « Mes thèmes », et relaie aux sorties les variables du thème choisi', async () => {
    await start({ customThemes: [bordeaux, { id: 'b2', name: '  ', base: 'Studio', vars: {} }] })
    const builtins = screen.getByRole('group', { name: 'Thèmes intégrés' })
    const mine = screen.getByRole('group', { name: 'Mes thèmes' })
    expect(Array.from(builtins.querySelectorAll('option'), (option) => option.value)).toEqual(Object.keys(THEMES))
    expect(Array.from(mine.querySelectorAll('option'), (option) => [option.value, option.textContent])).toEqual([
      ['custom:a1', 'Bordeaux du dimanche'], ['custom:b2', 'Thème sans nom']
    ])
    const setTheme = vi.spyOn(api.projection, 'setTheme').mockResolvedValue(undefined)
    const save = vi.spyOn(api.settings, 'save').mockResolvedValue(h.saved as AppSettingsView)
    fireEvent.change(themeSelect(), { target: { value: 'custom:a1' } })
    expect(themeSelect()).toHaveValue('custom:a1')
    expect(save).toHaveBeenCalledWith({ theme: 'custom:a1' })
    expect(setTheme).toHaveBeenCalledWith({ name: 'custom:a1', vars: expect.objectContaining({ '--accent': '#c2185b', '--p-font': THEMES.Bordeaux['--p-font'] }) })
    expect(document.documentElement.dataset.theme).toBe('custom:a1')
    expect(rootVar('--accent')).toBe('#c2185b')
  })

  it('sans thème personnalisé, la liste reste plate', async () => {
    await start()
    expect(screen.queryByRole('group', { name: 'Mes thèmes' })).toBeNull()
    expect(themeSelect().querySelectorAll('option')).toHaveLength(Object.keys(THEMES).length)
  })

  it('démarre sur le thème personnalisé des réglages et le réapplique quand il est modifié', async () => {
    const setTheme = vi.spyOn(api.projection, 'setTheme').mockResolvedValue(undefined)
    await start({ theme: 'custom:a1', customThemes: [bordeaux] })
    expect(themeSelect()).toHaveValue('custom:a1')
    expect(setTheme).toHaveBeenLastCalledWith({ name: 'custom:a1', vars: expect.objectContaining({ '--accent': '#c2185b' }) })
    // Paramètres met à jour le registre du moteur : la régie suit sans relire les réglages.
    act(() => setCustomThemes([{ ...bordeaux, vars: { '--accent': '#00aa55' } }]))
    expect(setTheme).toHaveBeenLastCalledWith({ name: 'custom:a1', vars: expect.objectContaining({ '--accent': '#00aa55' }) })
    expect(rootVar('--accent')).toBe('#00aa55')
  })

  it('retombe sur Studio pour un thème personnalisé supprimé', async () => {
    const setTheme = vi.spyOn(api.projection, 'setTheme').mockResolvedValue(undefined)
    await start({ theme: 'custom:supprime' })
    expect(themeSelect()).toHaveValue('Studio')
    expect(setTheme).toHaveBeenLastCalledWith({ name: 'Studio', vars: THEMES.Studio })
    expect(setTheme).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'custom:supprime' }))
  })

  it('applique un thème créé et enregistré depuis Paramètres', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer un thème personnalisé' }, { timeout: 5000 }))
    await waitFor(() => expect(themeSelect()).toHaveValue('custom:n1'))
    expect(screen.getByRole('group', { name: 'Mes thèmes' })).toHaveTextContent('Nouveau')
    expect(document.documentElement.dataset.scheme).toBe('light')
    expect(rootVar('--bg')).toBe(THEMES['Lumière']['--bg'])
  }, 15_000)
})

describe('rendus de l’écran actif pendant les actions de la coquille', () => {
  const clickWords = (count: number): void => {
    const words = screen.getAllByRole('button', { name: /^Mettre en valeur « / })
    expect(words.length).toBeGreaterThanOrEqual(count)
    for (let i = 0; i < count; i++) fireEvent.click(words[i])
  }

  it('ne re-rend ni la Bible ni un écran différé pendant 10 clics de mots à mettre en valeur', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un passage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mettre en valeur' }))

    const bible = h.bibleRenders
    clickWords(10)
    expect(document.querySelectorAll('.monitor-preview .word.hl')).toHaveLength(10)
    expect(h.bibleRenders - bible).toBeLessThanOrEqual(2)

    fireEvent.click(screen.getByRole('button', { name: 'Chants' }))
    expect(await screen.findByText('Écran Chants simulé', {}, { timeout: 5000 })).toBeInTheDocument()
    const chants = h.chantsCommits
    clickWords(10)
    fireEvent.click(screen.getByRole('tab', { name: /Pasteur/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Replier les sorties' }))
    expect(h.chantsCommits - chants).toBeLessThanOrEqual(2)
  }, 15_000)
})

describe('moniteurs et mise en page des versets', () => {
  it('garde au direct la mise en page réellement projetée, et applique le nouveau réglage à l’aperçu', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Charger un passage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un passage' }))
    const liveFrame = (): Element => liveAssembly().querySelector('.slidebox') as Element
    const previewFrame = (): Element => document.querySelector('.monitor-assembly .monitor-preview .slidebox') as Element
    const pastorPreview = (): Element => document.querySelector('.monitor-pastor .monitor-preview .rprev') as Element
    const pastorLive = (): Element => livePastor().querySelector('.rprev') as Element
    for (const frame of [liveFrame(), previewFrame(), pastorPreview(), pastorLive()]) expect(frame).toHaveClass('verse-inline')

    // « Un verset par ligne » enregistré sans renvoi du passage en direct : la salle garde l'ancien envoi.
    fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer les réglages simulés' }, { timeout: 5000 }))
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'verse', verseLineBreak: false }))
    expect(liveFrame()).toHaveClass('verse-inline')
    expect(liveFrame()).not.toHaveClass('verse-lines')
    expect(pastorLive()).toHaveClass('verse-inline')
    // L'aperçu montre ce que le prochain envoi appliquera.
    expect(previewFrame()).toHaveClass('verse-lines')
    expect(pastorPreview()).toHaveClass('verse-lines')
  }, 15_000)
})

describe('accessibilité du dock des sorties', () => {
  it('parcourt les onglets Assemblée/Pasteur aux flèches, avec un seul onglet tabulable', async () => {
    await start()
    const assembly = screen.getByRole('tab', { name: /Assemblée/ })
    const pastor = screen.getByRole('tab', { name: /Pasteur/ })
    expect(assembly).toHaveAttribute('tabindex', '0')
    expect(pastor).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(assembly, { key: 'ArrowRight' })
    expect(pastor).toHaveAttribute('aria-selected', 'true')
    expect(pastor).toHaveFocus()
    expect(pastor).toHaveAttribute('tabindex', '0')
    expect(assembly).toHaveAttribute('tabindex', '-1')
    expect(document.getElementById('monitor-panel-pastor')).toBeVisible()

    fireEvent.keyDown(pastor, { key: 'ArrowLeft' })
    expect(assembly).toHaveAttribute('aria-selected', 'true')
    expect(assembly).toHaveFocus()
    expect(screen.getAllByRole('tab').filter((tab) => tab.getAttribute('tabindex') === '0')).toEqual([assembly])
  })

  it('nomme les couleurs du surlignage et signale celle qui est choisie', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer un passage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mettre en valeur' }))
    const group = screen.getByRole('group', { name: 'Couleur du surlignage' })
    const swatches = Array.from(group.querySelectorAll('button'))
    expect(swatches.map((swatch) => swatch.getAttribute('aria-label'))).toEqual(['Or', 'Bleu', 'Turquoise', 'Corail', 'Vert', 'Blanc'])
    for (const swatch of swatches) expect(swatch.getAttribute('aria-label')).not.toMatch(/#/)
    expect(swatches.map((swatch) => swatch.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false'])

    fireEvent.click(screen.getByRole('button', { name: 'Bleu' }))
    expect(screen.getByRole('button', { name: 'Bleu' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Or' })).toHaveAttribute('aria-pressed', 'false')
  })
})
