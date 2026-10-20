import { describe, expect, it } from 'vitest'
import { parseStructuredSongText, sectionsToStructuredSongText, splitSongSections } from '../src/renderer/src/lib/songText'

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

  it('conserve les retours simples dans un même bloc de paroles', () => {
    expect(parseStructuredSongText('Je me couche sans peur,\nJe m endors sans frayeur,')).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'Je me couche sans peur,\nJe m endors sans frayeur,' }
    ])
  })

  it('sépare les blocs sur les lignes vides et normalise les retours Windows sans strophe vide', () => {
    expect(parseStructuredSongText('\r\n  Édifier  \r\n \t\r\n▪ Fortifier\r\n')).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'Édifier' },
      { type: 'Strophe 2', order: 2, lyrics: '▪ Fortifier' }
    ])
    expect(parseStructuredSongText(' \r\n\t')).toEqual([])
    expect(parseStructuredSongText('')).toEqual([])
  })

  it('produit exactement deux strophes pour l’exemple avec une liste à puces', () => {
    const introduction = 'Le mot édifier est le mot grecque "Oikodomeo"'
    const list = 'Qui signifie :\n▪ Bâtir, construire (depuis les fondations)\n▪ Remettre en état, rebâtir, réparer\n▪ Fortifier'
    expect(parseStructuredSongText(`Strophe 1\n${introduction}\n\n${list}`)).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: introduction },
      { type: 'Strophe 2', order: 2, lyrics: list }
    ])
  })

  it('n’ajoute pas de strophe vide entre un titre et ses paroles', () => {
    expect(parseStructuredSongText('\nRefrain\n\n\t\nAmen\nAmen encore\n\n\nPont\n\nAlléluia\n\n')).toEqual([
      { type: 'Refrain', order: 1, lyrics: 'Amen\nAmen encore' },
      { type: 'Pont', order: 2, lyrics: 'Alléluia' }
    ])
    expect(parseStructuredSongText('Strophe 1\n\nRefrain\n\n')).toEqual([])
  })

  it('sépare les titres sans ligne vide et les paragraphes sans titre', () => {
    expect(parseStructuredSongText('Refrain\nAmen\nPont\nAlléluia\n\nFin des paroles\nDeuxième ligne')).toEqual([
      { type: 'Refrain', order: 1, lyrics: 'Amen' },
      { type: 'Pont', order: 2, lyrics: 'Alléluia' },
      { type: 'Strophe 3', order: 3, lyrics: 'Fin des paroles\nDeuxième ligne' }
    ])
  })

  it('renumérote les strophes après la séparation d’un bloc sous un titre explicite', () => {
    expect(parseStructuredSongText('Strophe 1\nPremier bloc\n\nDeuxième bloc\n\nStrophe 2\nTroisième bloc')).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'Premier bloc' },
      { type: 'Strophe 2', order: 2, lyrics: 'Deuxième bloc' },
      { type: 'Strophe 3', order: 3, lyrics: 'Troisième bloc' }
    ])
  })

  it('conserve une longue ligne dans une seule strophe malgré le renvoi visuel', () => {
    const lyrics = '▪ Bâtir, construire (depuis les fondations), remettre en état, rebâtir, réparer et fortifier.'
    expect(parseStructuredSongText(lyrics)).toEqual([{ type: 'Strophe 1', order: 1, lyrics }])
  })

  it('conserve les sections après enregistrement et réédition du texte libre', () => {
    const sections = parseStructuredSongText('Le mot édifier\n"Oikodomeo"\n\nQui signifie :\n▪ Fortifier')
    expect(sections).toHaveLength(2)
    expect(parseStructuredSongText(sectionsToStructuredSongText(sections))).toEqual(sections)
  })

  it('normalise les principaux noms de sections', () => {
    expect(parseStructuredSongText('Couplet 3\nligne\n\nPré-refrain\nmontee\n\nBridge 2\ntexte du pont')).toEqual([
      { type: 'Couplet 3', order: 1, lyrics: 'ligne' },
      { type: 'Pré-refrain', order: 2, lyrics: 'montee' },
      { type: 'Pont 2', order: 3, lyrics: 'texte du pont' }
    ])
  })

  it('reconnaît à l’aller-retour les noms de section libres connus du chant', () => {
    const sections = [
      { type: 'Solo', order: 1, lyrics: 'Amen\nAlléluia' },
      { type: 'Refrain final', order: 2, lyrics: 'Gloire' }
    ]
    const text = sectionsToStructuredSongText(sections)
    expect(text).toBe('Solo\nAmen\nAlléluia\n\nRefrain final\nGloire')
    // Sans noms connus, le comportement historique est inchangé.
    expect(parseStructuredSongText(text)).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'Solo\nAmen\nAlléluia' },
      { type: 'Strophe 2', order: 2, lyrics: 'Refrain final\nGloire' }
    ])
    expect(parseStructuredSongText(text, [' Solo ', 'Refrain  final', ''])).toEqual(sections)
  })

  it('ne prend un nom libre pour un titre qu’en tête de paragraphe', () => {
    expect(parseStructuredSongText('Solo\nSolo\nAmen\n\nRefrain\nSolo\n\nSolo\n\nChœur\nPaix', ['Solo', 'Chœur'])).toEqual([
      { type: 'Solo', order: 1, lyrics: 'Solo\nAmen' },
      { type: 'Refrain', order: 2, lyrics: 'Solo' },
      { type: 'Chœur', order: 3, lyrics: 'Paix' }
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

describe('splitSongSections', () => {
  it('sépare les anciens paragraphes sans fractionner leurs listes ni muter la source', () => {
    const sections = [{
      type: 'Strophe 1', order: 7,
      lyrics: 'Le mot édifier\n"Oikodomeo"\n\nQui signifie :\n▪ Construire\n▪ Fortifier'
    }]
    const before = structuredClone(sections)
    expect(splitSongSections(sections)).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'Le mot édifier\n"Oikodomeo"' },
      { type: 'Strophe 2', order: 2, lyrics: 'Qui signifie :\n▪ Construire\n▪ Fortifier' }
    ])
    expect(sections).toEqual(before)
  })

  it('conserve les mots des paroles même lorsqu’ils ressemblent à des titres', () => {
    expect(splitSongSections([
      { type: 'Solo', order: 1, lyrics: 'Refrain\nAmen\n\nPont\nFinal' }
    ])).toEqual([
      { type: 'Solo', order: 1, lyrics: 'Refrain\nAmen' },
      { type: 'Strophe 2', order: 2, lyrics: 'Pont\nFinal' }
    ])
  })

  it('préserve les types nommés et renumérote les strophes et les ordres après séparation', () => {
    expect(splitSongSections([
      { type: 'Strophe 1', order: 4, lyrics: 'A\n\nB' },
      { type: 'Strophe 2', order: 8, lyrics: 'C' },
      { type: 'Refrain', order: 10, lyrics: 'D\n\nE' },
      { type: 'Pont', order: 15, lyrics: 'F' },
      { type: 'Couplet 3', order: 18, lyrics: 'G' }
    ])).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'A' },
      { type: 'Strophe 2', order: 2, lyrics: 'B' },
      { type: 'Strophe 3', order: 3, lyrics: 'C' },
      { type: 'Refrain', order: 4, lyrics: 'D' },
      { type: 'Strophe 5', order: 5, lyrics: 'E' },
      { type: 'Pont', order: 6, lyrics: 'F' },
      { type: 'Couplet 3', order: 7, lyrics: 'G' }
    ])
  })

  it('ignore les séparateurs répétés et reste stable après plusieurs lectures', () => {
    const once = splitSongSections([
      { type: 'Strophe 8', order: 9, lyrics: '\r\n A\r\nB \r\n \t\r\n\r\n C\r\n' }
    ])
    expect(once).toEqual([
      { type: 'Strophe 1', order: 1, lyrics: 'A\nB' },
      { type: 'Strophe 2', order: 2, lyrics: 'C' }
    ])
    expect(splitSongSections(once)).toEqual(once)
  })

  it('conserve les sections manuelles vides comme placeholders', () => {
    expect(splitSongSections([
      { type: 'Pont', order: 3, lyrics: ' \r\n\t' },
      { type: 'Strophe 8', order: 9, lyrics: '' }
    ])).toEqual([
      { type: 'Pont', order: 1, lyrics: '' },
      { type: 'Strophe 2', order: 2, lyrics: '' }
    ])
    expect(splitSongSections([])).toEqual([])
  })
})
