import type {
  ClockDisplayStyle,
  ClockFormat,
  CountdownDisplayPreset,
  CountdownDisplayStyle,
  PastorTimerDisplayStyle,
  TimerDisplayColors,
  TimerDisplayPreset,
  TimerDisplaySize,
  TimerDisplayStyle,
  TimerLabelPlacement
} from './types'
import { enumValues, hexColorOrUndefined, isPlainRecord, opacityOrUndefined, pickValue, sameFlatRecord } from './styleValues'

/**
 * Styles de l'horloge et du minuteur de l'écran pasteur, et du compte à rebours projeté : valeurs
 * permises, valeur par défaut et normalisation, partagées par le main (réglages SQLite, relais aux
 * sorties) et le renderer (maquette, sorties, régie), comme le style de la référence biblique.
 */

export const TIMER_DISPLAY_PRESETS = enumValues<TimerDisplayPreset>({
  panneau: true, capsule: true, minimal: true, contour: true, segments: true, neon: true, classique: true
})
export const CLOCK_FORMATS = enumValues<ClockFormat>({ 'hh:mm:ss': true, 'hh:mm': true })
export const TIMER_DISPLAY_SIZES = enumValues<TimerDisplaySize>({ small: true, medium: true, large: true })
export const TIMER_DISPLAY_COLORS = enumValues<TimerDisplayColors>({ theme: true, custom: true })
export const TIMER_LABEL_PLACEMENTS = enumValues<TimerLabelPlacement>({ beside: true, above: true, hidden: true })
export const COUNTDOWN_PRESETS = enumValues<CountdownDisplayPreset>({ grand: true, panneau: true, minimal: true, neon: true })

/** Couleurs personnalisables du minuteur, une par état. */
export const TIMER_STATE_COLORS = ['normal', 'warn', 'over'] as const
export type TimerStateColor = typeof TIMER_STATE_COLORS[number]

const DEFAULT_CLOCK: Readonly<ClockDisplayStyle> = Object.freeze({
  preset: 'panneau', format: 'hh:mm:ss', hour12: false, size: 'medium', colors: 'theme'
})
const DEFAULT_TIMER: Readonly<PastorTimerDisplayStyle> = Object.freeze({
  preset: 'panneau', label: 'beside', size: 'medium', progress: false, colors: 'theme'
})
const DEFAULT_COUNTDOWN: Readonly<CountdownDisplayStyle> = Object.freeze({ preset: 'grand', size: 'medium', showLabel: true })

/**
 * Rendu actuel : panneau sombre arrondi, heure sur 24 h avec les secondes, minuteur au libellé à
 * côté de la valeur et sans barre, grand compte à rebours ; couleurs du thème.
 */
export const DEFAULT_TIMER_STYLE: Readonly<{
  clock: Readonly<ClockDisplayStyle>
  timer: Readonly<PastorTimerDisplayStyle>
  countdown: Readonly<CountdownDisplayStyle>
}> = Object.freeze({ clock: DEFAULT_CLOCK, timer: DEFAULT_TIMER, countdown: DEFAULT_COUNTDOWN })

/** Opacité du fond propre à chaque style, quand l'utilisateur ne l'a pas réglée (horloge). */
export const CLOCK_PRESET_BACKGROUND: Readonly<Record<TimerDisplayPreset, number>> = Object.freeze({
  panneau: 0.5, capsule: 0.45, minimal: 0, contour: 0, segments: 0.88, neon: 0.5, classique: 0
})
/** Opacité du fond propre à chaque style du minuteur (plus soutenue : la valeur se lit de loin). */
export const TIMER_PRESET_BACKGROUND: Readonly<Record<TimerDisplayPreset, number>> = Object.freeze({
  panneau: 0.84, capsule: 0.5, minimal: 0, contour: 0, segments: 0.9, neon: 0.6, classique: 0
})

/** Opacité du fond réellement appliquée à l'horloge (réglage de l'utilisateur, sinon celle du style). */
export function clockBackground(style: Pick<ClockDisplayStyle, 'preset' | 'background'>): number {
  return style.background ?? CLOCK_PRESET_BACKGROUND[style.preset]
}

/** Opacité du fond réellement appliquée au minuteur. */
export function timerBackground(style: Pick<PastorTimerDisplayStyle, 'preset' | 'background'>): number {
  return style.background ?? TIMER_PRESET_BACKGROUND[style.preset]
}

function normalizeClock(value: unknown): ClockDisplayStyle {
  const input = isPlainRecord(value) ? value : {}
  const clock: ClockDisplayStyle = {
    preset: pickValue(TIMER_DISPLAY_PRESETS, input.preset, DEFAULT_CLOCK.preset),
    format: pickValue(CLOCK_FORMATS, input.format, DEFAULT_CLOCK.format),
    hour12: typeof input.hour12 === 'boolean' ? input.hour12 : DEFAULT_CLOCK.hour12,
    size: pickValue(TIMER_DISPLAY_SIZES, input.size, DEFAULT_CLOCK.size),
    colors: pickValue(TIMER_DISPLAY_COLORS, input.colors, DEFAULT_CLOCK.colors)
  }
  const accent = hexColorOrUndefined(input.accent)
  if (accent) clock.accent = accent
  const background = opacityOrUndefined(input.background)
  if (background !== undefined) clock.background = background
  return clock
}

function normalizeTimer(value: unknown): PastorTimerDisplayStyle {
  const input = isPlainRecord(value) ? value : {}
  const timer: PastorTimerDisplayStyle = {
    preset: pickValue(TIMER_DISPLAY_PRESETS, input.preset, DEFAULT_TIMER.preset),
    label: pickValue(TIMER_LABEL_PLACEMENTS, input.label, DEFAULT_TIMER.label),
    size: pickValue(TIMER_DISPLAY_SIZES, input.size, DEFAULT_TIMER.size),
    progress: typeof input.progress === 'boolean' ? input.progress : DEFAULT_TIMER.progress,
    colors: pickValue(TIMER_DISPLAY_COLORS, input.colors, DEFAULT_TIMER.colors)
  }
  for (const state of TIMER_STATE_COLORS) {
    const color = hexColorOrUndefined(input[state])
    if (color) timer[state] = color
  }
  const background = opacityOrUndefined(input.background)
  if (background !== undefined) timer.background = background
  return timer
}

function normalizeCountdown(value: unknown): CountdownDisplayStyle {
  const input = isPlainRecord(value) ? value : {}
  return {
    preset: pickValue(COUNTDOWN_PRESETS, input.preset, DEFAULT_COUNTDOWN.preset),
    size: pickValue(TIMER_DISPLAY_SIZES, input.size, DEFAULT_COUNTDOWN.size),
    showLabel: typeof input.showLabel === 'boolean' ? input.showLabel : DEFAULT_COUNTDOWN.showLabel
  }
}

/**
 * Styles lisibles quelle que soit l'entrée (réglage relu, JSON endommagé, version ultérieure) :
 * chaque champ inconnu reprend la valeur par défaut, une couleur n'est gardée que si elle est
 * `#rrggbb` (en minuscules), une opacité est bornée entre 0 et 1. Toujours une copie détachée.
 */
export function normalizeTimerStyle(value: unknown): TimerDisplayStyle {
  const input = isPlainRecord(value) ? value : {}
  return { clock: normalizeClock(input.clock), timer: normalizeTimer(input.timer), countdown: normalizeCountdown(input.countdown) }
}

/** Même rendu : comparaison champ par champ de deux styles normalisés. */
export function sameTimerStyle(a: TimerDisplayStyle, b: TimerDisplayStyle): boolean {
  return sameFlatRecord(a.clock, b.clock) && sameFlatRecord(a.timer, b.timer) && sameFlatRecord(a.countdown, b.countdown)
}
