// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { ProjectionBackground, ProjectionPayload, ReferenceStyle, ReturnTimer } from '@shared/types'

const h = vi.hoisted(() => ({
  projectionUpdate: null as ((p: ProjectionPayload) => void) | null,
  returnContent: null as ((p: ProjectionPayload | null) => void) | null,
  returnTimer: null as ((t: ReturnTimer) => void) | null,
  returnBackground: null as ((b: ProjectionBackground) => void) | null,
  referenceStyle: null as ((style: ReferenceStyle) => void) | null
}))

vi.mock('@/lib/api', () => ({
  api: {
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => { h.projectionUpdate = cb; return () => {} },
      onTheme: () => () => {},
      onReferenceStyle: (cb: (style: ReferenceStyle) => void) => { h.referenceStyle = cb; return () => {} }
    },
    returnScreen: {
      onContent: (cb: (p: ProjectionPayload | null) => void) => { h.returnContent = cb; return () => {} },
      onTimer: (cb: (t: ReturnTimer) => void) => { h.returnTimer = cb; return () => {} },
      onBackground: (cb: (b: ProjectionBackground) => void) => { h.returnBackground = cb; return () => {} }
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

import ReturnView from '@/return/ReturnView'

describe('ReturnView', () => {
  it('n’affiche pas de message d’attente quand aucun contenu pasteur n’est actif', () => {
    const { container } = render(<ReturnView />)
    expect(container.querySelector('.ridle')).toBeNull()
    expect(container.textContent).not.toContain('En attente')
  })

  it('affiche les passages multi-versets avec les memes badges que la projection', () => {
    const { container } = render(<ReturnView />)

    act(() => {
      h.projectionUpdate?.({
        kind: 'verse',
        text: 'AB',
        reference: 'Jean 3:12-13 · LSG · 2/4',
        verseLineBreak: true,
        verses: [
          { n: 12, text: 'Si vous ne croyez pas' },
          { n: 13, text: "Personne n'est monte au ciel" }
        ]
      })
    })

    expect(container.querySelector('.rscreen.verse-lines')).not.toBeNull()
    expect(container.querySelectorAll('.rscreen .vrow')).toHaveLength(2)
    expect([...container.querySelectorAll('.rscreen .vbadge')].map((el) => el.textContent)).toEqual(['12', '13'])
    expect(container.querySelector('.rscreen .verse-ref-label')?.textContent).toBe('Jean 3:12-13')
    expect(container.querySelector('.rscreen .verse-ref-version')).toHaveTextContent('LSG')
    expect(container.querySelector('.rscreen .rref')).not.toHaveTextContent('2/4')
    expect(container.querySelector('.rscreen .vlines')?.textContent).toContain('Si vous ne croyez pas')
    expect(container.querySelector('.rscreen .vlines')?.textContent).toContain("Personne n'est monte au ciel")
  })

  it('garde la référence dans l’en-tête mais adopte le style, la taille, la version et la casse de la salle', () => {
    const { container } = render(<ReturnView />)
    act(() => { h.projectionUpdate?.({ kind: 'verse', text: 'Aaron rapporta', reference: 'Exode 4:30 · LSG' }) })
    const reference = (): Element | null => container.querySelector('.rheader > .rref.verse-ref')
    expect(reference()).toHaveAttribute('data-ref-style', 'badge')
    act(() => { h.referenceStyle?.({ preset: 'classique', position: 'top-right', size: 'small', version: 'text', transform: 'none', colors: 'theme' }) })
    expect(reference()).toHaveAttribute('data-ref-style', 'classique')
    expect(reference()).toHaveAttribute('data-ref-size', 'small')
    expect(reference()).toHaveAttribute('data-ref-version', 'text')
    expect(reference()).toHaveAttribute('data-ref-transform', 'none')
    expect(container.querySelector('.verse-ref-version')).toHaveTextContent('LSG')
    // Toujours dans l'en-tête, à côté de l'horloge : la position ne concerne que la salle.
    expect(container.querySelector('.rmain .verse-ref')).toBeNull()
    expect(container.querySelector('.rheader > .rclock')).not.toBeNull()
  })

  it('garde l’accueil pasteur sans texte ni message d’attente', () => {
    const { container } = render(<ReturnView />)

    act(() => {
      h.returnContent?.({ kind: 'home' })
    })

    expect(container.querySelector('.ridle')).toBeNull()
    expect(container.textContent).not.toContain('En attente')
  })

  it('masque fond et décompteur en écran noir, puis retrouve leur état courant', () => {
    const { container } = render(<ReturnView />)
    act(() => {
      h.returnBackground?.({ src: 'media://pastor', mediaType: 'image', scrim: 0.4 })
      h.returnTimer?.({ text: '10:00', label: 'Prédication' })
      h.returnContent?.({ kind: 'black' })
    })
    expect(container.querySelector('.rscreen.black')).toHaveStyle({ background: '#000' })
    expect(container.querySelector('.rbg')).toBeNull()
    expect(container.querySelector('.rclock')).toBeNull()
    act(() => {
      h.returnTimer?.({ text: '09:58', label: 'Prédication' })
      h.returnContent?.({ kind: 'text', text: 'Reprise' })
    })
    expect(container.querySelector('.rbg')).toHaveAttribute('src', 'media://pastor')
    expect(container.querySelector('.rtimer-v')).toHaveTextContent('09:58')
    expect(container.querySelector('.rtext')).toHaveTextContent('Reprise')
  })

  it('retrouve la page chant dédiée et son décompteur après un écran noir', () => {
    const { container } = render(<ReturnView />)
    act(() => {
      h.projectionUpdate?.({ kind: 'song', title: 'Chant assemblée', text: 'Première page' })
      h.returnContent?.({ kind: 'black' })
      h.returnTimer?.({ text: '04:30', label: 'Chant' })
    })
    expect(container.querySelector('.rtext')).toBeNull()
    act(() => {
      h.returnContent?.({
        kind: 'song', title: 'Chant pasteur · Strophe 2 · 2/3',
        text: 'Grâce et paix\nSur tous nos chemins\nNous marchons ensemble', emphasis: ['0:0']
      })
    })
    expect(container.querySelector('.rtext')?.textContent).toBe('Grâce et paix\nSur tous nos chemins\nNous marchons ensemble')
    expect(container.querySelector('.rtext .hl')).toHaveTextContent('Grâce')
    expect(container.querySelector('.rref')).toHaveTextContent('Chant pasteur · Strophe 2 · 2/3')
    expect(container.querySelector('.rtimer-v')).toHaveTextContent('04:30')
  })
})
