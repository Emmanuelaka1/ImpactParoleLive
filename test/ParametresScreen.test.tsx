// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { AppSettingsView } from '@shared/types'

const mocks = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), versions: vi.fn(), screens: vi.fn(), media: vi.fn(), mostUsed: vi.fn(),
  setProjection: vi.fn(), setReturn: vi.fn(), importBible: vi.fn(), backup: vi.fn(), restore: vi.fn(),
  setReferenceStyle: vi.fn(), setTimerStyle: vi.fn(), setChurchBrand: vi.fn()
}))
vi.mock('@/lib/api', () => ({
  api: {
    settings: { get: mocks.get, save: mocks.save },
    bible: { versions: mocks.versions, import: mocks.importBible },
    screens: { list: mocks.screens, setProjection: mocks.setProjection, setReturn: mocks.setReturn },
    media: { list: mocks.media, mostUsedBackground: mocks.mostUsed },
    backup: { create: mocks.backup, restore: mocks.restore },
    projection: { setReferenceStyle: mocks.setReferenceStyle, setTimerStyle: mocks.setTimerStyle, setChurchBrand: mocks.setChurchBrand }
  }
}))
import ParametresScreen from '@/operator/screens/ParametresScreen'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { DEFAULT_MONTH_THEME } from '@shared/churchBrand'
import { findActiveStatus, recordAnnouncements } from './liveRegion'

const settings: AppSettingsView = {
  appLanguage: 'fr', bibleLanguage: 'fr', defaultVersion: 'LSG', theme: 'Studio',
  projectionScreen: '2', returnScreen: null, mediaFolder: 'media',
  defaultProjectionBackgroundId: null, defaultProjectionScrim: 0.45,
  defaultReturnBackgroundId: null, defaultReturnScrim: 0.45, verseLineBreak: false
}

// Écran principal (console opérateur) + deux écrans secondaires : projection sur 2, retour possible sur 3.
const threeScreens = [
  { id: 1, label: 'Moniteur 1', width: 1920, height: 1080, primary: true },
  { id: 2, label: 'Moniteur 2', width: 1920, height: 1080, primary: false },
  { id: 3, label: 'Moniteur 3', width: 1280, height: 720, primary: false }
]

const optionValues = (select: HTMLElement): string[] => Array.from((select as HTMLSelectElement).options).map((option) => option.value)

describe('ParametresScreen', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.get.mockResolvedValue(settings)
    // Comme le main : le patch partiel est fusionné avec la base, la vue complète est renvoyée.
    mocks.save.mockImplementation(async (patch: Partial<AppSettingsView>) => ({ ...settings, ...patch }))
    mocks.versions.mockResolvedValue([{ id: 1, code: 'LSG', name: 'Louis Segond', language: 'fr' }])
    mocks.screens.mockResolvedValue([{ id: 2, label: 'Projection', width: 1920, height: 1080, primary: false }])
    mocks.media.mockResolvedValue([])
    mocks.mostUsed.mockResolvedValue(null)
    mocks.setProjection.mockResolvedValue(undefined)
    mocks.setReturn.mockResolvedValue(undefined)
    mocks.setReferenceStyle.mockResolvedValue(undefined)
    mocks.setTimerStyle.mockResolvedValue(undefined)
    mocks.setChurchBrand.mockResolvedValue(undefined)
  })

  it('affiche un échec de chargement et permet une nouvelle tentative', async () => {
    mocks.get.mockRejectedValueOnce(new Error('Paramètres indisponibles'))
    render(<ParametresScreen />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Paramètres indisponibles')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('button', { name: 'Enregistrer les paramètres' })).toBeEnabled()
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })

  it('garde les modifications après un échec de sauvegarde sans annoncer un succès', async () => {
    const onSaved = vi.fn()
    mocks.save.mockRejectedValueOnce(new Error('Disque indisponible'))
    render(<ParametresScreen onSaved={onSaved} />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    const language = screen.getAllByRole('combobox')[0]
    fireEvent.change(language, { target: { value: 'en' } })
    fireEvent.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('Disque indisponible')
    expect(language).toHaveValue('en')
    expect(screen.queryByText('Enregistré', { exact: true })).not.toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
    expect(mocks.setProjection).not.toHaveBeenCalled()
    expect(save).toBeEnabled()
    fireEvent.click(save)
    expect(await screen.findByText('Enregistré', { exact: true })).toBeInTheDocument()
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ appLanguage: 'en' }))
  })

  it('évite les doubles sauvegardes et conserve les modifications faites pendant l’attente', async () => {
    let resolve!: (value: AppSettingsView) => void
    mocks.save.mockReturnValueOnce(new Promise<AppSettingsView>((done) => { resolve = done }))
    render(<ParametresScreen />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    fireEvent.click(save)
    fireEvent.click(save)
    expect(save).toBeDisabled()
    expect(mocks.save).toHaveBeenCalledTimes(1)
    const language = screen.getAllByRole('combobox')[0]
    fireEvent.change(language, { target: { value: 'en' } })
    await act(async () => { resolve(settings) })
    expect(language).toHaveValue('en')
    expect(screen.queryByText('Enregistré', { exact: true })).not.toBeInTheDocument()
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ appLanguage: 'en' })))
  })

  // Seuls les écrans modifiés ici sont réappliqués à l'enregistrement : on change donc d'abord la
  // projection (appliquée tout de suite), puis l'enregistrement la réapplique et échoue.
  it('signale un échec d’application aux écrans tout en transmettant les paramètres réellement enregistrés', async () => {
    const onSaved = vi.fn()
    mocks.screens.mockResolvedValue([
      { id: 2, label: 'Projection', width: 1920, height: 1080, primary: false },
      { id: 3, label: 'Salle annexe', width: 1920, height: 1080, primary: false }
    ])
    mocks.setProjection.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Écran déconnecté'))
    render(<ParametresScreen onSaved={onSaved} />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Fenêtre de projection' }), { target: { value: '3' } })
    fireEvent.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('Écran déconnecté')
    expect(onSaved).toHaveBeenCalledWith({ ...settings, projectionScreen: '3' })
    expect(screen.queryByText('Enregistré', { exact: true })).not.toBeInTheDocument()
  })

  it('signale un échec de restauration au lieu de laisser une promesse rejetée', async () => {
    mocks.restore.mockRejectedValueOnce(new Error('Archive invalide'))
    render(<ParametresScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Archive invalide')
  })

  it('annonce « Enregistré » dans une région déjà montée, sans la recréer', async () => {
    render(<ParametresScreen />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    const savebar = save.closest('.settings-savebar') as HTMLElement
    // Régions présentes et vides avant tout enregistrement : leur contenu seul sera annoncé.
    const [savedRegion, messageRegion] = within(savebar).getAllByRole('status')
    expect(savedRegion).toBeEmptyDOMElement()
    expect(messageRegion).toBeEmptyDOMElement()
    const { announcements, stop } = recordAnnouncements(savedRegion)
    try {
      fireEvent.change(screen.getByRole('combobox', { name: "Langue de l'application" }), { target: { value: 'en' } })
      fireEvent.click(save)
      await waitFor(() => expect(announcements).toEqual(['Enregistré']))
      expect(within(savebar).getAllByRole('status')[0]).toBe(savedRegion)
      expect(savedRegion).toHaveClass('settings-feedback', 'success')
    } finally {
      stop()
    }
  })

  it('n’enregistre que les champs modifiés sans réécrire le thème ni les écrans choisis depuis le bandeau', async () => {
    const onSaved = vi.fn()
    // Pendant que l'écran est ouvert, le bandeau a enregistré un autre thème et un retour pasteur.
    mocks.save.mockImplementation(async (patch: Partial<AppSettingsView>) => ({ ...settings, theme: 'Daylight', returnScreen: '3', ...patch }))
    render(<ParametresScreen onSaved={onSaved} />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    fireEvent.change(screen.getByRole('combobox', { name: "Langue de l'application" }), { target: { value: 'en' } })
    fireEvent.click(save)
    expect(await findActiveStatus()).toHaveTextContent('Enregistré')
    expect(mocks.save).toHaveBeenCalledWith({ appLanguage: 'en' })
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ appLanguage: 'en', theme: 'Daylight', returnScreen: '3' }))
    expect(mocks.setProjection).not.toHaveBeenCalled()
    expect(mocks.setReturn).not.toHaveBeenCalled()

    // Après un enregistrement réussi, plus rien de périmé n'est renvoyé.
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2))
    expect(mocks.save).toHaveBeenLastCalledWith({})
    expect(mocks.setReturn).not.toHaveBeenCalled()
  })

  it('mémorise l’écran de projection suggéré au premier enregistrement', async () => {
    mocks.get.mockResolvedValue({ ...settings, projectionScreen: '' })
    render(<ParametresScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer les paramètres' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ projectionScreen: '2' }))
    await waitFor(() => expect(mocks.setProjection).toHaveBeenCalledWith(2))
    expect(mocks.setReturn).not.toHaveBeenCalled()
  })

  it('n’offre jamais l’écran de projection au retour pasteur et libère le retour quand la projection le rejoint', async () => {
    mocks.get.mockResolvedValue({ ...settings, returnScreen: '3' })
    mocks.screens.mockResolvedValue([
      { id: 1, label: 'Moniteur 1', width: 1920, height: 1080, primary: true },
      { id: 2, label: 'Moniteur 2', width: 1920, height: 1080, primary: false },
      { id: 3, label: 'Moniteur 3', width: 1280, height: 720, primary: false }
    ])
    render(<ParametresScreen />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    const returnSelect = screen.getByRole('combobox', { name: 'Écran de retour pasteur' })
    expect(optionValues(returnSelect)).toEqual(['', '1', '3'])
    expect(screen.getByRole('option', { name: 'Moniteur 1 — console opérateur' })).toBeInTheDocument()
    expect(returnSelect).toHaveValue('3')

    fireEvent.change(screen.getByRole('combobox', { name: 'Fenêtre de projection' }), { target: { value: '3' } })
    expect(mocks.setProjection).toHaveBeenCalledWith(3)
    expect(mocks.setReturn).toHaveBeenCalledWith(null)
    expect(returnSelect).toHaveValue('')
    expect(optionValues(returnSelect)).toEqual(['', '1', '2'])

    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ projectionScreen: '3', returnScreen: null }))
  })

  it('garde le retour pasteur possible sur un poste à écran unique', async () => {
    render(<ParametresScreen />)
    await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    const returnSelect = screen.getByRole('combobox', { name: 'Écran de retour pasteur' })
    expect(optionValues(returnSelect)).toEqual(['', '2'])
    fireEvent.change(returnSelect, { target: { value: '2' } })
    expect(mocks.setReturn).toHaveBeenCalledWith(2)
    expect(returnSelect).toHaveValue('2')
  })

  it('applique et enregistre aussitôt le thème, comme le sélecteur du bandeau', async () => {
    const onThemeChange = vi.fn()
    render(<ParametresScreen onThemeChange={onThemeChange} />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    fireEvent.click(screen.getByRole('button', { name: 'Daylight' }))
    expect(onThemeChange).toHaveBeenCalledWith('Daylight')
    expect(mocks.save).toHaveBeenCalledWith({ theme: 'Daylight' })
    expect(screen.getByRole('button', { name: 'Daylight' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2))
    expect(mocks.save).toHaveBeenLastCalledWith({})
  })

  describe('écran de retour partagé avec la régie', () => {
    beforeEach(() => {
      mocks.screens.mockResolvedValue(threeScreens)
    })

    it('partage aussitôt l’écran de retour choisi, sans attendre « Enregistrer »', async () => {
      const onReturnScreenChange = vi.fn()
      render(<ParametresScreen onReturnScreenChange={onReturnScreenChange} />)
      await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: 'Écran de retour pasteur' }), { target: { value: '3' } })
      expect(onReturnScreenChange).toHaveBeenCalledTimes(1)
      expect(onReturnScreenChange).toHaveBeenCalledWith(3)
      expect(mocks.setReturn).toHaveBeenCalledWith(3)
      expect(mocks.save).not.toHaveBeenCalled()
    })

    it('partage « aucun retour » aussitôt quand le choix « Aucun » est refait', async () => {
      mocks.get.mockResolvedValue({ ...settings, returnScreen: '3' })
      const onReturnScreenChange = vi.fn()
      render(<ParametresScreen onReturnScreenChange={onReturnScreenChange} />)
      await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: 'Écran de retour pasteur' }), { target: { value: '' } })
      expect(onReturnScreenChange).toHaveBeenCalledTimes(1)
      expect(onReturnScreenChange).toHaveBeenCalledWith(null)
      expect(mocks.setReturn).toHaveBeenCalledWith(null)
      expect(mocks.save).not.toHaveBeenCalled()
    })

    it('partage « aucun retour » aussitôt quand la projection est choisie sur l’écran du retour', async () => {
      mocks.get.mockResolvedValue({ ...settings, returnScreen: '3' })
      const onReturnScreenChange = vi.fn()
      render(<ParametresScreen onReturnScreenChange={onReturnScreenChange} />)
      await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: 'Fenêtre de projection' }), { target: { value: '3' } })
      expect(onReturnScreenChange).toHaveBeenCalledTimes(1)
      expect(onReturnScreenChange).toHaveBeenCalledWith(null)
      expect(mocks.setReturn).toHaveBeenCalledWith(null)
      expect(mocks.save).not.toHaveBeenCalled()
    })

    it('ne touche pas au retour de la régie quand la projection change vers un autre écran', async () => {
      mocks.get.mockResolvedValue({ ...settings, returnScreen: '3' })
      const onReturnScreenChange = vi.fn()
      render(<ParametresScreen onReturnScreenChange={onReturnScreenChange} />)
      await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: 'Fenêtre de projection' }), { target: { value: '1' } })
      expect(mocks.setProjection).toHaveBeenCalledWith(1)
      expect(onReturnScreenChange).not.toHaveBeenCalled()
      expect(mocks.setReturn).not.toHaveBeenCalled()
    })

    it('rappelle la régie avec le retour modifié à l’enregistrement', async () => {
      const onReturnScreenChange = vi.fn()
      render(<ParametresScreen onReturnScreenChange={onReturnScreenChange} />)
      const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: 'Écran de retour pasteur' }), { target: { value: '3' } })
      onReturnScreenChange.mockClear()
      fireEvent.click(save)
      expect(await findActiveStatus()).toHaveTextContent('Enregistré')
      expect(mocks.save).toHaveBeenCalledWith({ returnScreen: '3' })
      expect(onReturnScreenChange).toHaveBeenCalledTimes(1)
      expect(onReturnScreenChange).toHaveBeenCalledWith(3)
    })

    it('rappelle la régie avec « aucun retour » à l’enregistrement quand la projection a libéré le retour', async () => {
      mocks.get.mockResolvedValue({ ...settings, returnScreen: '3' })
      const onReturnScreenChange = vi.fn()
      render(<ParametresScreen onReturnScreenChange={onReturnScreenChange} />)
      const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: 'Fenêtre de projection' }), { target: { value: '3' } })
      onReturnScreenChange.mockClear()
      fireEvent.click(save)
      expect(await findActiveStatus()).toHaveTextContent('Enregistré')
      expect(mocks.save).toHaveBeenCalledWith({ projectionScreen: '3', returnScreen: null })
      expect(onReturnScreenChange).toHaveBeenCalledTimes(1)
      expect(onReturnScreenChange).toHaveBeenCalledWith(null)
    })

    it('ne rappelle pas la régie à l’enregistrement quand le retour n’a pas été modifié ici', async () => {
      // Le bandeau a choisi un retour pendant que l'écran est ouvert : il ne doit être ni réécrit ni repris.
      mocks.save.mockImplementation(async (patch: Partial<AppSettingsView>) => ({ ...settings, returnScreen: '3', ...patch }))
      const onReturnScreenChange = vi.fn()
      render(<ParametresScreen onReturnScreenChange={onReturnScreenChange} />)
      const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: "Langue de l'application" }), { target: { value: 'en' } })
      fireEvent.click(save)
      expect(await findActiveStatus()).toHaveTextContent('Enregistré')
      expect(mocks.save).toHaveBeenCalledWith({ appLanguage: 'en' })
      expect(onReturnScreenChange).not.toHaveBeenCalled()
    })
  })

  describe('premier enregistrement et écran de projection suggéré', () => {
    it('ne réécrit ni ne déplace une projection choisie entre-temps depuis le bandeau', async () => {
      mocks.screens.mockResolvedValue(threeScreens)
      // Au chargement aucune projection n'est mémorisée ; au moment d'enregistrer, le bandeau en a choisi une.
      mocks.get.mockResolvedValueOnce({ ...settings, projectionScreen: '' })
      mocks.get.mockResolvedValueOnce({ ...settings, projectionScreen: '3' })
      mocks.save.mockImplementation(async (patch: Partial<AppSettingsView>) => ({ ...settings, projectionScreen: '3', ...patch }))
      render(<ParametresScreen />)
      const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.change(screen.getByRole('combobox', { name: "Langue de l'application" }), { target: { value: 'en' } })
      fireEvent.click(save)
      expect(await findActiveStatus()).toHaveTextContent('Enregistré')
      expect(mocks.get).toHaveBeenCalledTimes(2)
      expect(mocks.save).toHaveBeenCalledTimes(1)
      expect(mocks.save.mock.calls[0][0]).toEqual({ appLanguage: 'en' })
      expect(mocks.save.mock.calls[0][0]).not.toHaveProperty('projectionScreen')
      expect(mocks.setProjection).not.toHaveBeenCalled()
    })

    it('ne relit pas les réglages à l’enregistrement quand une projection est déjà mémorisée', async () => {
      render(<ParametresScreen />)
      const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
      fireEvent.click(save)
      expect(await findActiveStatus()).toHaveTextContent('Enregistré')
      expect(mocks.get).toHaveBeenCalledTimes(1)
      expect(mocks.save).toHaveBeenCalledWith({})
      expect(mocks.setProjection).not.toHaveBeenCalled()
    })
  })

  it('montre la section Référence biblique, qui s’enregistre seule et jamais par « Enregistrer les paramètres »', async () => {
    const encadre = { preset: 'encadre', position: 'top-right', size: 'small', version: 'text', transform: 'none', colors: 'theme' } as const
    mocks.get.mockResolvedValue({ ...settings, referenceStyle: encadre })
    render(<ParametresScreen />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    const section = screen.getByRole('region', { name: 'Référence biblique' })
    expect(within(section).getByRole('radio', { name: /Encadré/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(section).getByRole('radio', { name: /Capsule/ }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ referenceStyle: { ...encadre, preset: 'capsule' } }))
    expect(mocks.setReferenceStyle).toHaveBeenCalledWith({ ...encadre, preset: 'capsule' })
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenLastCalledWith({}))
    // L'enregistrement global renvoie l'ancien style : la section garde le sien.
    expect(within(section).getByRole('radio', { name: /Capsule/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('montre la section Identité de l’église avant la référence, avec les logos de la médiathèque, enregistrée seule', async () => {
    const brand = { name: 'Église de la Grâce', logoMediaId: null, display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false, monthTheme: DEFAULT_MONTH_THEME } as const
    mocks.get.mockResolvedValue({ ...settings, churchBrand: brand })
    mocks.media.mockResolvedValue([
      { id: 4, type: 'video', title: 'Boucle', category: 'Fonds', color: '#000', src: 'media://m/4' },
      { id: 6, type: 'logo', title: 'Logo église', category: 'Logos', color: '#000', src: 'media://m/6' }
    ])
    render(<ParametresScreen />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    const section = screen.getByRole('region', { name: 'Identité de l’église' })
    expect(section.nextElementSibling).toBe(screen.getByRole('region', { name: 'Référence biblique' }))
    expect(within(section).getByRole('textbox', { name: /Nom de l’église/ })).toHaveValue('Église de la Grâce')
    const logos = within(section).getByRole('radiogroup', { name: 'Logo' })
    expect(within(logos).getAllByRole('radio').map((tile) => tile.textContent)).toEqual(['Aucun logo', 'Logo église'])
    fireEvent.click(within(logos).getByRole('radio', { name: 'Logo église' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ churchBrand: { ...brand, logoMediaId: 6 } }))
    expect(mocks.setChurchBrand).toHaveBeenCalledWith({ ...brand, logoMediaId: 6, logoSrc: 'media://m/6' })
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenLastCalledWith({}))
    expect(within(logos).getByRole('radio', { name: 'Logo église' })).toHaveAttribute('aria-checked', 'true')
  })

  it('montre la section Horloge et minuteurs à côté de la référence, enregistrée seule elle aussi', async () => {
    const saved = { ...DEFAULT_TIMER_STYLE, timer: { ...DEFAULT_TIMER_STYLE.timer, preset: 'contour' } } as const
    mocks.get.mockResolvedValue({ ...settings, timerStyle: saved })
    render(<ParametresScreen />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    const section = screen.getByRole('region', { name: 'Horloge et minuteurs' })
    // Juste après la section Référence biblique.
    expect(screen.getByRole('region', { name: 'Référence biblique' }).nextElementSibling).toBe(section)
    fireEvent.click(within(section).getByRole('tab', { name: /Minuteur pasteur/ }))
    expect(within(section).getByRole('radio', { name: /Contour/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(section).getByRole('radio', { name: /Segments/ }))
    const expected = { ...saved, timer: { ...saved.timer, preset: 'segments' } }
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ timerStyle: expected }))
    expect(mocks.setTimerStyle).toHaveBeenCalledWith(expected)
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenLastCalledWith({}))
    expect(within(section).getByRole('radio', { name: /Segments/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('structure les titres : un h2 par section, les parties des thèmes en h3, sans saut de niveau', async () => {
    const { container } = render(<ParametresScreen />)
    await screen.findByRole('heading', { level: 3, name: /^Mes thèmes/ })
    const headings = Array.from(container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'))
    const levels = headings.map((heading) => Number(heading.tagName[1]))
    // Sous le h1 de l'entête de la console : jamais plus d'un niveau d'écart.
    levels.forEach((level, index) => expect(level).toBeLessThanOrEqual((index ? levels[index - 1] : 1) + 1))
    const sections = Array.from(container.querySelectorAll('.sectitle'))
    expect(sections).toHaveLength(9)
    expect(sections.every((title) => title.tagName === 'H2')).toBe(true)
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent?.trim())).toEqual([
      'Langue & Bible', 'Thèmes', 'Affichage', 'Identité de l’église', 'Référence biblique', 'Horloge et minuteurs',
      'Fonds par défaut', 'Écrans', 'Dossiers & données'
    ])
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent?.trim())).toEqual([
      'Créer un thème accordé à un fond', 'Thèmes intégrés', 'Mes thèmes 0'
    ])
    // Les sections restent nommées par leur titre.
    expect(screen.getByRole('region', { name: 'Horloge et minuteurs' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Thèmes' })).toBeInTheDocument()
  })

  it('nomme chaque contrôle et traduit le type des fonds par défaut', async () => {
    mocks.media.mockResolvedValue([
      { id: 5, title: 'Aube Dorée', type: 'video', category: 'Fonds', color: '#000', src: 'media://5' },
      { id: 6, title: 'Ciel Clair', type: 'image', category: 'Fonds', color: '#000', src: 'media://6' }
    ])
    render(<ParametresScreen />)
    const save = await screen.findByRole('button', { name: 'Enregistrer les paramètres' })
    for (const name of ["Langue de l'application", 'Langue biblique par défaut', 'Version par défaut', 'Fenêtre de projection', 'Écran de retour pasteur']) {
      expect(screen.getByRole('combobox', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('region', { name: 'Thèmes' })).toHaveAccessibleDescription(/Cliquez sur un thème pour l’appliquer partout/)
    expect(screen.getByRole('switch', { name: 'Retour à la ligne par verset' })).toHaveAttribute('aria-checked', 'false')
    const homeScrim = screen.getByRole('slider', { name: 'Voile — Accueil assemblée' })
    expect(homeScrim).toHaveAttribute('aria-valuetext', '45 %')
    // Quatre voiles dans « Fonds par défaut » (la section Référence biblique a son propre curseur).
    expect(within(screen.getByRole('region', { name: 'Fonds par défaut' })).getAllByRole('slider')).toHaveLength(4)
    expect(screen.getAllByRole('option', { name: 'Aube Dorée (vidéo)' })).toHaveLength(4)
    expect(screen.getAllByRole('option', { name: 'Ciel Clair (image)' })).toHaveLength(4)

    fireEvent.change(homeScrim, { target: { value: '60' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Fond Retour pasteur' }), { target: { value: '6' } })
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({
      defaultHomeBackgroundId: null,
      defaultHomeScrim: 0.6,
      defaultReturnBackgroundId: 6,
      defaultReturnScrim: 0.45
    }))
  })
})
