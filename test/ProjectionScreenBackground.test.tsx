// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ProjectionBackground } from '@shared/types'
import type { Stage } from '@/operator/stage'

const h = vi.hoisted(() => ({
  setProjectionBackground: vi.fn<(_: ProjectionBackground) => Promise<void>>(() => Promise.resolve()),
  setReturnBackground: vi.fn<(_: ProjectionBackground) => Promise<void>>(() => Promise.resolve()),
  setReturnContent: vi.fn<(_: unknown) => Promise<void>>(() => Promise.resolve()),
  saveSettings: vi.fn<(_: unknown) => Promise<unknown>>((patch) => Promise.resolve(patch)),
  onProjectionBackgroundChange: vi.fn<(_: ProjectionBackground) => void>(),
  onReturnBackgroundChange: vi.fn<(_: ProjectionBackground) => void>(),
  onReturnContentChange: vi.fn<(_: unknown) => void>(),
  media: [
    { id: 1, title: 'Fond principal', type: 'image', src: 'media://main-bg' },
    { id: 2, title: 'Fond pasteur', type: 'image', src: 'media://pastor-bg' }
  ]
}))

vi.mock('@/lib/api', () => ({
  api: {
    media: { list: vi.fn(async () => h.media) },
    settings: {
      get: vi.fn(async () => ({
        appLanguage: 'fr',
        bibleLanguage: 'fr',
        defaultVersion: 'LSG',
        theme: 'Studio',
        projectionScreen: 'Moniteur 2',
        returnScreen: null,
        mediaFolder: '',
        defaultProjectionBackgroundId: null,
        defaultProjectionScrim: 0.45,
        defaultHomeBackgroundId: null,
        defaultHomeScrim: 0.45,
        defaultReturnBackgroundId: null,
        defaultReturnScrim: 0.45,
        defaultReturnHomeBackgroundId: null,
        defaultReturnHomeScrim: 0.45,
        verseLineBreak: false
      })),
      save: h.saveSettings
    },
    projection: { setBackground: h.setProjectionBackground },
    returnScreen: { setBackground: h.setReturnBackground, setContent: h.setReturnContent }
  }
}))

import ProjectionScreen from '@/operator/screens/ProjectionScreen'

const stage: Stage = {
  preview: vi.fn(),
  go: vi.fn(),
  loadForEdit: vi.fn()
}

describe('ProjectionScreen - fonds par ecran', () => {
  beforeEach(() => {
    h.setProjectionBackground.mockClear()
    h.setReturnBackground.mockClear()
    h.setReturnContent.mockClear()
    h.saveSettings.mockClear()
    h.onProjectionBackgroundChange.mockClear()
    h.onReturnBackgroundChange.mockClear()
    h.onReturnContentChange.mockClear()
    stage.preview = vi.fn()
    stage.go = vi.fn()
    stage.loadForEdit = vi.fn()
  })

  it('garde un fond distinct pour la projection et le retour pasteur', async () => {
    render(<ProjectionScreen stage={stage} live={null} onProjectionBackgroundChange={h.onProjectionBackgroundChange} onReturnBackgroundChange={h.onReturnBackgroundChange} />)

    const mainBg = await screen.findByRole('button', { name: /Fond principal/ })
    const pastorBg = await screen.findByRole('button', { name: /Fond pasteur/ })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(mainBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultProjectionBackgroundId: 1, defaultProjectionScrim: 0.45 })
    await waitFor(() =>
      expect(h.setProjectionBackground).toHaveBeenLastCalledWith({
        src: 'media://main-bg',
        mediaType: 'image',
        scrim: 0.45
      })
    )
    expect(h.onProjectionBackgroundChange).toHaveBeenLastCalledWith({
      src: 'media://main-bg',
      mediaType: 'image',
      scrim: 0.45
    })
    expect(h.setReturnBackground).not.toHaveBeenCalled()
    h.setProjectionBackground.mockClear()
    h.onProjectionBackgroundChange.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /Pasteur/ }))
    await waitFor(() => expect(h.setReturnBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setReturnBackground.mockClear()
    h.onReturnBackgroundChange.mockClear()

    fireEvent.click(pastorBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultReturnBackgroundId: 2, defaultReturnScrim: 0.45 })
    await waitFor(() =>
      expect(h.setReturnBackground).toHaveBeenLastCalledWith({
        src: 'media://pastor-bg',
        mediaType: 'image',
        scrim: 0.45
      })
    )
    expect(h.onReturnBackgroundChange).toHaveBeenLastCalledWith({
      src: 'media://pastor-bg',
      mediaType: 'image',
      scrim: 0.45
    })
    expect(h.onProjectionBackgroundChange).not.toHaveBeenCalled()
    expect(h.setProjectionBackground).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /^Projection$/ }))
    expect(mainBg).toHaveClass('on')
  })

  it('renvoie l’accueil sans texte vers la cible active', async () => {
    render(<ProjectionScreen stage={stage} live={null} onProjectionBackgroundChange={h.onProjectionBackgroundChange} onReturnBackgroundChange={h.onReturnBackgroundChange} onReturnContentChange={h.onReturnContentChange} />)

    await screen.findByRole('button', { name: /Fond principal/ })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(screen.getByText(/Accueil assembl/))
    expect(stage.go).toHaveBeenCalledWith({ kind: 'home', background: { scrim: 0.45 } }, { title: '', text: '' })
    expect(h.setReturnContent).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Pasteur/ }))
    await waitFor(() => expect(h.setReturnBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setReturnBackground.mockClear()
    h.onReturnContentChange.mockClear()

    fireEvent.click(screen.getByText(/sans texte/))
    expect(h.setReturnContent).toHaveBeenCalledWith({ kind: 'home', background: { scrim: 0.45 } })
    expect(h.onReturnContentChange).toHaveBeenCalledWith({ kind: 'home', background: { scrim: 0.45 } })
    expect(stage.go).toHaveBeenCalledTimes(1)
  })

  it('sépare le fond d’accueil du fond de projection', async () => {
    render(<ProjectionScreen stage={stage} live={null} onProjectionBackgroundChange={h.onProjectionBackgroundChange} onReturnBackgroundChange={h.onReturnBackgroundChange} />)

    const mainBg = await screen.findByRole('button', { name: /Fond principal/ })
    const pastorBg = await screen.findByRole('button', { name: /Fond pasteur/ })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(mainBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultProjectionBackgroundId: 1, defaultProjectionScrim: 0.45 })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenLastCalledWith({ src: 'media://main-bg', mediaType: 'image', scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /^Accueil$/ }))
    fireEvent.click(pastorBg)
    expect(h.saveSettings).toHaveBeenLastCalledWith({ defaultHomeBackgroundId: 2, defaultHomeScrim: 0.45 })
    expect(h.setProjectionBackground).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText(/Accueil assembl/))
    expect(stage.go).toHaveBeenCalledWith({
      kind: 'home',
      background: { src: 'media://pastor-bg', mediaType: 'image', scrim: 0.45 }
    }, { title: '', text: '' })
  })
})
