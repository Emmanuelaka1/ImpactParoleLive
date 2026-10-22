// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor, type RenderHookResult } from '@testing-library/react'
import type { AudioSuggestionHistoryItem } from '@shared/types'
import type { Stage } from '@/operator/stage'
import { translate } from '@/lib/i18n'

const h = vi.hoisted(() => ({ search: vi.fn(), list: vi.fn(), record: vi.fn(), updateStatus: vi.fn(), clear: vi.fn() }))
vi.mock('@/lib/api', () => ({
  api: {
    bible: { search: h.search },
    audioHistory: { list: h.list, record: h.record, updateStatus: h.updateStatus, clear: h.clear }
  }
}))
vi.mock('@/lib/deroule', async (importOriginal) => ({ ...await importOriginal<typeof import('@/lib/deroule')>(), addToDeroule: vi.fn() }))

import { addToDeroule } from '@/lib/deroule'
import { useAudioSuggestions, type AudioSuggestions } from '@/operator/screens/audio/useAudioSuggestions'

const jean316 = { reference: 'Jean 3:16', versionCode: 'LSG', text: 'Car Dieu a tant aimé le monde', book: 'Jean', chapter: 3, verse: 16, score: 100 }
const stage: Stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
const older: AudioSuggestionHistoryItem = {
  id: 40, transcript: 'Romains 8:28', reference: 'Romains 8:28', versionCode: 'LSG', text: 'Toutes choses concourent',
  confidence: 90, kind: 'explicit_reference', matchedQuery: 'Romains 8:28', status: 'ignored', createdAt: '2026-07-25T09:00:00.000Z'
}

function setup(transcript = ''): RenderHookResult<AudioSuggestions, { transcript: string }> {
  return renderHook(({ transcript: text }) => useAudioSuggestions(text, stage), { initialProps: { transcript } })
}

/** Attend la suggestion « Jean 3:16 » détectée après la pause de saisie. */
async function detectJean(view: RenderHookResult<AudioSuggestions, { transcript: string }>): Promise<AudioSuggestionHistoryItem> {
  view.rerender({ transcript: 'Il est écrit en Jean 3:16' })
  await waitFor(() => expect(view.result.current.hits).toHaveLength(1), { timeout: 2500 })
  return view.result.current.hits[0]
}

describe('useAudioSuggestions — suggestions bibliques de la transcription', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.list.mockResolvedValue([older])
    h.search.mockImplementation(async (query: string) => query === 'Jean 3:16' ? [jean316] : [])
    h.record.mockImplementation(async (items: Array<Record<string, unknown>>) =>
      items.map((item, index) => ({ ...item, id: index + 1, status: 'detected', createdAt: '2026-07-25T10:00:00.000Z' })))
    h.updateStatus.mockImplementation(async (id: number, status: string) => ({ ...older, id, reference: 'Jean 3:16', status }))
    h.clear.mockResolvedValue(undefined)
    vi.mocked(addToDeroule).mockResolvedValue(undefined)
  })

  it('charge l’historique à l’ouverture et signale un historique illisible', async () => {
    const view = setup()
    expect(view.result.current.historyBusy).toBe(true)
    await waitFor(() => expect(view.result.current.historyBusy).toBe(false))
    expect(h.list).toHaveBeenCalledWith(100)
    expect(view.result.current.history).toEqual([older])

    h.list.mockRejectedValueOnce(new Error('Base illisible'))
    const failing = setup()
    await waitFor(() => expect(failing.result.current.historyError).toBe('Base illisible'))
  })

  it('cherche les références citées dans la Bible puis historise la suggestion', async () => {
    const view = setup()
    const hit = await detectJean(view)
    expect(h.search).toHaveBeenCalledWith('Jean 3:16')
    expect(hit).toMatchObject({ id: 1, reference: 'Jean 3:16', status: 'detected' })
    expect(h.record).toHaveBeenCalledOnce()
    expect(view.result.current.history.map((item) => item.id)).toEqual([1, 40])
  })

  it('efface les suggestions quand la transcription redevient trop courte', async () => {
    const view = setup()
    await detectJean(view)
    view.rerender({ transcript: 'Amen' })
    await waitFor(() => expect(view.result.current.hits).toEqual([]), { timeout: 2500 })
  })

  it('mesure le délai entre la fin de parole et la suggestion', async () => {
    const view = setup()
    act(() => view.result.current.markSpeechEnd(performance.now()))
    await detectJean(view)
    expect(view.result.current.latencies).toHaveLength(1)
    expect(view.result.current.latencies[0]).toBeGreaterThanOrEqual(0)
  })

  it('prévisualise, projette et ignore en mettant à jour le statut', async () => {
    const view = setup()
    const hit = await detectJean(view)
    act(() => view.result.current.preview(hit))
    expect(stage.preview).toHaveBeenCalledWith(
      { title: 'Jean 3:16 · LSG', text: jean316.text },
      { kind: 'verse', text: jean316.text, reference: 'Jean 3:16 · LSG' }
    )
    expect(view.result.current.hits[0].status).toBe('previewed')
    act(() => view.result.current.project(hit))
    expect(stage.go).toHaveBeenCalledWith({ kind: 'verse', text: jean316.text, reference: 'Jean 3:16 · LSG' }, { title: 'Jean 3:16 · LSG', text: jean316.text })
    await act(() => view.result.current.ignore(hit))
    expect(h.updateStatus).toHaveBeenLastCalledWith(1, 'ignored')
    expect(view.result.current.hits[0].status).toBe('ignored')
  })

  it('ajoute au déroulé puis marque la suggestion, ou explique un ajout refusé', async () => {
    const view = setup()
    const hit = await detectJean(view)
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('plan verrouillé'))
    await act(() => view.result.current.queue(hit))
    expect(view.result.current.historyError).toBe(translate('fr', 'core.addPlanError'))
    expect(h.updateStatus).not.toHaveBeenCalled()

    await act(() => view.result.current.queue(hit))
    expect(addToDeroule).toHaveBeenLastCalledWith('Jean 3:16 (LSG)', 'verse', { kind: 'verse', text: jean316.text, reference: 'Jean 3:16 · LSG' })
    expect(h.updateStatus).toHaveBeenCalledWith(1, 'queued')
  })

  it('n’affiche pas un enregistrement terminé après l’effacement de l’historique', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let finishRecord!: (items: AudioSuggestionHistoryItem[]) => void
    h.record.mockReturnValueOnce(new Promise((done) => { finishRecord = done }))
    const view = setup()
    await waitFor(() => expect(view.result.current.historyBusy).toBe(false))
    view.rerender({ transcript: 'Il est écrit en Jean 3:16' })
    await waitFor(() => expect(h.record).toHaveBeenCalledOnce(), { timeout: 2500 })

    await act(() => view.result.current.clear())
    expect(confirm).toHaveBeenCalled()
    expect(h.clear).toHaveBeenCalledOnce()
    await act(async () => finishRecord([{ ...older, id: 1, reference: 'Jean 3:16', status: 'detected' }]))
    expect(view.result.current.hits).toEqual([])
    expect(view.result.current.history).toEqual([])
  })

  it('n’efface rien sans confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const view = setup()
    await waitFor(() => expect(view.result.current.historyBusy).toBe(false))
    await act(() => view.result.current.clear())
    expect(h.clear).not.toHaveBeenCalled()
    expect(view.result.current.history).toEqual([older])
  })
})
