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
    render(<Projection />)
    send({ kind: 'verse', text: 'Car Dieu a tant aimé le monde', reference: 'Jean 3:16' })
    expect(screen.getByText(/Car Dieu a tant aimé/)).toBeInTheDocument()
    expect(screen.getByText('Jean 3:16')).toBeInTheDocument()
  })

  it('rend un passage groupé avec badges numérotés', () => {
    const { container } = render(<Projection />)
    send({ kind: 'verse', text: 'AB', reference: 'Jean 3:16-17 · LSG · 1/2', verses: [{ n: 16, text: 'A' }, { n: 17, text: 'B' }] })
    expect(container.querySelector('.pscreen.verse-inline')).not.toBeNull()
    expect(screen.getByText('16')).toBeInTheDocument()
    expect(screen.getByText('17')).toBeInTheDocument()
    expect(screen.getByText('Jean 3:16-17')).toBeInTheDocument()
    expect(screen.queryByText(/LSG/)).not.toBeInTheDocument()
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
})
