// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import type { PollServerStartRequest, PollServerState, ProjectionPayload } from '@shared/types'
import type { Stage } from '@/operator/stage'
import { useLivePollProjection } from '@/lib/useLivePollProjection'
import { LangContext } from '@/lib/i18n'

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  start: vi.fn(),
  close: vi.fn(),
  reopen: vi.fn(),
  stop: vi.fn(),
  adjustVote: vi.fn(),
  reset: vi.fn(),
  deleteArchive: vi.fn(),
  export: vi.fn(),
  toDataURL: vi.fn()
}))

vi.mock('qrcode', () => ({
  default: { toDataURL: mocks.toDataURL }
}))

vi.mock('@/lib/api', () => ({
  api: {
    polls: {
      status: mocks.status,
      start: mocks.start,
      close: mocks.close,
      reopen: mocks.reopen,
      stop: mocks.stop,
      adjustVote: mocks.adjustVote,
      reset: mocks.reset,
      deleteArchive: mocks.deleteArchive,
      export: mocks.export
    }
  }
}))

import SondagesScreen, { resetPollSessionForTests } from '@/operator/screens/SondagesScreen'

const INACTIVE: PollServerState = {
  active: false,
  open: false,
  url: null,
  eventsUrl: null,
  question: '',
  options: [],
  total: 0,
  startedAt: null,
  localOnly: false
}

function activeState(overrides: Partial<PollServerState> = {}): PollServerState {
  return {
    active: true,
    open: true,
    url: 'http://192.168.1.42:43120/p/session-test',
    eventsUrl: 'http://192.168.1.42:43120/api/events/session-test',
    question: 'Nouvelle question ?',
    options: [
      { id: 1, label: 'Option A', votes: 0 },
      { id: 2, label: 'Option B', votes: 0 }
    ],
    total: 0,
    startedAt: '2026-07-25T12:00:00.000Z',
    localOnly: false,
    ...overrides
  }
}

const stage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })

function ProjectionHarness({ stage: fakeStage, onUpdate = () => {}, showScreen = true }: {
  stage: Stage
  onUpdate?: (payload: ProjectionPayload) => void
  showScreen?: boolean
}): JSX.Element {
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  useLivePollProjection(payload, (next) => { onUpdate(next); setPayload(next) })
  const managedStage: Stage = {
    ...fakeStage,
    go: (next, slide) => { fakeStage.go(next, slide); setPayload(next) }
  }
  return <>
    <button onClick={() => setPayload({ kind: 'black' })}>Écran noir du test</button>
    <output data-testid="projected-poll">{JSON.stringify(payload)}</output>
    {showScreen && <SondagesScreen stage={managedStage} livePayload={payload} />}
  </>
}

describe('SondagesScreen', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  beforeEach(() => {
    vi.clearAllMocks()
    resetPollSessionForTests()
    mocks.status.mockResolvedValue(INACTIVE)
    mocks.start.mockImplementation(async (request: PollServerStartRequest) => {
      const next = activeState({
        question: request.question,
        options: request.options.map((option) => ({ ...option })),
        total: request.options.reduce((sum, option) => sum + option.votes, 0)
      })
      mocks.status.mockResolvedValue(next)
      return next
    })
    mocks.close.mockImplementation(async () => {
      const next = activeState({ open: false, archivePath: 'C:\\archives\\sondage.json' })
      mocks.status.mockResolvedValue(next)
      return next
    })
    mocks.reopen.mockImplementation(async () => {
      const next = activeState({ open: true, archivePath: undefined })
      mocks.status.mockResolvedValue(next)
      return next
    })
    mocks.stop.mockResolvedValue(undefined)
    mocks.adjustVote.mockImplementation(async () => {
      const next = activeState({
        options: [
          { id: 1, label: 'Option A', votes: 1 },
          { id: 2, label: 'Option B', votes: 0 }
        ],
        total: 1
      })
      mocks.status.mockResolvedValue(next)
      return next
    })
    mocks.reset.mockImplementation(async () => {
      const next = activeState()
      mocks.status.mockResolvedValue(next)
      return next
    })
    mocks.deleteArchive.mockImplementation(async () => {
      const next = activeState({ open: false, archivePath: undefined })
      mocks.status.mockResolvedValue(next)
      return next
    })
    mocks.export.mockResolvedValue({ ok: true, message: 'Export enregistré.' })
    mocks.toDataURL.mockResolvedValue('data:image/png;base64,cXI=')
    vi.stubGlobal('confirm', vi.fn(() => true))
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) }
    })
  })

  it('comptabilise les votes sans jamais passer sous zéro', () => {
    render(<SondagesScreen stage={stage()} />)

    const decrement = screen.getAllByRole('button', { name: '-1' })[0]
    const increment = screen.getAllByRole('button', { name: '+1' })[0]
    fireEvent.click(decrement)
    expect(screen.getAllByText('0', { exact: true }).length).toBeGreaterThan(0)

    fireEvent.click(increment)
    fireEvent.click(increment)
    expect(screen.getByText('100%', { exact: true })).toBeInTheDocument()
    expect(screen.getByText(/Total votes/).textContent).toContain('2')
  })

  it('projette la question éditée et les pourcentages calculés', () => {
    const fakeStage = stage()
    render(<SondagesScreen stage={fakeStage} />)

    const question = screen.getByPlaceholderText(/Question/)
    fireEvent.change(question, { target: { value: 'Quel thème approfondir ?' } })
    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[1])
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))

    expect(fakeStage.go).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'poll',
        mode: 'question',
        question: 'Quel thème approfondir ?',
        total: 1,
        options: expect.arrayContaining([expect.objectContaining({ label: 'Option B', pct: 100 })])
      }),
      expect.objectContaining({ title: 'Quel thème approfondir ?', text: expect.stringContaining('Option B') })
    )
  })

  it('ajoute puis supprime un sondage', async () => {
    render(<SondagesScreen stage={stage()} />)

    fireEvent.click(screen.getByRole('button', { name: /Nouveau sondage/ }))
    expect(screen.getAllByText('Nouvelle question ?')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer' }).at(-1)!)
    await waitFor(() => expect(screen.getAllByText('Nouvelle question ?')).toHaveLength(1))
  })

  it('ouvre le vote local, génère le QR et synchronise les résultats live', async () => {
    const fakeStage = stage()
    const onUpdate = vi.fn()
    const view = render(<ProjectionHarness stage={fakeStage} onUpdate={onUpdate} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await waitFor(() => expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({
      question: 'Nouvelle question ?'
    })))
    expect(await screen.findByAltText('QR code du lien de vote')).toHaveAttribute('src', 'data:image/png;base64,cXI=')
    expect(screen.getByText('Collecte en cours')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    expect(fakeStage.go).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'poll', mode: 'live', joinUrl: expect.stringContaining('/p/session-test') }),
      expect.anything()
    )

    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[0])
    await waitFor(() => expect(mocks.adjustVote).toHaveBeenCalledWith(1, 1))
    view.rerender(<ProjectionHarness stage={fakeStage} onUpdate={onUpdate} showScreen={false} />)
    await waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'poll', mode: 'live', total: 1 })
    ), { timeout: 2000 })
    expect(fakeStage.go).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Collecte en cours')).not.toBeInTheDocument()
  })

  it('actualise aussi les votes manuels sans serveur tant que le même sondage reste projeté', async () => {
    const fakeStage = stage()
    render(<ProjectionHarness stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[0])
    await waitFor(() => expect(fakeStage.go).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'poll', mode: 'live', total: 1, joinUrl: undefined }), expect.anything()
    ))
    expect(fakeStage.go).toHaveBeenCalledTimes(2)
  })

  it('ne reprend jamais la projection noire à la suite d’un vote manuel', async () => {
    const fakeStage = stage()
    render(<ProjectionHarness stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    fireEvent.click(screen.getByRole('button', { name: 'Écran noir du test' }))
    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[0])
    await act(async () => { await Promise.resolve() })
    expect(fakeStage.go).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('projected-poll')).toHaveTextContent('{"kind":"black"}')
  })

  it('continue de projeter les votes manuels d’un sondage local après un changement d’onglet', async () => {
    const fakeStage = stage()
    const view = render(<ProjectionHarness stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    expect(fakeStage.go).toHaveBeenCalledTimes(1)

    // App démonte l'onglet Sondages à chaque changement ; le contenu projeté, lui, reste en direct.
    view.rerender(<ProjectionHarness stage={fakeStage} showScreen={false} />)
    expect(screen.queryByRole('button', { name: 'Projeter les résultats' })).not.toBeInTheDocument()
    view.rerender(<ProjectionHarness stage={fakeStage} />)
    await act(async () => { await Promise.resolve() })
    expect(screen.getByRole('button', { name: 'Résultats live' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[0])
    await waitFor(() => expect(fakeStage.go).toHaveBeenCalledTimes(2))
    expect(fakeStage.go).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'poll',
        mode: 'live',
        total: 1,
        joinUrl: undefined,
        options: expect.arrayContaining([expect.objectContaining({ label: 'Option A', votes: 1, pct: 100 })])
      }),
      expect.objectContaining({ text: expect.stringContaining('Option A — 100%') })
    )
    expect(screen.getByTestId('projected-poll')).toHaveTextContent('"total":1')
  })

  it('continue de suivre le sondage local à chaque vote après plusieurs allers-retours entre onglets', async () => {
    const fakeStage = stage()
    const view = render(<ProjectionHarness stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    for (let round = 1; round <= 2; round += 1) {
      view.rerender(<ProjectionHarness stage={fakeStage} showScreen={false} />)
      view.rerender(<ProjectionHarness stage={fakeStage} />)
      await act(async () => { await Promise.resolve() })
      fireEvent.click(screen.getAllByRole('button', { name: '+1' })[0])
      await waitFor(() => expect(fakeStage.go).toHaveBeenCalledTimes(1 + round))
    }
    expect(fakeStage.go).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'poll', mode: 'live', total: 2 }), expect.anything())
  })

  it('ne reprojette pas le sondage au retour sur l’onglet si un autre contenu a été projeté entre-temps', async () => {
    const fakeStage = stage()
    const view = render(<ProjectionHarness stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    view.rerender(<ProjectionHarness stage={fakeStage} showScreen={false} />)
    // Pendant que l'onglet est fermé, l'opérateur passe à l'écran noir depuis un autre écran de la régie.
    fireEvent.click(screen.getByRole('button', { name: 'Écran noir du test' }))
    view.rerender(<ProjectionHarness stage={fakeStage} />)
    await act(async () => { await Promise.resolve() })

    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[0])
    await act(async () => { await Promise.resolve() })
    expect(screen.getByText(/Total votes/).textContent).toContain('1')
    expect(fakeStage.go).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('projected-poll')).toHaveTextContent('{"kind":"black"}')
  })

  it('ne reprojette pas non plus après le retour sur l’onglet quand le sondage n’était projeté qu’en question', async () => {
    const fakeStage = stage()
    const view = render(<ProjectionHarness stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    expect(fakeStage.go).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'poll', mode: 'question' }), expect.anything())
    view.rerender(<ProjectionHarness stage={fakeStage} showScreen={false} />)
    view.rerender(<ProjectionHarness stage={fakeStage} />)
    await act(async () => { await Promise.resolve() })

    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[0])
    await act(async () => { await Promise.resolve() })
    expect(fakeStage.go).toHaveBeenCalledTimes(1)
  })

  it('copie le lien, exporte puis ferme et archive le sondage', async () => {
    render(<SondagesScreen stage={stage()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await screen.findByAltText('QR code du lien de vote')

    fireEvent.click(screen.getByRole('button', { name: 'Copier le lien' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('/p/session-test')))

    fireEvent.click(screen.getByRole('button', { name: 'CSV' }))
    await waitFor(() => expect(mocks.export).toHaveBeenCalledWith('csv'))

    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(mocks.close).toHaveBeenCalled())
    expect(await screen.findByText(/Archive créée/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer l’archive' }))
    await waitFor(() => expect(mocks.deleteArchive).toHaveBeenCalled())
    expect(await screen.findByText('Archive supprimée.')).toBeInTheDocument()
  })

  it('rouvre la même session après une fermeture au lieu d\'en démarrer une nouvelle', async () => {
    render(<SondagesScreen stage={stage()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await screen.findByAltText('QR code du lien de vote')
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(mocks.close).toHaveBeenCalled())

    fireEvent.click(await screen.findByRole('button', { name: 'Rouvrir le vote' }))
    await waitFor(() => expect(mocks.reopen).toHaveBeenCalledTimes(1))
    expect(mocks.start).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/Collecte rouverte/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ouvrir' })).not.toBeInTheDocument()
  })

  it('ignore une restauration tardive quand un nouveau sondage a déjà été ouvert', async () => {
    let resolve!: (state: PollServerState) => void
    mocks.status.mockReturnValueOnce(new Promise<PollServerState>((done) => { resolve = done }))
    render(<SondagesScreen stage={stage()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await screen.findByAltText('QR code du lien de vote')
    await act(async () => { resolve(activeState({ question: 'Ancienne session' })) })
    expect(screen.getByPlaceholderText(/Question/)).toHaveValue('Nouvelle question ?')
    expect(screen.queryByText('Ancienne session')).not.toBeInTheDocument()
  })

  it.each(['arrêt', 'fermeture'] as const)('ne réactive pas un vote après %s avec une réponse de suivi périmée', async (action) => {
    vi.useFakeTimers()
    render(<SondagesScreen stage={stage()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await act(async () => { await Promise.resolve() })
    expect(screen.getByAltText('QR code du lien de vote')).toBeInTheDocument()
    let resolve!: (state: PollServerState) => void
    mocks.status.mockClear()
    mocks.status.mockReturnValueOnce(new Promise<PollServerState>((done) => { resolve = done }))
    await act(async () => { await vi.advanceTimersByTimeAsync(2100) })
    expect(mocks.status).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: action === 'arrêt' ? 'Arrêter le partage' : 'Fermer' }))
    await act(async () => { await Promise.resolve() })
    await act(async () => { resolve(activeState()) })
    expect(screen.queryByText('Collecte en cours')).not.toBeInTheDocument()
    if (action === 'arrêt') expect(screen.queryByAltText('QR code du lien de vote')).not.toBeInTheDocument()
    else expect(screen.getByText('Collecte fermée')).toBeInTheDocument()
  })

  it.each([
    { action: 'Arrêter le partage', mock: mocks.stop },
    { action: 'Réinitialiser les votes', mock: mocks.reset },
    { action: 'Supprimer', mock: mocks.stop }
  ])('conserve le sondage et affiche l’erreur quand $action échoue', async ({ action, mock }) => {
    render(<SondagesScreen stage={stage()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await screen.findByAltText('QR code du lien de vote')
    mock.mockRejectedValueOnce(new Error('Action indisponible'))
    fireEvent.click(screen.getByRole('button', { name: action }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Action indisponible')
    expect(screen.getByText('Collecte en cours')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: action })).toBeEnabled()
  })

  it('projette la question, pas un « Scannez pour voter » sans QR, une fois le partage arrêté', async () => {
    const fakeStage = stage()
    render(<SondagesScreen stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await screen.findByAltText('QR code du lien de vote')
    expect(screen.getByRole('button', { name: 'QR code' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Arrêter le partage' }))
    await waitFor(() => expect(screen.queryByAltText('QR code du lien de vote')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'QR code' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'QR code' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Question' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    expect(fakeStage.go).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'poll', mode: 'question', joinUrl: undefined, qrDataUrl: undefined }),
      expect.anything()
    )
  })

  it('projette la question d’un autre sondage sélectionné pendant qu’un vote est diffusé', async () => {
    const fakeStage = stage()
    render(<SondagesScreen stage={fakeStage} />)
    fireEvent.click(screen.getByRole('button', { name: /Nouveau sondage/ }))
    fireEvent.change(screen.getByPlaceholderText(/Question/), { target: { value: 'Question suivante' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Nouvelle question/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await screen.findByAltText('QR code du lien de vote')

    fireEvent.click(screen.getByRole('button', { name: /Question suivante/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))
    expect(fakeStage.go).toHaveBeenLastCalledWith(
      expect.objectContaining({ question: 'Question suivante', mode: 'question', joinUrl: undefined }),
      expect.anything()
    )
  })

  it('retrouve brouillons, sélection et mode projeté au retour sur l’onglet', async () => {
    const view = render(<SondagesScreen stage={stage()} />)
    fireEvent.change(screen.getByPlaceholderText(/Question/), { target: { value: 'Premier brouillon' } })
    fireEvent.click(screen.getByRole('button', { name: /Nouveau sondage/ }))
    fireEvent.change(screen.getByPlaceholderText(/Question/), { target: { value: 'Second brouillon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    await waitFor(() => expect(mocks.status).toHaveBeenCalled())
    view.unmount()

    render(<SondagesScreen stage={stage()} />)
    await act(async () => { await Promise.resolve() })
    expect(screen.getByText('Premier brouillon')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Question/)).toHaveValue('Second brouillon')
    expect(screen.getByRole('button', { name: 'Résultats live' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('fusionne le sondage diffusé au retour sans effacer les autres brouillons ni le mode projeté', async () => {
    const view = render(<SondagesScreen stage={stage()} />)
    fireEvent.click(screen.getByRole('button', { name: /Nouveau sondage/ }))
    fireEvent.change(screen.getByPlaceholderText(/Question/), { target: { value: 'Brouillon suivant' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Nouvelle question/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    await screen.findByAltText('QR code du lien de vote')
    fireEvent.click(screen.getByRole('button', { name: 'Résultats live' }))
    view.unmount()

    mocks.status.mockResolvedValue(activeState({
      options: [
        { id: 1, label: 'Option A', votes: 3 },
        { id: 2, label: 'Option B', votes: 1 }
      ],
      total: 4
    }))
    render(<SondagesScreen stage={stage()} />)
    await waitFor(() => expect(screen.getByText(/Total votes/).textContent).toContain('4'))
    expect(screen.getByText('Brouillon suivant')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Nouvelle question/ })).toHaveLength(1)
    expect(screen.getByText('Collecte en cours')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Résultats live' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('nomme chaque réponse et rattache ses boutons de vote à la réponse concernée', () => {
    render(<SondagesScreen stage={stage()} />)
    const answers = [screen.getByRole('textbox', { name: 'Réponse 1' }), screen.getByRole('textbox', { name: 'Réponse 2' })]
    const plus = screen.getAllByRole('button', { name: '+1' })
    const minus = screen.getAllByRole('button', { name: '-1' })
    const remove = screen.getAllByRole('button', { name: 'Supprimer l’option' })
    answers.forEach((answer, index) => {
      expect(answer.id).toBeTruthy()
      expect(plus[index]).toHaveAttribute('aria-describedby', answer.id)
      expect(minus[index]).toHaveAttribute('aria-describedby', answer.id)
      expect(remove[index]).toHaveAttribute('aria-describedby', answer.id)
    })
    expect(document.querySelectorAll('.poll-editor-card .poll-options i.ti:not([aria-hidden="true"])')).toHaveLength(0)
  })

  it('crée les sondages par défaut dans la langue de l’interface', () => {
    render(<LangContext.Provider value="en"><SondagesScreen stage={stage()} /></LangContext.Provider>)
    expect(screen.getByPlaceholderText(/Question/)).toHaveValue('New question?')
    expect(screen.getByRole('textbox', { name: 'Answer 1' })).toHaveValue('Option A')
    fireEvent.click(screen.getByRole('button', { name: /Add an option/ }))
    expect(screen.getByRole('textbox', { name: 'Answer 3' })).toHaveValue('Option 3')
  })
})
