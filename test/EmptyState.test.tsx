// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import EmptyState from '@/operator/EmptyState'

describe('EmptyState', () => {
  it('présente un message guidant et une action contextuelle', () => {
    const onAction = vi.fn()
    render(
      <EmptyState icon="ti-photo" title="Aucun média" description="Importe un fichier pour commencer." fill>
        <button onClick={onAction}>Importer</button>
      </EmptyState>
    )

    expect(screen.getByRole('status')).toHaveClass('fill')
    expect(screen.getByText('Aucun média')).toBeInTheDocument()
    expect(screen.getByText('Importe un fichier pour commencer.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Importer' }))
    expect(onAction).toHaveBeenCalledTimes(1)
  })
})
