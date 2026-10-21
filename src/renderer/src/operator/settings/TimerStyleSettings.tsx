import { useContext, useState } from 'react'
import type {
  ClockDisplayStyle,
  ClockFormat,
  CountdownDisplayPreset,
  CountdownDisplayStyle,
  PastorTimerDisplayStyle,
  ReturnTimer,
  TimerDisplayColors,
  TimerDisplayPreset,
  TimerDisplaySize,
  TimerDisplayStyle,
  TimerLabelPlacement
} from '@shared/types'
import {
  CLOCK_FORMATS,
  COUNTDOWN_PRESETS,
  TIMER_DISPLAY_COLORS,
  TIMER_DISPLAY_PRESETS,
  TIMER_DISPLAY_SIZES,
  TIMER_LABEL_PLACEMENTS,
  TIMER_STATE_COLORS,
  clockBackground,
  normalizeTimerStyle,
  timerBackground,
  type TimerStateColor
} from '@shared/timerStyle'
import { HEX_COLOR_PATTERN } from '@shared/styleValues'
import { api } from '@/lib/api'
import { tabListKeyDown } from '@/lib/ariaTabs'
import { LangContext, useT, type Lang, type Translator } from '@/lib/i18n'
import { useReferenceStyle } from '@/lib/referenceStyleBus'
import { applyTimerStyle, publishTimerStyle } from '@/lib/timerStyleBus'
import { ProjectedCountdown, TimerOrClock } from '@/components/TimerDisplay'
import { VerseReference } from '@/components/VerseReference'
import { RadioChoices } from './RadioChoices'
import { useLiveStyle } from './useLiveStyle'
// Contrôles partagés avec la section « Référence biblique » (galerie, choix segmentés, couleur, curseur).
import './referenceStyleSettings.css'
import './timerStyleSettings.css'

/** Délai entre le dernier réglage et le relais aux sorties + l'enregistrement (curseur, pipette). */
export const TIMER_STYLE_COMMIT_DELAY = 250

type Part = 'clock' | 'timer' | 'countdown'
/**
 * Onglets affichés. Le compte à rebours projeté sur l'assemblée n'est pas proposé : aucune action de
 * la régie n'envoie aujourd'hui de compte à rebours à la projection (les minuteurs vont à l'écran
 * pasteur). Son style reste enregistré et rejoué (anciens éléments de déroulé) ; l'onglet reviendra
 * avec un émetteur.
 */
const PARTS: readonly Part[] = ['clock', 'timer']
const PART_ICON: Record<Part, string> = { clock: 'ti-clock-hour-4', timer: 'ti-hourglass', countdown: 'ti-device-tv' }
/** État du minuteur montré dans les aperçus (mêmes valeurs que ses couleurs). */
type PreviewState = TimerStateColor
const HOURS = ['24', '12'] as const

/** Couleurs du thème actif (#rrggbb) pour démarrer les couleurs personnalisées, sinon repli lisible. */
const THEME_COLOR: Record<'accent' | TimerStateColor, { variable: string; fallback: string }> = {
  accent: { variable: '--p-accent', fallback: '#22e0ad' },
  normal: { variable: '--p-accent', fallback: '#22e0ad' },
  warn: { variable: '--p-warn', fallback: '#f5c84b' },
  over: { variable: '--p-danger', fallback: '#e24b4a' }
}

function themeColor(name: 'accent' | TimerStateColor): string {
  const { variable, fallback } = THEME_COLOR[name]
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim().toLowerCase()
  return HEX_COLOR_PATTERN.test(value) ? value : fallback
}

/** Minuteur d'exemple des aperçus, dans l'état choisi (valeur, alerte et part écoulée). */
function sampleTimer(state: PreviewState, t: Translator): ReturnTimer {
  const label = t('timer.defaultSpeaker')
  if (state === 'warn') return { text: '01:12', label, alert: 'warn', progress: 0.88 }
  if (state === 'over') return { text: '-00:42', label, alert: 'over', progress: 1 }
  return { text: '07:24', label, progress: 0.26 }
}

/** Petit écran pasteur : horloge ou minuteur aux styles donnés ; l'aperçu y ajoute référence et verset. */
function PastorScreen({ style, part, state, size, t, lang }: {
  style: TimerDisplayStyle
  part: 'clock' | 'timer'
  state: PreviewState
  size: 'thumb' | 'large'
  t: Translator
  lang: Lang
}): JSX.Element {
  const referenceStyle = useReferenceStyle()
  return (
    <span className={`refstyle-screen refstyle-screen-${size} tstyle-screen tstyle-screen-${size}`} aria-hidden="true">
      <span className="tstyle-pastor">
        <span className="tstyle-header">
          {size === 'large' && <VerseReference className="sref" reference={t('refstyle.sampleReference')} referenceStyle={referenceStyle} />}
          <TimerOrClock timer={part === 'timer' ? sampleTimer(state, t) : null} prefix="tdprev-" lang={lang} style={style} />
        </span>
        {size === 'large'
          ? <span className="refstyle-verse tstyle-verse">{t('refstyle.sampleText')}</span>
          : <span className="refstyle-lines"><i /><i /><i /></span>}
      </span>
    </span>
  )
}

/** Petit écran de projection : compte à rebours d'exemple au style donné. */
function CountdownScreen({ style, size, t }: { style: CountdownDisplayStyle; size: 'thumb' | 'large'; t: Translator }): JSX.Element {
  return (
    <span className={`refstyle-screen refstyle-screen-${size} tstyle-screen tstyle-screen-${size}`} aria-hidden="true">
      <ProjectedCountdown inline className="cdprev" text="05:00" label={t('tstyle.sampleCountdownLabel')} style={style} />
    </span>
  )
}

/** Interrupteur (motif `.tog` des Paramètres) avec son état écrit. */
function Switch({ label, checked, onChange, on, off }: { label: string; checked: boolean; onChange: (checked: boolean) => void; on: string; off: string }): JSX.Element {
  return (
    <span className="tstyle-switch">
      <button type="button" className={`tog ${checked ? '' : 'off'}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />
      <span className="sel setting-state">{checked ? on : off}</span>
    </span>
  )
}

/** Curseur d'opacité du fond (0–100 % au pour cent près : les valeurs par défaut des styles, 84 %, 92 %…, restent exactes). */
function BackgroundRange({ label, value, onChange }: { label: string; value: number; onChange: (opacity: number) => void }): JSX.Element {
  const percent = Math.round(value * 100)
  return (
    <span className="frange">
      <input
        className="vvol refstyle-range"
        type="range" min={0} max={100} step={1} value={percent}
        onChange={(event) => onChange(Number(event.target.value) / 100)}
        aria-label={label}
        aria-valuetext={`${percent} %`}
      />
      <span className="vttime">{percent} %</span>
    </span>
  )
}

/**
 * Paramètres › Horloge et minuteurs : un onglet par élément (horloge et minuteur de l'écran pasteur,
 * compte à rebours projeté), chacun avec sa galerie de styles (aperçus réels), un aperçu à l'échelle
 * et ses réglages ; « Rétablir les styles par défaut » vaut pour les trois. Même enregistrement
 * immédiat et même relais aux sorties que la section « Référence biblique » (useLiveStyle).
 */
export function TimerStyleSettings({ initial }: { initial?: TimerDisplayStyle }): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  const { style, status, error, change } = useLiveStyle<TimerDisplayStyle>({
    initial,
    normalize: normalizeTimerStyle,
    publish: publishTimerStyle,
    apply: applyTimerStyle,
    save: (timerStyle) => api.settings.save({ timerStyle }),
    formatError: (message) => t('tstyle.error', { message }),
    delay: TIMER_STYLE_COMMIT_DELAY
  })
  const [part, setPart] = useState<Part>('clock')
  const [state, setState] = useState<PreviewState>('normal')

  const setClock = (patch: Partial<ClockDisplayStyle>): void => change({ ...style, clock: { ...style.clock, ...patch } })
  const setTimer = (patch: Partial<PastorTimerDisplayStyle>): void => change({ ...style, timer: { ...style.timer, ...patch } })
  const setCountdown = (patch: Partial<CountdownDisplayStyle>): void => change({ ...style, countdown: { ...style.countdown, ...patch } })

  // Couleurs personnalisées : départ aux couleurs du thème actif ; celles déjà choisies sont gardées.
  const chooseClockColors = (colors: TimerDisplayColors): void =>
    setClock(colors === 'custom' && !style.clock.accent ? { colors, accent: themeColor('accent') } : { colors })
  const chooseTimerColors = (colors: TimerDisplayColors): void => {
    const patch: Partial<PastorTimerDisplayStyle> = { colors }
    if (colors === 'custom') for (const color of TIMER_STATE_COLORS) if (!style.timer[color]) patch[color] = themeColor(color)
    setTimer(patch)
  }
  const setTimerColor = (color: TimerStateColor, value: string): void => {
    const patch: Partial<PastorTimerDisplayStyle> = {}
    patch[color] = value
    setTimer(patch)
  }

  const sizeChoices = (value: TimerDisplaySize, onChange: (size: TimerDisplaySize) => void): JSX.Element => (
    <RadioChoices<TimerDisplaySize>
      label={t('tstyle.size')} options={TIMER_DISPLAY_SIZES} value={value} onChange={onChange}
      className="refstyle-seg" optionClassName="refstyle-seg-option"
      renderOption={(option) => t(`tstyle.size.${option}`)}
    />
  )
  const colorChoices = (value: TimerDisplayColors, onChange: (colors: TimerDisplayColors) => void): JSX.Element => (
    <RadioChoices<TimerDisplayColors>
      label={t('tstyle.colors')} options={TIMER_DISPLAY_COLORS} value={value} onChange={onChange}
      className="refstyle-seg" optionClassName="refstyle-seg-option"
      renderOption={(option) => t(`tstyle.colors.${option}`)}
    />
  )
  const presetGallery = (target: 'clock' | 'timer'): JSX.Element => (
    <RadioChoices<TimerDisplayPreset>
      label={t(`tstyle.gallery.${target}`)}
      options={TIMER_DISPLAY_PRESETS}
      value={style[target].preset}
      // Un autre style reprend son propre fond : l'opacité réglée pour le précédent ne le suit pas.
      onChange={(preset) => (target === 'clock' ? setClock : setTimer)({ preset, background: undefined })}
      className="refstyle-gallery tstyle-gallery"
      optionClassName="refstyle-tile"
      renderOption={(preset) => (
        <>
          <PastorScreen style={{ ...style, [target]: { ...style[target], preset, background: undefined } }} part={target} state={state} size="thumb" t={t} lang={lang} />
          <span className="refstyle-tile-name">{t(`tstyle.preset.${preset}`)}</span>
          <small className="refstyle-tile-hint">{t(`tstyle.presetHint.${preset}`)}</small>
        </>
      )}
    />
  )

  return (
    <section className="card settings-section tstyle" aria-labelledby="settings-timer-title">
      <div className="sectitle" id="settings-timer-title"><i className="ti ti-clock-hour-4" aria-hidden="true" /> {t('tstyle.title')}</div>
      <p className="tstyle-intro">{t('tstyle.hint')}</p>

      <div className="tstyle-tabs" role="tablist" aria-label={t('tstyle.parts')} onKeyDown={tabListKeyDown(PARTS, part, setPart, (value) => `tstyle-tab-${value}`)}>
        {PARTS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`tstyle-tab-${value}`}
            aria-controls={`tstyle-panel-${value}`}
            aria-selected={part === value}
            tabIndex={part === value ? 0 : -1}
            className={`tstyle-tab${part === value ? ' on' : ''}`}
            onClick={() => setPart(value)}
          >
            <i className={`ti ${PART_ICON[value]}`} aria-hidden="true" /> {t(`tstyle.part.${value}`)}
          </button>
        ))}
      </div>

      <div className="tstyle-panel" role="tabpanel" id={`tstyle-panel-${part}`} aria-labelledby={`tstyle-tab-${part}`}>
        {part === 'countdown' ? (
          <RadioChoices<CountdownDisplayPreset>
            label={t('tstyle.gallery.countdown')}
            options={COUNTDOWN_PRESETS}
            value={style.countdown.preset}
            onChange={(preset) => setCountdown({ preset })}
            className="refstyle-gallery tstyle-gallery tstyle-gallery-4"
            optionClassName="refstyle-tile"
            renderOption={(preset) => (
              <>
                <CountdownScreen style={{ ...style.countdown, preset }} size="thumb" t={t} />
                <span className="refstyle-tile-name">{t(`tstyle.preset.${preset}`)}</span>
                <small className="refstyle-tile-hint">{t(`tstyle.countdownHint.${preset}`)}</small>
              </>
            )}
          />
        ) : presetGallery(part)}

        <div className="refstyle-body">
          <figure className="refstyle-preview tstyle-preview">
            <figcaption>{t(part === 'countdown' ? 'tstyle.previewCountdown' : 'tstyle.preview')}</figcaption>
            {part === 'countdown'
              ? <CountdownScreen style={style.countdown} size="large" t={t} />
              : <PastorScreen style={style} part={part} state={state} size="large" t={t} lang={lang} />}
            {part === 'timer' && (
              <RadioChoices<PreviewState>
                label={t('tstyle.previewState')} options={TIMER_STATE_COLORS} value={state} onChange={setState}
                className="refstyle-seg tstyle-states" optionClassName="refstyle-seg-option"
                renderOption={(option) => t(`tstyle.state.${option}`)}
              />
            )}
          </figure>

          <div className="refstyle-controls">
            {part === 'clock' && (
              <>
                <div className="frow">
                  <div className="lb">{t('tstyle.format')}</div>
                  <RadioChoices<ClockFormat>
                    label={t('tstyle.format')} options={CLOCK_FORMATS} value={style.clock.format}
                    onChange={(format) => setClock({ format })}
                    className="refstyle-seg" optionClassName="refstyle-seg-option"
                    renderOption={(option) => t(`tstyle.format.${option}`)}
                  />
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.hours')}</div>
                  <RadioChoices<typeof HOURS[number]>
                    label={t('tstyle.hours')} options={HOURS} value={style.clock.hour12 ? '12' : '24'}
                    onChange={(hours) => setClock({ hour12: hours === '12' })}
                    className="refstyle-seg" optionClassName="refstyle-seg-option"
                    renderOption={(option) => t(`tstyle.hours.${option}`)}
                  />
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.size')}</div>
                  {sizeChoices(style.clock.size, (size) => setClock({ size }))}
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.colors')}<small>{t('tstyle.colorsHint.clock')}</small></div>
                  <div className="refstyle-colors">
                    {colorChoices(style.clock.colors, chooseClockColors)}
                    {style.clock.colors === 'custom' && (
                      <label className="refstyle-accent">
                        <input
                          type="color"
                          value={style.clock.accent ?? THEME_COLOR.accent.fallback}
                          onChange={(event) => setClock({ accent: event.target.value })}
                          aria-label={t('tstyle.accent')}
                        />
                        <span className="refstyle-accent-value">{(style.clock.accent ?? THEME_COLOR.accent.fallback).toUpperCase()}</span>
                      </label>
                    )}
                  </div>
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.background')}<small>{t('tstyle.backgroundHint')}</small></div>
                  <BackgroundRange label={t('tstyle.background')} value={clockBackground(style.clock)} onChange={(background) => setClock({ background })} />
                </div>
              </>
            )}

            {part === 'timer' && (
              <>
                <div className="frow">
                  <div className="lb">{t('tstyle.label')}<small>{t('tstyle.labelHint')}</small></div>
                  <RadioChoices<TimerLabelPlacement>
                    label={t('tstyle.label')} options={TIMER_LABEL_PLACEMENTS} value={style.timer.label}
                    onChange={(label) => setTimer({ label })}
                    className="refstyle-seg" optionClassName="refstyle-seg-option"
                    renderOption={(option) => t(`tstyle.label.${option}`)}
                  />
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.size')}</div>
                  {sizeChoices(style.timer.size, (size) => setTimer({ size }))}
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.progress')}<small>{t('tstyle.progressHint')}</small></div>
                  <Switch
                    label={t('tstyle.progress')} checked={style.timer.progress} onChange={(progress) => setTimer({ progress })}
                    on={t('tstyle.progressOn')} off={t('tstyle.progressOff')}
                  />
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.colors')}<small>{t('tstyle.colorsHint.timer')}</small></div>
                  <div className="refstyle-colors">
                    {colorChoices(style.timer.colors, chooseTimerColors)}
                    {style.timer.colors === 'custom' && (
                      <span className="tstyle-pickers">
                        {TIMER_STATE_COLORS.map((color) => (
                          <label key={color} className="refstyle-accent tstyle-picker">
                            <input
                              type="color"
                              value={style.timer[color] ?? THEME_COLOR[color].fallback}
                              onChange={(event) => setTimerColor(color, event.target.value)}
                              aria-label={t(`tstyle.color.${color}`)}
                            />
                            <span className="tstyle-picker-name">{t(`tstyle.colorShort.${color}`)}</span>
                          </label>
                        ))}
                      </span>
                    )}
                  </div>
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.background')}<small>{t('tstyle.backgroundHint')}</small></div>
                  <BackgroundRange label={t('tstyle.background')} value={timerBackground(style.timer)} onChange={(background) => setTimer({ background })} />
                </div>
              </>
            )}

            {part === 'countdown' && (
              <>
                <div className="frow">
                  <div className="lb">{t('tstyle.size')}</div>
                  {sizeChoices(style.countdown.size, (size) => setCountdown({ size }))}
                </div>
                <div className="frow">
                  <div className="lb">{t('tstyle.countdownLabel')}<small>{t('tstyle.countdownLabelHint')}</small></div>
                  <Switch
                    label={t('tstyle.countdownLabel')} checked={style.countdown.showLabel} onChange={(showLabel) => setCountdown({ showLabel })}
                    on={t('tstyle.countdownLabelOn')} off={t('tstyle.countdownLabelOff')}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="refstyle-actions">
        <button type="button" className="btn" onClick={() => change(normalizeTimerStyle(null), true)}>
          <i className="ti ti-restore" aria-hidden="true" /> {t('tstyle.reset')}
        </button>
        <p className="refstyle-status" aria-live="polite">
          {status === 'saving' ? t('tstyle.saving') : status === 'saved' ? <><i className="ti ti-check" aria-hidden="true" /> {t('tstyle.saved')}</> : null}
        </p>
      </div>
      {error && <div className="flashline danger" role="alert">{error}</div>}
    </section>
  )
}
