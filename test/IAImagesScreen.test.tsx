// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { AiImageResult, MediaItem } from '@shared/types'
import { LangContext } from '@/lib/i18n'

vi.mock('@/lib/api', () => ({ api: {
  ai: { status: vi.fn(), imageHistory: vi.fn(), imageData: vi.fn(), generateImages: vi.fn(), saveImage: vi.fn(), archiveImage: vi.fn() },
  media: { list: vi.fn(), import: vi.fn() }
} }))
vi.mock('@/lib/imageComposition', () => ({ composeImage: vi.fn() }))
vi.mock('@/lib/deroule', async (importOriginal) => ({ ...await importOriginal<typeof import('@/lib/deroule')>(), addToDeroule: vi.fn() }))
import { api } from '@/lib/api'
import { composeImage } from '@/lib/imageComposition'
import { addToDeroule } from '@/lib/deroule'
import IAImagesScreen from '@/operator/screens/IAImagesScreen'

const original: AiImageResult = { id: 'original', mediaId: 5, src: 'media://original', prompt: 'Lever du jour', style: 'Sobre', ratio: '16:9', model: 'gpt-image', createdAt: '2026-10-19T12:00:00Z' }
const copy: AiImageResult = { ...original, id: 'copy', mediaId: 6, src: 'media://copy', parentId: 'original', model: 'local-compositor' }
const media: MediaItem[] = [
  { id: 5, title: 'Lever du jour', type: 'image', category: 'IA générées', src: original.src, color: '#000000' },
  { id: 8, title: 'Logo église', type: 'logo', category: 'Logos', src: 'media://logo', color: '#000000', usageRights: 'Notre logo' }
]
const stage = { preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() }
const open = async (history: AiImageResult[] = []): Promise<void> => {
  vi.mocked(api.ai.imageHistory).mockResolvedValue(history)
  render(<LangContext.Provider value="en"><IAImagesScreen stage={stage} /></LangContext.Provider>)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Generate' })).toBeEnabled())
}
const selectOriginal = (): void => { fireEvent.click(screen.getByRole('button', { name: /Lever du jour.*gpt-image/ })) }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.ai.status).mockResolvedValue({ configured: false, imageModel: 'mock-svg', textModel: '', transcriptionModel: '', realtimeTranscriptionModel: '' })
  vi.mocked(api.ai.imageHistory).mockResolvedValue([])
  vi.mocked(api.ai.imageData).mockImplementation(async (id) => `data:image/png;base64,${id}`)
  vi.mocked(api.ai.saveImage).mockResolvedValue(copy)
  vi.mocked(api.ai.archiveImage).mockResolvedValue(true)
  vi.mocked(api.media.list).mockResolvedValue(media)
  vi.mocked(api.media.import).mockResolvedValue([])
  vi.mocked(composeImage).mockResolvedValue('data:image/png;base64,exact-preview')
  vi.mocked(addToDeroule).mockResolvedValue(undefined)
})

describe('studio de visuels', () => {
  it('sélectionne un modèle sans remplacer le brouillon puis applique et restaure explicitement', async () => {
    await open()
    const prompt = screen.getByRole('textbox', { name: 'Visual description' })
    fireEvent.change(prompt, { target: { value: 'Ma description personnalisée' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Ratio' }), { target: { value: '9:16' } })
    fireEvent.click(screen.getByText('Prompt templates', { selector: 'summary' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Template' }), { target: { value: 'announcement' } })
    expect(prompt).toHaveValue('Ma description personnalisée')

    fireEvent.click(screen.getByRole('button', { name: 'Apply this template' }))
    expect((prompt as HTMLTextAreaElement).value).toContain('An event announcement visual')
    expect(screen.getByRole('combobox', { name: 'Ratio' })).toHaveValue('1:1')
    expect(screen.getByRole('button', { name: 'Abstract' })).toHaveAttribute('aria-pressed', 'true')
    expect(prompt).toHaveFocus()
    expect(api.ai.generateImages).not.toHaveBeenCalled()
    expect(api.ai.saveImage).not.toHaveBeenCalled()
    expect(stage.go).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Restore my description' }))
    expect(prompt).toHaveValue('Ma description personnalisée')
    expect(screen.getByRole('combobox', { name: 'Ratio' })).toHaveValue('9:16')
    expect(screen.getByRole('button', { name: 'Minimal' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('applique les modèles dans la langue choisie sans retraduire le brouillon au changement de langue', async () => {
    const view = render(<LangContext.Provider value="fr"><IAImagesScreen stage={stage} /></LangContext.Provider>)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Générer' })).toBeEnabled())
    fireEvent.click(screen.getByText('Modèles de description', { selector: 'summary' }))
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer ce modèle' }))
    const promptFr = (screen.getByRole('textbox', { name: 'Description du visuel' }) as HTMLTextAreaElement).value
    expect(promptFr).toContain('Un fond accueillant')

    view.rerender(<LangContext.Provider value="en"><IAImagesScreen stage={stage} /></LangContext.Provider>)
    expect(screen.getByRole('textbox', { name: 'Visual description' })).toHaveValue(promptFr)
    fireEvent.change(screen.getByRole('combobox', { name: 'Template' }), { target: { value: 'sermon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply this template' }))
    expect((screen.getByRole('textbox', { name: 'Visual description' }) as HTMLTextAreaElement).value).toContain('A restrained sermon background')
    fireEvent.click(screen.getByRole('button', { name: 'Restore my description' }))
    expect(screen.getByRole('textbox', { name: 'Visual description' })).toHaveValue(promptFr)
    expect(api.ai.generateImages).not.toHaveBeenCalled()
  })

  it('enregistre les variantes locales en PNG sans appeler le cloud ou projeter automatiquement', async () => {
    vi.mocked(api.ai.saveImage).mockResolvedValueOnce(original).mockResolvedValueOnce(copy)
    await open()
    fireEvent.change(screen.getByRole('combobox', { name: 'Variants' }), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    await waitFor(() => expect(api.ai.saveImage).toHaveBeenCalledTimes(2))
    expect(api.ai.saveImage).toHaveBeenCalledWith(expect.objectContaining({ pngDataUrl: 'data:image/png;base64,exact-preview', prompt: 'The light of the world', ratio: '16:9' }))
    expect(composeImage).toHaveBeenCalledTimes(2)
    expect(api.ai.generateImages).not.toHaveBeenCalled()
    expect(stage.go).not.toHaveBeenCalled()
    expect(await screen.findByText('Visual saved in history and media.')).toBeInTheDocument()
  })

  it('exige un consentement avant l’envoi d’une référence et transmet rôle, variantes et format', async () => {
    vi.mocked(api.ai.status).mockResolvedValue({ configured: true, imageModel: 'gpt-image', textModel: '', transcriptionModel: '', realtimeTranscriptionModel: '' })
    vi.mocked(api.ai.generateImages).mockResolvedValue([original])
    await open()
    fireEvent.click(screen.getByText('Reference images'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Library image' }), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add reference' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Role of Lever du jour' }), { target: { value: 'base' } })
    expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled()
    expect(api.ai.generateImages).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('checkbox', { name: /I have the required rights and authorize sending/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Variants' }), { target: { value: '3' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Ratio' }), { target: { value: '1:1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    await waitFor(() => expect(api.ai.generateImages).toHaveBeenCalledWith(expect.objectContaining({ count: 3, ratio: '1:1', inputs: [{ mediaId: 5, role: 'base' }], rightsConfirmed: true })))
    expect(api.ai.saveImage).not.toHaveBeenCalled()
  })

  it('prévisualise, ajoute au déroulé et projette le fichier sélectionné sans le modifier', async () => {
    await open([original]); selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(stage.preview).toHaveBeenCalledWith(expect.objectContaining({ title: original.prompt, media: { src: original.src, type: 'image' } }), expect.objectContaining({ kind: 'image', src: original.src }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to service plan' }))
    await waitFor(() => expect(addToDeroule).toHaveBeenCalledWith(original.prompt, 'image', expect.objectContaining({ kind: 'image', src: original.src })))
    fireEvent.click(screen.getByRole('button', { name: 'Project' }))
    expect(stage.go).toHaveBeenCalledWith(expect.objectContaining({ kind: 'image', src: original.src }), expect.objectContaining({ title: original.prompt }))
    expect(api.ai.saveImage).not.toHaveBeenCalled()
  })

  it('traduit « le déroulé a changé » au lieu d’afficher le code interne quand l’ajout au déroulé est refusé', async () => {
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('service-changed'))
    await open([original]); selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Add to service plan' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The current service plan has changed. Reload it before editing its content.')
    expect(document.body.textContent).not.toContain('service-changed')
    expect(screen.queryByText('Error details')).not.toBeInTheDocument()
    expect(screen.queryByText('Unable to add to the service plan.')).not.toBeInTheDocument()
    expect(screen.queryByText('Visual added to service plan.')).not.toBeInTheDocument()
  })

  it('affiche le même message en français, toujours sans le code interne', async () => {
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('service-changed'))
    vi.mocked(api.ai.imageHistory).mockResolvedValue([original])
    render(<LangContext.Provider value="fr"><IAImagesScreen stage={stage} /></LangContext.Provider>)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Générer' })).toBeEnabled())
    selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter au déroulé' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Le déroulé courant a changé. Recharge-le avant de modifier son contenu.')
    expect(document.body.textContent).not.toContain('service-changed')
    expect(screen.queryByText('Détail de l’erreur')).not.toBeInTheDocument()
  })

  it('garde le message générique et le détail de l’erreur pour les autres échecs d’ajout au déroulé', async () => {
    vi.mocked(addToDeroule).mockRejectedValueOnce(new Error('disk full'))
    await open([original]); selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Add to service plan' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to add to the service plan.')
    expect(screen.queryByText(/The current service plan has changed/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Error details'))
    expect(screen.getByText('disk full')).toBeInTheDocument()
  })

  it('rend la cause du refus et recharge les variantes déjà enregistrées sans relancer le cloud', async () => {
    vi.mocked(api.ai.status).mockResolvedValue({ configured: true, imageModel: 'gpt-image', textModel: '', transcriptionModel: '', realtimeTranscriptionModel: '' })
    vi.mocked(api.ai.generateImages).mockRejectedValue(new Error("Error invoking remote method 'ai:generate-images': Error: quota exhausted <retry>"))
    await open()
    vi.mocked(api.ai.imageHistory).mockResolvedValue([original])
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the details before retrying.')
    fireEvent.click(screen.getByText('Error details'))
    expect(screen.getByText('quota exhausted <retry>')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /Lever du jour.*gpt-image/ })).toBeInTheDocument()
    expect(api.ai.generateImages).toHaveBeenCalledOnce()
  })

  it('enregistre exactement le PNG d’aperçu en copie et exige les droits du logo séparément', async () => {
    await open([original]); selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Text, logo and crop' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Text to display' }), { target: { value: 'Grâce & paix' } })
    fireEvent.click(screen.getByText('Logo', { selector: 'summary' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Logo image' }), { target: { value: '8' } })
    await waitFor(() => expect(composeImage).toHaveBeenCalledWith(expect.objectContaining({ source: 'data:image/png;base64,5', logoSource: 'data:image/png;base64,8', composition: expect.objectContaining({ text: 'Grâce & paix', logoMediaId: 8 }) })))
    expect(screen.getByRole('button', { name: 'Save a PNG copy' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'I have the required rights to use this logo.' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save a PNG copy' })).toBeEnabled())
    expect(screen.getByRole('img', { name: original.prompt })).toHaveAttribute('src', 'data:image/png;base64,exact-preview')
    fireEvent.click(screen.getByRole('button', { name: 'Save a PNG copy' }))
    await waitFor(() => expect(api.ai.saveImage).toHaveBeenCalledWith(expect.objectContaining({ pngDataUrl: 'data:image/png;base64,exact-preview', sourceId: 'original', rightsConfirmed: true, composition: expect.objectContaining({ logoMediaId: 8 }) })))
    expect(await screen.findByText('PNG copy saved. The original is preserved.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Lever du jour.*gpt-image/ })).toBeInTheDocument()
    expect(api.ai.generateImages).not.toHaveBeenCalled()
  })

  it('garde le texte et l’aperçu lors d’un échec de sauvegarde', async () => {
    vi.mocked(api.ai.saveImage).mockRejectedValueOnce(new Error('disk full'))
    await open([original]); selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Text, logo and crop' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Text to display' }), { target: { value: 'Bienvenue' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save a PNG copy' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Save a PNG copy' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save the copy. Your preview is preserved; retry.')
    fireEvent.click(screen.getByText('Error details'))
    expect(screen.getByText('disk full')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Text to display' })).toHaveValue('Bienvenue')
    expect(screen.getByRole('button', { name: 'Save a PNG copy' })).toBeEnabled()
  })

  it('annule un rendu périmé lorsque le texte est modifié pendant le calcul', async () => {
    let resolve!: (value: string) => void
    vi.mocked(composeImage).mockReturnValueOnce(new Promise((done) => { resolve = done }))
    await open([original]); selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Text, logo and crop' }))
    await waitFor(() => expect(composeImage).toHaveBeenCalledOnce())
    fireEvent.change(screen.getByRole('textbox', { name: 'Text to display' }), { target: { value: 'Version actuelle' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save a PNG copy' })).toBeEnabled())
    await act(async () => resolve('data:image/png;base64,obsolete'))
    expect(screen.getByRole('img', { name: original.prompt })).toHaveAttribute('src', 'data:image/png;base64,exact-preview')
  })

  it('archive uniquement après confirmation et conserve le visuel si l’API échoue', async () => {
    vi.mocked(api.ai.archiveImage).mockRejectedValueOnce(new Error('disk full'))
    await open([original]); selectOriginal()
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))
    const group = screen.getByRole('group', { name: 'Archive this visual' })
    expect(group).toHaveTextContent('Its file and media entry are kept for service plans that use it.')
    expect(api.ai.archiveImage).not.toHaveBeenCalled()
    fireEvent.click(within(group).getByRole('button', { name: 'Confirm archive' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to archive this visual. Retry.')
    expect(screen.getByRole('button', { name: /Lever du jour.*gpt-image/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm archive' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Lever du jour.*gpt-image/ })).not.toBeInTheDocument())
    expect(api.ai.archiveImage).toHaveBeenLastCalledWith('original')
  })
})
