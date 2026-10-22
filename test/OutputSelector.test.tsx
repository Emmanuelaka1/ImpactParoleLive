// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StrictMode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { LangContext } from '@/lib/i18n'
import type { AppSettingsView, DisplayInfo } from '@shared/types'

const h = vi.hoisted(() => ({
  screensList: vi.fn<() => Promise<DisplayInfo[]>>(),
  settingsGet: vi.fn<() => Promise<AppSettingsView>>(),
  settingsSave: vi.fn<(_: Partial<AppSettingsView>) => Promise<AppSettingsView>>(),
  setProjection: vi.fn<(_: number) => Promise<void>>(),
  setMirror: vi.fn<(_: number[]) => Promise<void>>(),
  setReturn: vi.fn<(_: number | null) => Promise<void>>()
}))

vi.mock('@/lib/api', () => ({
  api: {
    screens: {
      list: h.screensList,
      setProjection: h.setProjection,
      setMirror: h.setMirror,
      setReturn: h.setReturn
    },
    settings: {
      get: h.settingsGet,
      save: h.settingsSave
    }
  }
}))

import OutputSelector from '@/operator/OutputSelector'

const monitors: DisplayInfo[] = [
  { id: 1, label: 'Moniteur 1', width: 1920, height: 1080, primary: false },
  { id: 2, label: 'Moniteur 2', width: 1463, height: 915, primary: true },
  { id: 3, label: 'Moniteur 3', width: 1920, height: 1080, primary: false }
]

const settings: AppSettingsView = {
  appLanguage: 'fr',
  bibleLanguage: 'fr',
  defaultVersion: 'LSG',
  theme: 'Studio',
  projectionScreen: '1',
  returnScreen: '3',
  mediaFolder: '',
  defaultProjectionBackgroundId: null,
  defaultProjectionScrim: 0.45,
  defaultReturnBackgroundId: null,
  defaultReturnScrim: 0.45,
  verseLineBreak: false
}

describe('OutputSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks() // compteurs d'appels remis à zéro : certains tests comptent les relectures
    h.screensList.mockResolvedValue(monitors)
    h.settingsGet.mockResolvedValue(settings)
    h.settingsSave.mockResolvedValue(settings)
    h.setProjection.mockResolvedValue(undefined)
    h.setMirror.mockResolvedValue(undefined)
    h.setReturn.mockResolvedValue(undefined)
  })

  it('termine le panneau sorties avec le retour pasteur configurable', async () => {
    render(<OutputSelector />)

    expect(await screen.findByText(/Projection · Moniteur 1/)).toBeInTheDocument()
    expect(screen.getByText(/Retour · Moniteur 3/)).toBeInTheDocument()

    fireEvent.click(screen.getByText(/Projection · Moniteur 1/))

    expect(screen.queryByText(/à venir/i)).not.toBeInTheDocument()
    expect(screen.getByText('Pasteur')).toBeInTheDocument()

    const select = screen.getByLabelText('Écran de retour pasteur') as HTMLSelectElement
    expect(select.value).toBe('3')

    fireEvent.change(select, { target: { value: '' } })
    await waitFor(() => expect(h.setReturn).toHaveBeenCalledWith(null))
    expect(h.settingsSave).toHaveBeenCalledWith({ returnScreen: null })
  })

  it('traduit les sorties en anglais sans changer les écrans sélectionnés', async () => {
    const view = render(<LangContext.Provider value="fr"><OutputSelector /></LangContext.Provider>)
    fireEvent.click(await screen.findByText(/Projection · Moniteur 1/))
    fireEvent.change(screen.getByLabelText('Écran de retour pasteur'), { target: { value: '' } })
    view.rerender(<LangContext.Provider value="en"><OutputSelector /></LangContext.Provider>)
    expect(screen.getByText('Display outputs')).toBeInTheDocument()
    expect(screen.getByLabelText('Pastor return screen')).toHaveValue('')
    expect(screen.getByText('No mirrored screens enabled')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Mirror Moniteur 3' }))
    expect(h.setMirror).toHaveBeenLastCalledWith([3])
    expect(screen.getByText('Projection mirrored on 1 screen')).toBeInTheDocument()
    expect(screen.getByText(/Projection · Moniteur 1/)).toBeInTheDocument()
    expect(h.settingsSave).toHaveBeenLastCalledWith({ returnScreen: null })
  })

  it('s’ouvre au clavier, se ferme avec Échap et rend le focus au déclencheur', async () => {
    render(<OutputSelector />)
    const trigger = await screen.findByRole('button', { name: /Projection · Moniteur 1/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    trigger.focus()
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('dialog', { name: "Sorties d'affichage" })
    fireEvent.keyDown(within(panel).getByLabelText('Écran de retour pasteur'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('sépare l’interrupteur miroir du bouton de ligne et désactive les lignes sans action', async () => {
    h.settingsGet.mockResolvedValue({ ...settings, returnScreen: null })
    h.setMirror.mockClear()
    // StrictMode rejoue les updaters d'état : l'IPC ne doit pourtant partir qu'une fois.
    render(<StrictMode><OutputSelector /></StrictMode>)
    fireEvent.click(await screen.findByRole('button', { name: /Projection · Moniteur 1/ }))
    const toggle = screen.getByRole('switch', { name: 'Miroir Moniteur 3' })
    expect(toggle.tagName).toBe('BUTTON')
    expect(toggle.closest('.popr-main')).toBeNull()
    expect(screen.getByRole('button', { name: /Moniteur 2/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Moniteur 1/ })).toBeDisabled()
    fireEvent.click(toggle)
    expect(h.setMirror).toHaveBeenCalledTimes(1)
    expect(h.setMirror).toHaveBeenLastCalledWith([3])
    // Choisir l'écran miroir comme retour pasteur le retire du miroir, une seule fois.
    fireEvent.change(screen.getByLabelText('Écran de retour pasteur'), { target: { value: '3' } })
    expect(h.setMirror).toHaveBeenCalledTimes(2)
    expect(h.setMirror).toHaveBeenLastCalledWith([])
  })

  it('remonte l’écran de retour à la régie et suit la valeur qu’elle impose', async () => {
    const onReturnChange = vi.fn()
    const view = render(<OutputSelector returnId={null} onReturnChange={onReturnChange} />)
    await waitFor(() => expect(onReturnChange).toHaveBeenCalledWith(3))
    expect(screen.getByText(/Retour · Aucun/)).toBeInTheDocument()
    view.rerender(<OutputSelector returnId={3} onReturnChange={onReturnChange} />)
    expect(screen.getByText(/Retour · Moniteur 3/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Projection · Moniteur 1/ }))
    fireEvent.change(screen.getByLabelText('Écran de retour pasteur'), { target: { value: '' } })
    expect(onReturnChange).toHaveBeenLastCalledWith(null)
  })

  it('relit les écrans et la projection à l’ouverture du panneau', async () => {
    render(<OutputSelector />)
    const trigger = await screen.findByRole('button', { name: /Projection · Moniteur 1/ })
    expect(h.screensList).toHaveBeenCalledTimes(1)
    expect(h.settingsGet).toHaveBeenCalledTimes(1)

    // Pendant que le panneau était fermé, Paramètres a branché un 4e écran et choisi la projection dessus.
    h.screensList.mockResolvedValue([...monitors, { id: 4, label: 'Moniteur 4', width: 1920, height: 1080, primary: false }])
    h.settingsGet.mockResolvedValue({ ...settings, projectionScreen: '4' })
    fireEvent.click(trigger)

    expect(await screen.findByRole('button', { name: /Projection · Moniteur 4/ })).toBeInTheDocument()
    expect(screen.queryByText(/Projection · Moniteur 1/)).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: "Sorties d'affichage" })).toHaveTextContent('Moniteur 4')
    expect(h.screensList).toHaveBeenCalledTimes(2)
    expect(h.settingsGet).toHaveBeenCalledTimes(2)
  })

  it('relit de nouveau les écrans à chaque réouverture, pas seulement la première', async () => {
    render(<OutputSelector />)
    const trigger = await screen.findByRole('button', { name: /Projection · Moniteur 1/ })
    fireEvent.click(trigger)
    await waitFor(() => expect(h.screensList).toHaveBeenCalledTimes(2))
    fireEvent.click(trigger)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.screensList).toHaveBeenCalledTimes(2)

    h.settingsGet.mockResolvedValue({ ...settings, projectionScreen: '3', returnScreen: null })
    fireEvent.click(trigger)
    expect(await screen.findByRole('button', { name: /Projection · Moniteur 3/ })).toBeInTheDocument()
    expect(h.screensList).toHaveBeenCalledTimes(3)
  })

  it('garde la projection affichée si la relecture à l’ouverture échoue', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<OutputSelector />)
    const trigger = await screen.findByRole('button', { name: /Projection · Moniteur 1/ })
    h.screensList.mockRejectedValue(new Error('IPC indisponible'))
    fireEvent.click(trigger)
    await waitFor(() => expect(errorLog).toHaveBeenCalledWith('[sorties]', expect.any(Error)))
    expect(screen.getByRole('button', { name: /Projection · Moniteur 1/ })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: "Sorties d'affichage" })).toBeInTheDocument()
    errorLog.mockRestore()
  })

  it('garde sélectionné dans la liste un retour imposé sur l’écran principal, exclu des choix habituels', async () => {
    // Écran 2 = principal : absent des options normales, mais choisi explicitement dans Paramètres.
    const onReturnChange = vi.fn()
    render(<OutputSelector returnId={2} onReturnChange={onReturnChange} />)
    const trigger = await screen.findByRole('button', { name: /Projection · Moniteur 1/ })
    expect(trigger).toHaveTextContent('Retour · Moniteur 2')

    fireEvent.click(trigger)
    const select = screen.getByLabelText('Écran de retour pasteur') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.value)).toEqual(['', '2', '3'])
    expect(select).toHaveValue('2')
    expect(within(select).getByRole('option', { name: 'Moniteur 2' })).toHaveProperty('selected', true)
    expect(within(select).getByRole('option', { name: 'Aucun' })).toHaveProperty('selected', false)
  })

  it('n’ajoute pas l’écran principal aux choix quand le retour est un écran ordinaire', async () => {
    render(<OutputSelector returnId={3} onReturnChange={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: /Projection · Moniteur 1/ }))
    const select = screen.getByLabelText('Écran de retour pasteur') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.value)).toEqual(['', '3'])
    expect(select).toHaveValue('3')
  })

  it('garde des libellés lisibles si les écrans ne se chargent pas', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    h.screensList.mockRejectedValue(new Error('IPC indisponible'))
    render(<OutputSelector />)
    await waitFor(() => expect(errorLog).toHaveBeenCalled())
    expect(screen.getByText(/Projection · Aucun/)).toBeInTheDocument()
    expect(screen.getByText(/Retour · Aucun/)).toBeInTheDocument()
    errorLog.mockRestore()
  })
})
