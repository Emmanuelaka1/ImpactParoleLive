// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { applyStoredTheme, applyTheme, isLightTheme, resolveTheme, storedTheme, THEME_STORAGE_KEY, THEMES } from '@/lib/theme'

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

  it('la police de projection vise la face embarquée par @fontsource-variable', () => {
    // Le paquet déclare « Archivo Variable » : « Archivo » seul retombait sur la police système.
    for (const [name, vars] of Object.entries(THEMES)) {
      if (name === 'Sanctuary') continue
      expect(vars['--p-font'], `police du thème ${name}`).toMatch(/^'Archivo Variable', /)
    }
    expect(THEMES.Sanctuary['--p-font']).toMatch(/^Georgia/)
  })
})

// Ratio de contraste WCAG entre deux couleurs hexadécimales.
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
// color-mix(in srgb, a p, b) : interpolation des composantes sRGB.
const mix = (a: string, b: string, p: number): string => '#' + [1, 3, 5]
  .map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, '0'))
  .join('')

describe('jetons de contraste', () => {
  it('les textes secondaires et accent2 des thèmes clairs passent AA sur leurs fonds', () => {
    for (const name of ['Daylight', 'Brume']) {
      const v = THEMES[name]
      for (const token of ['--muted', '--hint', '--accent2', '--warn', '--danger', '--pastor', '--highlight']) {
        for (const bg of ['--bg', '--bg2']) {
          expect(contrast(v[token], v[bg]), `${name} ${token} sur ${bg}`).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  it('« Mettre en valeur » actif reste lisible sur sa propre teinte de 14 % (thèmes clairs)', () => {
    // .hlbtn.on : texte --highlight sur color-mix(--highlight 14 %, transparent) posé sur --bg.
    for (const name of ['Daylight', 'Brume']) {
      const v = THEMES[name]
      expect(contrast(v['--highlight'], mix(v['--highlight'], v['--bg'], 0.14)), `${name} .hlbtn.on`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("le badge d'alerte du minuteur atteint 4,5:1 sur sa teinte dans chaque thème", () => {
    // .timer-alert-badge : encre --warn / --danger rapprochée de --txt (84 %) sur une teinte de 10 % posée sur --bg2.
    for (const [name, v] of Object.entries(THEMES)) {
      for (const token of ['--warn', '--danger']) {
        const bg = mix(v[token], v['--bg2'], 0.1)
        expect(contrast(mix(v[token], v['--txt'], 0.84), bg), `${name} ${token}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it("l'encre posée sur --danger (bouton d'arrêt) atteint 4,5:1 dans chaque thème", () => {
    for (const [name, v] of Object.entries(THEMES)) {
      expect(contrast(v['--danger-ink'], v['--danger']), `danger-ink ${name}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('les jetons de projection restent lisibles sur le fond --slide des sorties', () => {
    for (const [name, v] of Object.entries(THEMES)) {
      if (name === 'Contraste' || name === 'Studio Vert') continue // --slide coloré : valeurs historiques conservées
      for (const token of ['--p-accent', '--p-warn', '--p-danger']) {
        expect(contrast(v[token], v['--slide']), `${name} ${token}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('applyTheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.documentElement.removeAttribute('style')
    document.documentElement.className = ''
  })

  it('pose les variables, data-theme et le schéma de couleurs des contrôles natifs', () => {
    applyTheme('Brume')
    const root = document.documentElement
    expect(root.dataset.theme).toBe('Brume')
    expect(root.style.getPropertyValue('--color-scheme')).toBe('light')
    expect(root.style.getPropertyValue('--danger-ink')).toBe('#ffffff')
    expect(isLightTheme('Brume')).toBe(true)
    expect(isLightTheme('Studio')).toBe(false)
  })

  it('suspend les transitions pendant un rendu puis les rétablit', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
    applyTheme('Daylight')
    const root = document.documentElement
    expect(root.classList.contains('theme-switching')).toBe(true)
    frames.shift()?.(0)
    expect(root.classList.contains('theme-switching')).toBe(true)
    frames.shift()?.(16)
    expect(root.classList.contains('theme-switching')).toBe(false)
  })

  it('rétablit immédiatement sans requestAnimationFrame', () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    applyTheme('Studio')
    expect(document.documentElement.classList.contains('theme-switching')).toBe(false)
  })
})

describe('thème mémorisé (démarrage sans flash Studio)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
    document.documentElement.removeAttribute('style')
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.className = ''
  })

  it('mémorise le dernier thème appliqué, Studio pour un nom inconnu', () => {
    applyTheme('Daylight')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('Daylight')
    expect(storedTheme()).toBe('Daylight')
    applyTheme('Inexistant')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('Studio')
  })

  it('ignore un thème mémorisé inconnu ou hérité d’Object', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'constructor')
    expect(storedTheme()).toBeNull()
    window.localStorage.setItem(THEME_STORAGE_KEY, 'Thème supprimé')
    expect(storedTheme()).toBeNull()
  })

  it('applique avant le premier rendu le thème mémorisé, sinon Studio', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'Contraste')
    expect(applyStoredTheme()).toBe('Contraste')
    expect(document.documentElement.dataset.theme).toBe('Contraste')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe(THEMES.Contraste['--accent'])

    window.localStorage.clear()
    expect(applyStoredTheme()).toBe('Studio')
    expect(document.documentElement.dataset.theme).toBe('Studio')
  })

  it('reste utilisable quand le stockage local est bloqué', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('QuotaExceededError') }
    })
    expect(storedTheme()).toBeNull()
    expect(applyStoredTheme()).toBe('Studio')
    expect(() => applyTheme('Brume')).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('Brume')
  })
})
