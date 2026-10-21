import type { ClockDisplayStyle, CountdownDisplayStyle, PastorTimerDisplayStyle, TimerDisplayStyle } from '../../shared/types'
import {
  CLOCK_FORMATS,
  COUNTDOWN_PRESETS,
  TIMER_DISPLAY_COLORS,
  TIMER_DISPLAY_PRESETS,
  TIMER_DISPLAY_SIZES,
  TIMER_LABEL_PLACEMENTS
} from '../../shared/timerStyle'
import { boolean, finite, hexColor, object, oneOf, optional } from './validate'

const opacity = optional(finite(0, 1))

const clockStyle = object<ClockDisplayStyle>({
  preset: oneOf(TIMER_DISPLAY_PRESETS),
  format: oneOf(CLOCK_FORMATS),
  hour12: boolean,
  size: oneOf(TIMER_DISPLAY_SIZES),
  colors: oneOf(TIMER_DISPLAY_COLORS),
  accent: optional(hexColor),
  background: opacity
})

const pastorTimerStyle = object<PastorTimerDisplayStyle>({
  preset: oneOf(TIMER_DISPLAY_PRESETS),
  label: oneOf(TIMER_LABEL_PLACEMENTS),
  size: oneOf(TIMER_DISPLAY_SIZES),
  progress: boolean,
  colors: oneOf(TIMER_DISPLAY_COLORS),
  normal: optional(hexColor),
  warn: optional(hexColor),
  over: optional(hexColor),
  background: opacity
})

const countdownStyle = object<CountdownDisplayStyle>({
  preset: oneOf(COUNTDOWN_PRESETS),
  size: oneOf(TIMER_DISPLAY_SIZES),
  showLabel: boolean
})

/**
 * Styles complets de l'horloge, du minuteur pasteur et du compte à rebours projeté, à
 * l'enregistrement (`settings:save`) comme au relais vers les sorties (`projection:timerStyle`) :
 * valeurs énumérées, couleurs `#rrggbb`, opacités entre 0 et 1. Un style partiel est refusé : la
 * régie envoie toujours des styles normalisés.
 */
export const timerStyle = object<TimerDisplayStyle>({
  clock: clockStyle,
  timer: pastorTimerStyle,
  countdown: countdownStyle
})
