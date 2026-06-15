import { describe, it, expect } from 'vitest'
import { buildMockVisual, VISUAL_STYLES } from '@/lib/visuals'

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
