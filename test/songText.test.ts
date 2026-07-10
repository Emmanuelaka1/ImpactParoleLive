import { describe, expect, it } from 'vitest'
import { parseStructuredSongText, sectionsToStructuredSongText } from '../src/renderer/src/lib/songText'

describe('songText', () => {
  it('decoupe un chant colle avec des strophes comme titres de blocs', () => {
    const sections = parseStructuredSongText(`Strophe 1
Ô mon Dieu, mon Sauveur!
Ta celeste faveur
Fut toujours mon partage;

Strophe 2
Toujours quand j'ai prie,
Toujours quand j'ai crie,
Dieu, touche de ma plainte,

Refrain
Relève mon courage.`)

    expect(sections).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'Ô mon Dieu, mon Sauveur!\nTa celeste faveur\nFut toujours mon partage;' },
      { type: 'Strophe 2', order: 2, lyrics: "Toujours quand j'ai prie,\nToujours quand j'ai crie,\nDieu, touche de ma plainte," },
      { type: 'Refrain', order: 3, lyrics: 'Relève mon courage.' }
    ])
  })

  it('cree une premiere strophe quand le texte commence directement par les paroles', () => {
    expect(parseStructuredSongText('Je me couche sans peur,\nJe m endors sans frayeur,')).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'Je me couche sans peur,\nJe m endors sans frayeur,' }
    ])
  })

  it('normalise les principaux noms de sections', () => {
    expect(parseStructuredSongText('Couplet 3\nligne\n\nPré-refrain\nmontee\n\nBridge 2\ntexte du pont')).toEqual([
      { type: 'Couplet 3', order: 1, lyrics: 'ligne' },
      { type: 'Pré-refrain', order: 2, lyrics: 'montee' },
      { type: 'Pont 2', order: 3, lyrics: 'texte du pont' }
    ])
  })

  it('recompose un texte structure depuis les sections', () => {
    expect(
      sectionsToStructuredSongText([
        { type: 'Strophe 1', order: 1, lyrics: 'Ligne 1\nLigne 2' },
        { type: 'Refrain', order: 2, lyrics: 'Amen' }
      ])
    ).toBe('Strophe 1\nLigne 1\nLigne 2\n\nRefrain\nAmen')
  })
})
