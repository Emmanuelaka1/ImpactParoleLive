import { describe, expect, it } from 'vitest'
import type { TimerDisplayStyle } from '../src/shared/types'
import {
  CLOCK_FORMATS,
  CLOCK_PRESET_BACKGROUND,
  COUNTDOWN_PRESETS,
  DEFAULT_TIMER_STYLE,
  TIMER_DISPLAY_COLORS,
  TIMER_DISPLAY_PRESETS,
  TIMER_DISPLAY_SIZES,
  TIMER_LABEL_PLACEMENTS,
  TIMER_PRESET_BACKGROUND,
  TIMER_STATE_COLORS,
  clockBackground,
  normalizeTimerStyle,
  sameTimerStyle,
  timerBackground
} from '../src/shared/timerStyle'
import { hexColorOrUndefined, opacityOrUndefined, sameFlatRecord } from '../src/shared/styleValues'
import { timerStyle } from '../src/main/ipc/timerStyleValidation'

const custom: TimerDisplayStyle = {
  clock: { preset: 'segments', format: 'hh:mm', hour12: true, size: 'large', colors: 'custom', accent: '#e8607a', background: 0.4 },
  timer: { preset: 'neon', label: 'above', size: 'small', progress: true, colors: 'custom', normal: '#1d2a6b', warn: '#ff8800', over: '#a000c8', background: 0.7 },
  countdown: { preset: 'minimal', size: 'large', showLabel: false }
}

describe('styles de l’horloge et des minuteurs : modèle partagé', () => {
  it('reproduces the current rendering by default: panel, 24 h with seconds, label beside, no bar, big countdown', () => {
    expect(DEFAULT_TIMER_STYLE).toEqual({
      clock: { preset: 'panneau', format: 'hh:mm:ss', hour12: false, size: 'medium', colors: 'theme' },
      timer: { preset: 'panneau', label: 'beside', size: 'medium', progress: false, colors: 'theme' },
      countdown: { preset: 'grand', size: 'medium', showLabel: true }
    })
    expect(Object.isFrozen(DEFAULT_TIMER_STYLE)).toBe(true)
    expect(Object.isFrozen(DEFAULT_TIMER_STYLE.clock)).toBe(true)
    expect(TIMER_DISPLAY_PRESETS).toEqual(['panneau', 'capsule', 'minimal', 'contour', 'segments', 'neon', 'classique'])
    expect(COUNTDOWN_PRESETS).toEqual(['grand', 'panneau', 'minimal', 'neon'])
    expect(TIMER_STATE_COLORS).toEqual(['normal', 'warn', 'over'])
  })

  it('keeps valid styles, as detached copies with lower-case colors', () => {
    const input = { ...custom, clock: { ...custom.clock, accent: '#E8607A' }, timer: { ...custom.timer, warn: '#FF8800' } }
    const style = normalizeTimerStyle(input)
    expect(style).toEqual(custom)
    expect(style.clock).not.toBe(input.clock)
    expect(style.countdown).not.toBe(input.countdown)
  })

  it('replaces each unknown field by the default one, without failing', () => {
    for (const value of [null, undefined, 42, 'neon', [], {}]) {
      expect(normalizeTimerStyle(value), String(value)).toEqual(DEFAULT_TIMER_STYLE)
    }
    expect(normalizeTimerStyle({
      clock: { preset: 'lcd', format: 'hh', hour12: 'oui', size: 'xl', colors: 'rainbow', accent: 'red', background: Number.NaN, extra: 1 },
      timer: { preset: 'grand', label: 'below', size: 2, progress: 1, colors: null, normal: '#12345', warn: 'url(x)', over: 3 },
      countdown: { preset: 'segments', size: 'huge', showLabel: 'yes' },
      futur: true
    })).toEqual(DEFAULT_TIMER_STYLE)
    // Chaque élément est lu pour lui-même : un élément endommagé n'efface pas les autres.
    expect(normalizeTimerStyle({ clock: 'panneau', timer: custom.timer })).toEqual({ ...DEFAULT_TIMER_STYLE, timer: custom.timer })
  })

  it('bounds each background opacity between 0 and 1, rounded to the percent', () => {
    const read = (background: unknown): TimerDisplayStyle => normalizeTimerStyle({ clock: { background }, timer: { background } })
    expect(read(1.7).clock.background).toBe(1)
    expect(read(-3).timer.background).toBe(0)
    expect(read(0.333).clock.background).toBe(0.33)
    expect(read(Number.POSITIVE_INFINITY).timer.background).toBeUndefined()
    expect(read('0.5').clock.background).toBeUndefined()
  })

  it('uses the background chosen by the user, otherwise the one of the style', () => {
    expect(clockBackground({ preset: 'panneau' })).toBe(CLOCK_PRESET_BACKGROUND.panneau)
    expect(clockBackground({ preset: 'minimal' })).toBe(0)
    expect(clockBackground({ preset: 'minimal', background: 0.5 })).toBe(0.5)
    expect(timerBackground({ preset: 'panneau' })).toBe(TIMER_PRESET_BACKGROUND.panneau)
    expect(timerBackground({ preset: 'segments', background: 0 })).toBe(0)
  })

  it('compares two styles field by field, optional fields included', () => {
    expect(sameTimerStyle(custom, normalizeTimerStyle(custom))).toBe(true)
    expect(sameTimerStyle(DEFAULT_TIMER_STYLE, normalizeTimerStyle(null))).toBe(true)
    for (const change of [
      { clock: { ...custom.clock, hour12: false } },
      { clock: { ...custom.clock, accent: undefined } },
      { timer: { ...custom.timer, over: '#000000' } },
      { timer: { ...custom.timer, progress: false } },
      { countdown: { ...custom.countdown, showLabel: true } }
    ] as Partial<TimerDisplayStyle>[]) {
      expect(sameTimerStyle(custom, normalizeTimerStyle({ ...custom, ...change })), JSON.stringify(change)).toBe(false)
    }
  })
})

describe('valeurs communes des styles d’affichage', () => {
  it('reads colors, opacities and flat records tolerantly', () => {
    expect(hexColorOrUndefined('#A1B2C3')).toBe('#a1b2c3')
    expect(hexColorOrUndefined('#a1b2c')).toBeUndefined()
    expect(hexColorOrUndefined(0xa1b2c3)).toBeUndefined()
    expect(opacityOrUndefined(0.456)).toBe(0.46)
    expect(opacityOrUndefined(null)).toBeUndefined()
    expect(sameFlatRecord({ a: 1 }, { a: 1 })).toBe(true)
    expect(sameFlatRecord({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(sameFlatRecord({ a: 1, b: undefined }, { a: 1, c: undefined })).toBe(false)
  })
})

describe('styles de l’horloge et des minuteurs : validation IPC', () => {
  it('accepts complete styles and copies only their fields', () => {
    expect(timerStyle({ ...custom, inconnu: true, clock: { ...custom.clock, futur: 1 } }, 'Style des minuteurs')).toEqual(custom)
    expect(timerStyle(normalizeTimerStyle(null), 'Style des minuteurs')).toEqual(DEFAULT_TIMER_STYLE)
  })

  it('accepts every style the settings screen can send (normalized, slider 0–100 %, color picker)', () => {
    let count = 0
    for (const preset of TIMER_DISPLAY_PRESETS) for (const size of TIMER_DISPLAY_SIZES) for (const colors of TIMER_DISPLAY_COLORS) {
      for (const format of CLOCK_FORMATS) for (const hour12 of [false, true]) {
        for (const label of TIMER_LABEL_PLACEMENTS) for (const progress of [false, true]) {
          const countdownPreset = COUNTDOWN_PRESETS[count % COUNTDOWN_PRESETS.length]
          const percent = (count * 5) % 105
          // « Rétablir » envoie des champs vidés ; la pipette donne #rrggbb, le curseur 0–100 (échantillonné par pas de 5).
          const color = count % 3 === 0 ? undefined : '#A1b2C3'
          const background = count % 4 === 0 ? undefined : percent / 100
          const sent = normalizeTimerStyle({
            clock: { preset, format, hour12, size, colors, accent: color, background },
            timer: { preset, label, size, progress, colors, normal: color, warn: color, over: count % 2 ? color : undefined, background },
            countdown: { preset: countdownPreset, size, showLabel: progress }
          })
          expect(timerStyle(sent, 'Style des minuteurs')).toEqual(sent)
          count += 1
        }
      }
    }
    expect(count).toBe(7 * 3 * 2 * 2 * 2 * 3 * 2)
  })

  it.each([
    [{ ...custom, clock: { ...custom.clock, preset: 'lcd' } }, 'Style des minuteurs, champ « clock », champ « preset » invalide : une valeur parmi panneau, capsule, minimal, contour, segments, neon, classique.'],
    [{ ...custom, clock: { ...custom.clock, format: 'hh' } }, 'Style des minuteurs, champ « clock », champ « format » invalide'],
    [{ ...custom, clock: { ...custom.clock, hour12: 'oui' } }, 'Style des minuteurs, champ « clock », champ « hour12 » invalide : booléen attendu.'],
    [{ ...custom, clock: { ...custom.clock, accent: 'red' } }, 'Style des minuteurs, champ « clock », champ « accent » invalide : couleur #rrggbb attendue.'],
    [{ ...custom, clock: { ...custom.clock, background: 1.5 } }, 'Style des minuteurs, champ « clock », champ « background » invalide : nombre attendu.'],
    [{ ...custom, timer: { ...custom.timer, label: 'below' } }, 'Style des minuteurs, champ « timer », champ « label » invalide'],
    [{ ...custom, timer: { ...custom.timer, progress: undefined } }, 'Style des minuteurs, champ « timer », champ « progress » invalide : booléen attendu.'],
    [{ ...custom, timer: { ...custom.timer, warn: '#ff8800;}' } }, 'Style des minuteurs, champ « timer », champ « warn » invalide : 7 caractères au plus.'],
    [{ ...custom, timer: { ...custom.timer, over: 'url(x)' } }, 'Style des minuteurs, champ « timer », champ « over » invalide : couleur #rrggbb attendue.'],
    [{ ...custom, countdown: { ...custom.countdown, preset: 'segments' } }, 'Style des minuteurs, champ « countdown », champ « preset » invalide : une valeur parmi grand, panneau, minimal, neon.'],
    [{ ...custom, countdown: { ...custom.countdown, showLabel: 1 } }, 'Style des minuteurs, champ « countdown », champ « showLabel » invalide'],
    [{ clock: custom.clock, timer: custom.timer }, 'Style des minuteurs, champ « countdown » invalide : objet attendu.'],
    ['panneau', 'Style des minuteurs invalide : objet attendu.']
  ])('refuses %j', (value, message) => {
    expect(() => timerStyle(value, 'Style des minuteurs')).toThrow(message)
  })
})
