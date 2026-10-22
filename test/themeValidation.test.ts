import { describe, expect, it } from 'vitest'
import { customThemes, themePayload, themeVars } from '../src/main/ipc/themeValidation'

describe('validation des thèmes', () => {
  it('accepte des variables de thème ordinaires et en renvoie une copie', () => {
    const vars = { '--accent': '#3d8bff', '--p-font': "'Archivo Variable', system-ui, sans-serif", '--p-shadow': '0 2px 18px rgba(0,0,0,.6)' }
    const checked = themeVars(vars, 'Thème')
    expect(checked).toEqual(vars)
    expect(checked).not.toBe(vars)
  })

  it.each([
    [{ accent: '#fff' }, 'nom de variable CSS'],
    [{ '--Accent': '#fff' }, 'nom de variable CSS'],
    [{ '--bg': 'red; color: blue' }, 'valeur CSS simple'],
    [{ '--bg': 'url(https://exemple.test/x.png)' }, 'valeur CSS simple'],
    [{ '--bg': '}' }, 'valeur CSS simple'],
    [{ '--bg': 12 }, 'Thème, variable « --bg »']
  ])('refuse %j', (vars, message) => {
    expect(() => themeVars(vars, 'Thème')).toThrow(message)
  })

  it('valide la liste des thèmes de l’utilisateur et leur fond d’origine', () => {
    const themes = [{ id: 'a1', name: 'Bordeaux', base: 'Studio', vars: { '--accent': '#c2185b' }, source: { mediaId: 3, title: 'Bordeaux Lueur' } }]
    expect(customThemes(themes, 'Thèmes')).toEqual(themes)
    expect(() => customThemes([{ id: '', name: 'X', base: 'Studio', vars: {} }], 'Thèmes')).toThrow('Thèmes')
    expect(() => customThemes([{ id: 'a', name: 'X', base: 'Studio', vars: {}, source: { mediaId: 0, title: '' } }], 'Thèmes')).toThrow('Thèmes')
  })

  it('refuse deux thèmes de l’utilisateur au même identifiant', () => {
    const theme = { id: 'a1', name: 'Bordeaux', base: 'Studio', vars: {} }
    expect(() => customThemes([theme, { ...theme, name: 'Copie' }], 'Thèmes')).toThrow('identifiant unique attendu')
  })

  it('valide le thème relayé aux sorties', () => {
    expect(themePayload({ name: 'custom:a1', vars: { '--bg': '#000' } }, 'Thème')).toEqual({ name: 'custom:a1', vars: { '--bg': '#000' } })
    expect(() => themePayload('Studio', 'Thème')).toThrow('Thème')
  })
})
