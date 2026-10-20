// @vitest-environment jsdom
import { useEffect, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectionPayload } from '@shared/types'

// Abonnements des fenêtres de sortie : les tests poussent les contenus à la main.
// Comme le preload, un nouvel abonné reçoit aussitôt le dernier contenu.
const h = vi.hoisted(() => ({
  latest: null as ProjectionPayload | null,
  update: new Set<(p: ProjectionPayload) => void>(),
  content: new Set<(p: ProjectionPayload | null) => void>()
}))
vi.mock('@/lib/api', () => ({
  api: {
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => {
        h.update.add(cb)
        if (h.latest) cb(h.latest)
        return () => { h.update.delete(cb) }
      }
    },
    returnScreen: { onContent: (cb: (p: ProjectionPayload | null) => void) => { h.content.add(cb); return () => { h.content.delete(cb) } } }
  }
}))

import { api } from '@/lib/api'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { OutputBoundary } from '@/components/OutputBoundary'
import { RootBoundary } from '@/operator/RootBoundary'
import { ScreenBoundary } from '@/operator/DeferredScreen'

let errorLog: ReturnType<typeof vi.spyOn>
beforeEach(() => { errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined) })
afterEach(() => { errorLog.mockRestore(); h.latest = null; h.update.clear(); h.content.clear() })

/** Sortie simulée : rend le dernier contenu reçu, et échoue sur un contenu « cassé ». */
function FakeOutput(): JSX.Element {
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  useEffect(() => api.projection.onUpdate(setPayload), [])
  if (payload?.kind === 'text' && payload.text === 'cassé') throw new Error('Contenu inattendu')
  return <p>{payload?.kind === 'text' ? payload.text : 'attente'}</p>
}
const send = (p: ProjectionPayload): void => act(() => {
  h.latest = p
  for (const cb of [...h.update]) cb(p)
})

function Boom({ fail }: { fail: boolean }): JSX.Element {
  if (fail) throw new Error('Rendu impossible')
  return <p>Rendu sain</p>
}

describe('frontières d’erreur', () => {
  it('remplace le sous-arbre par le repli, journalise, puis se réinitialise avec une nouvelle clé', () => {
    const view = render(<ErrorBoundary resetKey={1} fallback={(reset) => <button onClick={reset}>Repli</button>}><Boom fail /></ErrorBoundary>)
    expect(screen.getByRole('button', { name: 'Repli' })).toBeInTheDocument()
    expect(errorLog).toHaveBeenCalledWith('[ErrorBoundary]', expect.any(Error), expect.any(String))
    view.rerender(<ErrorBoundary resetKey={2} fallback="Repli"><Boom fail={false} /></ErrorBoundary>)
    expect(screen.getByText('Rendu sain')).toBeInTheDocument()
  })

  it('garde la fenêtre de projection en noir puis réaffiche le contenu suivant', () => {
    const { container } = render(<OutputBoundary target="projection"><FakeOutput /></OutputBoundary>)
    send({ kind: 'text', text: 'Bienvenue' })
    expect(screen.getByText('Bienvenue')).toBeInTheDocument()
    send({ kind: 'text', text: 'cassé' })
    expect(container.querySelector('.pscreen.black')).not.toBeNull()
    send({ kind: 'text', text: 'Reprise' })
    expect(container.querySelector('.pscreen.black')).toBeNull()
    expect(screen.getByText('Reprise')).toBeInTheDocument()
  })

  it('écoute aussi les envois pasteur pour l’écran de retour', () => {
    const { container, unmount } = render(<OutputBoundary target="return"><Boom fail /></OutputBoundary>)
    expect(container.querySelector('.rscreen.black')).toHaveStyle({ background: '#000' })
    expect(h.content.size).toBe(1)
    unmount()
    expect(h.content.size).toBe(0)
    expect(h.update.size).toBe(0)
  })

  it('propose de recharger la console au lieu d’une régie blanche', () => {
    render(<RootBoundary><Boom fail /></RootBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent('La console a rencontré une erreur.')
    expect(screen.getByRole('button', { name: 'Recharger la console' })).toBeInTheDocument()
  })

  it('affiche le repli de la console dans la langue de la régie, sans son contexte', () => {
    document.documentElement.lang = 'en'
    try {
      render(<RootBoundary><Boom fail /></RootBoundary>)
      expect(screen.getByRole('alert')).toHaveTextContent('The console ran into an error.')
      expect(screen.getByRole('button', { name: 'Reload the console' })).toBeInTheDocument()
    } finally {
      document.documentElement.lang = ''
    }
  })

  it('protège un écran chargé d’emblée et permet de le relancer', () => {
    let fail = true
    function Flaky(): JSX.Element { return <Boom fail={fail} /> }
    render(<ScreenBoundary><Flaky /></ScreenBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(screen.getByText('Rendu sain')).toBeInTheDocument()
  })
})
