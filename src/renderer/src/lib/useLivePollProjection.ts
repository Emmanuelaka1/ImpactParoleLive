import { useEffect, useRef } from 'react'
import type { ProjectionPayload } from '@shared/types'
import { api } from './api'
import { tallyPoll } from './polls'

type PollPayload = Extract<ProjectionPayload, { kind: 'poll' }>

/** Preserve the projected question/mode; update votes only for the same answers. */
export function updatePollProjectionVotes(
  payload: PollPayload,
  options: { label: string; votes: number }[]
): PollPayload | null {
  if (payload.options.length !== options.length ||
      payload.options.some((option, index) => option.label !== options[index].label)) return null
  const next = tallyPoll(options)
  if (payload.total === next.total && payload.options.every((option, index) =>
    option.votes === next.options[index].votes && option.pct === next.options[index].pct)) return null
  return { ...payload, options: next.options, total: next.total }
}

/** Mounted with the operator, independently of the selected management screen. */
export function useLivePollProjection(
  payload: ProjectionPayload | null,
  onUpdate: (payload: ProjectionPayload) => void
): void {
  const currentPayload = useRef(payload)
  const currentUpdate = useRef(onUpdate)
  const pending = useRef(false)
  currentPayload.current = payload
  currentUpdate.current = onUpdate

  useEffect(() => {
    if (payload?.kind !== 'poll' || !payload.joinUrl ||
        (payload.mode !== 'live' && payload.mode !== 'counter')) return
    let cancelled = false
    let lastPublished = ''
    const refresh = async (): Promise<void> => {
      if (cancelled || pending.current || currentPayload.current !== payload) return
      pending.current = true
      try {
        const state = await api.polls.status()
        if (cancelled || currentPayload.current !== payload || !state.active || state.url !== payload.joinUrl) return
        const next = updatePollProjectionVotes(payload, state.options)
        if (!next) return
        const signature = JSON.stringify([next.total, next.options])
        if (signature === lastPublished) return
        currentUpdate.current(next)
        lastPublished = signature
      } catch {
        // Keep the current projection on a transient server error; retry next tick.
      } finally {
        pending.current = false
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 700)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [payload])
}
