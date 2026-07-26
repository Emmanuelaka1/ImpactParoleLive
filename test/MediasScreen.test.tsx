// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// Fixture définie via vi.hoisted (la factory vi.mock est hoistée au-dessus des imports).
const { VIDEO } = vi.hoisted(() => ({
  VIDEO: { id: 1, type: 'video' as const, title: 'Clip', category: 'Vidéos', color: '#000', src: 'media://m/1' }
}))

// L'API réelle s'appuie sur BroadcastChannel/IPC : on la remplace par des espions.
vi.mock('@/lib/api', () => ({
  api: {
    media: {
      list: vi.fn().mockResolvedValue([VIDEO]),
      import: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue(VIDEO),
      remove: vi.fn().mockResolvedValue(true)
    },
    projection: { control: vi.fn() }
  }
}))

import { api } from '@/lib/api'
import MediasScreen from '@/operator/screens/MediasScreen'
import type { Stage, Slide } from '@/operator/stage'

const control = api.projection.control as ReturnType<typeof vi.fn>
const mediaList = api.media.list as ReturnType<typeof vi.fn>
const mediaRemove = api.media.remove as ReturnType<typeof vi.fn>
const fakeStage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })
const liveOfVideo = (): Slide => ({ title: '', text: 'Clip', media: { src: 'media://m/1', type: 'video' } })

beforeEach(() => vi.clearAllMocks())

describe('MediasScreen — pilotage vidéo', () => {
  it("n'arme pas le pilotage quand la vidéo n'est pas projetée", async () => {
    const reg = vi.fn()
    const { container } = render(
      <MediasScreen stage={fakeStage()} live={null} playing={false} onPlayingChange={vi.fn()} registerPilotVideo={reg} />
    )
    const tile = await screen.findByTitle('Clip')
    expect(tile).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(tile)
    expect(tile).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelector('.media-title')).toHaveTextContent('Clip')
    expect(await screen.findByText(/piloter ici/i)).toBeInTheDocument()
    expect(container.querySelector('.pilot.on')).toBeNull()
    // L'élément n'est jamais enregistré comme pilote.
    expect(reg).not.toHaveBeenCalledWith(expect.any(HTMLVideoElement))
  })

  it('arme le pilotage et relaie lecture/pause/curseur quand la vidéo est projetée', async () => {
    const onPlaying = vi.fn()
    const reg = vi.fn()
    const { container } = render(
      <MediasScreen stage={fakeStage()} live={liveOfVideo()} playing={false} onPlayingChange={onPlaying} registerPilotVideo={reg} />
    )
    fireEvent.click(await screen.findByTitle('Clip'))

    // Indicateur « pilote » + barre de transport custom (pas de contrôles natifs).
    expect(await screen.findByText(/pilote la projection/i)).toBeInTheDocument()
    expect(container.querySelector('.pilot.on')).not.toBeNull()
    expect(container.querySelector('.vtransport')).not.toBeNull()
    const video = container.querySelector('.mpreview video') as HTMLVideoElement
    expect(video.hasAttribute('controls')).toBe(false)

    // L'élément est enregistré auprès d'App (pour que la barre EN DIRECT le pilote aussi).
    expect(reg).toHaveBeenCalledWith(expect.any(HTMLVideoElement))

    // APERÇU → projection : lecture / pause remontent l'état ET commandent l'écran.
    fireEvent.play(video)
    expect(onPlaying).toHaveBeenCalledWith(true)
    expect(control).toHaveBeenCalledWith({ action: 'play', value: undefined })

    fireEvent.pause(video)
    expect(onPlaying).toHaveBeenCalledWith(false)
    expect(control).toHaveBeenCalledWith({ action: 'pause', value: undefined })

    // Curseur → commande seek.
    fireEvent.seeked(video)
    expect(control).toHaveBeenCalledWith({ action: 'seek', value: expect.any(Number) })
  })

  it('supprime un média après confirmation', async () => {
    mediaList.mockResolvedValueOnce([VIDEO]).mockResolvedValueOnce([])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MediasScreen stage={fakeStage()} live={null} playing={false} onPlayingChange={vi.fn()} />)

    fireEvent.click(await screen.findByTitle('Clip'))
    fireEvent.click(screen.getByTitle('Supprimer Clip'))

    await waitFor(() => expect(mediaRemove).toHaveBeenCalledWith(1))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Clip'))
    confirm.mockRestore()
  })
})
