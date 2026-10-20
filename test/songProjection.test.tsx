// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stage } from '@/operator/stage'

const fixture = vi.hoisted(() => ({
  title: 'Chant long — Strophe 1',
  text: Array.from({ length: 13 }, (_, i) => `Parole${i + 1}`).join('\n'),
  refrain: 'Un refrain court'
}))

vi.mock('@/operator/screens/BibleScreen', () => ({
  default: ({ stage }: { stage: Stage }) => {
    const source = { title: fixture.title, text: fixture.text }
    const nav = { idx: 0, items: [source, { title: 'Chant long — Refrain', text: fixture.refrain }] }
    return <>
      <button onClick={() => stage.go({ kind: 'song', ...source }, source, nav)}>Chant entier</button>
      <button onClick={() => stage.go({ kind: 'song', ...source }, source)}>Strophe du déroulé</button>
      <button onClick={() => stage.preview(source, { kind: 'song', ...source }, nav)}>Préparer le chant</button>
      <button onClick={() => stage.preview({ title: 'Autre', text: 'Autres paroles' }, { kind: 'song', title: 'Autre', text: 'Autres paroles' })}>Préparer autre chose</button>
      <button onClick={() => stage.loadForEdit({ kind: 'song', ...source }, 41)}>Modifier le chant du déroulé</button>
      <button onClick={() => stage.loadForEdit({ kind: 'song', ...source }, 42)}>Modifier un doublon du déroulé</button>
    </>
  }
}))

import App from '@/operator/App'
import { api } from '@/lib/api'

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function start() {
  const show = vi.spyOn(api.projection, 'show').mockResolvedValue(undefined)
  const pastor = vi.spyOn(api.returnScreen, 'setContent').mockResolvedValue(undefined)
  await act(async () => { render(<App />) })
  return { show, pastor }
}

describe('longues strophes dans la régie', () => {
  it('avance par pages puis rejoint le refrain et permet de revenir sans perdre de paroles', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Chant entier' }))
    const received = [show.mock.calls.at(-1)![0]]
    expect(received[0]).toMatchObject({ kind: 'song', title: `${fixture.title} · 1/3` })
    expect(screen.getByRole('button', { name: 'Page précédente', exact: true })).toBeDisabled()
    for (let i = 0; i < 3; i++) {
      fireEvent.keyDown(window, { key: 'PageDown' })
      received.push(show.mock.calls.at(-1)![0])
    }
    expect(received.map((p) => 'text' in p ? p.text : '').join('\n').match(/\S+/g))
      .toEqual(`${fixture.text}\n${fixture.refrain}`.match(/\S+/g))
    expect(screen.getByRole('button', { name: 'Page suivante', exact: true })).toBeDisabled()
    fireEvent.keyDown(window, { key: 'PageUp' })
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 3/3`, text: 'Parole13' })
  })

  it('pagine aussi une strophe rejouée seule depuis le déroulé', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Strophe du déroulé' }))
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 2/3` })
    expect(show.mock.calls.at(-1)![0]).toHaveProperty('text', expect.stringContaining('Parole7'))
  })

  it('prépare une autre strophe sans remplacer le navigateur du chant en direct', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Chant entier' }))
    show.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer autre chose' }))
    expect(show).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 2/3` })
  })

  it('feuillette un aperçu sans projeter et envoie seulement la page choisie au pasteur', async () => {
    const { show, pastor } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer le chant' }))
    fireEvent.click(screen.getByTitle("Page suivante de l'aperçu"))
    expect(show).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Écran pasteur', exact: true }))
    expect(pastor.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 2/3` })
    expect(show).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: "Projeter l'aperçu", exact: true }))
    expect(show.mock.calls.at(-1)![0]).toEqual(pastor.mock.calls.at(-1)![0])
  })

  it('conserve une emphase posée sur la deuxième page après aller-retour', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer le chant' }))
    fireEvent.click(screen.getByTitle("Page suivante de l'aperçu"))
    fireEvent.click(screen.getByRole('button', { name: 'Mettre en valeur' }))
    const preview = document.querySelector('.monitor-assembly .monitor-preview') as HTMLElement
    fireEvent.click(within(preview).getByRole('button', { name: /Parole7/ }))
    fireEvent.click(screen.getByRole('button', { name: "Projeter l'aperçu", exact: true }))
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ emphasis: ['0:0'] })
    fireEvent.keyDown(window, { key: 'PageUp' })
    expect(show.mock.calls.at(-1)![0]).toHaveProperty('emphasis', undefined)
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ emphasis: ['0:0'] })
    expect(within(preview).getByRole('button', { name: /Parole7/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('ajoute le texte entier au déroulé depuis un aperçu paginé', async () => {
    await start()
    const save = vi.spyOn(api.deroule, 'save').mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Préparer le chant' }))
    fireEvent.click(screen.getByTitle("Page suivante de l'aperçu"))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '+ Déroulé' })) })
    expect(save).toHaveBeenCalled()
    const args = save.mock.calls.at(-1)!
    expect(JSON.stringify(args)).toContain(JSON.stringify(fixture.text).slice(1, -1))
    expect(JSON.stringify(args)).not.toContain(`${fixture.title} · 2/3`)
  })

  it('garde les pages du chant après réaffichage depuis l’écran Projection', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Chant entier' }))
    fireEvent.keyDown(window, { key: 'PageDown' })
    fireEvent.click(screen.getByRole('button', { name: 'Projection', exact: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'Projeter ce texte' }, { timeout: 5000 }))
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 2/3` })
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 3/3` })
  }, 15_000)

  it('ne change pas la page de paroles préparée quand le nombre de versets par page change', async () => {
    const { show } = await start()
    fireEvent.click(screen.getByRole('button', { name: 'Préparer le chant' }))
    fireEvent.click(screen.getByTitle("Page suivante de l'aperçu"))
    fireEvent.change(screen.getByLabelText('Versets par page'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: "Projeter l'aperçu", exact: true }))
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 2/3` })
  })

  it('met à jour le même élément entier après projection et navigation de son emphase', async () => {
    const { show } = await start()
    vi.spyOn(api.deroule, 'document').mockResolvedValue({
      id: 3, title: 'Culte', date: '2026-10-20',
      items: [{
        id: 41, order: 1, type: 'song', label: fixture.title,
        payload: { kind: 'song', title: fixture.title, text: fixture.text }
      }]
    })
    const save = vi.spyOn(api.deroule, 'save').mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le chant du déroulé' }))
    fireEvent.click(screen.getByTitle("Page suivante de l'aperçu"))
    const preview = document.querySelector('.monitor-assembly .monitor-preview') as HTMLElement
    fireEvent.click(within(preview).getByRole('button', { name: /Parole7/ }))
    fireEvent.click(screen.getByRole('button', { name: "Projeter l'aperçu", exact: true }))
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ title: `${fixture.title} · 2/3`, emphasis: ['0:0'] })
    expect(screen.getByRole('button', { name: 'Mettre à jour', exact: true })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'PageDown' })
    fireEvent.keyDown(window, { key: 'PageUp' })
    expect(within(preview).getByRole('button', { name: /Parole7/ })).toHaveAttribute('aria-pressed', 'true')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour', exact: true })) })
    expect(save).toHaveBeenCalledWith([expect.objectContaining({
      id: 41,
      payload: expect.objectContaining({ kind: 'song', title: fixture.title, text: fixture.text, emphasis: ['0:12'] })
    })], 3)
  })

  it('abandonne le lien d’édition en préparant une autre source puis en revenant aux pages live', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le chant du déroulé' }))
    fireEvent.click(screen.getByRole('button', { name: "Projeter l'aperçu", exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Préparer autre chose' }))
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(screen.queryByRole('button', { name: 'Mettre à jour', exact: true })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Déroulé' })).toBeInTheDocument()
  })

  it('ne transfère pas l’ID d’un doublon en édition au chant déjà projeté', async () => {
    await start()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le chant du déroulé' }))
    fireEvent.click(screen.getByRole('button', { name: "Projeter l'aperçu", exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Modifier un doublon du déroulé' }))
    expect(screen.getByRole('button', { name: 'Mettre à jour', exact: true })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'PageDown' })
    expect(screen.queryByRole('button', { name: 'Mettre à jour', exact: true })).not.toBeInTheDocument()
  })
})
