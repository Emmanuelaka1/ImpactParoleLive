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


describe('messages avec paramètres', () => {
  it('traduit les messages et conserve les valeurs utilisateur littéralement', () => {
    const label = '$& <Jean> {count}'
    expect(translate('en', 'core.addedToPlan', { label })).toBe('Added to service plan: ' + label)
    expect(translate('fr', 'bible.projectSelection', { count: 0 })).toBe('Projeter les 0 versets sélectionnés')
    expect(translate('en', 'bible.projectSelection', { count: 2 })).toBe('Project the 2 selected verses')
    expect(translate('en', 'core.addedToPlan')).toBe('Added to service plan: {label}')
  })
  it('conserve les mêmes paramètres dans les deux langues pour chaque message', () => {
    const params = (message: string): string[] => [...new Set(message.match(/\{\w+\}/g) ?? [])].sort()
    for (const [key, value] of Object.entries(DICT)) expect(params(value.en), key).toEqual(params(value.fr))
  })
})
