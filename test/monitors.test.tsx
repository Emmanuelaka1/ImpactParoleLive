// @vitest-environment jsdom
import { act, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'
import { publishReturnTimer } from '@/lib/returnbus'
import { publishReferenceStyle } from '@/lib/referenceStyleBus'
import { publishTimerStyle } from '@/lib/timerStyleBus'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { MonitorChurchBrand, ProjectionMonitorFrame, ReturnPreview, SlideBox, slideContent } from '@/operator/monitors'
import { publishChurchBrand } from '@/lib/churchBrandBus'
import { DEFAULT_CHURCH_BRAND, DEFAULT_MONTH_THEME, type ChurchBrandScreen } from '@shared/churchBrand'
import type { MediaItem } from '@shared/types'

afterEach(() => {
  act(() => {
    publishReturnTimer(null)
    publishReferenceStyle(DEFAULT_REFERENCE_STYLE)
    publishTimerStyle(DEFAULT_TIMER_STYLE)
  })
})

describe('moniteurs de la régie', () => {
  it('lit le décompteur pasteur sur le bus et revient à l’horloge quand il s’arrête', () => {
    const { container } = render(<ReturnPreview content={{ ref: 'Jean 3:16', text: 'Car Dieu a tant aimé' }} />)
    expect(container.querySelector('.rprev-clock')).not.toHaveClass('rprev-clock-timer')
    act(() => publishReturnTimer({ text: '04:59', label: 'Prédication', alert: 'warn' }))
    expect(container.querySelector('.rprev-clock-timer')).toHaveClass('warn')
    expect(container.querySelector('.rprev-timer-l')).toHaveTextContent('Prédication')
    expect(container.querySelector('.rprev-timer-v')).toHaveTextContent('04:59')
    act(() => publishReturnTimer(null))
    expect(container.querySelector('.rprev-clock-timer')).toBeNull()
    expect(container.querySelector('.rprev-text')).toHaveTextContent('Car Dieu a tant aimé')
  })

  it('montre en miniature l’horloge et le minuteur aux styles de l’écran pasteur, et les suit à chaud', () => {
    const { container } = render(<ReturnPreview content={{ ref: 'Jean 3:16', text: 'Car Dieu a tant aimé' }} />)
    const clock = (): Element | null => container.querySelector('.rprev > .rprev-clock.td')
    expect(clock()).toHaveAttribute('data-td-style', 'panneau')
    act(() => { publishTimerStyle({ ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'capsule', size: 'large' }, timer: { ...DEFAULT_TIMER_STYLE.timer, preset: 'contour', progress: true } }) })
    expect(clock()).toHaveAttribute('data-td-style', 'capsule')
    expect(clock()).toHaveAttribute('data-td-size', 'large')
    act(() => publishReturnTimer({ text: '-00:05', label: 'Prédication', alert: 'over', progress: 1 }))
    const timer = container.querySelector('.rprev > .rprev-clock-timer.td') as HTMLElement
    expect(timer).toHaveAttribute('data-td-style', 'contour')
    expect(timer).toHaveAttribute('data-td-state', 'over')
    expect(timer.querySelector('.td-progress')).not.toBeNull()
    expect(timer.querySelector('.td-state')).toHaveTextContent('Temps dépassé')
  })

  it('rend fond, voile et versets avec emphase dans le cadre assemblée', () => {
    const { container } = render(
      <ProjectionMonitorFrame background={{ src: 'media://fond', mediaType: 'image', scrim: 0.4 }}>
        <SlideBox slide={{ title: 'Jean 3:16-17', text: 'A B', verses: [{ n: 16, text: 'Car Dieu' }, { n: 17, text: 'En effet' }] }} emphasis={new Set(['17:0'])} />
      </ProjectionMonitorFrame>
    )
    expect(container.querySelector('img.slidebox-bg')).toHaveAttribute('src', 'media://fond')
    expect(container.querySelector('.slidebox-scrim')).toHaveStyle({ opacity: '0.4' })
    expect([...container.querySelectorAll('.vbadge')].map((el) => el.textContent)).toEqual(['16', '17'])
    expect(container.querySelector('.hl')).toHaveTextContent('En')
  })

  it('reflète en miniature le style de la référence de la salle, et le suit à chaud', () => {
    const verse = { title: 'Exode 4:30 · LSG', text: 'Aaron rapporta toutes les paroles' }
    const { container, rerender } = render(<ProjectionMonitorFrame><SlideBox slide={verse} reference={verse.title} /></ProjectionMonitorFrame>)
    const mini = (): Element | null => container.querySelector('.slidebox-main > .mref.verse-ref')
    expect(mini()).toHaveAttribute('data-ref-style', 'badge')
    expect(mini()).toHaveAttribute('data-ref-position', 'top-left')
    expect(container.querySelector('.verse-ref-version')).toHaveTextContent('LSG')
    act(() => { publishReferenceStyle({ preset: 'capsule', position: 'bottom-right', size: 'small', version: 'hidden', transform: 'uppercase', colors: 'theme' }) })
    expect(mini()).toHaveAttribute('data-ref-style', 'capsule')
    expect(mini()).toHaveAttribute('data-ref-position', 'bottom-right')
    expect(container.querySelector('.verse-ref-version')).toBeNull()
    // Sous le verset : la référence suit le texte dans le flux.
    act(() => { publishReferenceStyle({ preset: 'classique', position: 'top-left', size: 'medium', version: 'badge', transform: 'theme', colors: 'theme' }) })
    expect(mini()).toHaveAttribute('data-ref-position', 'below-text')
    expect(container.querySelector('.slidebox-main > .big + .mref')).not.toBeNull()
    // Sans verset (chant, texte) ni pour un média : aucune référence.
    rerender(<ProjectionMonitorFrame><SlideBox slide={verse} /></ProjectionMonitorFrame>)
    expect(mini()).toBeNull()
    rerender(<ProjectionMonitorFrame><SlideBox slide={{ ...verse, media: { src: 'media://i', type: 'image' } }} reference={verse.title} /></ProjectionMonitorFrame>)
    expect(container.querySelector('.mref')).toBeNull()
  })

  it('place la référence du pasteur dans l’en-tête de sa miniature, au même style', () => {
    act(() => { publishReferenceStyle({ preset: 'encadre', position: 'bottom-left', size: 'large', version: 'text', transform: 'none', colors: 'custom', accent: '#e8607a' }) })
    const content = { ref: 'Jean 3:16 · LSG', text: 'Car Dieu a tant aimé' }
    const { container, rerender } = render(<ReturnPreview content={content} reference={content.ref} />)
    const mini = container.querySelector('.rprev > .mref.verse-ref') as HTMLElement
    expect(mini).toHaveAttribute('data-ref-style', 'encadre')
    expect(mini).toHaveAttribute('data-ref-size', 'large')
    expect(mini.style.getPropertyValue('--ref-custom-accent')).toBe('#e8607a')
    expect(container.querySelector('.rprev-main .mref')).toBeNull()
    rerender(<ReturnPreview content={null} reference={content.ref} />)
    expect(container.querySelector('.mref')).toBeNull()
  })

  it('met en page les versets de la miniature pasteur comme la fenêtre de retour', () => {
    const content = { ref: 'Jean 3:16-17', text: 'A B', verses: [{ n: 16, text: 'Car Dieu' }, { n: 17, text: 'En effet' }] }
    const rprev = (container: HTMLElement): Element => container.querySelector('.rprev') as Element
    // En direct : le réglage figé dans le payload reçu l'emporte sur le réglage courant.
    const live = render(<ReturnPreview content={content} layout={{ kind: 'verse', verseLineBreak: false }} verseLineBreak />)
    expect(rprev(live.container)).toHaveClass('verse-inline')
    expect(rprev(live.container)).not.toHaveClass('verse-lines')
    live.unmount()
    // En aperçu : un verset sans réglage suit le réglage courant.
    const preview = render(<ReturnPreview content={content} layout={{ kind: 'verse' }} verseLineBreak />)
    expect(rprev(preview.container)).toHaveClass('verse-lines')
    preview.unmount()
    // Un chant ou aucun contenu : aucune mise en page de versets.
    const song = render(<ReturnPreview content={{ ref: 'Grâce infinie', text: 'Refrain' }} layout={{ kind: 'song' }} verseLineBreak />)
    expect(rprev(song.container).className).toBe('rprev')
    song.rerender(<ReturnPreview content={null} layout={{ kind: 'verse' }} verseLineBreak />)
    expect(rprev(song.container).className).toBe('rprev')
  })

  it('n’envoie aucun texte au pasteur pour un média', () => {
    expect(slideContent({ title: 'Vidéo · Fonds', text: 'Boucle', media: { src: 'media://v', type: 'video' } })).toBeNull()
    expect(slideContent({ title: 'Annonce', text: 'Bienvenue' })).toEqual({ ref: 'Annonce', text: 'Bienvenue', verses: undefined, emphasis: undefined, emphasisColor: undefined })
  })

  it('ajuste le texte à la cellule moins la place réservée à l’identité de l’église', async () => {
    // jsdom n'a pas de mise en page : cellule de 100 × 300 px, texte de 6 lignes à la taille donnée.
    const stubs = {
      clientHeight: function (this: HTMLElement) { return this.classList.contains('slidebox-main') ? 100 : 0 },
      clientWidth: function (this: HTMLElement) { return this.classList.contains('slidebox-main') ? 300 : 0 },
      scrollHeight: function (this: HTMLElement) { return (Number.parseFloat(this.style.fontSize) || 16) * 6 },
      scrollWidth: function () { return 100 }
    }
    const originals = Object.keys(stubs).map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const)
    for (const [name, get] of Object.entries(stubs)) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get })
    // Rembourrage posé par styles/churchBrand.css quand l'identité occupe le bas de la cellule.
    const reserve = document.createElement('style')
    document.head.append(reserve)
    try {
      const text = (container: HTMLElement): HTMLElement => container.querySelector('.big.autofit') as HTMLElement
      const free = render(<ProjectionMonitorFrame><SlideBox slide={{ title: 'Jean 3:16', text: 'Car Dieu a tant aimé le monde' }} /></ProjectionMonitorFrame>)
      await waitFor(() => expect(text(free.container).style.fontSize).toBe('16px'))
      free.unmount()

      reserve.textContent = '.slidebox-main { padding-bottom: 40px; }'
      const reserved = render(<ProjectionMonitorFrame><SlideBox slide={{ title: 'Jean 3:16', text: 'Car Dieu a tant aimé le monde' }} /></ProjectionMonitorFrame>)
      // (100 − 40 − 2) / 6 lignes : 9,5 px au pas de 0,5 px.
      await waitFor(() => expect(text(reserved.container).style.fontSize).toBe('9.5px'))
    } finally {
      reserve.remove()
      for (const [name, descriptor] of originals) {
        if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
      }
    }
  })
})

describe('moniteurs de la régie — thème du mois', () => {
  const brand = {
    name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false,
    monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: 9 }
  } as const
  const media: MediaItem[] = [
    { id: 6, type: 'logo', title: 'Logo', category: 'Logos', color: '#000', src: 'media://m/6' },
    { id: 9, type: 'image', title: 'Thème du mois', category: 'Annonces', color: '#000', src: 'media://m/9' }
  ]
  const frame = (screen: ChurchBrandScreen, verse = false): JSX.Element => (
    <ProjectionMonitorFrame overlay={<MonitorChurchBrand screen={screen} verse={verse} />}>
      <SlideBox slide={{ title: 'Jean 3:16', text: 'Car Dieu a tant aimé le monde' }} />
    </ProjectionMonitorFrame>
  )
  afterEach(() => { act(() => { publishChurchBrand(DEFAULT_CHURCH_BRAND, []) }) })

  it('montre le thème en miniature, empilé sur le logo du même coin face à la référence du verset', () => {
    act(() => { publishChurchBrand(brand, media) })
    const verse = render(frame('verse', true))
    const theme = verse.container.querySelector('.slidebox > img.month-theme')
    expect(theme).toHaveAttribute('src', 'media://m/9')
    expect(theme).toHaveAttribute('alt', 'Thème du mois')
    expect(theme).toHaveAttribute('data-theme-position', 'bottom-right')
    expect(theme).toHaveAttribute('data-theme-stacked', 'true')
    expect(verse.container.querySelector('.slidebox > .church-brand')).toHaveAttribute('data-brand-position', 'bottom-right')
    verse.unmount()
    // Sans référence (texte libre) : son coin, en haut à droite.
    const text = render(frame('text'))
    expect(text.container.querySelector('.slidebox > img.month-theme')).toHaveAttribute('data-theme-position', 'top-right')
    expect(text.container.querySelector('.slidebox > img.month-theme')).not.toHaveAttribute('data-theme-stacked')
  })

  it('suit le réglage de l’accueil et reste hors de l’écran noir', () => {
    act(() => { publishChurchBrand(brand, media) })
    const { container, rerender } = render(frame('home'))
    expect(container.querySelector('.month-theme')).toBeNull()
    act(() => { publishChurchBrand({ ...brand, monthTheme: { ...brand.monthTheme, home: 'featured' } }, media) })
    expect(container.querySelector('.slidebox > img.month-theme')).toHaveAttribute('data-theme-mode', 'featured')
    rerender(frame('clear'))
    expect(container.querySelector('.slidebox > img.month-theme')).toHaveAttribute('data-theme-mode', 'featured')
    rerender(frame('black'))
    expect(container.querySelector('.month-theme')).toBeNull()
  })
})
