import { describe, it, expect } from 'vitest'
import { resolveTheme, THEMES } from '@/lib/theme'

describe('resolveTheme', () => {
  it('renvoie les variables du thème demandé', () => {
    expect(resolveTheme('Aurora')['--accent']).toBe('#8b5cf6')
    expect(resolveTheme('Daylight')['--bg']).toBe('#f4f6fb')
    expect(resolveTheme('Studio Vert')['--accent']).toBe('#2ed6ad')
    expect(resolveTheme('Contraste')['--danger']).toBe('#ff5b52')
  })
  it('retombe sur Studio pour un thème inconnu ou absent', () => {
    expect(resolveTheme('Inexistant')).toBe(THEMES.Studio)
    expect(resolveTheme(undefined)).toBe(THEMES.Studio)
  })
})

describe('THEMES', () => {
  it('chaque thème définit les mêmes clés de variables', () => {
    const keys = Object.keys(THEMES.Studio).sort()
    for (const [name, vars] of Object.entries(THEMES)) {
      expect(Object.keys(vars).sort(), `clés du thème ${name}`).toEqual(keys)
    }
  })
})
