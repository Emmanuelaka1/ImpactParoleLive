// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { MediaItem } from '@shared/types'
import { DEFAULT_MONTH_THEME } from '@shared/churchBrand'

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
      generatePoster: vi.fn().mockResolvedValue({ ...VIDEO, poster: 'media://poster/1', posterStatus: 'ready' }),
      update: vi.fn().mockResolvedValue(VIDEO),
      remove: vi.fn().mockResolvedValue(true)
    },
    projection: { control: vi.fn(), setChurchBrand: vi.fn().mockResolvedValue(undefined) }
  }
}))

import { api } from '@/lib/api'
import { getChurchBrand, publishChurchBrand } from '@/lib/churchBrandBus'
import { LangContext } from '@/lib/i18n'
import MediasScreen from '@/operator/screens/MediasScreen'
import type { Stage, Slide } from '@/operator/stage'
import { recordAnnouncements } from './liveRegion'

const control = api.projection.control as ReturnType<typeof vi.fn>
const mediaList = api.media.list as ReturnType<typeof vi.fn>
const mediaRemove = api.media.remove as ReturnType<typeof vi.fn>
const fakeStage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })
const liveOfVideo = (): Slide => ({ title: '', text: 'Clip', media: { src: 'media://m/1', type: 'video' } })

beforeEach(() => {
  vi.clearAllMocks()
  mediaList.mockResolvedValue([VIDEO])
  vi.mocked(api.media.import).mockResolvedValue([])
  vi.mocked(api.media.update).mockResolvedValue(VIDEO)
  mediaRemove.mockResolvedValue(true)
  vi.mocked(api.media.generatePoster).mockResolvedValue({ ...VIDEO, poster: 'media://poster/1', posterStatus: 'ready' })
})

describe('MediasScreen — régions live', () => {
  it('affiche le compteur à chaque frappe mais ne l’annonce qu’une fois la recherche stable', async () => {
    const IMAGE: MediaItem = { id: 2, type: 'image', title: 'Aube', category: 'Fonds', color: '#000', src: 'media://m/2' }
    mediaList.mockResolvedValue([VIDEO, IMAGE])
    vi.useFakeTimers()
    try {
      // Par petits pas : les effets (dont le minuteur de useSettled) s'arment entre deux pas.
      const wait = async (ms: number): Promise<void> => {
        for (let elapsed = 0; elapsed < ms; elapsed += 50) await act(async () => { await vi.advanceTimersByTimeAsync(50) })
      }
      render(<MediasScreen stage={fakeStage()} />)
      // Écoutées dès le montage : le compteur retenu pendant le chargement (« 0 / 0 ») ne doit jamais être lu.
      const recorders = screen.getAllByRole('status').map((region) => ({ region, ...recordAnnouncements(region) }))
      await wait(50)
      // Le compteur visible n'est pas une région live : seule sa copie retenue l'est.
      expect(screen.getByText('2 / 2 médias')).not.toHaveAttribute('role')
      await wait(700)
      // Annoncé une fois stable après le chargement (copie hors écran du compteur), sans étape périmée.
      const counter = recorders.find(({ region }) => region.textContent === '2 / 2 médias')
      expect(counter).toBeDefined()
      expect(counter?.region).toHaveClass('sr-only')
      expect(counter?.announcements).toEqual(['2 / 2 médias'])
      expect(recorders.flatMap(({ announcements }) => announcements)).not.toContain('0 / 0 médias')

      fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un titre ou un tag…' }), { target: { value: 'a' } })
      fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un titre ou un tag…' }), { target: { value: 'au' } })
      expect(screen.getByText('1 / 2 médias')).toBeInTheDocument()
      expect(counter?.region).toHaveTextContent('2 / 2 médias')
      await wait(650)
      expect(counter?.region).toHaveTextContent('1 / 2 médias')
      expect(counter?.announcements).toEqual(['2 / 2 médias', '1 / 2 médias'])
      recorders.forEach(({ stop }) => stop())
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('MediasScreen — vignettes vidéo', () => {
  it('rattrape une ancienne vidéo avec une image persistante sans monter de lecteur dans la grille', async () => {
    const { container } = render(<MediasScreen stage={fakeStage()} />)
    const tile = await screen.findByTitle('Clip')
    await waitFor(() => expect(tile.querySelector('img')).toHaveAttribute('src', 'media://poster/1'))
    expect(api.media.generatePoster).toHaveBeenCalledWith(1, false)
    expect(container.querySelectorAll('.mgrid video')).toHaveLength(0)
    fireEvent.click(tile)
    expect(container.querySelectorAll('video')).toHaveLength(1)
    expect(container.querySelector('.mpreview video')).toHaveAttribute('preload', 'metadata')
  })

  it('réutilise les posters fournis et affiche un repli si une image en cache ne se charge pas', async () => {
    mediaList.mockResolvedValue([{ ...VIDEO, poster: 'media://poster/1', posterStatus: 'ready' }])
    render(<MediasScreen stage={fakeStage()} />)
    const tile = await screen.findByTitle('Clip')
    expect(api.media.generatePoster).not.toHaveBeenCalled()
    fireEvent.error(tile.querySelector('img')!)
    expect(tile.querySelector('img')).toBeNull()
    expect(tile.querySelector('video')).toBeNull()
    fireEvent.click(tile)
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer la vignette' }))
    await waitFor(() => expect(api.media.generatePoster).toHaveBeenCalledWith(1, true))
    await waitFor(() => expect(tile.querySelector('img')).toHaveAttribute('src', 'media://poster/1'))
  })

  it('sérialise le rattrapage et conserve le repli après erreur sans boucle de tentatives', async () => {
    let finish!: (item: MediaItem) => void
    vi.mocked(api.media.generatePoster)
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
      .mockRejectedValueOnce(new Error('codec unavailable'))
    mediaList.mockResolvedValue([VIDEO, { ...VIDEO, id: 3, title: 'Autre vidéo', src: 'media://m/3' }])
    render(<MediasScreen stage={fakeStage()} />)
    await screen.findByTitle('Clip')
    await waitFor(() => expect(api.media.generatePoster).toHaveBeenCalledTimes(1))
    await act(async () => finish({ ...VIDEO, poster: 'media://poster/1', posterStatus: 'ready' }))
    await waitFor(() => expect(api.media.generatePoster).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByTitle('Autre vidéo'))
    expect(await screen.findByRole('button', { name: 'Réessayer la vignette' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'autre' } })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    expect(api.media.generatePoster).toHaveBeenCalledTimes(2)
  })

  it('ne tente pas de décoder une vidéo sans fichier ou déjà marquée indisponible', async () => {
    mediaList.mockResolvedValue([{ ...VIDEO, src: undefined }, { ...VIDEO, id: 3, title: 'Codec absent', posterStatus: 'unavailable' }])
    const { container } = render(<MediasScreen stage={fakeStage()} />)
    await screen.findByTitle('Codec absent')
    expect(api.media.generatePoster).not.toHaveBeenCalled()
    expect(container.querySelectorAll('.mgrid video')).toHaveLength(0)
  })
})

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

  it('retire aussitôt des écrans le logo de l’église supprimé, et lui seul', async () => {
    const LOGO: MediaItem = { id: 4, type: 'logo', title: 'Logo église', category: 'Logos', color: '#000', src: 'media://m/4' }
    const brand = { name: 'Église de la Grâce', logoMediaId: 4, display: 'both' as const, position: 'bottom-right' as const, size: 'medium' as const, showOnHome: false, monthTheme: DEFAULT_MONTH_THEME }
    publishChurchBrand(brand, [LOGO])
    expect(getChurchBrand().logoSrc).toBe('media://m/4')
    mediaList.mockResolvedValue([VIDEO, LOGO])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MediasScreen stage={fakeStage()} live={null} playing={false} onPlayingChange={vi.fn()} />)

    // Un autre média supprimé : l'identité ne bouge pas.
    fireEvent.click(await screen.findByTitle('Clip'))
    fireEvent.click(screen.getByTitle('Supprimer Clip'))
    await waitFor(() => expect(mediaRemove).toHaveBeenCalledWith(1))
    await waitFor(() => expect(screen.getByTitle('Supprimer Clip')).not.toBeDisabled())
    expect(api.projection.setChurchBrand).not.toHaveBeenCalled()

    fireEvent.click(await screen.findByTitle('Logo église'))
    fireEvent.click(screen.getByTitle('Supprimer Logo église'))
    await waitFor(() => expect(api.projection.setChurchBrand).toHaveBeenCalledWith({ ...brand, logoMediaId: null }))
    expect(getChurchBrand()).toEqual({ ...brand, logoMediaId: null })
    confirm.mockRestore()
  })

  it('retire aussitôt des écrans le thème du mois supprimé en gardant le logo, et inversement', async () => {
    const LOGO: MediaItem = { id: 4, type: 'logo', title: 'Logo église', category: 'Logos', color: '#000', src: 'media://m/4' }
    const THEME: MediaItem = { id: 9, type: 'image', title: 'Thème du mois', category: 'Annonces', color: '#000', src: 'media://m/9' }
    const brand = {
      name: 'Église de la Grâce', logoMediaId: 4, display: 'both' as const, position: 'bottom-right' as const, size: 'medium' as const, showOnHome: false,
      monthTheme: { ...DEFAULT_MONTH_THEME, mediaId: 9 }
    }
    publishChurchBrand(brand, [LOGO, THEME])
    expect(getChurchBrand()).toMatchObject({ logoSrc: 'media://m/4', monthThemeSrc: 'media://m/9' })
    mediaList.mockResolvedValue([VIDEO, LOGO, THEME])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MediasScreen stage={fakeStage()} live={null} playing={false} onPlayingChange={vi.fn()} />)

    fireEvent.click(await screen.findByTitle('Thème du mois'))
    fireEvent.click(screen.getByTitle('Supprimer Thème du mois'))
    const withoutTheme = { ...brand, logoSrc: 'media://m/4', monthTheme: { ...brand.monthTheme, mediaId: null } }
    await waitFor(() => expect(api.projection.setChurchBrand).toHaveBeenCalledWith(withoutTheme))
    expect(getChurchBrand()).toEqual(withoutTheme)
    await waitFor(() => expect(screen.getByTitle('Supprimer Thème du mois')).not.toBeDisabled())

    // Logo supprimé ensuite, le thème choisi entre-temps reste affiché.
    act(() => { publishChurchBrand(brand, [LOGO, THEME]) })
    vi.mocked(api.projection.setChurchBrand).mockClear()
    fireEvent.click(await screen.findByTitle('Logo église'))
    fireEvent.click(screen.getByTitle('Supprimer Logo église'))
    const withoutLogo = { ...brand, logoMediaId: null, monthThemeSrc: 'media://m/9', monthThemeTitle: 'Thème du mois' }
    await waitFor(() => expect(api.projection.setChurchBrand).toHaveBeenCalledWith(withoutLogo))
    expect(getChurchBrand()).toEqual(withoutLogo)
    confirm.mockRestore()
  })
})

describe('MediasScreen — recherche et fiabilité', () => {
  const IMAGE: MediaItem = { id: 2, type: 'image', title: 'Été en fête', category: 'Fonds', color: '#123', tags: ['prière', 'louange'], src: 'media://m/2' }

  it('combine catégorie, titre et tags sans accents et conserve le média sélectionné', async () => {
    mediaList.mockResolvedValue([VIDEO, IMAGE])
    const { container } = render(<MediasScreen stage={fakeStage()} />)
    fireEvent.click(await screen.findByTitle('Clip'))
    const video = container.querySelector('.mpreview video')
    const search = screen.getByRole('searchbox', { name: /Rechercher/ })
    fireEvent.change(search, { target: { value: 'ETE priere' } })
    expect(screen.getByTitle('Été en fête')).toBeInTheDocument()
    expect(screen.queryByTitle('Clip')).not.toBeInTheDocument()
    expect(container.querySelector('.mpreview video')).toBe(video)
    fireEvent.click(screen.getByRole('button', { name: 'Vidéos' }))
    expect(screen.getByText('Aucun média ne correspond aux filtres.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' }))
    expect(screen.getByTitle('Clip')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTitle('Été en fête')).toBeInTheDocument()
    expect(mediaList).toHaveBeenCalledTimes(1)
  })

  it('permet de réessayer un chargement qui a échoué', async () => {
    mediaList.mockRejectedValueOnce(new Error('offline'))
    render(<MediasScreen stage={fakeStage()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger la médiathèque')
    mediaList.mockResolvedValue([VIDEO])
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByTitle('Clip')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('rend visible le média importé et bloque les imports simultanés', async () => {
    let finishImport!: (items: MediaItem[]) => void
    vi.mocked(api.media.import).mockImplementationOnce(() => new Promise((resolve) => { finishImport = resolve }))
    const { container } = render(<MediasScreen stage={fakeStage()} />)
    await screen.findByTitle('Clip')
    fireEvent.click(screen.getByRole('button', { name: 'Annonces' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'absent' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Importer/ })[0])
    expect(screen.getAllByRole('button', { name: /Importer/ }).every((button) => button.hasAttribute('disabled'))).toBe(true)
    mediaList.mockResolvedValue([VIDEO, IMAGE])
    await act(async () => { finishImport([IMAGE]) })
    expect(await screen.findByTitle('Été en fête')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(container.querySelector('.mpreview img')).toHaveAttribute('src', IMAGE.src)
    expect(api.media.import).toHaveBeenCalledTimes(1)
  })

  it('conserve la sélection et le direct si la suppression échoue', async () => {
    const stage = fakeStage()
    mediaRemove.mockResolvedValueOnce(false)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MediasScreen stage={stage} live={liveOfVideo()} />)
    fireEvent.click(await screen.findByTitle('Clip'))
    fireEvent.click(screen.getByTitle('Supprimer Clip'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Le média n’a pas pu être supprimé')
    expect(screen.getByTitle('Clip')).toHaveAttribute('aria-pressed', 'true')
    expect(stage.go).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('signale une erreur de métadonnées et garde la catégorie précédente', async () => {
    vi.mocked(api.media.update).mockRejectedValueOnce(new Error('write failed'))
    render(<MediasScreen stage={fakeStage()} />)
    fireEvent.click(await screen.findByTitle('Clip'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Catégorie' }), { target: { value: 'Fonds' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Les métadonnées n’ont pas pu être enregistrées')
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('Vidéos')
  })

  it('remet le transport à zéro lorsqu’on sélectionne une autre vidéo', async () => {
    mediaList.mockResolvedValue([VIDEO, { ...VIDEO, id: 3, title: 'Autre clip', src: 'media://m/3' }])
    const { container } = render(<MediasScreen stage={fakeStage()} />)
    fireEvent.click(await screen.findByTitle('Clip'))
    const first = container.querySelector('.mpreview video') as HTMLVideoElement
    Object.defineProperty(first, 'duration', { configurable: true, value: 100 })
    first.currentTime = 45
    fireEvent.loadedMetadata(first)
    fireEvent.timeUpdate(first)
    fireEvent.play(first)
    expect(screen.getByTitle('Position de lecture')).toHaveValue('45')
    fireEvent.click(screen.getByTitle('Autre clip'))
    expect(container.querySelector('.mpreview video')).not.toBe(first)
    expect(screen.getByTitle('Position de lecture')).toHaveValue('0')
    expect(screen.getByTitle('Position de lecture')).toBeDisabled()
    expect(screen.getByTitle('Lecture')).toBeInTheDocument()
  })

  it('ne masque pas la projection quand un média sans fichier est supprimé', async () => {
    const stage = fakeStage()
    mediaList.mockResolvedValueOnce([{ ...IMAGE, src: undefined }]).mockResolvedValueOnce([])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MediasScreen stage={stage} live={null} />)
    fireEvent.click(await screen.findByTitle('Été en fête'))
    fireEvent.click(screen.getByTitle('Supprimer Été en fête'))
    await waitFor(() => expect(mediaRemove).toHaveBeenCalledWith(2))
    expect(stage.go).not.toHaveBeenCalled()
    confirm.mockRestore()
  })
})

describe('MediasScreen — erreurs, langue et chargement des images', () => {
  const IMAGE: MediaItem = { id: 2, type: 'image', title: 'Été en fête', category: 'Fonds', color: '#123', src: 'media://m/2', usageRights: 'Libre de droits' }

  it('affiche une erreur en danger avec une icône d’alerte, jamais comme un succès', async () => {
    vi.mocked(api.media.update).mockRejectedValueOnce(new Error('write failed'))
    render(<MediasScreen stage={fakeStage()} />)
    fireEvent.click(await screen.findByTitle('Clip'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Catégorie' }), { target: { value: 'Fonds' } })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveClass('flashline', 'danger')
    expect(alert.querySelector('.ti-alert-triangle')).not.toBeNull()
    expect(alert.querySelector('.ti-check')).toBeNull()
  })

  it('signale aussi un échec de chargement en danger', async () => {
    mediaList.mockRejectedValueOnce(new Error('offline'))
    render(<MediasScreen stage={fakeStage()} />)
    expect(await screen.findByRole('alert')).toHaveClass('flashline', 'danger')
  })

  it('traduit l’écran en anglais sans changer les valeurs stockées', async () => {
    mediaList.mockResolvedValue([VIDEO, IMAGE, { ...IMAGE, id: 4, title: 'Camp', category: 'Jeunesse', usageRights: 'Accord paroisse' }])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const stage = fakeStage()
    render(<LangContext.Provider value="en"><MediasScreen stage={stage} live={null} /></LangContext.Provider>)
    fireEvent.click(await screen.findByTitle('Clip'))
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Videos' }))
    expect(screen.queryByTitle('Été en fête')).not.toBeInTheDocument()
    expect(screen.getByText('Preview — Clip')).toBeInTheDocument()
    expect(screen.getByText('Video · Videos')).toBeInTheDocument()
    expect(screen.getByTitle('Play')).toBeInTheDocument()
    expect(screen.getByTitle('Playback position')).toBeDisabled()
    expect(screen.getByText('control it here')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Monitor preview' }))
    expect(stage.preview).toHaveBeenCalledWith(expect.objectContaining({ title: 'Video · Videos' }), expect.anything())
    fireEvent.click(screen.getByTitle('Delete Clip'))
    expect(confirm).toHaveBeenCalledWith('Remove “Clip” from the media library?\n\nThe original file will not be deleted from disk.')
    expect(screen.getByRole('textbox', { name: 'Tags' })).toHaveAttribute('placeholder', 'worship, celebration, prayer')
    const category = screen.getByRole('combobox', { name: 'Category' })
    expect(within(category).getByRole('option', { name: 'Backgrounds' })).toHaveValue('Fonds')
    fireEvent.change(category, { target: { value: 'Fonds' } })
    await waitFor(() => expect(api.media.update).toHaveBeenCalledWith(1, { category: 'Fonds' }))

    // Une valeur personnalisée (catégorie, droits) reste affichée telle qu'elle est stockée.
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.click(screen.getByTitle('Camp'))
    expect(screen.getByText('Image · Jeunesse')).toBeInTheDocument()
    const rights = screen.getByRole('combobox', { name: 'Usage rights' })
    expect(rights).toHaveValue('Accord paroisse')
    expect(within(rights).getByRole('option', { name: 'Royalty-free' })).toHaveValue('Libre de droits')
    expect(within(rights).getByRole('option', { name: '— not specified —' })).toHaveValue('')
    confirm.mockRestore()
  })

  it('charge les images de la grille en différé', async () => {
    mediaList.mockResolvedValue([IMAGE])
    render(<MediasScreen stage={fakeStage()} />)
    const img = (await screen.findByTitle('Été en fête')).querySelector('img')
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('decoding', 'async')
  })
})

describe('MediasScreen — vignettes des fonds intégrés', () => {
  const BACKGROUND: MediaItem = {
    id: 7, type: 'image', title: 'Onde Turquoise', category: 'Fonds', color: '#14324a', src: 'media://m/7', thumb: 'media://thumb/7'
  }

  it("affiche la vignette réduite dans la grille et garde l'image entière pour l'aperçu et la projection", async () => {
    mediaList.mockResolvedValue([BACKGROUND])
    const stage = fakeStage()
    render(<MediasScreen stage={stage} />)
    const tile = await screen.findByTitle('Onde Turquoise')
    expect(tile.querySelector('img')).toHaveAttribute('src', 'media://thumb/7')
    expect(tile.querySelector('img')).toHaveAttribute('loading', 'lazy')
    fireEvent.click(tile)
    expect(document.querySelector('.mpreview img')).toHaveAttribute('src', 'media://m/7')
    fireEvent.click(screen.getByRole('button', { name: 'Aperçu moniteur' }))
    expect(stage.preview).toHaveBeenCalledWith(
      expect.objectContaining({ media: expect.objectContaining({ src: 'media://m/7' }) }),
      expect.objectContaining({ src: 'media://m/7' })
    )
  })

  it("retombe sur l'image entière quand la vignette ne se charge pas, sans boucler", async () => {
    mediaList.mockResolvedValue([BACKGROUND])
    render(<MediasScreen stage={fakeStage()} />)
    const tile = await screen.findByTitle('Onde Turquoise')
    fireEvent.error(tile.querySelector('img')!)
    expect(tile.querySelector('img')).toHaveAttribute('src', 'media://m/7')
    fireEvent.error(tile.querySelector('img')!)
    expect(tile.querySelector('img')).toHaveAttribute('src', 'media://m/7')
  })
})
