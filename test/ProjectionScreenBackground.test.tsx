// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ProjectionBackground } from '@shared/types'
import type { Stage } from '@/operator/stage'

const h = vi.hoisted(() => ({
  setProjectionBackground: vi.fn<(_: ProjectionBackground) => Promise<void>>(() => Promise.resolve()),
  setReturnBackground: vi.fn<(_: ProjectionBackground) => Promise<void>>(() => Promise.resolve()),
  onProjectionBackgroundChange: vi.fn<(_: ProjectionBackground) => void>(),
  onReturnBackgroundChange: vi.fn<(_: ProjectionBackground) => void>(),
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
        defaultReturnBackgroundId: null,
        defaultReturnScrim: 0.45,
        verseLineBreak: false
      }))
    },
    projection: { setBackground: h.setProjectionBackground },
    returnScreen: { setBackground: h.setReturnBackground }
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
    h.onProjectionBackgroundChange.mockClear()
    h.onReturnBackgroundChange.mockClear()
  })

  it('garde un fond distinct pour la projection et le retour pasteur', async () => {
    render(<ProjectionScreen stage={stage} live={null} onProjectionBackgroundChange={h.onProjectionBackgroundChange} onReturnBackgroundChange={h.onReturnBackgroundChange} />)

    const mainBg = await screen.findByRole('button', { name: /Fond principal/ })
    const pastorBg = await screen.findByRole('button', { name: /Fond pasteur/ })
    await waitFor(() => expect(h.setProjectionBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setProjectionBackground.mockClear()

    fireEvent.click(mainBg)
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

    fireEvent.click(screen.getByRole('button', { name: /Retour pasteur/ }))
    await waitFor(() => expect(h.setReturnBackground).toHaveBeenCalledWith({ scrim: 0.45 }))
    h.setReturnBackground.mockClear()
    h.onReturnBackgroundChange.mockClear()

    fireEvent.click(pastorBg)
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

    fireEvent.click(screen.getByRole('button', { name: /Projection assembl/ }))
    expect(mainBg).toHaveClass('on')
  })
})
