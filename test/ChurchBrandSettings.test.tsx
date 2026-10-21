// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { AppSettingsView, ChurchBrand, MediaItem, ProjectedChurchBrand } from '@shared/types'
import { DEFAULT_CHURCH_BRAND } from '@shared/churchBrand'

const h = vi.hoisted(() => ({
  save: vi.fn<(patch: Partial<AppSettingsView>) => Promise<AppSettingsView>>(),
  setChurchBrand: vi.fn<(brand: ProjectedChurchBrand) => Promise<void>>(),
  importMedia: vi.fn<() => Promise<MediaItem[]>>()
}))
vi.mock('@/lib/api', () => ({
  api: { settings: { save: h.save }, projection: { setChurchBrand: h.setChurchBrand }, media: { import: h.importMedia } }
}))

import { CHURCH_BRAND_COMMIT_DELAY, ChurchBrandSettings } from '@/operator/settings/ChurchBrandSettings'
import { getChurchBrand, publishChurchBrand } from '@/lib/churchBrandBus'
import { publishReferenceStyle } from '@/lib/referenceStyleBus'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'

const media: MediaItem[] = [
  { id: 2, type: 'video', title: 'Boucle louange', category: 'Fonds', color: '#000', src: 'media://m/2' },
  { id: 6, type: 'logo', title: 'Logo église', category: 'Logos', color: '#000', src: 'media://m/6' },
  { id: 7, type: 'image', title: 'Photo du temple', category: 'Fonds', color: '#000', src: 'media://m/7' },
  { id: 8, type: 'image', title: 'Fichier déplacé', category: 'Fonds', color: '#000' }
]
const grace: ChurchBrand = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false }
const group = (name: string): HTMLElement => screen.getByRole('radiogroup', { name })
const logos = (): HTMLElement => group('Logo')
const nameField = (): HTMLInputElement => screen.getByRole('textbox', { name: /Nom de l’église/ }) as HTMLInputElement
const previewMark = (): Element | null => document.querySelector('.refstyle-preview .church-brand')
const flush = async (): Promise<void> => { await act(async () => { vi.advanceTimersByTime(CHURCH_BRAND_COMMIT_DELAY) }) }

beforeEach(() => {
  vi.useFakeTimers()
  h.save.mockImplementation(async (patch) => ({ churchBrand: patch.churchBrand } as AppSettingsView))
  h.setChurchBrand.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  act(() => {
    publishChurchBrand(DEFAULT_CHURCH_BRAND, [])
    publishReferenceStyle(DEFAULT_REFERENCE_STYLE)
  })
})

describe('Paramètres › Identité de l’église', () => {
  it('présente le nom, les logos possibles de la médiathèque et l’identité enregistrée', () => {
    render(<ChurchBrandSettings initial={grace} media={media} />)
    expect(screen.getByRole('region', { name: 'Identité de l’église' })).toBeInTheDocument()
    expect(nameField()).toHaveValue('Église de la Grâce')
    expect(nameField()).toHaveAttribute('maxLength', '80')
    // Images et logos lisibles seulement : ni vidéo, ni fichier introuvable.
    const tiles = within(logos()).getAllByRole('radio')
    expect(tiles.map((tile) => tile.textContent)).toEqual(['Aucun logo', 'Logo église', 'Photo du temple'])
    expect(within(logos()).getByRole('radio', { name: 'Logo église' })).toHaveAttribute('aria-checked', 'true')
    expect(tiles.filter((tile) => tile.tabIndex === 0)).toHaveLength(1)
    expect(within(group('Affichage')).getByRole('radio', { name: 'Logo et nom' })).toHaveAttribute('aria-checked', 'true')
    expect(within(group('Position')).getAllByRole('radio')).toHaveLength(4)
    expect(within(group('Position')).getByRole('radio', { name: 'En bas à droite' })).toHaveAttribute('aria-checked', 'true')
    expect(within(group('Taille')).getByRole('radio', { name: 'Moyenne' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'Afficher aussi sur l’écran d’accueil' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('Accueil sans texte')).toBeInTheDocument()
    // Aperçu en direct : logo et nom au coin choisi.
    expect(previewMark()).toHaveAttribute('data-brand-position', 'bottom-right')
    expect(previewMark()?.querySelector('img')).toHaveAttribute('src', 'media://m/6')
    expect(previewMark()).toHaveTextContent('Église de la Grâce')
    expect(h.save).not.toHaveBeenCalled()
  })

  it('montre aussitôt le nom saisi dans la régie, puis le relaie et l’enregistre rogné après l’anti-rebond', async () => {
    render(<ChurchBrandSettings media={media} />)
    expect(screen.getByText('Rien à afficher : saisis un nom ou choisis un logo.')).toBeInTheDocument()
    expect(within(logos()).getByRole('radio', { name: 'Aucun logo' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.change(nameField(), { target: { value: 'Église ' } })
    // Le champ garde l'espace tapé ; la régie montre déjà le nom rogné.
    expect(nameField()).toHaveValue('Église ')
    expect(getChurchBrand().name).toBe('Église')
    fireEvent.change(nameField(), { target: { value: 'Église de la Grâce ' } })
    expect(screen.getByText('Application aux écrans…')).toBeInTheDocument()
    expect(h.setChurchBrand).not.toHaveBeenCalled()
    await flush()
    const expected = { ...DEFAULT_CHURCH_BRAND, name: 'Église de la Grâce' }
    expect(h.setChurchBrand).toHaveBeenCalledTimes(1)
    expect(h.setChurchBrand).toHaveBeenCalledWith(expected)
    expect(h.save).toHaveBeenCalledWith({ churchBrand: expected })
    expect(screen.getByText('Appliqué aux écrans et enregistré.')).toBeInTheDocument()
    fireEvent.blur(nameField())
    expect(nameField()).toHaveValue('Église de la Grâce')
    expect(previewMark()).toHaveTextContent('Église de la Grâce')
  })

  it('choisit un logo à la souris ou au clavier et relaie sa source affichable, jamais son chemin', async () => {
    render(<ChurchBrandSettings initial={{ ...grace, logoMediaId: null }} media={media} />)
    fireEvent.click(within(logos()).getByRole('radio', { name: 'Photo du temple' }))
    await flush()
    expect(h.setChurchBrand).toHaveBeenLastCalledWith({ ...grace, logoMediaId: 7, logoSrc: 'media://m/7' })
    expect(h.save).toHaveBeenLastCalledWith({ churchBrand: { ...grace, logoMediaId: 7 } })
    // Flèches : choix précédent (Logo église), puis « Aucun logo ».
    const photo = within(logos()).getByRole('radio', { name: 'Photo du temple' })
    fireEvent.keyDown(photo, { key: 'ArrowLeft' })
    expect(within(logos()).getByRole('radio', { name: 'Logo église' })).toHaveFocus()
    expect(getChurchBrand().logoSrc).toBe('media://m/6')
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' })
    await flush()
    expect(h.setChurchBrand).toHaveBeenLastCalledWith({ ...grace, logoMediaId: null })
  })

  it('règle l’affichage, le coin, la taille et l’accueil, et l’aperçu évite la référence biblique', async () => {
    act(() => { publishReferenceStyle({ ...DEFAULT_REFERENCE_STYLE, position: 'top-right' }) })
    render(<ChurchBrandSettings initial={grace} media={media} />)
    fireEvent.click(within(group('Affichage')).getByRole('radio', { name: 'Nom' }))
    expect(previewMark()?.querySelector('img')).toBeNull()
    fireEvent.click(within(group('Position')).getByRole('radio', { name: 'En haut à droite' }))
    // Référence en haut à droite : l'identité descend, du même côté.
    expect(previewMark()).toHaveAttribute('data-brand-position', 'bottom-right')
    fireEvent.click(within(group('Taille')).getByRole('radio', { name: 'Grande' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Afficher aussi sur l’écran d’accueil' }))
    expect(screen.getByText('Affichée à l’accueil')).toBeInTheDocument()
    await flush()
    expect(h.save).toHaveBeenCalledTimes(1)
    expect(h.save).toHaveBeenCalledWith({ churchBrand: { ...grace, display: 'name', position: 'top-right', size: 'large', showOnHome: true } })
    fireEvent.click(within(group('Affichage')).getByRole('radio', { name: 'Masqué' }))
    expect(previewMark()).toBeNull()
    expect(screen.getByText('Identité masquée sur la projection.')).toBeInTheDocument()
  })

  it('signale un logo introuvable, sans erreur, et garde « Aucun logo » accessible au clavier', () => {
    render(<ChurchBrandSettings initial={{ ...grace, logoMediaId: 8 }} media={media} />)
    expect(screen.getByRole('status')).toHaveTextContent('Le logo choisi est introuvable')
    // Rien n'est coché (le logo enregistré n'est pas proposé) ; « Aucun logo » garde l'arrêt de tabulation.
    const tiles = within(logos()).getAllByRole('radio')
    expect(tiles.filter((tile) => tile.getAttribute('aria-checked') === 'true')).toHaveLength(0)
    const none = within(logos()).getByRole('radio', { name: 'Aucun logo' })
    expect(none.tabIndex).toBe(0)
    expect(tiles.filter((tile) => tile.tabIndex === 0)).toHaveLength(1)
    // L'aperçu montre le nom seul.
    expect(previewMark()?.querySelector('img')).toBeNull()
    expect(previewMark()).toHaveTextContent('Église de la Grâce')
  })

  it('efface d’un clic ou au clavier le logo introuvable enregistré', async () => {
    const { unmount } = render(<ChurchBrandSettings initial={{ ...grace, logoMediaId: 31 }} media={media} />)
    fireEvent.click(within(logos()).getByRole('radio', { name: 'Aucun logo' }))
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ churchBrand: { ...grace, logoMediaId: null } })
    expect(h.setChurchBrand).toHaveBeenLastCalledWith({ ...grace, logoMediaId: null })
    expect(within(logos()).getByRole('radio', { name: 'Aucun logo' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText(/Le logo choisi est introuvable/)).toBeNull()
    unmount()

    h.save.mockClear()
    render(<ChurchBrandSettings initial={{ ...grace, logoMediaId: 31 }} media={media} />)
    fireEvent.keyDown(within(logos()).getByRole('radio', { name: 'Aucun logo' }), { key: 'Home' })
    await flush()
    expect(h.save).toHaveBeenLastCalledWith({ churchBrand: { ...grace, logoMediaId: null } })
  })

  it('garde les réglages faits pendant le sélecteur de fichiers quand l’import se termine', async () => {
    let finish!: (items: MediaItem[]) => void
    h.importMedia.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    render(<ChurchBrandSettings media={media} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Importer un logo' })) })
    // Sélecteur non modal : la régie reste utilisable pendant l'import.
    fireEvent.change(nameField(), { target: { value: 'Église de la Grâce' } })
    fireEvent.click(within(group('Position')).getByRole('radio', { name: 'En haut à gauche' }))
    await flush()
    await act(async () => { finish([{ id: 31, type: 'image', title: 'logo.png', category: 'Fonds', color: '#000', src: 'media://m/31' }]) })
    const expected = { ...DEFAULT_CHURCH_BRAND, name: 'Église de la Grâce', position: 'top-left', logoMediaId: 31 }
    expect(h.save).toHaveBeenLastCalledWith({ churchBrand: expected })
    expect(h.setChurchBrand).toHaveBeenLastCalledWith({ ...expected, logoSrc: 'media://m/31' })
    expect(getChurchBrand()).toEqual({ ...expected, logoSrc: 'media://m/31' })
    fireEvent.blur(nameField())
    expect(nameField()).toHaveValue('Église de la Grâce')
  })

  it('renvoie vers l’import quand la médiathèque n’a aucune image', () => {
    render(<ChurchBrandSettings media={media.slice(0, 1)} />)
    expect(within(logos()).getAllByRole('radio')).toHaveLength(1)
    expect(screen.getByText('Aucune image dans la médiathèque : importe un logo ici ou dans Médias.')).toBeInTheDocument()
  })

  it('importe un logo par le flux de la médiathèque, le choisit et le relaie aussitôt', async () => {
    render(<ChurchBrandSettings initial={{ ...grace, logoMediaId: null }} media={media} />)
    const button = screen.getByRole('button', { name: 'Importer un logo' })
    // Import annulé : rien ne change.
    h.importMedia.mockResolvedValueOnce([])
    await act(async () => { fireEvent.click(button) })
    expect(h.setChurchBrand).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
    // Vidéo seule : refusée comme logo.
    h.importMedia.mockResolvedValueOnce([{ id: 30, type: 'video', title: 'clip.mp4', category: 'Vidéos', color: '#000', src: 'media://m/30' }])
    await act(async () => { fireEvent.click(button) })
    expect(screen.getByRole('alert')).toHaveTextContent('Aucune image importée')
    // Image : ajoutée en tête des logos, choisie, relayée sans attendre.
    h.importMedia.mockResolvedValueOnce([{ id: 31, type: 'image', title: 'logo.png', category: 'Fonds', color: '#000', src: 'media://m/31' }])
    await act(async () => { fireEvent.click(button) })
    expect(h.setChurchBrand).toHaveBeenLastCalledWith({ ...grace, logoMediaId: 31, logoSrc: 'media://m/31' })
    expect(within(logos()).getByRole('radio', { name: 'logo.png' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Logo importé dans la médiathèque et choisi.')).toBeInTheDocument()
    expect(within(logos()).getAllByRole('radio').map((tile) => tile.textContent)).toEqual(['Aucun logo', 'logo.png', 'Logo église', 'Photo du temple'])
    // Échec de l'import : message lisible.
    h.importMedia.mockRejectedValueOnce(new Error('Disque plein'))
    await act(async () => { fireEvent.click(button) })
    expect(screen.getByRole('alert')).toHaveTextContent('Import impossible : Disque plein')
  })

  it('signale un échec d’enregistrement, et retire l’identité d’un clic', async () => {
    h.save.mockRejectedValueOnce(new Error('Base verrouillée'))
    render(<ChurchBrandSettings initial={grace} media={media} />)
    fireEvent.click(within(group('Taille')).getByRole('radio', { name: 'Petite' }))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('L’identité n’a pas pu être appliquée ou enregistrée : Base verrouillée')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retirer l’identité' })) })
    expect(h.save).toHaveBeenLastCalledWith({ churchBrand: DEFAULT_CHURCH_BRAND })
    expect(h.setChurchBrand).toHaveBeenLastCalledWith(DEFAULT_CHURCH_BRAND)
    expect(nameField()).toHaveValue('')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
