// @vitest-environment jsdom
import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { deferredScreen } from '../src/renderer/src/operator/DeferredScreen'
import { LangContext } from '../src/renderer/src/lib/i18n'

describe('secondary screen loading', () => {
  it('loads on selection, preserves sibling controls and reuses a resolved module', async () => {
    let finish!: (module: { default: (props: { title: string }) => JSX.Element }) => void
    const load = vi.fn(() => new Promise<{ default: (props: { title: string }) => JSX.Element }>((resolve) => { finish = resolve }))
    const Deferred = deferredScreen(load)
    expect(load).not.toHaveBeenCalled()

    function Operator(): JSX.Element {
      const [show, setShow] = useState(false)
      const [count, setCount] = useState(0)
      return <><button onClick={() => setShow(!show)}>Ouvrir</button><button onClick={() => setCount(count + 1)}>Direct {count}</button>{show && <Deferred title="Écran prêt" />}</>
    }
    render(<Operator />)
    expect(load).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Ouvrir'))
    expect(load).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Chargement de l’écran…')
    fireEvent.click(screen.getByText('Direct 0'))
    expect(screen.getByText('Direct 1')).toBeInTheDocument()
    await act(async () => { finish({ default: ({ title }) => <h2>{title}</h2> }) })
    expect(screen.getByText('Écran prêt')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Ouvrir'))
    fireEvent.click(screen.getByText('Ouvrir'))
    expect(screen.getByText('Écran prêt')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('ne re-rend l’écran chargé que si ses props changent (coquille mémoïsée)', async () => {
    let renders = 0
    const Deferred = deferredScreen(async () => ({
      default: ({ title }: { title: string }) => { renders++; return <h2>{title}</h2> }
    }))
    function Operator(): JSX.Element {
      const [count, setCount] = useState(0)
      const [title, setTitle] = useState('Chants')
      return (
        <>
          <button onClick={() => setCount(count + 1)}>Direct {count}</button>
          <button onClick={() => setTitle('Chants (2)')}>Renommer</button>
          <Deferred title={title} />
        </>
      )
    }
    render(<Operator />)
    expect(await screen.findByText('Chants')).toBeInTheDocument()
    const loaded = renders
    for (let i = 0; i < 10; i++) fireEvent.click(screen.getByText(`Direct ${i}`))
    expect(renders).toBe(loaded)
    fireEvent.click(screen.getByText('Renommer'))
    expect(screen.getByText('Chants (2)')).toBeInTheDocument()
    expect(renders).toBe(loaded + 1)
  })

  it('retries a failed import without resetting the surrounding operator state', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const load = vi.fn()
        .mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'))
        .mockResolvedValueOnce({ default: () => <h2>Visuels</h2> })
      const Deferred = deferredScreen(load)
      function Operator(): JSX.Element {
        const [value, setValue] = useState('')
        return <><input aria-label="Texte conservé" value={value} onChange={(event) => setValue(event.target.value)} /><Deferred /></>
      }
      render(<LangContext.Provider value="en"><Operator /></LangContext.Provider>)
      fireEvent.change(screen.getByLabelText('Texte conservé'), { target: { value: 'Live notes' } })
      expect(await screen.findByRole('alert')).toHaveTextContent('Unable to open this screen')
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      expect(await screen.findByText('Visuels')).toBeInTheDocument()
      expect(screen.getByLabelText('Texte conservé')).toHaveValue('Live notes')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(load).toHaveBeenCalledTimes(2)
    } finally {
      errorLog.mockRestore()
    }
  })
})
