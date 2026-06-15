import { describe, it, expect } from 'vitest'
import { translate, toLang, DICT } from '@/lib/i18n'

describe('translate', () => {
  it('renvoie le libellé dans la bonne langue', () => {
    expect(translate('fr', 'nav.chants')).toBe('Chants')
    expect(translate('en', 'nav.chants')).toBe('Songs')
    expect(translate('en', 'nav.deroule')).toBe('Service plan')
  })
  it('retombe sur la clé brute si absente', () => {
    expect(translate('fr', 'clé.inexistante')).toBe('clé.inexistante')
  })
})

describe('toLang', () => {
  it('détecte l’anglais', () => {
    expect(toLang('English')).toBe('en')
    expect(toLang('en')).toBe('en')
    expect(toLang('Anglais')).toBe('en')
  })
  it('défaut français', () => {
    expect(toLang('Français')).toBe('fr')
    expect(toLang('fr')).toBe('fr')
    expect(toLang(undefined)).toBe('fr')
  })
})

describe('DICT', () => {
  it('chaque clé fournit les deux langues (non vides)', () => {
    for (const [key, val] of Object.entries(DICT)) {
      expect(val.fr, `fr manquant pour ${key}`).toBeTruthy()
      expect(val.en, `en manquant pour ${key}`).toBeTruthy()
    }
  })
})
