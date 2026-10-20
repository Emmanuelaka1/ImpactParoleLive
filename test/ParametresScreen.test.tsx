// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AppSettingsView } from '@shared/types'

const mocks = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), versions: vi.fn(), screens: vi.fn(), media: vi.fn(),
  setProjection: vi.fn(), setReturn: vi.fn(), importBible: vi.fn(), backup: vi.fn(), restore: vi.fn()
}))
vi.mock('@/lib/api', () => ({
  api: {
    settings: { get: mocks.get, save: mocks.save },
    bible: { versions: mocks.versions, import: mocks.importBible },
    screens: { list: mocks.screens, setProjection: mocks.setProjection, setReturn: mocks.setReturn },
    media: { list: mocks.media },
    backup: { create: mocks.backup, restore: mocks.restore }
  }
}))
import ParametresScreen from '@/operator/screens/ParametresScreen'

const settings: AppSettingsView = {
  appLanguage: 'fr', bibleLanguage: 'fr', defaultVersion: 'LSG', theme: 'Studio',
  projectionScreen: '2', returnScreen: null, mediaFolder: 'media',
  defaultProjectionBackgroundId: null, defaultProjectionScrim: 0.45,
  defaultReturnBackgroundId: null, defaultReturnScrim: 0.45, verseLineBreak: false
}

describe('ParametresScreen', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.get.mockResolvedValue(settings)
    mocks.save.mockImplementation(async (value: AppSettingsView) => value)
    mocks.versions.mockResolvedValue([{ id: 1, code: 'LSG', name: 'Louis Segond', language: 'fr' }])
    mocks.screens.mockResolvedValue([{ id: 2, label: 'Projection', width: 1920, height: 1080, primary: false }])
    mocks.media.mockResolvedValue([])
    mocks.setProjection.mockResolvedValue(undefined)
    mocks.setReturn.mockResolvedValue(undefined)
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

  it('signale un échec d’application aux écrans tout en transmettant les paramètres réellement enregistrés', async () => {
    const onSaved = vi.fn()
    mocks.setProjection.mockRejectedValueOnce(new Error('Écran déconnecté'))
    render(<ParametresScreen onSaved={onSaved} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer les paramètres' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Écran déconnecté')
    expect(onSaved).toHaveBeenCalledWith(settings)
    expect(screen.queryByText('Enregistré', { exact: true })).not.toBeInTheDocument()
  })

  it('signale un échec de restauration au lieu de laisser une promesse rejetée', async () => {
    mocks.restore.mockRejectedValueOnce(new Error('Archive invalide'))
    render(<ParametresScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Archive invalide')
  })
})
