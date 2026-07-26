// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import CaptationScreen from '@/operator/screens/CaptationScreen'

describe('CaptationScreen', () => {
  it('signale proprement un microphone indisponible', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(new Error('permission refusée')) }
    })

    render(<CaptationScreen />)
    expect(screen.getByText('Prêt à enregistrer')).toBeInTheDocument()
    expect(screen.getByText('Aucune prise enregistrée')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))

    await waitFor(() => expect(screen.getByText(/Micro indisponible/)).toBeInTheDocument())
    expect(screen.getByText('00:00')).toBeInTheDocument()
  })
})
