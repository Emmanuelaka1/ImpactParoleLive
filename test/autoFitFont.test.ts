// @vitest-environment jsdom
import { createElement } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { largestFittingStep, ProjectionMonitorFrame, SlideBox } from '@/operator/monitors'

/** Ancienne boucle de useAutoFitFont : de `max` à `min` par pas de 0,5 px, première taille qui tient. */
function linearFit(fits: (size: number) => boolean, max: number, min: number): number {
  for (let size = max; size >= min; size -= 0.5) if (fits(size)) return size
  return min
}

describe('recherche de la taille du texte des moniteurs', () => {
  const MAX = 16
  const MIN = 7
  const STEPS = (MAX - MIN) * 2

  it('trouve la même taille que l’ancienne boucle linéaire, pour tout seuil et tout point de départ', () => {
    let worst = 0
    // Seuil = plus grande taille qui tient ; MIN − 0,5 : rien ne tient.
    for (let threshold = MIN - 0.5; threshold <= MAX; threshold += 0.5) {
      const fitsSize = (size: number): boolean => size <= threshold
      const expected = linearFit(fitsSize, MAX, MIN)
      for (let start = 0; start <= STEPS; start++) {
        let calls = 0
        const step = largestFittingStep((s) => { calls++; return fitsSize(MIN + s / 2) }, STEPS, start)
        expect(MIN + step / 2, `seuil ${threshold}, départ ${start}`).toBe(expected)
        worst = Math.max(worst, calls)
      }
    }
    // Au pire 7 essais (donc 7 mises en page forcées), contre 19 pour l'ancienne boucle.
    expect(worst).toBeLessThanOrEqual(7)
  })

  it('ne fait que 2 essais quand la taille ne change pas, et 1 quand la plus grande tient', () => {
    for (let start = 0; start < STEPS; start++) {
      let calls = 0
      expect(largestFittingStep((s) => { calls++; return s <= start }, STEPS, start)).toBe(start)
      expect(calls, `départ ${start}`).toBeLessThanOrEqual(2)
    }
    let calls = 0
    expect(largestFittingStep(() => { calls++; return true }, STEPS, STEPS)).toBe(STEPS)
    expect(calls).toBe(1)
  })

  it('borne un point de départ hors de la grille', () => {
    expect(largestFittingStep((s) => s <= 4, STEPS, 99)).toBe(4)
    expect(largestFittingStep((s) => s <= 4, STEPS, -3)).toBe(4)
  })
})

describe('ajustement des moniteurs au redimensionnement', () => {
  const originals = ['clientHeight', 'clientWidth', 'scrollHeight', 'scrollWidth']
    .map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const)
  afterEach(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
    }
  })

  it('repart de la dernière taille trouvée : 2 lectures de la mise en page quand elle ne change pas', async () => {
    let reads = 0
    const stubs: Record<string, (this: HTMLElement) => number> = {
      clientHeight: function () { return this.classList.contains('slidebox-main') ? 60 : 0 },
      clientWidth: function () { return this.classList.contains('slidebox-main') ? 300 : 0 },
      scrollHeight: function () { reads++; return (Number.parseFloat(this.style.fontSize) || 16) * 6 },
      scrollWidth: function () { return 100 }
    }
    for (const [name, get] of Object.entries(stubs)) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get })

    const { container } = render(createElement(ProjectionMonitorFrame, null,
      createElement(SlideBox, { slide: { title: 'Jean 3:16', text: 'Car Dieu a tant aimé le monde' } })))
    const text = container.querySelector('.big.autofit') as HTMLElement
    // (60 − 2 + 1) / 6 lignes : 9,5 px au pas de 0,5 px, comme l'ancienne boucle.
    await waitFor(() => expect(text.style.fontSize).toBe('9.5px'))

    // L'ancienne boucle repartait de 16 px : 14 lectures (donc 14 mises en page forcées) à chaque fois.
    reads = 0
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    })
    expect(text.style.fontSize).toBe('9.5px')
    expect(reads).toBe(2)
  })
})
