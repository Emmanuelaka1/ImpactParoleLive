// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { PastorTimerDisplayStyle, ReturnTimer, TimerDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { contrastRatio } from '@/lib/color'
import { ProjectedCountdown, TimerOrClock, readableInk, timerStyleVars } from '@/components/TimerDisplay'

const style = (patch: { clock?: Partial<TimerDisplayStyle['clock']>; timer?: Partial<PastorTimerDisplayStyle> }): TimerDisplayStyle => ({
  clock: { ...DEFAULT_TIMER_STYLE.clock, ...patch.clock },
  timer: { ...DEFAULT_TIMER_STYLE.timer, ...patch.timer },
  countdown: { ...DEFAULT_TIMER_STYLE.countdown }
})
const sermon: ReturnTimer = { text: '07:24', label: 'Prédication', progress: 0.26 }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 21, 21, 5, 3))
})
afterEach(() => { vi.useRealTimers() })

describe('horloge de l’écran pasteur', () => {
  it('reproduces the current clock by default, then follows the time', () => {
    const { container } = render(<TimerOrClock timer={null} prefix="r" lang="fr" />)
    const clock = container.querySelector('.rclock.td') as HTMLElement
    expect(clock).toHaveAttribute('data-td-kind', 'clock')
    expect(clock).toHaveAttribute('data-td-style', 'panneau')
    expect(clock).toHaveAttribute('data-td-size', 'medium')
    expect(clock).toHaveAttribute('data-td-colors', 'theme')
    expect(clock).toHaveAttribute('data-td-format', 'hh:mm:ss')
    expect(clock.style.getPropertyValue('--td-bg-alpha')).toBe('0.5')
    expect(clock).toHaveTextContent(/^21:05:03$/)
    expect(clock.querySelector('.td-period')).toBeNull()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(clock).toHaveTextContent('21:05:04')
  })

  it('shows HH:MM on 12 hours with a separate AM/PM marker, in the chosen style and size', () => {
    const { container } = render(<TimerOrClock timer={null} prefix="rprev-" lang="en" style={style({ clock: { preset: 'segments', format: 'hh:mm', hour12: true, size: 'small', background: 0.2 } })} />)
    const clock = container.querySelector('.rprev-clock.td') as HTMLElement
    expect(clock).toHaveAttribute('data-td-style', 'segments')
    expect(clock).toHaveAttribute('data-td-size', 'small')
    expect(clock.querySelector('.td-value')).toHaveTextContent(/^9:05$/)
    expect(clock.querySelector('.td-value')).toHaveAttribute('data-ghost', '8:88')
    expect(clock.querySelector('.td-period')?.textContent).toMatch(/^pm$/i)
    expect(clock.style.getPropertyValue('--td-bg-alpha')).toBe('0.2')
  })

  it('applies a chosen color with a readable ink, only in custom colors', () => {
    const { container, rerender } = render(<TimerOrClock timer={null} prefix="r" lang="fr" style={style({ clock: { colors: 'custom', accent: '#1d2a6b' } })} />)
    const clock = (): HTMLElement => container.querySelector('.rclock') as HTMLElement
    expect(clock()).toHaveAttribute('data-td-colors', 'custom')
    expect(clock().style.getPropertyValue('--td-custom-color')).toBe('#1d2a6b')
    const ink = clock().style.getPropertyValue('--td-custom-ink')
    expect(ink).not.toBe('#1d2a6b')
    expect(contrastRatio(ink, '#10131c')).toBeGreaterThanOrEqual(4.5)
    // Accent gardé mais couleurs du thème : aucune variable personnalisée.
    rerender(<TimerOrClock timer={null} prefix="r" lang="fr" style={style({ clock: { colors: 'theme', accent: '#1d2a6b' } })} />)
    expect(clock()).toHaveAttribute('data-td-colors', 'theme')
    expect(clock().style.getPropertyValue('--td-custom-color')).toBe('')
  })
})

describe('minuteur de l’écran pasteur', () => {
  it('keeps the current timer by default: label beside, no bar, theme colors', () => {
    const { container } = render(<TimerOrClock timer={sermon} prefix="r" lang="fr" />)
    const timer = container.querySelector('.rclock.rclock-timer.td') as HTMLElement
    expect(timer).toHaveAttribute('data-td-kind', 'timer')
    expect(timer).toHaveAttribute('data-td-label', 'beside')
    expect(timer).toHaveAttribute('data-td-state', 'normal')
    expect(timer).toHaveAttribute('data-td-progress', 'off')
    expect(timer.style.getPropertyValue('--td-bg-alpha')).toBe('0.84')
    expect(timer.querySelector('.rtimer-l')).toHaveTextContent('Prédication')
    expect(timer.querySelector('.rtimer-v')).toHaveTextContent('07:24')
    expect(timer.querySelector('.td-progress')).toBeNull()
    expect(timer.querySelector('.td-state')).toHaveAttribute('aria-hidden', 'true') // place réservée, masquée
    // Libellé puis valeur dans une même rangée qui se replie (libellé au-dessus) quand la place
    // manque, comme avant les styles ; état et barre restent dessous.
    const row = timer.querySelector(':scope > .td-main') as HTMLElement
    expect([...row.children].map((node) => node.className)).toEqual(['rtimer-l td-label', 'rtimer-v td-value'])
    const warned = render(<TimerOrClock timer={{ ...sermon, alert: 'warn' }} prefix="r" lang="fr" style={style({ timer: { progress: true } })} />)
    expect([...(warned.container.querySelector('.td') as HTMLElement).children].map((node) => node.classList[0])).toEqual(['td-main', 'td-state', 'td-progress'])
  })

  it('places or hides the label, and hides it anyway without text', () => {
    const { container, rerender } = render(<TimerOrClock timer={sermon} prefix="r" lang="fr" style={style({ timer: { label: 'above' } })} />)
    expect(container.querySelector('.td')).toHaveAttribute('data-td-label', 'above')
    rerender(<TimerOrClock timer={sermon} prefix="r" lang="fr" style={style({ timer: { label: 'hidden' } })} />)
    expect(container.querySelector('.td')).toHaveAttribute('data-td-label', 'hidden')
    expect(container.querySelector('.rtimer-l')).toBeNull()
    rerender(<TimerOrClock timer={{ text: '05:00' }} prefix="r" lang="fr" style={style({ timer: { label: 'beside' } })} />)
    expect(container.querySelector('.td')).toHaveAttribute('data-td-label', 'hidden')
  })

  it('draws the progress bar when enabled and the timer has a duration', () => {
    const progressStyle = style({ timer: { progress: true } })
    const { container, rerender } = render(<TimerOrClock timer={sermon} prefix="rprev-" lang="fr" style={progressStyle} />)
    const timer = (): HTMLElement => container.querySelector('.rprev-clock-timer') as HTMLElement
    expect(timer()).toHaveAttribute('data-td-progress', 'on')
    expect(timer().style.getPropertyValue('--td-progress')).toBe('0.26')
    expect(timer().querySelector('.td-progress')).toHaveAttribute('aria-hidden', 'true')
    // Chronomètre ou heure cible : pas de durée, pas de barre.
    rerender(<TimerOrClock timer={{ text: '03:10', label: 'Chronomètre' }} prefix="rprev-" lang="fr" style={progressStyle} />)
    expect(timer()).toHaveAttribute('data-td-progress', 'off')
    expect(timer().querySelector('.td-progress')).toBeNull()
  })

  it('writes the threshold and overrun states next to their color, in the output language', () => {
    const { container, rerender } = render(<TimerOrClock timer={{ ...sermon, text: '01:12', alert: 'warn' }} prefix="r" lang="fr" />)
    expect(container.querySelector('.td')).toHaveClass('warn')
    expect(container.querySelector('.td')).toHaveAttribute('data-td-state', 'warn')
    expect(container.querySelector('.td-state')).toHaveTextContent('Seuil atteint')
    expect(container.querySelector('.td-state svg')).toHaveAttribute('aria-hidden', 'true')
    rerender(<TimerOrClock timer={{ ...sermon, text: '-00:42', alert: 'over' }} prefix="r" lang="en" />)
    expect(container.querySelector('.td')).toHaveAttribute('data-td-state', 'over')
    expect(container.querySelector('.td-state')).toHaveTextContent('Time exceeded')
  })

  it('uses the custom color of the current state, and the theme for a state left unset', () => {
    const custom = style({ timer: { colors: 'custom', normal: '#1d2a6b', over: '#a000c8' } })
    const { container, rerender } = render(<TimerOrClock timer={sermon} prefix="r" lang="fr" style={custom} />)
    const timer = (): HTMLElement => container.querySelector('.td') as HTMLElement
    expect(timer()).toHaveAttribute('data-td-colors', 'custom')
    expect(timer().style.getPropertyValue('--td-custom-color')).toBe('#1d2a6b')
    rerender(<TimerOrClock timer={{ ...sermon, alert: 'warn' }} prefix="r" lang="fr" style={custom} />)
    expect(timer()).toHaveAttribute('data-td-colors', 'theme')
    expect(timer().style.getPropertyValue('--td-custom-color')).toBe('')
    rerender(<TimerOrClock timer={{ ...sermon, alert: 'over' }} prefix="r" lang="fr" style={custom} />)
    expect(timer().style.getPropertyValue('--td-custom-color')).toBe('#a000c8')
  })

  it('bounds the elapsed share and keeps readable inks', () => {
    expect(timerStyleVars(DEFAULT_TIMER_STYLE.timer, { progress: 1.4 })).toMatchObject({ '--td-progress': '1' })
    expect(timerStyleVars(DEFAULT_TIMER_STYLE.timer, { progress: -0.2 })).toMatchObject({ '--td-progress': '0' })
    expect(timerStyleVars({ ...DEFAULT_TIMER_STYLE.timer, background: 0.3 }, {})).toEqual({ '--td-bg-alpha': '0.3' })
    // Une couleur déjà lisible reste telle quelle ; le résultat est mémorisé.
    expect(readableInk('#ffcc00')).toBe('#ffcc00')
    expect(readableInk('#1d2a6b')).toBe(readableInk('#1d2a6b'))
  })
})

describe('compte à rebours projeté', () => {
  it('shows the value and its label in the chosen style, as spans in a preview', () => {
    const { container, rerender } = render(<ProjectedCountdown text="05:00" label="Le culte commence dans" />)
    const countdown = container.querySelector('div.pc.cd') as HTMLElement
    expect(countdown).toHaveAttribute('data-cd-style', 'grand')
    expect(countdown).toHaveAttribute('data-cd-size', 'medium')
    expect(countdown.querySelector('div.ptimer.cd-value')).toHaveTextContent('05:00')
    expect(countdown.querySelector('div.pref.cd-label')).toHaveTextContent('Le culte commence dans')
    rerender(<ProjectedCountdown inline className="cdprev" text="05:00" label="Le culte commence dans" style={{ preset: 'panneau', size: 'small', showLabel: false }} />)
    const preview = container.querySelector('span.cdprev.cd') as HTMLElement
    expect(preview).toHaveAttribute('data-cd-style', 'panneau')
    expect(preview.querySelector('span.cd-value')).toHaveTextContent('05:00')
    expect(preview.querySelector('.cd-label')).toBeNull()
  })
})
