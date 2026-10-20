import { describe, it, expect } from 'vitest'
import { parseOpenLyrics, toOpenLyrics, verseLabel, verseName } from '../src/main/openlyrics'

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">
  <properties>
    <titles><title>Amazing Grace</title></titles>
    <authors><author>John Newton</author></authors>
  </properties>
  <lyrics>
    <verse name="v1"><lines>Amazing grace how sweet the sound<br/>That saved a wretch like me</lines></verse>
    <verse name="c"><lines>Praise God<br/>Praise God</lines></verse>
  </lyrics>
</song>`

describe('parseOpenLyrics', () => {
  it('extrait titre, auteur et strophes', () => {
    const s = parseOpenLyrics(SAMPLE)!
    expect(s.title).toBe('Amazing Grace')
    expect(s.author).toBe('John Newton')
    expect(s.sections).toHaveLength(2)
    expect(s.sections[0].type).toBe('Couplet 1')
    expect(s.sections[0].lyrics).toBe('Amazing grace how sweet the sound\nThat saved a wretch like me')
    expect(s.sections[1].type).toBe('Refrain')
  })

  it('décode les entités XML', () => {
    const s = parseOpenLyrics('<song><lyrics><verse name="v1"><lines>Toi &amp; moi &lt;3</lines></verse></lyrics></song>')!
    expect(s.sections[0].lyrics).toBe('Toi & moi <3')
  })

  it('décode les entités hexadécimales et les caractères hors plan de base', () => {
    const s = parseOpenLyrics('<song><properties><titles><title>Caf&#xE9; &#128512; &#X1F600;</title></titles></properties></song>')!
    expect(s.title).toBe('Café \u{1F600} \u{1F600}')
    // &amp; est décodé en dernier : pas de double décodage.
    expect(parseOpenLyrics('<song><lyrics><verse name="v1"><lines>&amp;#233; &amp;lt;</lines></verse></lyrics></song>')!.sections[0].lyrics)
      .toBe('&#233; &lt;')
    // Point de code hors Unicode : caractère de remplacement plutôt qu'une exception.
    expect(parseOpenLyrics('<song><properties><titles><title>A&#x110000;B</title></titles></properties></song>')!.title).toBe('A\uFFFDB')
  })

  it('renvoie null pour un document non-OpenLyrics', () => {
    expect(parseOpenLyrics('<html><body>nope</body></html>')).toBeNull()
    expect(parseOpenLyrics('texte brut')).toBeNull()
  })
})

describe('verseLabel / verseName', () => {
  it('mappe les noms de strophes vers des étiquettes', () => {
    expect(verseLabel('v1')).toBe('Couplet 1')
    expect(verseLabel('v2')).toBe('Couplet 2')
    expect(verseLabel('c')).toBe('Refrain')
    expect(verseLabel('b1')).toBe('Pont 1')
    expect(verseLabel('p')).toBe('Pré-refrain')
  })
  it('mappe les étiquettes vers des noms de strophes', () => {
    expect(verseName('Couplet 1', 0)).toBe('v1')
    expect(verseName('Refrain', 1)).toBe('c')
    expect(verseName('Pont', 2)).toBe('b')
    expect(verseName('Inconnu', 3)).toBe('v4') // repli sur couplet selon la position
  })
})

describe('toOpenLyrics + aller-retour', () => {
  it('produit un XML re-parsable identique (titre, auteur, paroles)', () => {
    const song = {
      title: 'À toi la gloire',
      author: 'Edmond Budry',
      language: 'fr',
      sections: [
        { type: 'Couplet 1', lyrics: 'À toi la gloire\nÔ Ressuscité' },
        { type: 'Refrain', lyrics: 'À toi la victoire' }
      ]
    }
    const xml = toOpenLyrics(song)
    const round = parseOpenLyrics(xml)!
    expect(round.title).toBe(song.title)
    expect(round.author).toBe(song.author)
    expect(round.sections.map((s) => s.type)).toEqual(['Couplet 1', 'Refrain'])
    expect(round.sections[0].lyrics).toBe('À toi la gloire\nÔ Ressuscité')
  })

  it('échappe la langue dans l\'attribut xml:lang', () => {
    const xml = toOpenLyrics({ title: 'T', author: null, language: 'fr" onload="x', sections: [] })
    expect(xml).toContain('xml:lang="fr&quot; onload=&quot;x"')
  })

  it('échappe les caractères XML', () => {
    const xml = toOpenLyrics({ title: 'A & B', author: null, sections: [{ type: 'Couplet 1', lyrics: '1 < 2' }] })
    expect(xml).toContain('A &amp; B')
    expect(parseOpenLyrics(xml)!.sections[0].lyrics).toBe('1 < 2')
  })
})
