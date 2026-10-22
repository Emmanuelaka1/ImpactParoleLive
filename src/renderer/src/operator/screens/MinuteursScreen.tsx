import { useEffect, useState, type FormEvent } from 'react'
import type { CountdownPreset } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useTimer, type TimerType } from '@/lib/timer'
import { LiveStatus } from '../LiveStatus'

const TYPES: { id: TimerType; icon: string }[] = [
  { id: 'clock', icon: 'ti-clock' },
  { id: 'countdown', icon: 'ti-hourglass' },
  { id: 'target', icon: 'ti-clock-play' },
  { id: 'stopwatch', icon: 'ti-stopwatch' },
  { id: 'speaker', icon: 'ti-microphone-2' }
]
const DURATIONS = [1, 3, 5, 10, 15, 30, 45, 60, 90, 120, 180]
const THRESHOLDS = [1, 2, 5, 10, 15, 20, 30]
const presetDurationLabel = (seconds: number): string => {
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes % 60 === 0) return `${minutes / 60} h`
  if (minutes > 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  return `${minutes} min`
}

export default function MinuteursScreen(): JSX.Element {
  const tr = useT()
  const [presets, setPresets] = useState<CountdownPreset[]>([])
  const [presetsLoading, setPresetsLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftMinutes, setDraftMinutes] = useState(10)
  const [draftThresholdMinutes, setDraftThresholdMinutes] = useState(2)
  const [savingPreset, setSavingPreset] = useState(false)
  const [presetError, setPresetError] = useState('')
  const [presetNotice, setPresetNotice] = useState('')
  // Saisie libre de la durée personnalisée : le champ peut être vidé ou retapé sans être réécrit.
  const [durationDraft, setDurationDraft] = useState<string | null>(null)
  // L'état/le tic du minuteur vit dans <TimerProvider> (toujours monté) → continue de tourner hors onglet.
  const {
    type, setType, total, setRemaining, running, setRunning,
    targetHM, setTargetHM, threshold, setThreshold, speaker, setSpeaker,
    onReturn, setOnReturn, activePresetId, setActivePresetId, display, alert, reset, setDuration, isCountdown
  } = useTimer()

  // Un minuteur en cours affiché au pasteur ne se remplace pas d'un clic : confirmation explicite.
  const confirmInterrupt = (): boolean => !(running && onReturn) || window.confirm(tr('timer.interruptConfirm'))

  useEffect(() => {
    let mounted = true
    void api.timers.list()
      .then((items) => { if (mounted) setPresets(items) })
      .catch(() => { if (mounted) setPresetError(tr('timer.libraryLoadError')) })
      .finally(() => { if (mounted) setPresetsLoading(false) })
    return () => { mounted = false }
  }, [])

  const openCreateForm = (): void => {
    setDraftName(speaker.trim() || tr('timer.defaultName'))
    setDraftMinutes(Math.max(1, Math.min(600, Math.round(total / 60))))
    setDraftThresholdMinutes(Math.max(1, Math.round(threshold / 60)))
    setPresetError('')
    setPresetNotice('')
    setFormOpen(true)
  }

  const activatePreset = (preset: CountdownPreset, start: boolean): boolean => {
    if (!confirmInterrupt()) return false
    setType('countdown')
    setDuration(preset.durationSeconds / 60)
    setThreshold(preset.warningThresholdSeconds)
    setSpeaker(preset.name)
    setActivePresetId(preset.id)
    setRunning(start)
    setPresetError('')
    setPresetNotice(start ? tr('timer.presetStarted') : tr('timer.presetLoaded'))
    return true
  }

  const changeCustomDuration = (raw: string): void => {
    setDurationDraft(raw)
    const minutes = Number(raw)
    // Même borne que les préréglages : seule une durée entière de 1 à 600 min s'applique.
    if (!raw.trim() || !Number.isInteger(minutes) || minutes < 1 || minutes > 600 || minutes * 60 === total) return
    if (!confirmInterrupt()) { setDurationDraft(null); return }
    setDuration(minutes)
    setActivePresetId(null)
  }

  const createPreset = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const name = draftName.trim()
    const minutes = Math.round(draftMinutes)
    if (!name) {
      setPresetError(tr('timer.nameRequired'))
      return
    }
    if (minutes < 1 || minutes > 600) {
      setPresetError(tr('timer.durationInvalid'))
      return
    }
    setSavingPreset(true)
    setPresetError('')
    try {
      const created = await api.timers.create({
        name,
        durationSeconds: minutes * 60,
        warningThresholdSeconds: draftThresholdMinutes * 60
      })
      setPresets((items) => [created, ...items])
      setFormOpen(false)
      const loaded = activatePreset(created, false)
      setPresetNotice(tr(loaded ? 'timer.presetCreated' : 'timer.presetSaved'))
    } catch (error) {
      setPresetError(error instanceof Error ? error.message : tr('timer.presetCreateError'))
    } finally {
      setSavingPreset(false)
    }
  }

  const removePreset = async (preset: CountdownPreset): Promise<void> => {
    if (!window.confirm(tr('timer.deleteConfirm', { name: preset.name }))) return
    try {
      const removed = await api.timers.remove(preset.id)
      if (!removed) throw new Error(tr('timer.deleteError'))
      setPresets((items) => items.filter((item) => item.id !== preset.id))
      if (activePresetId === preset.id) setActivePresetId(null)
      setPresetError('')
      setPresetNotice(tr('timer.presetDeleted'))
    } catch (error) {
      setPresetError(error instanceof Error ? error.message : tr('timer.deleteError'))
    }
  }

  return (
    <div className="timers-screen">
      <div className="grid2 timer-workspace">
        <div className="card timer-type-card">
          <div className="ch"><i aria-hidden="true" className="ti ti-clock-hour-4" /> {tr('timer.type')}</div>
          {TYPES.map((ty) => (
            <button type="button" key={ty.id} className={`row${type === ty.id ? ' on' : ''}`} aria-pressed={type === ty.id} onClick={() => {
              if (type === ty.id || !confirmInterrupt()) return
              setType(ty.id)
              setRunning(false)
              setActivePresetId(null)
            }}>
              <i aria-hidden="true" className={`ti ${ty.icon}`} /> {tr(`timer.${ty.id}`)}
            </button>
          ))}
        </div>

        <div className={`card timer-console-card${running ? ' running' : ''}`}>
          <div className="ch">
            <i aria-hidden="true" className="ti ti-adjustments" /> {tr(`timer.${type}`)}
            {/* L'alerte n'est pas portée par la seule couleur (WCAG 1.4.1) : badge texte annoncé, hors de .big-timer. */}
            <span className="timer-alert" role="status">
              {alert && <span className={`timer-alert-badge ${alert}`}><i aria-hidden="true" className={`ti ${alert === 'over' ? 'ti-alarm' : 'ti-alert-triangle'}`} /> {tr(alert === 'over' ? 'timer.alertOver' : 'timer.alertWarn')}</span>}
            </span>
          </div>
          <div className={`big-timer${alert ? ` ${alert}` : ''}`}>{display}</div>

          <div className="timer-ctrls">
            {type !== 'clock' && type !== 'target' && (
              <>
                <button type="button" className="btn primary" onClick={() => setRunning((r) => !r)}>
                  <i aria-hidden="true" className={`ti ${running ? 'ti-player-pause' : 'ti-player-play'}`} /> {running ? tr('timer.pause') : tr('timer.start')}
                </button>
                <button type="button" className="btn" onClick={reset}><i aria-hidden="true" className="ti ti-refresh" /> {tr('timer.reset')}</button>
              </>
            )}
            {isCountdown && (<><button type="button" className="btn" onClick={() => setRemaining((r) => r + 60)}>{tr('timer.addMinutes', { n: 1 })}</button><button type="button" className="btn" onClick={() => setRemaining((r) => r + 300)}>{tr('timer.addMinutes', { n: 5 })}</button></>)}
            <button type="button" className={`btn timer-return-toggle${onReturn ? ' primary' : ''}`} aria-pressed={onReturn} onClick={() => setOnReturn((v) => !v)}>
              <i aria-hidden="true" className="ti ti-device-tv" /> {onReturn ? tr('timer.onReturnOn') : tr('timer.onReturnOff')}
            </button>
          </div>

          {isCountdown && (
            <div className="frow"><div className="lb">{tr('timer.duration')}</div>
              <span className="timer-duration-field">
                <select className="fselect timer-duration-select" aria-label={tr('timer.duration')} value={total / 60} onChange={(e) => {
                  if (!confirmInterrupt()) return
                  setDuration(Number(e.target.value))
                  setDurationDraft(null)
                  setActivePresetId(null)
                }}>
                  {DURATIONS.map((d) => <option key={d} value={d}>{tr('timer.minutes', { n: d })}</option>)}
                  {!DURATIONS.includes(total / 60) && <option value={total / 60}>{tr('timer.minutes', { n: total / 60 })}</option>}
                </select>
                <input className="finput timer-duration-input" type="number" min={1} max={600} step={1}
                  value={durationDraft ?? String(Math.round(total / 60))}
                  onChange={(e) => changeCustomDuration(e.target.value)}
                  onBlur={() => setDurationDraft(null)}
                  title={tr('timer.customDuration')} aria-label={tr('timer.customDuration')} />
                <span className="meta">{tr('timer.minutesUnit')}</span>
              </span>
            </div>
          )}
          {type === 'target' && (
            <div className="frow"><div className="lb">{tr('timer.targetTime')}</div>
              <input className="finput" type="time" aria-label={tr('timer.targetTime')} value={targetHM} onChange={(e) => setTargetHM(e.target.value)} />
            </div>
          )}
          {isCountdown && (
            <div className="frow"><div className="lb">{tr('timer.speakerLabel')}</div>
              <input className="finput timer-speaker-input" aria-label={tr('timer.speakerLabel')} value={speaker} onChange={(e) => { setSpeaker(e.target.value); setActivePresetId(null) }} />
            </div>
          )}
          {(isCountdown || type === 'target') && (
            <div className="frow"><div className="lb">{tr('timer.warningLabel')}</div>
              <select className="fselect" aria-label={tr('timer.warningLabel')} value={threshold / 60} onChange={(e) => { setThreshold(Number(e.target.value) * 60); setActivePresetId(null) }}>
                {THRESHOLDS.map((m) => <option key={m} value={m}>{tr('timer.minutes', { n: m })}</option>)}
              </select>
            </div>
          )}
          <p className="pcap"><i aria-hidden="true" className="ti ti-info-circle" /> {tr('timer.pastorOnly')}</p>
        </div>
      </div>

      <section className="card timer-library-card" aria-labelledby="timer-library-title">
        <div className="timer-library-head">
          <div>
            <div className="ch" id="timer-library-title"><i aria-hidden="true" className="ti ti-hourglass-high" /> {tr('timer.library')}</div>
            <p>{tr('timer.libraryHint')}</p>
          </div>
          <div className="timer-library-head-actions">
            <span className="badge">{presets.length}</span>
            <button type="button" className="btn primary" onClick={openCreateForm} disabled={formOpen}>
              <i aria-hidden="true" className="ti ti-plus" /> {tr('timer.newPreset')}
            </button>
          </div>
        </div>

        {formOpen && (
          <form className="timer-preset-form" onSubmit={(event) => void createPreset(event)} aria-label={tr('timer.newPreset')}>
            <label htmlFor="timer-preset-name">
              <span>{tr('timer.presetName')}</span>
              <input id="timer-preset-name" autoFocus className="finput" value={draftName} maxLength={120} onChange={(event) => setDraftName(event.target.value)} placeholder={tr('timer.presetNamePlaceholder')} />
            </label>
            <label htmlFor="timer-preset-duration">
              <span>{tr('timer.presetDuration')}</span>
              <span className="timer-number-field">
                <input id="timer-preset-duration" className="finput" type="number" min={1} max={600} step={1} value={draftMinutes} onChange={(event) => setDraftMinutes(Number(event.target.value))} />
                <small>{tr('timer.minutesUnit')}</small>
              </span>
            </label>
            <label htmlFor="timer-preset-threshold">
              <span>{tr('timer.presetThreshold')}</span>
              <select id="timer-preset-threshold" className="fselect" value={draftThresholdMinutes} onChange={(event) => setDraftThresholdMinutes(Number(event.target.value))}>
                {THRESHOLDS.map((minutes) => <option key={minutes} value={minutes}>{tr('timer.minutes', { n: minutes })}</option>)}
              </select>
            </label>
            <div className="timer-preset-form-actions">
              <button type="button" className="btn" onClick={() => { setFormOpen(false); setPresetError('') }}>{tr('timer.cancel')}</button>
              <button type="submit" className="btn primary" disabled={savingPreset}>
                <i aria-hidden="true" className={`ti ${savingPreset ? 'ti-loader-2 spin' : 'ti-device-floppy'}`} /> {savingPreset ? tr('timer.creating') : tr('timer.createPreset')}
              </button>
            </div>
          </form>
        )}

        {presetError && <div className="hintline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {presetError}</div>}
        <LiveStatus className="flashline">{presetNotice && !presetError && <><i aria-hidden="true" className="ti ti-check" /> {presetNotice}</>}</LiveStatus>

        {presetsLoading ? (
          <div className="timer-library-state"><i aria-hidden="true" className="ti ti-loader-2 spin" /> {tr('timer.loadingPresets')}</div>
        ) : presets.length === 0 ? (
          <div className="timer-library-empty">
            <i className="ti ti-hourglass-empty" aria-hidden="true" />
            <strong>{tr('timer.noPresets')}</strong>
            <span>{tr('timer.noPresetsHint')}</span>
            <button type="button" className="btn" onClick={openCreateForm} disabled={formOpen}><i aria-hidden="true" className="ti ti-plus" /> {tr('timer.createFirst')}</button>
          </div>
        ) : (
          <div className="timer-preset-list" role="list" aria-label={tr('timer.library')}>
            {presets.map((preset) => {
              const isActive = activePresetId === preset.id
              return (
                <article className={`timer-preset-row${isActive ? ' active' : ''}`} role="listitem" key={preset.id}>
                  <div className="timer-preset-icon"><i aria-hidden="true" className="ti ti-hourglass-high" /></div>
                  <div className="timer-preset-copy">
                    <div><strong>{preset.name}</strong>{isActive && <span className="timer-active-badge">{tr('timer.active')}</span>}</div>
                    <span>{presetDurationLabel(preset.durationSeconds)} <b>·</b> {tr('timer.alertAt')} {presetDurationLabel(preset.warningThresholdSeconds)}</span>
                  </div>
                  <div className="timer-preset-actions">
                    <button type="button" className="btn" aria-label={`${tr('timer.loadPreset')} ${preset.name}`} onClick={() => activatePreset(preset, false)}>
                      <i aria-hidden="true" className="ti ti-edit" /> {tr('timer.loadPreset')}
                    </button>
                    <button type="button" className="btn primary" aria-label={`${tr('timer.startPreset')} ${preset.name}`} onClick={() => activatePreset(preset, true)}>
                      <i aria-hidden="true" className="ti ti-player-play" /> {tr('timer.start')}
                    </button>
                    <button type="button" className="iconbtn danger" title={tr('timer.deletePreset')} aria-label={`${tr('timer.deletePreset')} ${preset.name}`} onClick={() => void removePreset(preset)}>
                      <i aria-hidden="true" className="ti ti-trash" />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
