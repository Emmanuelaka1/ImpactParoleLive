import { describe, it, expect } from 'vitest'
import { buildMockVisual, variantStyle, VISUAL_STYLES } from '@/lib/visuals'

describe('buildMockVisual', () => {
  it('produit une data-URL SVG contenant le style et le prompt', () => {
    const v = buildMockVisual({ prompt: 'Lumière du monde', style: 'Nature' })
    expect(v.src.startsWith('data:image/svg+xml,')).toBe(true)
    expect(decodeURIComponent(v.src)).toContain('Nature')
    expect(decodeURIComponent(v.src)).toContain('Lumi') // prompt rendu
    expect(v.style).toBe('Nature')
    expect(v.ratio).toBe('16:9')
  })
  it('respecte le ratio (dimensions)', () => {
    expect(decodeURIComponent(buildMockVisual({ prompt: 'x', style: 'Sobre', ratio: '9:16' }).src)).toContain("width='720' height='1280'")
    expect(decodeURIComponent(buildMockVisual({ prompt: 'x', style: 'Sobre', ratio: '1:1' }).src)).toContain("width='1000' height='1000'")
  })
  it('repli sur un style inconnu sans planter', () => {
    expect(() => buildMockVisual({ prompt: 'x', style: 'Inconnu' })).not.toThrow()
  })
  it('échappe le prompt (pas d’injection)', () => {
    expect(decodeURIComponent(buildMockVisual({ prompt: '<b>x</b>', style: 'Sobre' }).src)).toContain('&lt;b&gt;')
  })
  it('expose la liste des styles', () => {
    expect(VISUAL_STYLES).toContain('Calligraphie')
  })
})

describe('variantStyle', () => {
  it('garde le style choisi pour la première variante puis fait tourner la palette', () => {
    expect([0, 1, 2, 3].map((index) => variantStyle('Nature', index))).toEqual(['Nature', 'Abstrait', 'Calligraphie', 'Sobre'])
  })
  it('repart du premier style pour un style inconnu', () => {
    expect(variantStyle('Inconnu', 0)).toBe('Sobre')
    expect(variantStyle('Inconnu', 1)).toBe('Lumineux')
  })
  it('boucle au-delà du nombre de styles', () => {
    expect(variantStyle('Sobre', VISUAL_STYLES.length)).toBe('Sobre')
  })
})
