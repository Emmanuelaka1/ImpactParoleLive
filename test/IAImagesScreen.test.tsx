// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  status: vi.fn(),
  generateImage: vi.fn(),
  addToDeroule: vi.fn()
}))

vi.mock('@/lib/api', () => ({
  api: {
    ai: {
      status: h.status,
      generateImage: h.generateImage
    }
  }
}))

vi.mock('@/lib/deroule', () => ({ addToDeroule: h.addToDeroule }))

import IAImagesScreen from '@/operator/screens/IAImagesScreen'
import type { Stage } from '@/operator/stage'

const stage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })

describe('IAImagesScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.status.mockResolvedValue({ configured: false, textModel: 'browser-only', imageModel: 'mock-svg', transcriptionModel: 'browser-only' })
    h.addToDeroule.mockResolvedValue(undefined)
  })

  it('génère localement un visuel déterministe sans clé OpenAI', async () => {
    render(<IAImagesScreen stage={stage()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Générer' }))

    const [image] = await screen.findAllByAltText('La lumière du monde')
    expect(image).toHaveAttribute('src', expect.stringMatching(/^data:image\/svg\+xml/))
    expect(h.generateImage).not.toHaveBeenCalled()
    expect(screen.getAllByText(/mock-svg/).length).toBeGreaterThan(0)
  })

  it('prévisualise, ajoute au déroulé et projette le visuel validé', async () => {
    const fakeStage = stage()
    render(<IAImagesScreen stage={fakeStage} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Générer' }))
    await screen.findAllByAltText('La lumière du monde')

    fireEvent.click(screen.getByRole('button', { name: 'Aperçu' }))
    expect(fakeStage.preview).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'La lumière du monde', media: expect.objectContaining({ type: 'image' }) }),
      expect.objectContaining({ kind: 'image', label: 'La lumière du monde' })
    )

    fireEvent.click(screen.getByRole('button', { name: '+ Déroulé' }))
    await waitFor(() => expect(h.addToDeroule).toHaveBeenCalledWith(
      'La lumière du monde',
      'image',
      expect.objectContaining({ kind: 'image' })
    ))

    fireEvent.click(screen.getByRole('button', { name: 'Projeter' }))
    expect(fakeStage.go).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'image', label: 'La lumière du monde' }),
      expect.objectContaining({ title: 'La lumière du monde', media: expect.objectContaining({ type: 'image' }) })
    )
  })
})
