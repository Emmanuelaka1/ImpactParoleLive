import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n'
import { tallyPoll } from '@/lib/polls'
import type { Stage } from '../stage'

interface POption { id: number; label: string; votes: number }
interface Poll { id: number; question: string; options: POption[]; status: 'draft' | 'open' | 'closed'; anonymous: boolean }

let seq = 100
const newPoll = (): Poll => ({
  id: ++seq,
  question: 'Nouvelle question ?',
  options: [{ id: 1, label: 'Option A', votes: 0 }, { id: 2, label: 'Option B', votes: 0 }],
  status: 'draft',
  anonymous: true
})

/**
 * Module Sondages (§12, V2) — entièrement hors-ligne côté opérateur.
 * Le vote des fidèles par QR code nécessite le backend de votes (V2/§23.3) ; ici les votes
 * sont saisis/agrégés par l'opérateur (boutons +1) pour démonstration et projection des résultats.
 */
export default function SondagesScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [polls, setPolls] = useState<Poll[]>([newPoll()])
  const [selId, setSelId] = useState<number | null>(polls[0]?.id ?? null)
  const sel = polls.find((p) => p.id === selId) ?? null

  const upd = (id: number, patch: Partial<Poll>): void => setPolls((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  const updOpt = (id: number, oid: number, patch: Partial<POption>): void =>
    setPolls((ps) => ps.map((p) => (p.id === id ? { ...p, options: p.options.map((o) => (o.id === oid ? { ...o, ...patch } : o)) } : p)))

  const create = (): void => { const p = newPoll(); setPolls((ps) => [...ps, p]); setSelId(p.id) }
  const remove = (id: number): void => { setPolls((ps) => ps.filter((p) => p.id !== id)); if (selId === id) setSelId(null) }
  const addOption = (p: Poll): void => upd(p.id, { options: [...p.options, { id: Math.max(0, ...p.options.map((o) => o.id)) + 1, label: `Option ${p.options.length + 1}`, votes: 0 }] })
  const rmOption = (p: Poll, oid: number): void => upd(p.id, { options: p.options.filter((o) => o.id !== oid) })
  const vote = (pollId: number, oid: number, d: number): void =>
    setPolls((ps) => ps.map((p) => (p.id === pollId ? { ...p, options: p.options.map((o) => (o.id === oid ? { ...o, votes: Math.max(0, o.votes + d) } : o)) } : p)))
  const resetVotes = (p: Poll): void => upd(p.id, { options: p.options.map((o) => ({ ...o, votes: 0 })) })

  const tally = useMemo(() => (sel ? tallyPoll(sel.options) : null), [sel])
  const project = (): void => {
    if (!sel || !tally) return
    const text = tally.options.map((o) => `${o.label} — ${o.pct}%`).join('\n')
    stage.go(
      { kind: 'poll', question: sel.question, options: tally.options, total: tally.total },
      { title: sel.question, text }
    )
  }

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-chart-bar" /> {t('poll.title')}
          <span className="ch-r"><button className="btn" onClick={create}><i className="ti ti-plus" /> {t('poll.new')}</button></span>
        </div>
        {polls.length === 0 ? (
          <div className="empty">{t('poll.empty')}</div>
        ) : (
          polls.map((p) => (
            <div key={p.id} className={`row${selId === p.id ? ' on' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setSelId(p.id)}>
              <i className="ti ti-chart-bar" /> {p.question}
              <span className={`meta pstat ${p.status}`}>{t(`poll.s_${p.status}`)}</span>
            </div>
          ))
        )}
        <p className="pcap" style={{ marginTop: 14 }}>
          <i className="ti ti-qrcode" /> {t('poll.qrNote')}
        </p>
      </div>

      <div className="card">
        {!sel ? (
          <div className="empty">{t('poll.selectHint')}</div>
        ) : (
          <>
            <div className="ch"><i className="ti ti-edit" /> {t('poll.edit')}
              <span className="ch-r">
                {sel.status !== 'open'
                  ? <button className="btn" onClick={() => upd(sel.id, { status: 'open' })}><i className="ti ti-player-play" /> {t('poll.open')}</button>
                  : <button className="btn" onClick={() => upd(sel.id, { status: 'closed' })}><i className="ti ti-player-stop" /> {t('poll.close')}</button>}
                <button className="btn primary icon-only" title={t('poll.project')} aria-label={t('poll.project')} onClick={project}><i className="ti ti-device-tv" /></button>
              </span>
            </div>
            <input className="ftitle" value={sel.question} onChange={(e) => upd(sel.id, { question: e.target.value })} placeholder={t('poll.question')} />

            {sel.options.map((o, i) => {
              const to = tally?.options[i]
              return (
                <div className="res polrow" key={o.id}>
                  <input className="finput" style={{ flex: 1, fontFamily: 'var(--font)' }} value={o.label} onChange={(e) => updOpt(sel.id, o.id, { label: e.target.value })} />
                  <button className="iconbtn" onClick={() => vote(sel.id, o.id, -1)} aria-label="-1"><i className="ti ti-minus" /></button>
                  <span className="pvotes">{o.votes}</span>
                  <button className="iconbtn" onClick={() => vote(sel.id, o.id, 1)} aria-label="+1"><i className="ti ti-plus" /></button>
                  <button className="iconbtn" onClick={() => rmOption(sel, o.id)} aria-label="Supprimer"><i className="ti ti-trash" /></button>
                  <div className="pbar"><span style={{ width: `${to?.pct ?? 0}%` }} /></div>
                  <span className="ppct">{to?.pct ?? 0}%</span>
                </div>
              )
            })}

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn" onClick={() => addOption(sel)}><i className="ti ti-plus" /> {t('poll.addOption')}</button>
                <button className="btn" onClick={() => resetVotes(sel)}><i className="ti ti-refresh" /> {t('poll.resetVotes')}</button>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="meta">{t('poll.total')} : <b>{tally?.total ?? 0}</b></span>
                <button className="btn" onClick={() => remove(sel.id)} style={{ color: 'var(--danger, #e24b4a)' }}><i className="ti ti-trash" /> {t('poll.delete')}</button>
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
