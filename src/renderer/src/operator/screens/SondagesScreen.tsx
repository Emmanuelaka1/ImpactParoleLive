import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { PollProjectionMode, PollServerState, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { tallyPoll } from '@/lib/polls'
import { updatePollProjectionVotes } from '@/lib/useLivePollProjection'
import type { Stage } from '../stage'
import EmptyState from '../EmptyState'

interface POption { id: number; label: string; votes: number }
interface Poll {
  id: number
  question: string
  options: POption[]
  status: 'draft' | 'open' | 'closed'
  anonymous: boolean
}

type PollProjectionPayload = Extract<ProjectionPayload, { kind: 'poll' }>

let seq = 100
const newPoll = (): Poll => ({
  id: ++seq,
  question: 'Nouvelle question ?',
  options: [
    { id: 1, label: 'Option A', votes: 0 },
    { id: 2, label: 'Option B', votes: 0 }
  ],
  status: 'draft',
  anonymous: true
})

const EMPTY_SERVER: PollServerState = {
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

const MODES: { id: PollProjectionMode; icon: string; key: string }[] = [
  { id: 'question', icon: 'ti-help', key: 'poll.modeQuestion' },
  { id: 'qr', icon: 'ti-qrcode', key: 'poll.modeQr' },
  { id: 'counter', icon: 'ti-users', key: 'poll.modeCounter' },
  { id: 'live', icon: 'ti-chart-bar', key: 'poll.modeLive' },
  { id: 'final', icon: 'ti-trophy', key: 'poll.modeFinal' }
]

export default function SondagesScreen({ stage, livePayload }: { stage: Stage; livePayload?: ProjectionPayload | null }): JSX.Element {
  const t = useT()
  const initialPoll = useMemo(() => newPoll(), [])
  const [polls, setPolls] = useState<Poll[]>([initialPoll])
  const [selId, setSelId] = useState<number | null>(initialPoll.id)
  const [activePollId, setActivePollId] = useState<number | null>(null)
  const [serverState, setServerState] = useState<PollServerState>(EMPTY_SERVER)
  const [serverBusy, setServerBusy] = useState(false)
  const [serverError, setServerError] = useState('')
  const [notice, setNotice] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [displayMode, setDisplayMode] = useState<PollProjectionMode>('question')
  const localProjection = useRef<{ pollId: number; payload: PollProjectionPayload } | null>(null)
  const serverRevision = useRef(0)
  const serverMutation = useRef(false)
  const sel = polls.find((poll) => poll.id === selId) ?? null
  const activeSelected = !!sel && activePollId === sel.id && serverState.active

  const syncServerState = useCallback((next: PollServerState, pollId: number | null): void => {
    setServerState(next)
    if (pollId == null || !next.active) return
    setPolls((previous) => previous.map((poll) => poll.id === pollId
      ? {
          ...poll,
          question: next.question,
          options: next.options.map((option) => ({ ...option })),
          status: next.open ? 'open' : 'closed'
        }
      : poll))
  }, [])

  useEffect(() => {
    let cancelled = false
    const revision = serverRevision.current
    void api.polls.status().then((next) => {
      if (cancelled || revision !== serverRevision.current) return
      setServerState(next)
      if (!next.active) return
      const restored: Poll = {
        id: ++seq,
        question: next.question,
        options: next.options.map((option) => ({ ...option })),
        status: next.open ? 'open' : 'closed',
        anonymous: true
      }
      setPolls([restored])
      setSelId(restored.id)
      setActivePollId(restored.id)
      setDisplayMode(next.open ? 'qr' : 'final')
    }).catch((error) => {
      if (!cancelled && revision === serverRevision.current) setServerError((error as Error).message)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!serverState.active || activePollId == null) return
    let cancelled = false
    let pending = false
    const timer = window.setInterval(() => {
      if (pending || serverMutation.current) return
      pending = true
      const revision = serverRevision.current
      void api.polls.status()
        .then((next) => {
          if (!cancelled && revision === serverRevision.current) syncServerState(next, activePollId)
        })
        .catch((error) => {
          if (!cancelled && revision === serverRevision.current) setServerError((error as Error).message)
        })
        .finally(() => { pending = false })
    }, 700)
    return () => { cancelled = true; clearInterval(timer) }
  }, [activePollId, serverState.active, syncServerState])

  useEffect(() => {
    let cancelled = false
    if (!serverState.url) {
      setQrDataUrl('')
      return
    }
    void QRCode.toDataURL(serverState.url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 420,
      color: { dark: '#07111f', light: '#ffffff' }
    }).then((dataUrl) => {
      if (!cancelled) setQrDataUrl(dataUrl)
    }).catch((error) => {
      if (!cancelled) setServerError((error as Error).message)
    })
    return () => { cancelled = true }
  }, [serverState.url])

  const upd = (id: number, patch: Partial<Poll>): void => {
    serverRevision.current++
    setPolls((previous) => previous.map((poll) => poll.id === id ? { ...poll, ...patch } : poll))
  }
  const updOpt = (id: number, optionId: number, patch: Partial<POption>): void => {
    serverRevision.current++
    setPolls((previous) => previous.map((poll) => poll.id === id
      ? { ...poll, options: poll.options.map((option) => option.id === optionId ? { ...option, ...patch } : option) }
      : poll))
  }

  // An operator action supersedes any status response already in flight.
  const runServerAction = async (action: () => Promise<void>): Promise<void> => {
    if (serverMutation.current) return
    serverMutation.current = true
    serverRevision.current++
    setServerBusy(true)
    setServerError('')
    try {
      await action()
    } catch (error) {
      setServerError((error as Error).message)
    } finally {
      serverMutation.current = false
      setServerBusy(false)
    }
  }

  const create = (): void => {
    serverRevision.current++
    const poll = newPoll()
    setPolls((previous) => [...previous, poll])
    setSelId(poll.id)
    setDisplayMode('question')
    setNotice('')
  }

  const remove = async (id: number): Promise<void> => {
    if (!window.confirm(t('poll.deleteConfirm'))) return
    await runServerAction(async () => {
      if (activePollId === id && serverState.active) {
        await api.polls.stop()
        setServerState(EMPTY_SERVER)
        setActivePollId(null)
      }
      setPolls((previous) => previous.filter((poll) => poll.id !== id))
      if (selId === id) setSelId(null)
    })
  }

  const addOption = (poll: Poll): void => upd(poll.id, {
    options: [
      ...poll.options,
      {
        id: Math.max(0, ...poll.options.map((option) => option.id)) + 1,
        label: `Option ${poll.options.length + 1}`,
        votes: 0
      }
    ]
  })

  const removeOption = (poll: Poll, optionId: number): void => {
    if (poll.options.length <= 2) return
    upd(poll.id, { options: poll.options.filter((option) => option.id !== optionId) })
  }

  const vote = async (pollId: number, optionId: number, delta: number): Promise<void> => {
    if (activePollId === pollId && serverState.active) {
      await runServerAction(async () => {
        syncServerState(await api.polls.adjustVote(optionId, delta), pollId)
      })
      return
    }
    setPolls((previous) => previous.map((poll) => poll.id === pollId
      ? {
          ...poll,
          options: poll.options.map((option) => option.id === optionId
            ? { ...option, votes: Math.max(0, option.votes + delta) }
            : option)
        }
      : poll))
  }

  const resetVotes = async (poll: Poll): Promise<void> => {
    if (!window.confirm(t('poll.resetConfirm'))) return
    if (activePollId === poll.id && serverState.active) {
      await runServerAction(async () => {
        syncServerState(await api.polls.reset(), poll.id)
      })
      return
    }
    upd(poll.id, { options: poll.options.map((option) => ({ ...option, votes: 0 })) })
  }

  const openPoll = async (poll: Poll): Promise<void> => {
    await runServerAction(async () => {
      setNotice('')
      const previousActive = activePollId
      const next = await api.polls.start({
        question: poll.question,
        options: poll.options.map((option) => ({ ...option }))
      })
      if (previousActive != null && previousActive !== poll.id) upd(previousActive, { status: 'closed' })
      setActivePollId(poll.id)
      syncServerState(next, poll.id)
      setDisplayMode('qr')
      setNotice(t('poll.openedNotice'))
    })
  }

  // Rouvrir garde la même session (lien, QR code et votants) : relancer start() permettrait à chacun de revoter.
  const reopenPoll = async (poll: Poll): Promise<void> => {
    await runServerAction(async () => {
      setNotice('')
      const next = await api.polls.reopen()
      syncServerState(next, poll.id)
      setDisplayMode('qr')
      setNotice(t('poll.reopenedNotice'))
    })
  }

  const closePoll = async (poll: Poll): Promise<void> => {
    await runServerAction(async () => {
      const next = await api.polls.close()
      syncServerState(next, poll.id)
      setDisplayMode('final')
      setNotice(next.archivePath ? `${t('poll.archived')} ${next.archivePath}` : t('poll.closedNotice'))
    })
  }

  const stopSharing = async (): Promise<void> => {
    if (!window.confirm(t('poll.stopConfirm'))) return
    await runServerAction(async () => {
      await api.polls.stop()
      if (activePollId != null) upd(activePollId, { status: 'closed' })
      setServerState(EMPTY_SERVER)
      setActivePollId(null)
      setQrDataUrl('')
      setNotice(t('poll.stoppedNotice'))
    })
  }

  const displayOptions = activeSelected ? serverState.options : sel?.options ?? []
  const tally = useMemo(() => tallyPoll(displayOptions), [displayOptions])

  const projectionPayload = useMemo<PollProjectionPayload | null>(() => {
    if (!sel) return null
    return {
      kind: 'poll',
      question: sel.question,
      options: tally.options,
      total: tally.total,
      mode: displayMode,
      joinUrl: activeSelected ? serverState.url ?? undefined : undefined,
      qrDataUrl: activeSelected ? qrDataUrl || undefined : undefined
    }
  }, [activeSelected, displayMode, qrDataUrl, sel, serverState.url, tally])

  const project = (): void => {
    if (!sel || !projectionPayload) return
    const text = tally.options.map((option) => `${option.label} — ${option.pct}%`).join('\n')
    localProjection.current = !projectionPayload.joinUrl && (displayMode === 'live' || displayMode === 'counter')
      ? { pollId: sel.id, payload: projectionPayload } : null
    stage.go(projectionPayload, { title: sel.question, text })
  }

  useEffect(() => {
    const projected = localProjection.current
    if (!projected) return
    if (livePayload !== projected.payload) { localProjection.current = null; return }
    if (!projectionPayload || projectionPayload.joinUrl || sel?.id !== projected.pollId ||
        projectionPayload.mode !== projected.payload.mode) return
    const next = updatePollProjectionVotes(projected.payload, projectionPayload.options)
    if (!next) return
    localProjection.current = { pollId: projected.pollId, payload: next }
    stage.go(next, {
      title: next.question,
      text: next.options.map((option) => `${option.label} — ${option.pct}%`).join('\n')
    })
  }, [livePayload, projectionPayload, sel?.id, stage])

  const copyLink = async (): Promise<void> => {
    if (!serverState.url) return
    try {
      await navigator.clipboard.writeText(serverState.url)
      setNotice(t('poll.linkCopied'))
    } catch {
      setServerError(t('poll.copyFailed'))
    }
  }

  const exportPoll = async (format: 'csv' | 'json'): Promise<void> => {
    try {
      const result = await api.polls.export(format)
      setNotice(result.message)
    } catch (error) {
      setServerError((error as Error).message)
    }
  }

  const deleteArchive = async (): Promise<void> => {
    if (!window.confirm(t('poll.deleteArchiveConfirm'))) return
    await runServerAction(async () => {
      const next = await api.polls.deleteArchive()
      syncServerState(next, activePollId)
      setNotice(t('poll.archiveDeleted'))
    })
  }

  return (
    <div className="grid2 poll-screen">
      <div className="card poll-list-card">
        <div className="ch">
          <span><i className="ti ti-chart-bar" /> {t('poll.title')}</span>
          <span className="ch-r">
            <button className="btn" onClick={create}><i className="ti ti-plus" /> {t('poll.new')}</button>
          </span>
        </div>
        {polls.length === 0 ? (
          <EmptyState icon="ti-chart-bar-off" title={t('poll.empty')} description={t('poll.emptyHint')} fill />
        ) : (
          <div className="poll-list">
            {polls.map((poll) => (
              <button
                type="button"
                key={poll.id}
                className={`poll-list-row${selId === poll.id ? ' on' : ''}`}
                aria-pressed={selId === poll.id}
                onClick={() => setSelId(poll.id)}
              >
                <i className="ti ti-chart-bar" />
                <span>
                  <strong>{poll.question}</strong>
                  <small>{poll.options.length} {t('poll.answers')}</small>
                </span>
                <span className={`pstat ${poll.status}`}>{t(`poll.s_${poll.status}`)}</span>
              </button>
            ))}
          </div>
        )}
        <div className="poll-privacy-note">
          <i className="ti ti-shield-lock" />
          <span><strong>{t('poll.anonymousTitle')}</strong>{t('poll.anonymousHint')}</span>
        </div>
      </div>

      <div className="card poll-editor-card">
        {!sel ? (
          <EmptyState icon="ti-pointer" title={t('poll.selectHint')} description={t('poll.selectDescription')} fill />
        ) : (
          <>
            <div className="ch poll-editor-head">
              <span><i className="ti ti-edit" /> {t('poll.edit')}</span>
              <span className="ch-r">
                {!activeSelected
                  ? (
                    <button className="btn" onClick={() => void openPoll(sel)} disabled={serverBusy}>
                      <i className="ti ti-player-play" /> {serverBusy ? t('poll.starting') : t('poll.open')}
                    </button>
                    )
                  : !serverState.open
                    ? (
                      <button className="btn" onClick={() => void reopenPoll(sel)} disabled={serverBusy}>
                        <i className="ti ti-player-play" /> {serverBusy ? t('poll.starting') : t('poll.reopen')}
                      </button>
                      )
                    : (
                      <button className="btn danger" onClick={() => void closePoll(sel)} disabled={serverBusy}>
                        <i className="ti ti-player-stop" /> {t('poll.close')}
                      </button>
                      )}
                <button className="btn primary" aria-label={t('poll.project')} onClick={project}>
                  <i className="ti ti-device-tv" /> {t('poll.projectShort')}
                </button>
              </span>
            </div>

            {serverError && <div className="flashline danger" role="alert"><i className="ti ti-alert-triangle" /> {serverError}</div>}
            {notice && <div className="flashline success" role="status"><i className="ti ti-circle-check" /> {notice}</div>}

            <input
              className="ftitle poll-question-input"
              aria-label={t('poll.question')}
              value={sel.question}
              disabled={activeSelected}
              onChange={(event) => upd(sel.id, { question: event.target.value })}
              placeholder={t('poll.question')}
            />

            {activeSelected && serverState.url && (
              <section className="poll-share-panel" aria-label={t('poll.participation')}>
                <div className="poll-qr-frame">
                  {qrDataUrl
                    ? <img src={qrDataUrl} alt={t('poll.qrAlt')} />
                    : <i className="ti ti-loader-2 spin" aria-label={t('poll.qrLoading')} />}
                </div>
                <div className="poll-share-copy">
                  <span className={`poll-server-status ${serverState.open ? 'open' : 'closed'}`}>
                    <i className={serverState.open ? 'ti ti-broadcast' : 'ti ti-lock'} />
                    {serverState.open ? t('poll.collecting') : t('poll.collectionClosed')}
                  </span>
                  <h3>{t('poll.scanTitle')}</h3>
                  <p>{t('poll.scanHint')}</p>
                  <div className="poll-url-row">
                    <code>{serverState.url}</code>
                    <button type="button" className="btn icon-only" aria-label={t('poll.copyLink')} title={t('poll.copyLink')} onClick={() => void copyLink()}>
                      <i className="ti ti-copy" />
                    </button>
                  </div>
                  {serverState.localOnly && <div className="flashline warn"><i className="ti ti-wifi-off" /> {t('poll.localOnly')}</div>}
                  <div className="poll-share-actions">
                    <button type="button" className="btn" onClick={() => void exportPoll('csv')}><i className="ti ti-file-type-csv" /> CSV</button>
                    <button type="button" className="btn" onClick={() => void exportPoll('json')}><i className="ti ti-code" /> JSON</button>
                    {serverState.archivePath && (
                      <button type="button" className="btn danger quiet" disabled={serverBusy} onClick={() => void deleteArchive()}>
                        <i className="ti ti-file-x" /> {t('poll.deleteArchive')}
                      </button>
                    )}
                    <button type="button" className="btn danger quiet" disabled={serverBusy} onClick={() => void stopSharing()}><i className="ti ti-link-off" /> {t('poll.stopSharing')}</button>
                  </div>
                </div>
              </section>
            )}

            <section className="poll-display-modes">
              <div className="poll-section-label"><i className="ti ti-device-tv" /> {t('poll.displayMode')}</div>
              <div className="seg poll-mode-seg" role="group" aria-label={t('poll.displayMode')}>
                {MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    className={displayMode === mode.id ? 'on' : ''}
                    aria-pressed={displayMode === mode.id}
                    disabled={(mode.id === 'qr' || mode.id === 'counter') && !activeSelected}
                    onClick={() => setDisplayMode(mode.id)}
                  >
                    <i className={`ti ${mode.icon}`} /> {t(mode.key)}
                  </button>
                ))}
              </div>
            </section>

            <div className="poll-options">
              {displayOptions.map((option, index) => {
                const tallied = tally.options[index]
                return (
                  <div className="res polrow" key={option.id}>
                    <input
                      className="finput"
                      value={option.label}
                      disabled={activeSelected}
                      onChange={(event) => updOpt(sel.id, option.id, { label: event.target.value })}
                    />
                    <button className="iconbtn" disabled={serverBusy} onClick={() => void vote(sel.id, option.id, -1)} aria-label="-1"><i className="ti ti-minus" /></button>
                    <span className="pvotes">{option.votes}</span>
                    <button className="iconbtn" disabled={serverBusy} onClick={() => void vote(sel.id, option.id, 1)} aria-label="+1"><i className="ti ti-plus" /></button>
                    <button
                      className="iconbtn"
                      disabled={activeSelected || displayOptions.length <= 2}
                      onClick={() => removeOption(sel, option.id)}
                      aria-label={t('poll.removeOption')}
                    >
                      <i className="ti ti-trash" />
                    </button>
                    <div className="pbar"><span style={{ width: `${tallied?.pct ?? 0}%` }} /></div>
                    <span className="ppct">{tallied?.pct ?? 0}%</span>
                  </div>
                )
              })}
            </div>

            <div className="poll-editor-footer">
              <span>
                <button className="btn" disabled={activeSelected || sel.options.length >= 8} onClick={() => addOption(sel)}>
                  <i className="ti ti-plus" /> {t('poll.addOption')}
                </button>
                <button className="btn" disabled={serverBusy} onClick={() => void resetVotes(sel)}>
                  <i className="ti ti-refresh" /> {t('poll.resetVotes')}
                </button>
              </span>
              <span>
                <span className="poll-total"><i className="ti ti-users" /> {t('poll.total')} <b>{tally.total}</b></span>
                <button className="btn danger quiet" disabled={serverBusy} onClick={() => void remove(sel.id)}>
                  <i className="ti ti-trash" /> {t('poll.delete')}
                </button>
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
