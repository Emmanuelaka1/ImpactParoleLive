// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PollServerState, ProjectionPayload } from '@shared/types'

const { status } = vi.hoisted(() => ({ status: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { polls: { status } } }))
import { useLivePollProjection } from '@/lib/useLivePollProjection'

type PollPayload = Extract<ProjectionPayload, { kind: 'poll' }>
const projected = (overrides: Partial<PollPayload> = {}): PollPayload => ({
  kind: 'poll', question: 'Quel thème ?', mode: 'live', joinUrl: 'http://local/p/session-1',
  total: 0, options: [{ label: 'A', votes: 0, pct: 0 }, { label: 'B', votes: 0, pct: 0 }],
  ...overrides
})
const state = (overrides: Partial<PollServerState> = {}): PollServerState => ({
  active: true, open: true, url: 'http://local/p/session-1', eventsUrl: null,
  question: 'Quel thème ?', options: [{ id: 1, label: 'A', votes: 1 }, { id: 2, label: 'B', votes: 0 }],
  total: 1, startedAt: '2026-10-20T10:00:00Z', localOnly: true, ...overrides
})
const flush = async (): Promise<void> => { await act(async () => { await Promise.resolve() }) }
const tick = async (): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(700) }) }

beforeEach(() => { vi.useFakeTimers(); status.mockReset(); status.mockResolvedValue(state()) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('useLivePollProjection', () => {
  it.each(['live', 'counter'] as const)('actualise %s et les pourcentages sans modifier le contenu projeté', async (mode) => {
    const payload = projected({ mode, question: 'Question affichée', qrDataUrl: 'data:test' })
    const onUpdate = vi.fn()
    renderHook(() => useLivePollProjection(payload, onUpdate))
    await flush()
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenLastCalledWith({
      ...payload, total: 1,
      options: [{ label: 'A', votes: 1, pct: 100 }, { label: 'B', votes: 0, pct: 0 }]
    })
    await tick()
    expect(onUpdate).toHaveBeenCalledTimes(1)
    status.mockResolvedValue(state({ options: [{ id: 1, label: 'A', votes: 1 }, { id: 2, label: 'B', votes: 1 }], total: 2 }))
    await tick()
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({
      total: 2, options: [{ label: 'A', votes: 1, pct: 50 }, { label: 'B', votes: 1, pct: 50 }]
    }))
  })

  it.each([
    null, { kind: 'black' }, { kind: 'text', text: 'Prédication' },
    projected({ mode: 'question' }), projected({ mode: 'qr' }), projected({ mode: 'final' }),
    projected({ joinUrl: undefined })
  ] as (ProjectionPayload | null)[])('ne suit pas un contenu qui ne demande pas de votes live : %j', async (payload) => {
    const onUpdate = vi.fn()
    renderHook(() => useLivePollProjection(payload, onUpdate))
    await tick()
    expect(status).not.toHaveBeenCalled()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it.each([false, true])('ignore une réponse d’une autre session (serveur actif=%s)', async (active) => {
    status.mockResolvedValue(state({ active, url: 'http://local/p/session-2' }))
    const onUpdate = vi.fn()
    renderHook(() => useLivePollProjection(projected(), onUpdate))
    await flush()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('ignore un serveur arrêté ainsi que les modifications de question ou réponses sans votes nouveaux', async () => {
    const onUpdate = vi.fn()
    const payload = projected()
    status.mockResolvedValue(state({ active: false }))
    renderHook(() => useLivePollProjection(payload, onUpdate))
    await flush()
    expect(onUpdate).not.toHaveBeenCalled()
    status.mockResolvedValue(state({ question: 'Autre titre', total: 0, options: [{ id: 1, label: 'A', votes: 0 }, { id: 2, label: 'B', votes: 0 }] }))
    await tick()
    expect(onUpdate).not.toHaveBeenCalled()
    status.mockResolvedValue(state({ options: [{ id: 1, label: 'Autre réponse', votes: 1 }] }))
    await tick()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it.each([{ kind: 'black' }, { kind: 'text', text: 'Autre contenu' }] as ProjectionPayload[])('abandonne une réponse tardive après %j', async (replacement) => {
    let resolve!: (next: PollServerState) => void
    status.mockReturnValueOnce(new Promise<PollServerState>((done) => { resolve = done }))
    const onUpdate = vi.fn()
    const view = renderHook(({ payload }: { payload: ProjectionPayload | null }) => useLivePollProjection(payload, onUpdate), {
      initialProps: { payload: projected() as ProjectionPayload | null }
    })
    view.rerender({ payload: replacement })
    await act(async () => { resolve(state()) })
    await tick()
    expect(onUpdate).not.toHaveBeenCalled()
    expect(status).toHaveBeenCalledTimes(1)
  })

  it('ne superpose aucune requête même lors d’un changement de session et écarte l’ancienne réponse', async () => {
    let resolve!: (next: PollServerState) => void
    status.mockReturnValueOnce(new Promise<PollServerState>((done) => { resolve = done }))
    const onUpdate = vi.fn()
    const view = renderHook(({ payload }) => useLivePollProjection(payload, onUpdate), { initialProps: { payload: projected() } })
    await tick()
    await tick()
    view.rerender({ payload: projected({ joinUrl: 'http://local/p/session-2' }) })
    await tick()
    expect(status).toHaveBeenCalledTimes(1)
    await act(async () => { resolve(state()) })
    expect(onUpdate).not.toHaveBeenCalled()
    status.mockResolvedValue(state({ url: 'http://local/p/session-2', total: 2, options: [{ id: 1, label: 'A', votes: 2 }, { id: 2, label: 'B', votes: 0 }] }))
    await tick()
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ joinUrl: 'http://local/p/session-2', total: 2 }))
  })

  it('récupère après une erreur sans promesse rejetée et utilise le callback courant', async () => {
    status.mockRejectedValueOnce(new Error('IPC indisponible'))
    const firstUpdate = vi.fn()
    const nextUpdate = vi.fn()
    const payload = projected()
    const view = renderHook(({ onUpdate }) => useLivePollProjection(payload, onUpdate), { initialProps: { onUpdate: firstUpdate } })
    await flush()
    expect(firstUpdate).not.toHaveBeenCalled()
    view.rerender({ onUpdate: nextUpdate })
    await tick()
    expect(firstUpdate).not.toHaveBeenCalled()
    expect(nextUpdate).toHaveBeenCalledOnce()
  })

  it('annule ses publications et son suivi au démontage', async () => {
    let resolve!: (next: PollServerState) => void
    status.mockReturnValueOnce(new Promise<PollServerState>((done) => { resolve = done }))
    const onUpdate = vi.fn()
    const view = renderHook(() => useLivePollProjection(projected(), onUpdate))
    view.unmount()
    await act(async () => { resolve(state()) })
    await tick()
    expect(onUpdate).not.toHaveBeenCalled()
    expect(status).toHaveBeenCalledTimes(1)
  })
})
