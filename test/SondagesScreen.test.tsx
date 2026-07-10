// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SondagesScreen from '@/operator/screens/SondagesScreen'
import type { Stage } from '@/operator/stage'

const stage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })

describe('SondagesScreen', () => {
  beforeEach(() => vi.clearAllMocks())

  it('comptabilise les votes sans jamais passer sous zéro', () => {
    render(<SondagesScreen stage={stage()} />)

    const decrement = screen.getAllByRole('button', { name: '-1' })[0]
    const increment = screen.getAllByRole('button', { name: '+1' })[0]
    fireEvent.click(decrement)
    expect(screen.getAllByText('0', { exact: true }).length).toBeGreaterThan(0)

    fireEvent.click(increment)
    fireEvent.click(increment)
    expect(screen.getByText('100%', { exact: true })).toBeInTheDocument()
    expect(screen.getByText(/Total votes/).textContent).toContain('2')
  })

  it('projette la question éditée et les pourcentages calculés', () => {
    const fakeStage = stage()
    render(<SondagesScreen stage={fakeStage} />)

    const question = screen.getByPlaceholderText(/Question/)
    fireEvent.change(question, { target: { value: 'Quel thème approfondir ?' } })
    fireEvent.click(screen.getAllByRole('button', { name: '+1' })[1])
    fireEvent.click(screen.getByRole('button', { name: 'Projeter les résultats' }))

    expect(fakeStage.go).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'poll',
        question: 'Quel thème approfondir ?',
        total: 1,
        options: expect.arrayContaining([expect.objectContaining({ label: 'Option B', pct: 100 })])
      }),
      expect.objectContaining({ title: 'Quel thème approfondir ?', text: expect.stringContaining('Option B') })
    )
  })

  it('ajoute puis supprime un sondage', () => {
    render(<SondagesScreen stage={stage()} />)

    fireEvent.click(screen.getByRole('button', { name: /Nouveau sondage/ }))
    expect(screen.getAllByText('Nouvelle question ?')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer' }).at(-1)!)
    expect(screen.getAllByText('Nouvelle question ?')).toHaveLength(1)
  })
})
