// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { AppSettingsView, ReferenceStyle } from '@shared/types'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'

const h = vi.hoisted(() => ({
  save: vi.fn<(patch: Partial<AppSettingsView>) => Promise<AppSettingsView>>(),
  setReferenceStyle: vi.fn<(style: ReferenceStyle) => Promise<void>>()
}))
vi.mock('@/lib/api', () => ({
  api: { settings: { save: h.save }, projection: { setReferenceStyle: h.setReferenceStyle } }
}))

import { choiceFromKey, REFERENCE_STYLE_COMMIT_DELAY, ReferenceStyleSettings } from '@/operator/settings/ReferenceStyleSettings'
import { getReferenceStyle, publishReferenceStyle } from '@/lib/referenceStyleBus'
import { recordAnnouncements, spokenText } from './liveRegion'

const encadre: ReferenceStyle = { preset: 'encadre', position: 'top-right', size: 'small', version: 'text', transform: 'none', colors: 'theme' }
const gallery = (): HTMLElement => screen.getByRole('radiogroup', { name: 'Style de la référence' })
const group = (name: string): HTMLElement => screen.getByRole('radiogroup', { name })
const flush = async (): Promise<void> => { await act(async () => { vi.advanceTimersByTime(REFERENCE_STYLE_COMMIT_DELAY) }) }

beforeEach(() => {
  vi.useFakeTimers()
  h.save.mockImplementation(async (patch) => ({ referenceStyle: patch.referenceStyle } as AppSettingsView))
  h.setReferenceStyle.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  act(() => { publishReferenceStyle(DEFAULT_REFERENCE_STYLE) })
  document.documentElement.style.removeProperty('--p-accent')
})

describe('Paramètres › Référence biblique', () => {
  it('présente les sept styles avec un aperçu réel et le style enregistré sélectionné', () => {
    render(<ReferenceStyleSettings initial={encadre} />)
    expect(screen.getByRole('region', { name: 'Référence biblique' })).toBeInTheDocument()
    const tiles = within(gallery()).getAllByRole('radio')
    expect(tiles.map((tile) => tile.querySelector('.refstyle-tile-name')?.textContent)).toEqual(['Badge', 'Capsule', 'Minimal', 'Bandeau', 'Souligné', 'Encadré', 'Classique'])
    expect(within(gallery()).getByRole('radio', { name: /Encadré/ })).toHaveAttribute('aria-checked', 'true')
    // Un seul arrêt de tabulation par groupe : le choix courant.
    expect(tiles.filter((tile) => tile.tabIndex === 0)).toHaveLength(1)
    // Chaque vignette montre la référence d'exemple au style de la vignette, réglages courants compris.
    expect(tiles[1].querySelector('.sref.verse-ref')).toHaveAttribute('data-ref-style', 'capsule')
    expect(tiles[1].querySelector('.sref.verse-ref')).toHaveAttribute('data-ref-size', 'small')
    expect(tiles[3].querySelector('.refstyle-stage')).toHaveAttribute('data-ref-position', 'bottom-center')
    const preview = document.querySelector('.refstyle-preview') as HTMLElement
    expect(preview.querySelector('.verse-ref-label')).toHaveTextContent('Exode 4:30')
    expect(preview).toHaveTextContent('Aaron rapporta toutes les paroles')
    expect(within(group('Taille')).getByRole('radio', { name: 'Petite' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('slider', { name: 'Opacité du fond' })).toHaveAttribute('aria-valuetext', '0 %')
    expect(h.save).not.toHaveBeenCalled()
  })

  it('montre aussitôt un style dans les moniteurs, puis le relaie et l’enregistre après l’anti-rebond', async () => {
    render(<ReferenceStyleSettings />)
    expect(within(gallery()).getByRole('radio', { name: /Badge/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(gallery()).getByRole('radio', { name: /Capsule/ }))
    fireEvent.click(within(group('Taille')).getByRole('radio', { name: 'Grande' }))
    fireEvent.click(within(group('Version de la Bible')).getByRole('radio', { name: 'Masquée' }))
    fireEvent.click(within(group('Casse')).getByRole('radio', { name: 'Majuscules' }))
    fireEvent.click(within(group('Position')).getByRole('radio', { name: 'Sous le verset' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Opacité du fond' }), { target: { value: '35' } })
    const expected: ReferenceStyle = { preset: 'capsule', position: 'below-text', size: 'large', version: 'hidden', transform: 'uppercase', colors: 'theme', background: 0.35 }
    expect(getReferenceStyle()).toEqual(expected)
    expect(screen.getByText('Application aux écrans…')).toBeInTheDocument()
    expect(h.setReferenceStyle).not.toHaveBeenCalled()
    expect(h.save).not.toHaveBeenCalled()

    await flush()
    expect(h.setReferenceStyle).toHaveBeenCalledTimes(1)
    expect(h.setReferenceStyle).toHaveBeenCalledWith(expected)
    expect(h.save).toHaveBeenCalledTimes(1)
    expect(h.save).toHaveBeenCalledWith({ referenceStyle: expected })
    expect(screen.getByText('Appliqué aux écrans et enregistré.')).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Opacité du fond' })).toHaveAttribute('aria-valuetext', '35 %')
  })

  it('reprend le fond propre au style choisi : l’opacité réglée pour un autre style ne le suit pas', async () => {
    render(<ReferenceStyleSettings initial={{ ...DEFAULT_REFERENCE_STYLE, background: 0.5 }} />)
    const slider = (): HTMLElement => screen.getByRole('slider', { name: 'Opacité du fond' })
    expect(slider()).toHaveAttribute('aria-valuetext', '50 %')
    // Chaque vignette montre le fond de son style, pas l'opacité réglée pour le style courant.
    const tiles = within(gallery()).getAllByRole('radio')
    expect((tiles[1].querySelector('.sref.verse-ref') as HTMLElement).style.getPropertyValue('--ref-bg-alpha')).toBe('0.55')
    expect((tiles[5].querySelector('.sref.verse-ref') as HTMLElement).style.getPropertyValue('--ref-bg-alpha')).toBe('0')
    fireEvent.click(within(gallery()).getByRole('radio', { name: /Encadré/ }))
    expect(slider()).toHaveAttribute('aria-valuetext', '0 %')
    await flush()
    expect(h.save).toHaveBeenCalledWith({ referenceStyle: { ...DEFAULT_REFERENCE_STYLE, preset: 'encadre' } })
    // Une opacité réglée ensuite s'applique bien au nouveau style.
    fireEvent.change(slider(), { target: { value: '40' } })
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ referenceStyle: { ...DEFAULT_REFERENCE_STYLE, preset: 'encadre', background: 0.4 } })
  })

  it('verrouille la position imposée par le bandeau et le style classique', () => {
    render(<ReferenceStyleSettings initial={{ ...encadre, preset: 'bandeau' }} />)
    const pad = group('Position')
    expect(pad).toHaveAttribute('aria-disabled', 'true')
    expect(within(pad).getByRole('radio', { name: 'En bas au centre' })).toHaveAttribute('aria-checked', 'true')
    expect(within(pad).getByRole('radio', { name: 'En haut à droite' })).toBeDisabled()
    expect(screen.getByText('Imposée par le style « Bandeau ».')).toBeInTheDocument()
    fireEvent.click(within(gallery()).getByRole('radio', { name: /Classique/ }))
    expect(within(group('Position')).getByRole('radio', { name: 'Sous le verset' })).toHaveAttribute('aria-checked', 'true')
    // La position choisie reste mémorisée pour les styles qui la respectent.
    fireEvent.click(within(gallery()).getByRole('radio', { name: /Minimal/ }))
    expect(within(group('Position')).getByRole('radio', { name: 'En haut à droite' })).toHaveAttribute('aria-checked', 'true')
    expect(group('Position')).not.toHaveAttribute('aria-disabled')
  })

  it('passe aux couleurs personnalisées depuis l’accent du thème, puis suit la pipette', async () => {
    document.documentElement.style.setProperty('--p-accent', '#22E0AD')
    render(<ReferenceStyleSettings />)
    expect(screen.queryByLabelText('Couleur d’accent de la référence')).not.toBeInTheDocument()
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Personnalisées' }))
    const picker = screen.getByLabelText('Couleur d’accent de la référence')
    expect(picker).toHaveValue('#22e0ad')
    expect(screen.getByText('#22E0AD')).toBeInTheDocument()
    fireEvent.change(picker, { target: { value: '#e8607a' } })
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ referenceStyle: { ...DEFAULT_REFERENCE_STYLE, colors: 'custom', accent: '#e8607a' } })
    // Revenir aux couleurs du thème garde l'accent choisi pour plus tard.
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Du thème' }))
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Personnalisées' }))
    expect(screen.getByLabelText('Couleur d’accent de la référence')).toHaveValue('#e8607a')
  })

  it('propose un accent lisible quand le thème n’en fournit pas au format #rrggbb', () => {
    render(<ReferenceStyleSettings />)
    fireEvent.click(within(group('Couleurs')).getByRole('radio', { name: 'Personnalisées' }))
    expect(screen.getByLabelText('Couleur d’accent de la référence')).toHaveValue('#7cb1ff')
  })

  it('rétablit le style par défaut aussitôt, accent et opacité compris', async () => {
    render(<ReferenceStyleSettings initial={{ ...encadre, colors: 'custom', accent: '#e8607a', background: 0.7 }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir le style par défaut' }))
    await act(async () => {})
    expect(h.setReferenceStyle).toHaveBeenCalledWith(DEFAULT_REFERENCE_STYLE)
    expect(h.save).toHaveBeenCalledWith({ referenceStyle: DEFAULT_REFERENCE_STYLE })
    expect(within(gallery()).getByRole('radio', { name: /Badge/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('slider', { name: 'Opacité du fond' })).toHaveAttribute('aria-valuetext', '92 %')
  })

  it('se pilote au clavier : flèches, Début et Fin déplacent le choix et le focus', () => {
    render(<ReferenceStyleSettings />)
    const badge = within(gallery()).getByRole('radio', { name: /Badge/ })
    badge.focus()
    fireEvent.keyDown(badge, { key: 'ArrowRight' })
    const capsule = within(gallery()).getByRole('radio', { name: /Capsule/ })
    expect(capsule).toHaveAttribute('aria-checked', 'true')
    expect(capsule).toHaveFocus()
    fireEvent.keyDown(capsule, { key: 'End' })
    expect(within(gallery()).getByRole('radio', { name: /Classique/ })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' })
    expect(within(gallery()).getByRole('radio', { name: /Badge/ })).toHaveAttribute('aria-checked', 'true')
    const sizes = group('Taille')
    const medium = within(sizes).getByRole('radio', { name: 'Moyenne' })
    medium.focus()
    fireEvent.keyDown(medium, { key: 'ArrowLeft' })
    expect(within(sizes).getByRole('radio', { name: 'Petite' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' })
    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab' })
    expect(within(sizes).getByRole('radio', { name: 'Petite' })).toHaveAttribute('aria-checked', 'true')
    expect(getReferenceStyle().size).toBe('small')
  })

  it('signale un échec du relais ou de l’enregistrement sans abandonner l’autre', async () => {
    h.setReferenceStyle.mockRejectedValueOnce(new Error('Sortie indisponible'))
    render(<ReferenceStyleSettings />)
    fireEvent.click(within(gallery()).getByRole('radio', { name: /Souligné/ }))
    await flush()
    expect(h.save).toHaveBeenCalledWith({ referenceStyle: { ...DEFAULT_REFERENCE_STYLE, preset: 'souligne' } })
    expect(screen.getByRole('alert')).toHaveTextContent('Le style n’a pas pu être appliqué ou enregistré : Sortie indisponible')
    expect(screen.queryByText('Appliqué aux écrans et enregistré.')).not.toBeInTheDocument()

    h.save.mockRejectedValueOnce('disque plein')
    fireEvent.click(within(gallery()).getByRole('radio', { name: /Minimal/ }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('disque plein')
  })

  it('n’abandonne pas le dernier réglage quand on quitte l’écran pendant l’anti-rebond', async () => {
    const view = render(<ReferenceStyleSettings />)
    fireEvent.click(within(gallery()).getByRole('radio', { name: /Bandeau/ }))
    view.unmount()
    await act(async () => {})
    expect(h.setReferenceStyle).toHaveBeenCalledWith({ ...DEFAULT_REFERENCE_STYLE, preset: 'bandeau' })
    expect(h.save).toHaveBeenCalledTimes(1)
    // Plus rien n'est envoyé ensuite : le minuteur a été consommé.
    await flush()
    expect(h.save).toHaveBeenCalledTimes(1)
  })
})

describe('choix au clavier', () => {
  it('suit les flèches avec bouclage, Début et Fin, et ignore les autres touches', () => {
    const options = ['a', 'b', 'c'] as const
    expect(choiceFromKey('ArrowRight', options, 'c')).toBe('a')
    expect(choiceFromKey('ArrowDown', options, 'a')).toBe('b')
    expect(choiceFromKey('ArrowLeft', options, 'a')).toBe('c')
    expect(choiceFromKey('ArrowUp', options, 'b')).toBe('a')
    expect(choiceFromKey('Home', options, 'c')).toBe('a')
    expect(choiceFromKey('End', options, 'a')).toBe('c')
    expect(choiceFromKey('Enter', options, 'a')).toBeNull()
    expect(choiceFromKey('ArrowRight', [], 'a')).toBeNull()
  })
})

describe('Paramètres › Référence biblique — annonces', () => {
  it('n’annonce que le résultat : « en cours » reste visible mais hors de la région live', async () => {
    render(<ReferenceStyleSettings />)
    const region = document.querySelector('.refstyle-status') as HTMLElement
    expect(region).toHaveAttribute('aria-live', 'polite')
    const { announcements, stop } = recordAnnouncements(region)
    // Deux crans espacés de plus que l'anti-rebond : une seule annonce par cran.
    for (const value of [1, 2]) {
      const step = (): void => { fireEvent.change(screen.getByRole('slider', { name: 'Opacité du fond' }), { target: { value: String(value) } }) }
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
