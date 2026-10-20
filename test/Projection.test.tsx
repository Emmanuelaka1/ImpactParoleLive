// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import type { ProjectionPayload } from '@shared/types'

// Capture les callbacks branchés par la fenêtre de projection (mise à jour + contrôle).
const h = vi.hoisted(() => ({ update: null as ((p: ProjectionPayload) => void) | null }))
vi.mock('@/lib/api', () => ({
  api: {
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => { h.update = cb; return () => {} },
      onControl: () => () => {},
      onBackground: () => () => {},
      onTheme: () => () => {}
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
