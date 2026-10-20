// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOutputTextFit } from '@/lib/useOutputTextFit'

interface Geometry {
  width: number
  height: number
  titleHeight: number
  lines: number
  characters: number
  fontScale: number
}

const resizeObservers: Array<{ callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = []
let fonts: EventTarget & { ready: Promise<void> }
let finishFonts: () => void

function Harness({ geometry, enabled = true, content = 'Une strophe', maxFontSize }: {
  geometry: Geometry
  enabled?: boolean
  content?: string
  maxFontSize?: number
}) {
  const { frameRef, textRef, titleRef } = useOutputTextFit({ enabled, content, maxFontSize })
  // jsdom has no layout engine. These dimensions model a fixed output slot,
  // a title, and text metrics which can change when the font loads.
  return <div ref={(node) => {
    frameRef.current = node
    if (node) Object.defineProperties(node, {
      clientWidth: { configurable: true, get: () => geometry.width },
      clientHeight: { configurable: true, get: () => geometry.height }
    })
  }} style={{ padding: '20px' }}>
    <div data-testid="text" ref={(node) => {
      textRef.current = node
      if (node) Object.defineProperties(node, {
        scrollWidth: { configurable: true, get: () => geometry.characters * (Number.parseFloat(node.style.fontSize) || 60) * 0.5 * geometry.fontScale },
        scrollHeight: { configurable: true, get: () => geometry.lines * (Number.parseFloat(node.style.fontSize) || 60) * 1.4 * geometry.fontScale }
      })
    }}>{content}</div>
    <div ref={(node) => {
      titleRef.current = node
      if (node) node.getBoundingClientRect = () => ({ height: geometry.titleHeight } as DOMRect)
    }} style={{ marginTop: 20 }}>Un titre sur plusieurs lignes</div>
  </div>
}

function triggerResize(): void {
  act(() => {
    for (const observer of resizeObservers) observer.callback([], {} as ResizeObserver)
    vi.runOnlyPendingTimers()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  resizeObservers.length = 0
  vi.stubGlobal('ResizeObserver', class {
    disconnect = vi.fn()
    observe = vi.fn()
    constructor(callback: ResizeObserverCallback) {
      resizeObservers.push({ callback, disconnect: this.disconnect })
    }
  })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  fonts = Object.assign(new EventTarget(), { ready: new Promise<void>((resolve) => { finishFonts = resolve }) })
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (document as unknown as { fonts?: unknown }).fonts
  document.documentElement.removeAttribute('data-theme')
})

const geometry = (overrides: Partial<Geometry> = {}): Geometry => ({
  width: 1000, height: 600, titleHeight: 40, lines: 6, characters: 20, fontScale: 1, ...overrides
})

describe('useOutputTextFit', () => {
  it('réserve le titre et les marges avant de réduire une strophe haute', () => {
    const measured = geometry({ height: 420, titleHeight: 70 })
    const { getByTestId } = render(<Harness geometry={measured} maxFontSize={64} />)
    const text = getByTestId('text')
    const size = Number.parseFloat(text.style.fontSize)
    expect(size).toBeGreaterThan(30)
    expect(size).toBeLessThan(64)
    expect(text.scrollHeight + 40 + measured.titleHeight + 20).toBeLessThanOrEqual(measured.height + 1)
  })

  it('réduit aussi un texte large quand sa hauteur seule tiendrait', () => {
    const measured = geometry({ width: 640, height: 1000, lines: 1, characters: 40 })
    const { getByTestId } = render(<Harness geometry={measured} maxFontSize={64} />)
    const text = getByTestId('text')
    expect(text.scrollWidth).toBeLessThanOrEqual(measured.width - 40 + 1)
    expect(Number.parseFloat(text.style.fontSize)).toBeGreaterThanOrEqual(28)
  })

  it('réagrandit le texte après le retrait du bandeau minuteur ou un agrandissement', () => {
    const measured = geometry({ height: 350 })
    const { getByTestId } = render(<Harness geometry={measured} maxFontSize={64} />)
    const text = getByTestId('text')
    const small = Number.parseFloat(text.style.fontSize)
    measured.height = 900
    triggerResize()
    expect(Number.parseFloat(text.style.fontSize)).toBeGreaterThan(small)
    expect(text.style.fontSize).toBe('64px')
  })

  it('retrouve la taille préférée CSS au lieu de conserver le dernier ajustement', () => {
    const measured = geometry({ height: 350 })
    const { getByTestId } = render(<Harness geometry={measured} />)
    const text = getByTestId('text')
    expect(Number.parseFloat(text.style.fontSize)).toBeLessThan(60)
    measured.height = 900
    act(() => {
      window.dispatchEvent(new Event('resize'))
      vi.runOnlyPendingTimers()
    })
    expect(text.style.fontSize).toBe('60px')
  })

  it('recalcule après chargement des polices, puis après changement de thème', async () => {
    const measured = geometry({ height: 700 })
    const { getByTestId } = render(<Harness geometry={measured} maxFontSize={64} />)
    const text = getByTestId('text')
    const original = Number.parseFloat(text.style.fontSize)
    measured.fontScale = 1.5
    await act(async () => { finishFonts(); await Promise.resolve() })
    act(() => { vi.runOnlyPendingTimers() })
    expect(Number.parseFloat(text.style.fontSize)).toBeLessThan(original)
    expect(text.scrollHeight + 100).toBeLessThanOrEqual(measured.height + 1)

    measured.fontScale = 1
    await act(async () => { document.documentElement.dataset.theme = 'Sanctuary'; await Promise.resolve() })
    act(() => { vi.runOnlyPendingTimers() })
    expect(Number.parseFloat(text.style.fontSize)).toBe(original)

    measured.fontScale = 1.3
    act(() => {
      fonts.dispatchEvent(new Event('loadingdone'))
      vi.runOnlyPendingTimers()
    })
    expect(Number.parseFloat(text.style.fontSize)).toBeLessThan(original)
  })

  it('attend une zone visible et recalcule à réception du contenu suivant', () => {
    const measured = geometry({ width: 0 })
    const view = render(<Harness geometry={measured} maxFontSize={64} />)
    const text = view.getByTestId('text')
    expect(text.style.fontSize).toBe('')
    measured.width = 1000
    triggerResize()
    expect(text.style.fontSize).not.toBe('')
    measured.lines = 2
    view.rerender(<Harness geometry={measured} maxFontSize={64} content="Une courte strophe" />)
    expect(text.style.fontSize).toBe('64px')
  })

  it('annule les recalculs différés et les observateurs en quittant un contenu texte', async () => {
    const measured = geometry()
    const view = render(<Harness geometry={measured} maxFontSize={64} />)
    const text = view.getByTestId('text')
    const size = text.style.fontSize
    act(() => { window.dispatchEvent(new Event('resize')) })
    view.rerender(<Harness geometry={measured} maxFontSize={64} enabled={false} />)
    measured.fontScale = 2
    await act(async () => { finishFonts(); await Promise.resolve() })
    act(() => { vi.runOnlyPendingTimers() })
    expect(text.style.fontSize).toBe(size)
    expect(resizeObservers[0].disconnect).toHaveBeenCalledOnce()
  })
})
