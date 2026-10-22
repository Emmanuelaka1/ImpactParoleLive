// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { AppSettingsView, TimerDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'

const h = vi.hoisted(() => ({
  save: vi.fn<(patch: Partial<AppSettingsView>) => Promise<AppSettingsView>>(),
  setTimerStyle: vi.fn<(style: TimerDisplayStyle) => Promise<void>>()
}))
vi.mock('@/lib/api', () => ({
  api: { settings: { save: h.save }, projection: { setTimerStyle: h.setTimerStyle } }
}))

import { TIMER_STYLE_COMMIT_DELAY, TimerStyleSettings } from '@/operator/settings/TimerStyleSettings'
import { getTimerStyle, publishTimerStyle } from '@/lib/timerStyleBus'
import { LangContext } from '@/lib/i18n'
import { recordAnnouncements, spokenText } from './liveRegion'

const saved: TimerDisplayStyle = {
  clock: { preset: 'contour', format: 'hh:mm', hour12: true, size: 'small', colors: 'theme' },
  timer: { preset: 'capsule', label: 'above', size: 'large', progress: true, colors: 'theme' },
  countdown: { preset: 'neon', size: 'small', showLabel: false }
}
const section = (): HTMLElement => screen.getByRole('region', { name: 'Horloge et minuteurs' })
const group = (name: string): HTMLElement => within(section()).getByRole('radiogroup', { name })
const tab = (name: RegExp): HTMLElement => within(section()).getByRole('tab', { name })
const flush = async (): Promise<void> => { await act(async () => { vi.advanceTimersByTime(TIMER_STYLE_COMMIT_DELAY) }) }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 21, 21, 5, 3))
  h.save.mockImplementation(async (patch) => ({ timerStyle: patch.timerStyle } as AppSettingsView))
  h.setTimerStyle.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  act(() => { publishTimerStyle(DEFAULT_TIMER_STYLE) })
  for (const name of ['--p-accent', '--p-warn', '--p-danger']) document.documentElement.style.removeProperty(name)
})

describe('Paramètres › Horloge et minuteurs', () => {
  it('présente l’horloge d’abord : sept styles aux aperçus réels, le style enregistré sélectionné', () => {
    render(<TimerStyleSettings initial={saved} />)
    expect(tab(/Horloge pasteur/)).toHaveAttribute('aria-selected', 'true')
    expect(within(section()).getAllByRole('tab')).toHaveLength(2)
    const tiles = within(group('Style de l’horloge')).getAllByRole('radio')
    expect(tiles.map((tile) => tile.querySelector('.refstyle-tile-name')?.textContent)).toEqual(['Panneau', 'Capsule', 'Minimal', 'Contour', 'Segments', 'Néon', 'Classique'])
    expect(within(group('Style de l’horloge')).getByRole('radio', { name: /Contour/ })).toHaveAttribute('aria-checked', 'true')
    expect(tiles.filter((tile) => tile.tabIndex === 0)).toHaveLength(1)
    // Chaque vignette montre l'horloge au style de la vignette, réglages courants compris.
    const thumb = tiles[4].querySelector('.tdprev-clock.td') as HTMLElement
    expect(thumb).toHaveAttribute('data-td-style', 'segments')
    expect(thumb).toHaveAttribute('data-td-size', 'small')
    expect(thumb.querySelector('.td-value')).toHaveTextContent(/^9:05$/)
    // L'aperçu reprend l'en-tête de l'écran pasteur : référence à gauche, horloge à droite.
    const preview = section().querySelector('.tstyle-preview') as HTMLElement
    expect(preview.querySelector('.tstyle-header > .sref.verse-ref .verse-ref-label')).toHaveTextContent('Exode 4:30')
    expect(preview.querySelector('.tstyle-header > .tdprev-clock')).toHaveAttribute('data-td-style', 'contour')
    expect(within(group('Format')).getByRole('radio', { name: 'HH:MM' })).toHaveAttribute('aria-checked', 'true')
    expect(within(group('Heures')).getByRole('radio', { name: '12 h (AM/PM)' })).toHaveAttribute('aria-checked', 'true')
    expect(within(section()).getByRole('slider', { name: 'Opacité du fond' })).toHaveAttribute('aria-valuetext', '0 %')
    expect(h.save).not.toHaveBeenCalled()
  })

  it('montre aussitôt l’horloge réglée dans la régie, puis la relaie et l’enregistre après l’anti-rebond', async () => {
    render(<TimerStyleSettings />)
    fireEvent.click(within(group('Style de l’horloge')).getByRole('radio', { name: /Néon/ }))
    fireEvent.click(within(group('Format')).getByRole('radio', { name: 'HH:MM' }))
    fireEvent.click(within(group('Heures')).getByRole('radio', { name: '12 h (AM/PM)' }))
    fireEvent.click(within(group('Taille')).getByRole('radio', { name: 'Grande' }))
    fireEvent.change(within(section()).getByRole('slider', { name: 'Opacité du fond' }), { target: { value: '35' } })
    const expected: TimerDisplayStyle = {
      ...DEFAULT_TIMER_STYLE,
      clock: { preset: 'neon', format: 'hh:mm', hour12: true, size: 'large', colors: 'theme', background: 0.35 }
    }
    expect(getTimerStyle()).toEqual(expected)
    expect(screen.getByText('Application aux écrans…')).toBeInTheDocument()
    expect(h.setTimerStyle).not.toHaveBeenCalled()
    expect(h.save).not.toHaveBeenCalled()

    await flush()
    expect(h.setTimerStyle).toHaveBeenCalledTimes(1)
    expect(h.setTimerStyle).toHaveBeenCalledWith(expected)
    expect(h.save).toHaveBeenCalledTimes(1)
    expect(h.save).toHaveBeenCalledWith({ timerStyle: expected })
    expect(screen.getByText('Appliqué aux écrans et enregistré.')).toBeInTheDocument()
  })

  it('reprend le fond propre au style choisi : l’opacité réglée pour un autre style ne le suit pas', async () => {
    render(<TimerStyleSettings initial={{ ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, background: 0.9 } }} />)
    const slider = (): HTMLElement => within(section()).getByRole('slider', { name: 'Opacité du fond' })
    expect(slider()).toHaveAttribute('aria-valuetext', '90 %')
    const tiles = within(group('Style de l’horloge')).getAllByRole('radio')
    expect((tiles[2].querySelector('.td') as HTMLElement).style.getPropertyValue('--td-bg-alpha')).toBe('0')
    fireEvent.click(within(group('Style de l’horloge')).getByRole('radio', { name: /Segments/ }))
    expect(slider()).toHaveAttribute('aria-valuetext', '88 %')
    await flush()
    expect(h.save).toHaveBeenCalledWith({ timerStyle: { ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'segments' } } })
  })

  it('passe l’horloge aux couleurs personnalisées depuis l’accent du thème, puis suit la pipette', async () => {
    document.documentElement.style.setProperty('--p-accent', '#22E0AD')
    render(<TimerStyleSettings />)
    expect(screen.queryByLabelText('Couleur de l’horloge')).not.toBeInTheDocument()
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Personnalisées' }))
    const picker = screen.getByLabelText('Couleur de l’horloge')
    expect(picker).toHaveValue('#22e0ad')
    fireEvent.change(picker, { target: { value: '#e8607a' } })
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ timerStyle: { ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, colors: 'custom', accent: '#e8607a' } } })
    // Revenir aux couleurs du thème garde la couleur choisie pour plus tard.
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Du thème' }))
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Personnalisées' }))
    expect(screen.getByLabelText('Couleur de l’horloge')).toHaveValue('#e8607a')
  })

  it('montre le minuteur dans ses trois états et règle libellé, taille et barre de progression', async () => {
    render(<TimerStyleSettings />)
    fireEvent.click(tab(/Minuteur pasteur/))
    expect(tab(/Minuteur pasteur/)).toHaveAttribute('aria-selected', 'true')
    expect(within(section()).getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tstyle-tab-timer')
    const preview = (): HTMLElement => section().querySelector('.tstyle-preview .tdprev-clock-timer') as HTMLElement
    expect(preview()).toHaveAttribute('data-td-state', 'normal')
    expect(preview().querySelector('.rtimer-l, .tdprev-timer-l')).toHaveTextContent('Prédication')
    fireEvent.click(within(group('État montré dans l’aperçu')).getByRole('radio', { name: 'Seuil atteint' }))
    expect(preview()).toHaveAttribute('data-td-state', 'warn')
    expect(preview().querySelector('.td-state')).toHaveTextContent('Seuil atteint')
    // Les vignettes montrent le même état.
    expect(within(group('Style du minuteur')).getAllByRole('radio')[3].querySelector('.td')).toHaveAttribute('data-td-state', 'warn')
    fireEvent.click(within(group('État montré dans l’aperçu')).getByRole('radio', { name: 'Temps dépassé' }))
    expect(preview()).toHaveAttribute('data-td-state', 'over')
    expect(preview().querySelector('.td-value')).toHaveTextContent('-00:42')

    fireEvent.click(within(group('Style du minuteur')).getByRole('radio', { name: /Classique/ }))
    fireEvent.click(within(group('Libellé')).getByRole('radio', { name: 'Au-dessus' }))
    fireEvent.click(within(group('Taille')).getByRole('radio', { name: 'Petite' }))
    const bar = within(section()).getByRole('switch', { name: 'Barre de progression' })
    expect(bar).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(bar)
    expect(bar).toHaveAttribute('aria-checked', 'true')
    expect(within(section()).getByText('Affichée')).toBeInTheDocument()
    expect(preview().querySelector('.td-progress')).not.toBeNull()
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ timerStyle: { ...DEFAULT_TIMER_STYLE, timer: { preset: 'classique', label: 'above', size: 'small', progress: true, colors: 'theme' } } })
  })

  it('donne une couleur par état au minuteur, à partir des couleurs du thème ou d’un repli lisible', async () => {
    document.documentElement.style.setProperty('--p-accent', '#2ED6AD')
    document.documentElement.style.setProperty('--p-warn', 'gold')
    render(<TimerStyleSettings />)
    fireEvent.click(tab(/Minuteur pasteur/))
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Personnalisées' }))
    expect(screen.getByLabelText('Couleur normale du minuteur')).toHaveValue('#2ed6ad')
    expect(screen.getByLabelText('Couleur du seuil atteint')).toHaveValue('#f5c84b')
    expect(screen.getByLabelText('Couleur du temps dépassé')).toHaveValue('#e24b4a')
    fireEvent.change(screen.getByLabelText('Couleur du temps dépassé'), { target: { value: '#a000c8' } })
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ timerStyle: { ...DEFAULT_TIMER_STYLE, timer: { ...DEFAULT_TIMER_STYLE.timer, colors: 'custom', normal: '#2ed6ad', warn: '#f5c84b', over: '#a000c8' } } })
    fireEvent.click(within(group('État montré dans l’aperçu')).getByRole('radio', { name: 'Temps dépassé' }))
    expect((section().querySelector('.tstyle-preview .td') as HTMLElement).style.getPropertyValue('--td-custom-color')).toBe('#a000c8')
  })

  it('ne propose pas le compte à rebours projeté tant qu’aucune action ne le projette', () => {
    render(<TimerStyleSettings initial={saved} />)
    expect(screen.getAllByRole('tab').map((entry) => entry.textContent?.trim())).toEqual(['Horloge pasteur', 'Minuteur pasteur'])
  })

  it.skip('règle le compte à rebours projeté : quatre styles, taille et libellé (onglet masqué, cf. TimerStyleSettings)', async () => {
    render(<TimerStyleSettings initial={saved} />)
    fireEvent.click(tab(/Compte à rebours projeté/))
    const tiles = within(group('Style du compte à rebours')).getAllByRole('radio')
    expect(tiles.map((tile) => tile.querySelector('.refstyle-tile-name')?.textContent)).toEqual(['Grands chiffres', 'Panneau', 'Minimal', 'Néon'])
    expect(tiles[3]).toHaveAttribute('aria-checked', 'true')
    expect(tiles[1].querySelector('.cdprev.cd')).toHaveAttribute('data-cd-style', 'panneau')
    const preview = (): HTMLElement => section().querySelector('.tstyle-preview .cdprev.cd') as HTMLElement
    expect(preview()).toHaveAttribute('data-cd-size', 'small')
    expect(preview().querySelector('.cd-label')).toBeNull()
    fireEvent.click(tiles[0])
    fireEvent.click(within(group('Taille')).getByRole('radio', { name: 'Grande' }))
    fireEvent.click(within(section()).getByRole('switch', { name: 'Libellé' }))
    expect(preview().querySelector('.cd-label')).toHaveTextContent('Le culte commence dans')
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ timerStyle: { ...saved, countdown: { preset: 'grand', size: 'large', showLabel: true } } })
  })

  it('rétablit les trois styles par défaut aussitôt', async () => {
    render(<TimerStyleSettings initial={{ ...saved, clock: { ...saved.clock, colors: 'custom', accent: '#e8607a', background: 0.7 } }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir les styles par défaut' }))
    await act(async () => {})
    expect(h.setTimerStyle).toHaveBeenCalledWith(DEFAULT_TIMER_STYLE)
    expect(h.save).toHaveBeenCalledWith({ timerStyle: DEFAULT_TIMER_STYLE })
    expect(within(group('Style de l’horloge')).getByRole('radio', { name: /Panneau/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(section()).getByRole('slider', { name: 'Opacité du fond' })).toHaveAttribute('aria-valuetext', '50 %')
  })

  it('se pilote au clavier : onglets et galeries suivent les flèches, Début et Fin', () => {
    render(<TimerStyleSettings />)
    const clockTab = tab(/Horloge pasteur/)
    clockTab.focus()
    fireEvent.keyDown(clockTab, { key: 'ArrowRight' })
    expect(tab(/Minuteur pasteur/)).toHaveAttribute('aria-selected', 'true')
    expect(tab(/Minuteur pasteur/)).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'End' })
    expect(tab(/Minuteur pasteur/)).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' })
    expect(tab(/Horloge pasteur/)).toHaveAttribute('aria-selected', 'true')
    const panneau = within(group('Style de l’horloge')).getByRole('radio', { name: /Panneau/ })
    panneau.focus()
    fireEvent.keyDown(panneau, { key: 'ArrowLeft' })
    expect(within(group('Style de l’horloge')).getByRole('radio', { name: /Classique/ })).toHaveFocus()
    expect(getTimerStyle().clock.preset).toBe('classique')
  })

  it('signale un échec du relais ou de l’enregistrement sans abandonner l’autre', async () => {
    h.setTimerStyle.mockRejectedValueOnce(new Error('Sortie indisponible'))
    render(<TimerStyleSettings />)
    fireEvent.click(within(group('Style de l’horloge')).getByRole('radio', { name: /Minimal/ }))
    await flush()
    expect(h.save).toHaveBeenCalledWith({ timerStyle: { ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'minimal' } } })
    expect(screen.getByRole('alert')).toHaveTextContent('Les styles n’ont pas pu être appliqués ou enregistrés : Sortie indisponible')
    h.save.mockRejectedValueOnce('disque plein')
    fireEvent.click(within(group('Style de l’horloge')).getByRole('radio', { name: /Capsule/ }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('disque plein')
  })

  it('n’abandonne pas le dernier réglage quand on quitte l’écran pendant l’anti-rebond', async () => {
    const view = render(<TimerStyleSettings />)
    fireEvent.click(within(group('Style de l’horloge')).getByRole('radio', { name: /Contour/ }))
    view.unmount()
    await act(async () => {})
    expect(h.setTimerStyle).toHaveBeenCalledWith({ ...DEFAULT_TIMER_STYLE, clock: { ...DEFAULT_TIMER_STYLE.clock, preset: 'contour' } })
    expect(h.save).toHaveBeenCalledTimes(1)
    await flush()
    expect(h.save).toHaveBeenCalledTimes(1)
  })

  it('se traduit en anglais', () => {
    render(<LangContext.Provider value="en"><TimerStyleSettings /></LangContext.Provider>)
    const region = screen.getByRole('region', { name: 'Clock and timers' })
    expect(within(region).getByRole('tab', { name: /Pastor timer/ })).toBeInTheDocument()
    expect(within(region).getByRole('radiogroup', { name: 'Hours' })).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Restore the default styles' })).toBeInTheDocument()
  })
})

describe('Paramètres › Horloge et minuteurs — annonces', () => {
  it('n’annonce que le résultat : « en cours » reste visible mais hors de la région live', async () => {
    render(<TimerStyleSettings />)
    const region = document.querySelector('.refstyle-status') as HTMLElement
    expect(region).toHaveAttribute('aria-live', 'polite')
    const { announcements, stop } = recordAnnouncements(region)
    // Deux crans espacés de plus que l'anti-rebond : une seule annonce par cran.
    for (const value of [1, 2]) {
      const step = (): void => { fireEvent.change(within(section()).getByRole('slider', { name: 'Opacité du fond' }), { target: { value: String(value) } }) }
      step()
      await act(async () => { await Promise.resolve() })
      expect(screen.getByText('Application aux écrans…').closest('[aria-hidden="true"]')).not.toBeNull()
      expect(spokenText(region)).toBe('')
      await flush()
      await act(async () => { await Promise.resolve() })
      expect(spokenText(region)).toBe('Appliqué aux écrans et enregistré.')
    }
    stop()
    expect(announcements).toEqual(['Appliqué aux écrans et enregistré.', 'Appliqué aux écrans et enregistré.'])
  })
})
