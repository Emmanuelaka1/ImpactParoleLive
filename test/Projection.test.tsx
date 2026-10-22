// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react'
import type { ChurchBrand, MediaItem, ProjectedChurchBrand, ProjectionPayload, ReferenceStyle, TimerDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { DEFAULT_MONTH_THEME } from '@shared/churchBrand'

// Capture les callbacks branchés par la fenêtre de projection (mise à jour + contrôle).
const h = vi.hoisted(() => ({
  update: null as ((p: ProjectionPayload) => void) | null,
  referenceStyle: null as ((style: ReferenceStyle) => void) | null,
  timerStyle: null as ((style: TimerDisplayStyle) => void) | null,
  churchBrand: null as ((brand: ProjectedChurchBrand) => void) | null,
  // Identité enregistrée et médiathèque relues au chargement de la sortie.
  savedBrand: undefined as ChurchBrand | undefined,
  media: [] as MediaItem[]
}))
vi.mock('@/lib/api', () => ({
  api: {
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => { h.update = cb; return () => {} },
      onControl: () => () => {},
      onBackground: () => () => {},
      onTheme: () => () => {},
      onReferenceStyle: (cb: (style: ReferenceStyle) => void) => { h.referenceStyle = cb; return () => {} },
      onTimerStyle: (cb: (style: TimerDisplayStyle) => void) => { h.timerStyle = cb; return () => {} },
      onChurchBrand: (cb: (brand: ProjectedChurchBrand) => void) => { h.churchBrand = cb; return () => {} }
    },
    media: { list: async () => h.media },
    settings: {
      get: async () => ({
        appLanguage: 'fr',
        bibleLanguage: 'fr',
        defaultVersion: 'LSG',
        theme: 'Studio',
        projectionScreen: 'Moniteur 2',
        returnScreen: null,
        mediaFolder: '',
        defaultProjectionBackgroundId: null,
        defaultProjectionScrim: 0.45,
        defaultReturnBackgroundId: null,
        defaultReturnScrim: 0.45,
        verseLineBreak: false,
        churchBrand: h.savedBrand
      })
    }
  }
}))

import Projection from '@/projection/Projection'

const send = (p: ProjectionPayload): void => act(() => { h.update?.(p) })

describe('Projection — rendu', () => {
  it('affiche l’écran de bienvenue par défaut', () => {
    render(<Projection />)
    expect(screen.getByText('Bienvenue')).toBeInTheDocument()
  })

  it('rend un verset avec sa référence', () => {
    const { container } = render(<Projection />)
    send({ kind: 'verse', text: 'Car Dieu a tant aimé le monde', reference: 'Jean 3:16' })
    expect(screen.getByText(/Car Dieu a tant aimé/)).toBeInTheDocument()
    expect(container.querySelector('.verse-ref-label')).toHaveTextContent('Jean 3:16')
    expect(screen.queryByLabelText(/^Version /)).not.toBeInTheDocument()
  })

  it('rend un passage groupé avec badges numérotés', () => {
    const { container } = render(<Projection />)
    send({ kind: 'verse', text: 'AB', reference: 'Jean 3:16-17 · LSG · 1/2', verses: [{ n: 16, text: 'A' }, { n: 17, text: 'B' }] })
    expect(container.querySelector('.pscreen.verse-inline')).not.toBeNull()
    expect(screen.getByText('16')).toBeInTheDocument()
    expect(screen.getByText('17')).toBeInTheDocument()
    expect(container.querySelector('.verse-ref-label')).toHaveTextContent('Jean 3:16-17')
    expect(screen.getByLabelText('Version LSG')).toHaveTextContent('LSG')
    expect(screen.queryByText('1/2')).not.toBeInTheDocument()
  })

  it('applique à chaud le style de référence relayé par la régie, et réserve sa place au texte', () => {
    const { container } = render(<Projection />)
    send({ kind: 'verse', text: 'Aaron rapporta toutes les paroles', reference: 'Exode 4:30 · LSG' })
    const frame = container.querySelector('.pc.verse-content')
    const reference = (): Element | null => container.querySelector('.pc.verse-content > .pref.verse-ref')
    // Style par défaut : badge en haut à gauche, version en pastille.
    expect(frame).toHaveAttribute('data-ref-position', 'top-left')
    expect(reference()).toHaveAttribute('data-ref-style', 'badge')
    act(() => h.referenceStyle?.({ preset: 'capsule', position: 'bottom-right', size: 'large', version: 'hidden', transform: 'uppercase', colors: 'custom', accent: '#e8607a' }))
    expect(frame).toHaveAttribute('data-ref-style', 'capsule')
    expect(frame).toHaveAttribute('data-ref-position', 'bottom-right')
    expect(reference()).toHaveAttribute('data-ref-size', 'large')
    expect(reference()).toHaveAttribute('data-ref-transform', 'uppercase')
    expect((reference() as HTMLElement).style.getPropertyValue('--ref-custom-accent')).toBe('#e8607a')
    expect(screen.queryByLabelText('Version LSG')).not.toBeInTheDocument()
    // Le bandeau impose le bas de l'écran, quelle que soit la position choisie ; le style reçu est normalisé.
    act(() => h.referenceStyle?.({ preset: 'bandeau', position: 'top-left', size: 'géant' } as unknown as ReferenceStyle))
    expect(frame).toHaveAttribute('data-ref-position', 'bottom-center')
    expect(reference()).toHaveAttribute('data-ref-size', 'medium')
  })

  it('projette le compte à rebours au style relayé par la régie (modèle, taille, libellé)', () => {
    const { container } = render(<Projection />)
    send({ kind: 'timer', text: '05:00', label: 'Le culte commence dans' })
    const countdown = (): Element | null => container.querySelector('.pscreen > .pc.cd')
    // Style par défaut : grands chiffres, taille moyenne, libellé affiché (rendu historique).
    expect(countdown()).toHaveAttribute('data-cd-style', 'grand')
    expect(countdown()).toHaveAttribute('data-cd-size', 'medium')
    expect(container.querySelector('.ptimer.cd-value')).toHaveTextContent('05:00')
    expect(container.querySelector('.pref.cd-label')).toHaveTextContent('Le culte commence dans')
    act(() => h.timerStyle?.({ ...DEFAULT_TIMER_STYLE, countdown: { preset: 'neon', size: 'large', showLabel: false } }))
    expect(countdown()).toHaveAttribute('data-cd-style', 'neon')
    expect(countdown()).toHaveAttribute('data-cd-size', 'large')
    expect(container.querySelector('.cd-label')).toBeNull()
    // Style reçu normalisé : un modèle inconnu revient aux grands chiffres.
    act(() => h.timerStyle?.({ countdown: { preset: 'segments', size: 'small', showLabel: true } } as unknown as TimerDisplayStyle))
    expect(countdown()).toHaveAttribute('data-cd-style', 'grand')
    expect(countdown()).toHaveAttribute('data-cd-size', 'small')
    // Sans libellé dans le contenu, rien sous les chiffres.
    send({ kind: 'timer', text: '04:59' })
    expect(container.querySelector('.cd-label')).toBeNull()
  })

  it('active le retour à la ligne des versets quand le payload le demande', () => {
    const { container } = render(<Projection />)
    send({ kind: 'verse', text: 'AB', reference: 'Jean 3:16-17 · LSG', verseLineBreak: true, verses: [{ n: 16, text: 'A' }, { n: 17, text: 'B' }] })
    expect(container.querySelector('.pscreen.verse-lines')).not.toBeNull()
  })

  it('rend une image de fond plein écran', () => {
    const { container } = render(<Projection />)
    send({ kind: 'image', label: 'Fond', src: 'media://m/2', mediaType: 'image' })
    expect(container.querySelector('img.pmedia')).not.toBeNull()
  })

  it('conserve les lignes, le titre et le surlignage en passant aux pages suivantes d’un chant', () => {
    const { container } = render(<Projection />)
    send({
      kind: 'song', title: 'Un chant · Strophe 1 · 1/2',
      text: 'Grâce et paix\nSur tous nos chemins\nNous marchons ensemble',
      emphasis: ['0:0'], emphasisColor: '#ffaa00'
    })
    expect(container.querySelector('.pverse')?.textContent).toBe('Grâce et paix\nSur tous nos chemins\nNous marchons ensemble')
    expect(container.querySelector('.pverse .hl')).toHaveTextContent('Grâce')
    expect(container.querySelector('.pref')).toHaveTextContent('Un chant · Strophe 1 · 1/2')
    send({ kind: 'song', title: 'Un chant · Strophe 1 · 2/2', text: 'Et nous continuons\nDans ta lumière' })
    expect(container.querySelector('.pverse')?.textContent).toBe('Et nous continuons\nDans ta lumière')
    expect(container.querySelector('.pref')).toHaveTextContent('Un chant · Strophe 1 · 2/2')
    expect(container.querySelector('.pverse .hl')).toBeNull()
  })

  it('affiche une fenêtre partagée en direct plein écran', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) }
    })
    const { container } = render(<Projection />)
    send({ kind: 'liveCapture', sourceId: 'window:42:0', sourceName: 'Back-office' })
    expect(container.querySelector('video.live-capture-video')).not.toBeNull()
  })

  it('passe à l’écran noir', () => {
    const { container } = render(<Projection />)
    send({ kind: 'black' })
    expect(container.querySelector('.pscreen.black')).not.toBeNull()
  })

  it('rend l’accueil sans texte', () => {
    const { container } = render(<Projection />)
    send({ kind: 'home', background: { src: 'media://home-bg', mediaType: 'image', scrim: 0.35 } })
    expect(container.querySelector('.pscreen.home')).not.toBeNull()
    expect(container.querySelector('img.pmedia')?.getAttribute('src')).toBe('media://home-bg')
    expect(screen.queryByText('Bienvenue')).not.toBeInTheDocument()
    expect(screen.queryByText(/Que la grâce/)).not.toBeInTheDocument()
  })

  it('enchaîne les cinq modes de projection d’un sondage', () => {
    const { container } = render(<Projection />)
    const base = {
      kind: 'poll' as const,
      question: 'Quel atelier choisir ?',
      options: [
        { label: 'Audio', votes: 3, pct: 75 },
        { label: 'Vidéo', votes: 1, pct: 25 }
      ],
      total: 4
    }

    send({ ...base, mode: 'question' })
    expect(container.querySelector('.poll-mode-question')).not.toBeNull()
    expect(screen.getByText('Audio')).toBeInTheDocument()
    expect(screen.queryByText('75%')).not.toBeInTheDocument()

    send({
      ...base,
      mode: 'qr',
      joinUrl: 'http://192.168.1.42:43120/p/test',
      qrDataUrl: 'data:image/png;base64,cXI='
    })
    expect(screen.getByAltText('QR code de participation')).toHaveAttribute('src', 'data:image/png;base64,cXI=')
    expect(screen.getByText('Scannez pour voter')).toBeInTheDocument()

    send({ ...base, mode: 'counter' })
    expect(container.querySelector('.poll-counter')).toHaveTextContent('4votes reçus')

    send({ ...base, mode: 'live' })
    expect(container.querySelectorAll('.poll-o')).toHaveLength(2)
    expect(screen.getByText('75%')).toBeInTheDocument()

    send({ ...base, mode: 'final' })
    expect(screen.getByText('Résultat final · 4 votes')).toBeInTheDocument()
  })
})

const BRAND: ProjectedChurchBrand = {
  name: 'Église de la Grâce', logoMediaId: 6, logoSrc: 'media://m/6', display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false, monthTheme: DEFAULT_MONTH_THEME
}
const VERSE: ProjectionPayload = { kind: 'verse', text: 'Car Dieu a tant aimé le monde', reference: 'Jean 3:16 · LSG' }
const relayBrand = (brand: Partial<ProjectedChurchBrand>): void => act(() => { h.churchBrand?.({ ...BRAND, ...brand }) })
const relayReference = (style: Partial<ReferenceStyle>): void => act(() => {
  h.referenceStyle?.({ preset: 'badge', position: 'top-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme', ...style })
})

describe('Projection — identité de l’église', () => {
  afterEach(() => {
    h.savedBrand = undefined
    h.media = []
  })

  it('n’affiche rien tant que ni nom ni logo ne sont renseignés', async () => {
    const { container } = render(<Projection />)
    send(VERSE)
    await act(async () => {})
    expect(container.querySelector('.church-brand')).toBeNull()
  })

  it('affiche le logo et le nom relayés, sur une ligne, au coin choisi et à la taille choisie', () => {
    const { container } = render(<Projection />)
    send({ kind: 'song', title: 'Chant', text: 'Grâce et paix' })
    relayBrand({ size: 'large' })
    const mark = container.querySelector('.pscreen > .church-brand')
    expect(mark).toHaveAttribute('data-brand-position', 'bottom-right')
    expect(mark).toHaveAttribute('data-brand-size', 'large')
    expect(mark?.querySelector('img.church-brand-logo')).toHaveAttribute('src', 'media://m/6')
    // Le nom affiché à côté suffit : le logo est décoratif.
    expect(mark?.querySelector('img')).toHaveAttribute('alt', '')
    expect(mark?.querySelector('.church-brand-name')).toHaveTextContent('Église de la Grâce')
    for (const position of ['top-left', 'top-right', 'bottom-left'] as const) {
      relayBrand({ position })
      expect(container.querySelector('.church-brand')).toHaveAttribute('data-brand-position', position)
    }
  })

  it('suit le mode d’affichage : nom seul, logo seul (nommé), ou masqué', () => {
    const { container } = render(<Projection />)
    send({ kind: 'text', text: 'Annonces' })
    relayBrand({ display: 'name' })
    expect(container.querySelector('.church-brand img')).toBeNull()
    expect(container.querySelector('.church-brand-name')).toHaveTextContent('Église de la Grâce')
    relayBrand({ display: 'logo' })
    expect(container.querySelector('.church-brand-name')).toBeNull()
    expect(screen.getByRole('img', { name: 'Église de la Grâce' })).toHaveAttribute('src', 'media://m/6')
    relayBrand({ display: 'hidden' })
    expect(container.querySelector('.church-brand')).toBeNull()
    // « Logo et nom » sans nom : le logo seul.
    relayBrand({ display: 'both', name: '' })
    expect(container.querySelector('.church-brand img')).not.toBeNull()
    expect(container.querySelector('.church-brand-name')).toBeNull()
  })

  it('laisse son coin à la référence du verset, et le bas au bandeau', () => {
    const { container } = render(<Projection />)
    const position = (): string | null | undefined => container.querySelector('.church-brand')?.getAttribute('data-brand-position')
    send(VERSE)
    // Référence par défaut en haut à gauche : la marque y passe en bas, les autres coins restent.
    relayBrand({ position: 'top-left' })
    expect(position()).toBe('bottom-left')
    relayBrand({ position: 'bottom-right' })
    expect(position()).toBe('bottom-right')
    relayReference({ preset: 'capsule', position: 'bottom-right' })
    expect(position()).toBe('top-right')
    // Référence centrée sur le même bord : elle s'étendrait jusqu'à l'identité, qui change de bord.
    relayReference({ preset: 'capsule', position: 'bottom-center' })
    expect(position()).toBe('top-right')
    relayBrand({ position: 'top-left' })
    relayReference({ preset: 'badge', position: 'top-center' })
    expect(position()).toBe('bottom-left')
    relayBrand({ position: 'bottom-right' })
    // Le bandeau occupe tout le bas : la marque monte, du même côté ; en haut, elle reste.
    relayReference({ preset: 'bandeau', position: 'top-left' })
    expect(position()).toBe('top-right')
    relayBrand({ position: 'bottom-left' })
    expect(position()).toBe('top-left')
    relayBrand({ position: 'top-left' })
    expect(position()).toBe('top-left')
    // Sans verset (chant), pas de référence à éviter.
    relayBrand({ position: 'bottom-left' })
    send({ kind: 'song', title: 'Chant', text: 'Grâce' })
    expect(position()).toBe('bottom-left')
  })

  it('reste hors de l’écran noir, de l’écran vide et du partage de fenêtre ; à l’accueil seulement sur demande', () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) }
    })
    const { container } = render(<Projection />)
    relayBrand({})
    // Accueil par défaut (« Bienvenue ») et effacement : comme l'ancien libellé.
    expect(container.querySelector('.church-brand')).not.toBeNull()
    send({ kind: 'clear' })
    expect(container.querySelector('.church-brand')).not.toBeNull()
    for (const payload of [{ kind: 'black' }, { kind: 'blank' }, { kind: 'liveCapture', sourceId: 'window:1:0', sourceName: 'Diapos' }, { kind: 'home' }] as ProjectionPayload[]) {
      send(payload)
      expect(container.querySelector('.church-brand'), payload.kind).toBeNull()
    }
    relayBrand({ showOnHome: true })
    expect(container.querySelector('.pscreen.home > .church-brand')).not.toBeNull()
    send({ kind: 'image', label: 'Fond', src: 'media://m/2', mediaType: 'image' })
    expect(container.querySelector('.church-brand')).not.toBeNull()
  })

  it('lit l’identité enregistrée au chargement, sans logo si son média est introuvable', async () => {
    h.savedBrand = { ...BRAND, logoMediaId: 99, display: 'both' }
    h.media = [{ id: 6, type: 'logo', title: 'Logo', category: 'Logos', color: '#000', src: 'media://m/6' }]
    const { container } = render(<Projection />)
    send(VERSE)
    await waitFor(() => expect(container.querySelector('.church-brand-name')).toHaveTextContent('Église de la Grâce'))
    expect(container.querySelector('.church-brand img')).toBeNull()
  })

  it('résout au chargement le logo enregistré dans la médiathèque (jamais une vidéo)', async () => {
    h.savedBrand = { ...BRAND, display: 'logo' }
    h.media = [{ id: 6, type: 'logo', title: 'Logo', category: 'Logos', color: '#000', src: 'media://m/6' }]
    const { container, unmount } = render(<Projection />)
    send(VERSE)
    await waitFor(() => expect(container.querySelector('.church-brand img')).toHaveAttribute('src', 'media://m/6'))
    unmount()
    h.media = [{ id: 6, type: 'video', title: 'Clip', category: 'Fonds', color: '#000', src: 'media://m/6' }]
    const video = render(<Projection />)
    send(VERSE)
    await act(async () => {})
    expect(video.container.querySelector('.church-brand')).toBeNull()
  })

  it('retire un logo devenu illisible et garde le nom, sans erreur', () => {
    const { container } = render(<Projection />)
    send(VERSE)
    relayBrand({})
    fireEvent.error(container.querySelector('.church-brand img') as HTMLImageElement)
    expect(container.querySelector('.church-brand img')).toBeNull()
    expect(container.querySelector('.church-brand-name')).toHaveTextContent('Église de la Grâce')
    // Un autre logo relayé ensuite s'affiche.
    relayBrand({ logoMediaId: 7, logoSrc: 'media://m/7' })
    expect(container.querySelector('.church-brand img')).toHaveAttribute('src', 'media://m/7')
  })
})

const THEME = { monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: 9 }, monthThemeSrc: 'media://m/9', monthThemeTitle: 'Thème du mois' }
const themeImage = (container: HTMLElement): Element | null => container.querySelector('.pscreen > img.month-theme')

describe('Projection — thème du mois', () => {
  afterEach(() => {
    h.savedBrand = undefined
    h.media = []
  })

  it('affiche l’image seule, nommée par son titre, dans son coin et à sa taille', () => {
    const { container } = render(<Projection />)
    send({ kind: 'song', title: 'Chant', text: 'Grâce et paix' })
    relayBrand({ ...THEME, monthTheme: { ...THEME.monthTheme, size: 'large' } })
    const theme = themeImage(container)
    expect(theme).toHaveAttribute('src', 'media://m/9')
    expect(screen.getByRole('img', { name: 'Thème du mois' })).toBe(theme)
    expect(theme).toHaveAttribute('data-theme-mode', 'corner')
    expect(theme).toHaveAttribute('data-theme-position', 'top-right')
    expect(theme).toHaveAttribute('data-theme-size', 'large')
    // Coins différents : rien à empiler.
    expect(theme).not.toHaveAttribute('data-theme-stacked')
    expect(container.querySelector('.pscreen > .church-brand')).toHaveAttribute('data-brand-position', 'bottom-right')
    // Masqué, ou sans image : rien, le logo et le nom restent.
    relayBrand({ ...THEME, monthTheme: { ...THEME.monthTheme, display: 'hidden' } })
    expect(themeImage(container)).toBeNull()
    relayBrand({ monthTheme: THEME.monthTheme })
    expect(themeImage(container)).toBeNull()
    expect(container.querySelector('.church-brand')).not.toBeNull()
  })

  it('change de bord face à la référence du verset et s’empile sur le logo du même coin, côté centre', () => {
    const { container } = render(<Projection />)
    send(VERSE)
    // Référence par défaut en haut à gauche : le thème (haut à droite) descend sur le logo (bas à droite).
    relayBrand(THEME)
    expect(themeImage(container)).toHaveAttribute('data-theme-position', 'bottom-right')
    expect(themeImage(container)).toHaveAttribute('data-theme-stacked', 'true')
    expect(container.querySelector('.church-brand')).toHaveAttribute('data-brand-position', 'bottom-right')
    // Bandeau : le logo monte en haut à droite, le thème y reste ; empilés en haut.
    relayReference({ preset: 'bandeau', position: 'top-left' })
    expect(container.querySelector('.church-brand')).toHaveAttribute('data-brand-position', 'top-right')
    expect(themeImage(container)).toHaveAttribute('data-theme-position', 'top-right')
    expect(themeImage(container)).toHaveAttribute('data-theme-stacked', 'true')
    // Logo et nom à gauche : chacun son coin.
    relayBrand({ ...THEME, position: 'bottom-left' })
    expect(themeImage(container)).not.toHaveAttribute('data-theme-stacked')
    // Identité masquée : le thème seul, sans empilement.
    relayBrand({ ...THEME, display: 'hidden' })
    expect(container.querySelector('.church-brand')).toBeNull()
    expect(themeImage(container)).toHaveAttribute('data-theme-position', 'top-right')
    expect(themeImage(container)).not.toHaveAttribute('data-theme-stacked')
  })

  it('suit le réglage de l’accueil (H et « Bienvenue ») : masqué, dans son coin ou grand au centre', () => {
    const { container } = render(<Projection />)
    // « Bienvenue » au lancement : masqué par défaut, le logo et le nom y sont.
    relayBrand(THEME)
    expect(container.querySelector('.church-brand')).not.toBeNull()
    expect(themeImage(container)).toBeNull()
    send({ kind: 'home' })
    expect(themeImage(container)).toBeNull()
    relayBrand({ ...THEME, monthTheme: { ...THEME.monthTheme, home: 'corner' } })
    expect(container.querySelector('.pscreen.home > img.month-theme')).toHaveAttribute('data-theme-position', 'top-right')
    relayBrand({ ...THEME, monthTheme: { ...THEME.monthTheme, home: 'featured' } })
    const featured = container.querySelector('.pscreen.home > img.month-theme')
    expect(featured).toHaveAttribute('data-theme-mode', 'featured')
    expect(featured).not.toHaveAttribute('data-theme-position')
    // Effacement (« Bienvenue ») : même règle ; le message reste dans le DOM, masqué par la feuille de style.
    send({ kind: 'clear' })
    expect(themeImage(container)).toHaveAttribute('data-theme-mode', 'featured')
    expect(container.querySelector('.pscreen > .pc > .pwelcome')).not.toBeNull()
    // Un contenu : de nouveau dans son coin.
    send({ kind: 'text', text: 'Annonces' })
    expect(themeImage(container)).toHaveAttribute('data-theme-mode', 'corner')
  })

  it('reste hors de l’écran noir, de l’écran vide et du partage de fenêtre', () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) }
    })
    const { container } = render(<Projection />)
    relayBrand({ ...THEME, monthTheme: { ...THEME.monthTheme, home: 'featured' } })
    for (const payload of [{ kind: 'black' }, { kind: 'blank' }, { kind: 'liveCapture', sourceId: 'window:1:0', sourceName: 'Diapos' }] as ProjectionPayload[]) {
      send(payload)
      expect(themeImage(container), payload.kind).toBeNull()
    }
  })

  it('résout au chargement le thème enregistré, et retire une image devenue illisible sans toucher au logo', async () => {
    h.savedBrand = { ...BRAND, monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: 9 } }
    h.media = [
      { id: 6, type: 'logo', title: 'Logo', category: 'Logos', color: '#000', src: 'media://m/6' },
      { id: 9, type: 'image', title: 'Oint et consacré', category: 'Annonces', color: '#000', src: 'media://m/9' }
    ]
    const { container } = render(<Projection />)
    send({ kind: 'text', text: 'Annonces' })
    await waitFor(() => expect(themeImage(container)).toHaveAttribute('src', 'media://m/9'))
    expect(themeImage(container)).toHaveAttribute('alt', 'Oint et consacré')
    fireEvent.error(themeImage(container) as HTMLImageElement)
    expect(themeImage(container)).toBeNull()
    expect(container.querySelector('.church-brand img')).toHaveAttribute('src', 'media://m/6')
  })
})
