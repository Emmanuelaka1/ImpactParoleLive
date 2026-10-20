import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { DerouleItem, ProjectionPayload } from '@shared/types'

vi.mock('@/lib/api', () => ({ api: { projection: { setBackground: vi.fn() } } }))

import { api } from '@/lib/api'
import { previewDerouleItem, projectDerouleItem, slideFromPayload, type Stage } from '@/operator/stage'

const setBackground = api.projection.setBackground as ReturnType<typeof vi.fn>
beforeEach(() => vi.clearAllMocks())

function fakeStage(): { stage: Stage; go: ReturnType<typeof vi.fn> } {
  const go = vi.fn()
  const stage: Stage = { preview: vi.fn(), go, loadForEdit: vi.fn() }
  return { stage, go }
}

const item = (over: Partial<DerouleItem>): DerouleItem => ({ id: 1, order: 1, type: 'verse', label: 'L', ...over })

describe('projectDerouleItem', () => {
  it('rejoue un payload "verse" (référence + versets + emphase)', () => {
    const { stage, go } = fakeStage()
    const payload: ProjectionPayload = {
      kind: 'verse', text: 'Car Dieu…', reference: 'Jean 3:16',
      verses: [{ n: 16, text: 'Car Dieu…' }], emphasis: ['16:0'], emphasisColor: '#f00'
    }
    projectDerouleItem(item({ payload }), stage)
    expect(go).toHaveBeenCalledWith(payload, {
      title: 'Jean 3:16', text: 'Car Dieu…',
      verses: [{ n: 16, text: 'Car Dieu…' }], emphasis: ['16:0'], emphasisColor: '#f00'
    })
  })

  it('rejoue un payload "song" (titre + emphase)', () => {
    const { stage, go } = fakeStage()
    const payload: ProjectionPayload = { kind: 'song', text: 'Couplet 1', title: 'Grâce infinie', emphasis: ['0:1'] }
    projectDerouleItem(item({ type: 'song', payload }), stage)
    expect(go).toHaveBeenCalledWith(payload, { title: 'Grâce infinie', text: 'Couplet 1', emphasis: ['0:1'], emphasisColor: undefined })
  })

  it('payload "text" → utilise son texte', () => {
    const { stage, go } = fakeStage()
    const payload: ProjectionPayload = { kind: 'text', text: 'Annonce' }
    projectDerouleItem(item({ label: 'Annonces', payload }), stage)
    expect(go).toHaveBeenCalledWith(payload, { title: 'Annonces', text: 'Annonce' })
  })

  it('payload sans champ texte (image) → retombe sur le libellé', () => {
    const { stage, go } = fakeStage()
    const payload: ProjectionPayload = { kind: 'image', label: 'Fond' }
    projectDerouleItem(item({ type: 'image', label: 'Mon fond', payload }), stage)
    expect(go).toHaveBeenCalledWith(payload, { title: 'Mon fond', text: 'Mon fond' })
  })

  it('sans payload, type "black" → écran noir', () => {
    const { stage, go } = fakeStage()
    projectDerouleItem(item({ type: 'black', label: 'Noir', payload: undefined }), stage)
    expect(go).toHaveBeenCalledWith({ kind: 'black' }, { title: 'Écran noir', text: '' })
  })

  it('sans payload, autre type → texte du libellé', () => {
    const { stage, go } = fakeStage()
    projectDerouleItem(item({ type: 'announcement', label: 'Bienvenue', payload: undefined }), stage)
    expect(go).toHaveBeenCalledWith({ kind: 'text', text: 'Bienvenue' }, { title: 'Déroulé', text: 'Bienvenue' })
  })

  it('applique le fond propre à l’élément quand il en a un', () => {
    const { stage } = fakeStage()
    const bg = { src: 'media://m/2', mediaType: 'image' as const, scrim: 0.5 }
    projectDerouleItem(item({ background: bg, payload: { kind: 'text', text: 'x' } }), stage)
    expect(setBackground).toHaveBeenCalledWith(bg)
  })

  it('ne touche pas au fond global si l’élément n’a pas de fond', () => {
    const { stage } = fakeStage()
    projectDerouleItem(item({ payload: { kind: 'text', text: 'x' } }), stage)
    expect(setBackground).not.toHaveBeenCalled()
  })
})

describe('slideFromPayload', () => {
  it('reprend référence, versets et emphase d’un passage, et le libellé pour les autres contenus', () => {
    const verse: ProjectionPayload = { kind: 'verse', text: 'A', reference: 'Jean 3:16', verses: [{ n: 16, text: 'A' }], emphasis: ['16:0'], emphasisColor: '#0f0' }
    expect(slideFromPayload(verse, 'ignoré')).toEqual({ title: 'Jean 3:16', text: 'A', verses: [{ n: 16, text: 'A' }], emphasis: ['16:0'], emphasisColor: '#0f0' })
    expect(slideFromPayload({ kind: 'text', text: 'Annonce' }, '')).toEqual({ title: '', text: 'Annonce' })
    expect(slideFromPayload({ kind: 'black' }, 'Noir')).toEqual({ title: 'Noir', text: 'Noir' })
  })
})

describe('titres générés dans la langue de la régie', () => {
  it('utilise le traducteur fourni par le stage', () => {
    const go = vi.fn()
    const preview = vi.fn()
    const stage: Stage = { preview, go, loadForEdit: vi.fn(), t: (key) => ({ 'proj.black': 'Black screen', 'nav.deroule': 'Service plan' })[key] ?? key }
    projectDerouleItem(item({ type: 'black', payload: undefined }), stage)
    expect(go).toHaveBeenCalledWith({ kind: 'black' }, { title: 'Black screen', text: '' })
    previewDerouleItem(item({ type: 'announcement', label: 'Welcome', payload: undefined }), stage)
    expect(preview).toHaveBeenCalledWith({ title: 'Service plan', text: 'Welcome' }, { kind: 'text', text: 'Welcome' })
  })
})
