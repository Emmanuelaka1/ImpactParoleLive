import { describe, it, expect, vi } from 'vitest'
import type { DerouleItem, ProjectionPayload } from '@shared/types'
import { projectDerouleItem, type Stage } from '@/operator/stage'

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
})
