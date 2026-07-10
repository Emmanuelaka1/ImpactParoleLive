// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
})
