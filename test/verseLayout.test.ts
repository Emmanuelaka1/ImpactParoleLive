import { describe, expect, it } from 'vitest'
import { verseLayoutClass, verseLineBreakOf } from '@/lib/verseLayout'

describe('mise en page des versets (sorties et moniteurs)', () => {
  it('applique le réglage figé dans un verset envoyé, même s’il diffère du réglage courant', () => {
    expect(verseLayoutClass({ kind: 'verse', verseLineBreak: false }, true)).toBe(' verse-inline')
    expect(verseLayoutClass({ kind: 'verse', verseLineBreak: true }, false)).toBe(' verse-lines')
    expect(verseLineBreakOf({ kind: 'verse', verseLineBreak: false }, true)).toBe(false)
  })

  it('suit le réglage courant pour un verset sans réglage (aperçu, ancien envoi)', () => {
    expect(verseLayoutClass({ kind: 'verse' }, true)).toBe(' verse-lines')
    expect(verseLayoutClass({ kind: 'verse' }, false)).toBe(' verse-inline')
  })

  it('ne pose aucune classe hors d’un verset', () => {
    expect(verseLayoutClass({ kind: 'song' }, true)).toBe('')
    expect(verseLayoutClass(null, true)).toBe('')
    expect(verseLayoutClass(undefined, false)).toBe('')
    // Le réglage courant reste la valeur effective (ajustement du texte des sorties).
    expect(verseLineBreakOf({ kind: 'text' }, true)).toBe(true)
  })
})
