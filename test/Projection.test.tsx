// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import type { ProjectionPayload, ReferenceStyle, TimerDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'

// Capture les callbacks branchés par la fenêtre de projection (mise à jour + contrôle).
const h = vi.hoisted(() => ({
  update: null as ((p: ProjectionPayload) => void) | null,
  referenceStyle: null as ((style: ReferenceStyle) => void) | null,
  timerStyle: null as ((style: TimerDisplayStyle) => void) | null
}))
vi.mock('@/lib/api', () => ({
  api: {
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => { h.update = cb; return () => {} },
      onControl: () => () => {},
      onBackground: () => () => {},
      onTheme: () => () => {},
      onReferenceStyle: (cb: (style: ReferenceStyle) => void) => { h.referenceStyle = cb; return () => {} },
      onTimerStyle: (cb: (style: TimerDisplayStyle) => void) => { h.timerStyle = cb; return () => {} }
    },
    media: { list: async () => [] },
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
        verseLineBreak: false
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
    expect(screen.queryByText('Église')).not.toBeInTheDocument()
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
    expect(screen.queryByText('Église')).not.toBeInTheDocument()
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
