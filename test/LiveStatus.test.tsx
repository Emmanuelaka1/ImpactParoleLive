// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import { LiveStatus, useSettled } from '@/operator/LiveStatus'
import { recordAnnouncements } from './liveRegion'

describe('LiveStatus', () => {
  it('reste montée à vide, hors du flux, puis reprend la classe et le titre de son message', () => {
    const view = render(<LiveStatus as="span" className="flashline" title="Détail">{false}</LiveStatus>)
    const region = screen.getByRole('status')
    expect(region.tagName).toBe('SPAN')
    expect(region).toBeEmptyDOMElement()
    expect(region).toHaveClass('sr-only')
    expect(region).not.toHaveClass('flashline')
    expect(region).not.toHaveAttribute('title')

    view.rerender(<LiveStatus as="span" className="flashline" title="Détail"><i aria-hidden="true" /> Enregistré</LiveStatus>)
    // Même nœud : seul son contenu a changé, ce que les lecteurs d'écran annoncent.
    expect(screen.getByRole('status')).toBe(region)
    expect(region).toHaveClass('flashline')
    expect(region).not.toHaveClass('sr-only')
    expect(region).toHaveAttribute('title', 'Détail')
    expect(region).toHaveTextContent('Enregistré')
  })

  it.each([[undefined], [null], [false], ['']])('traite %j comme une région vide', (empty) => {
    render(<LiveStatus className="hintline">{empty}</LiveStatus>)
    expect(screen.getByRole('status')).toHaveClass('sr-only')
    expect(screen.getByRole('status').tagName).toBe('DIV')
  })

  it('annonce chaque nouveau message, et le même message après un passage à vide', async () => {
    const view = render(<LiveStatus className="flashline">{''}</LiveStatus>)
    const { announcements, stop } = recordAnnouncements(screen.getByRole('status'))
    try {
      for (const message of ['Ajouté', '', 'Ajouté', 'Supprimé']) {
        // act asynchrone : l'observateur de mutations voit chaque étape.
        await act(async () => { view.rerender(<LiveStatus className="flashline">{message}</LiveStatus>) })
      }
      expect(announcements).toEqual(['Ajouté', 'Ajouté', 'Supprimé'])
    } finally {
      stop()
    }
  })
})

describe('useSettled', () => {
  it('ne retient une valeur qu’une fois stable pendant le délai', () => {
    vi.useFakeTimers()
    try {
      const { result, rerender } = renderHook(({ value }) => useSettled(value, 500), { initialProps: { value: '3 / 3' } })
      expect(result.current).toBe('3 / 3')
      rerender({ value: '2 / 3' })
      act(() => { vi.advanceTimersByTime(300) })
      rerender({ value: '1 / 3' })
      act(() => { vi.advanceTimersByTime(300) })
      expect(result.current).toBe('3 / 3')
      act(() => { vi.advanceTimersByTime(200) })
      expect(result.current).toBe('1 / 3')
    } finally {
      vi.useRealTimers()
    }
  })
})
