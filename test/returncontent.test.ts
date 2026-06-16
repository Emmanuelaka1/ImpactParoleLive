import { describe, it, expect } from 'vitest'
import { returnContentOf } from '@/lib/returncontent'

describe('returnContentOf — contenu de l’écran de retour pasteur', () => {
  it('verset → référence + texte', () => {
    expect(returnContentOf({ kind: 'verse', text: 'Car Dieu…', reference: 'Jean 3:16' })).toEqual({ ref: 'Jean 3:16', text: 'Car Dieu…' })
  })
  it('chant → titre + texte', () => {
    expect(returnContentOf({ kind: 'song', text: 'À toi la gloire…', title: 'À toi la gloire' })).toEqual({ ref: 'À toi la gloire', text: 'À toi la gloire…' })
  })
  it('texte simple → sans référence', () => {
    expect(returnContentOf({ kind: 'text', text: 'Bienvenue' })).toEqual({ ref: '', text: 'Bienvenue' })
  })
  it('null / média / sondage / écran noir → rien (En attente…)', () => {
    expect(returnContentOf(null)).toBeNull()
    expect(returnContentOf({ kind: 'black' })).toBeNull()
    expect(returnContentOf({ kind: 'image', label: 'Fond', src: 'x.jpg' })).toBeNull()
  })
})
