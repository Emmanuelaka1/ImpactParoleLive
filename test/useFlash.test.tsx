// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFlash } from '@/operator/useFlash'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('useFlash — message bref de la régie', () => {
  it('annule l’effacement du message précédent et garde les erreurs plus longtemps', () => {
    const { result } = renderHook(() => useFlash())
    act(() => result.current.showFlash('ok', 'app.sentPastor'))
    act(() => { vi.advanceTimersByTime(1000) })
    act(() => result.current.showFlash('error', 'core.addPlanError'))
    // L'ancienne minuterie (1,8 s) ne doit pas effacer l'erreur qui l'a remplacée.
    act(() => { vi.advanceTimersByTime(1000) })
    expect(result.current.flash).toEqual({ tone: 'error', key: 'core.addPlanError', params: undefined })
    act(() => { vi.advanceTimersByTime(5000) })
    expect(result.current.flash).toBeNull()
  })

  it('conserve les paramètres de traduction et respecte une durée explicite', () => {
    const { result } = renderHook(() => useFlash())
    act(() => result.current.showFlash('ok', 'core.addedToPlan', { label: 'Jean 3:16' }, 500))
    expect(result.current.flash).toEqual({ tone: 'ok', key: 'core.addedToPlan', params: { label: 'Jean 3:16' } })
    act(() => { vi.advanceTimersByTime(500) })
    expect(result.current.flash).toBeNull()
  })

  it('nettoie sa minuterie au démontage', () => {
    const clear = vi.spyOn(window, 'clearTimeout')
    const { result, unmount } = renderHook(() => useFlash())
    act(() => result.current.showFlash('ok', 'app.planUpdated'))
    unmount()
    expect(clear).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
