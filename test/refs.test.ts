import { describe, it, expect } from 'vitest'
import { parseVerseSpec } from '../src/main/refs'

describe('parseVerseSpec', () => {
  it('décompose une plage "17-19"', () => {
    expect(parseVerseSpec('17-19')).toEqual([17, 18, 19])
  })

  it('décompose une liste "16;18;20"', () => {
    expect(parseVerseSpec('16;18;20')).toEqual([16, 18, 20])
  })

  it('combine plage et liste "16-18;20"', () => {
    expect(parseVerseSpec('16-18;20')).toEqual([16, 17, 18, 20])
  })

  it('accepte le tiret cadratin "17–19" et la virgule "16,18"', () => {
    expect(parseVerseSpec('17–19')).toEqual([17, 18, 19])
    expect(parseVerseSpec('16,18')).toEqual([16, 18])
  })

  it('inverse une plage décroissante "19-17"', () => {
    expect(parseVerseSpec('19-17')).toEqual([17, 18, 19])
  })

  it('trie, déduplique et ignore les espaces', () => {
    expect(parseVerseSpec(' 20 ; 16 ; 16 ')).toEqual([16, 20])
  })

  it('ignore les fragments non numériques', () => {
    expect(parseVerseSpec('abc')).toEqual([])
    expect(parseVerseSpec('16;x;18')).toEqual([16, 18])
  })

  it('renvoie un tableau vide pour une chaîne vide', () => {
    expect(parseVerseSpec('')).toEqual([])
  })

  it('borne une plage géante à 300 versets', () => {
    const r = parseVerseSpec('1-500')
    expect(r).toHaveLength(300)
    expect(r[0]).toBe(1)
    expect(r[299]).toBe(300)
  })
})
