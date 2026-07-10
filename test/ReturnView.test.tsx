// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { ProjectionBackground, ProjectionPayload, ReturnTimer } from '@shared/types'

const h = vi.hoisted(() => ({
  projectionUpdate: null as ((p: ProjectionPayload) => void) | null,
  returnContent: null as ((p: ProjectionPayload | null) => void) | null,
  returnTimer: null as ((t: ReturnTimer) => void) | null,
  returnBackground: null as ((b: ProjectionBackground) => void) | null
}))

vi.mock('@/lib/api', () => ({
  api: {
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => { h.projectionUpdate = cb; return () => {} },
      onTheme: () => () => {}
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
    expect(container.querySelector('.rscreen .rref')?.textContent).toBe('Jean 3:12-13')
    expect(container.querySelector('.rscreen .vlines')?.textContent).toContain('Si vous ne croyez pas')
    expect(container.querySelector('.rscreen .vlines')?.textContent).toContain("Personne n'est monte au ciel")
  })

  it('garde l’accueil pasteur sans texte ni message d’attente', () => {
    const { container } = render(<ReturnView />)

    act(() => {
      h.returnContent?.({ kind: 'home' })
    })

    expect(container.querySelector('.ridle')).toBeNull()
    expect(container.textContent).not.toContain('En attente')
  })
})
