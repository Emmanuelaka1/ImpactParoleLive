import { describe, expect, it } from 'vitest'
import type { SongNavItem } from '@/operator/stage'
import { paginateSongItem, paginateSongNavigator } from '@/lib/songPagination'

const item = (text: string, extra: Partial<SongNavItem> = {}): SongNavItem => ({
  title: 'Grâce — Strophe 1', text, ...extra
})
const words = (text: string): string[] => text.split(/\s+/).filter(Boolean)

describe('paginateSongItem', () => {
  it('garde une courte strophe intacte sans suffixe ni mutation', () => {
    const source = Object.freeze(item('  À toi la gloire\nÔ Ressuscité  ', {
      emphasis: Object.freeze(['0:2']) as unknown as string[],
      emphasisColor: '#f00'
    }))
    expect(paginateSongItem(source, 3)).toEqual([{
      ...source, source, sourceIndex: 3, pageIndex: 0, pageCount: 1,
      tokenIndices: source.text.split(/(\s+)/).map((_, index) => index)
    }])
  })

  it('répartit vingt lignes courtes sur quatre pages sans modifier les paroles', () => {
    const text = Array.from({ length: 20 }, (_, index) => `Ligne ${index + 1}`).join('\n')
    const source = item(text)
    const pages = paginateSongItem(source)
    expect(pages).toHaveLength(4)
    expect(pages.map((page) => page.text.trim().split('\n').length)).toEqual([6, 6, 6, 2])
    expect(pages.map((page) => page.text).join('')).toBe(text)
    expect(pages.map((page) => page.title)).toEqual([
      'Grâce — Strophe 1 · 1/4', 'Grâce — Strophe 1 · 2/4',
      'Grâce — Strophe 1 · 3/4', 'Grâce — Strophe 1 · 4/4'
    ])
    expect(source.text).toBe(text)
  })

  it('préfère les frontières de lignes à une coupe au milieu de paroles qui tiennent sur une page', () => {
    const first = Array.from({ length: 5 }, () => 'Amen').join('\n')
    const last = 'Une longue ligne de paroles qui occupe plus de quarante-quatre caractères'
    const pages = paginateSongItem(item(`${first}\n${last}`))
    expect(pages).toHaveLength(2)
    expect(pages[0].text).toBe(`${first}\n`)
    expect(pages[1].text).toBe(last)
  })

  it('découpe une ligne dense entre les mots et conserve chacun une seule fois', () => {
    const text = Array.from({ length: 160 }, (_, index) => `parole${index}`).join(' ')
    const pages = paginateSongItem(item(text))
    expect(pages.length).toBeGreaterThan(3)
    expect(pages.map((page) => page.text).join('')).toBe(text)
    expect(pages.flatMap((page) => words(page.text))).toEqual(words(text))
    expect(pages.every((page) => page.text.trim().length <= 6 * 44)).toBe(true)
  })

  it('conserve exactement les retours Windows, les tabulations et les espaces', () => {
    const text = Array.from({ length: 17 }, (_, index) => `  Ligne\t${index}  `).join('\r\n')
    const pages = paginateSongItem(item(text))
    expect(pages).toHaveLength(3)
    expect(pages.map((page) => page.text).join('')).toBe(text)
    expect(pages.every((page) => !page.text.endsWith('\r'))).toBe(true)
  })

  it.each(['', ' \t\r\n \n '])('conserve une page pour une strophe vide ou blanche (%j)', (text) => {
    const pages = paginateSongItem(item(text))
    expect(pages).toHaveLength(1)
    expect(pages[0].text).toBe(text)
    expect(pages[0].title).toBe('Grâce — Strophe 1')
  })

  it('découpe un mot immense sans perdre ni doubler ses caractères', () => {
    const text = 'x'.repeat(1100)
    const pages = paginateSongItem(item(text, { emphasis: ['0:0'] }))
    expect(pages).toHaveLength(5)
    expect(pages.map((page) => page.text).join('')).toBe(text)
    expect(pages.every((page) => page.text.length <= 264)).toBe(true)
    expect(pages.every((page) => page.tokenIndices[0] === 0 && page.emphasis?.[0] === '0:0')).toBe(true)
  })

  it('ne sépare pas les graphèmes Unicode des emoji, drapeaux et accents combinés', () => {
    const grapheme = '👩🏽‍💻🇫🇷e\u0301'
    const text = grapheme.repeat(240)
    const pages = paginateSongItem(item(text))
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.map((page) => page.text).join('')).toBe(text)
    expect(pages.flatMap((page) => Array.from(segmenter.segment(page.text), ({ segment }) => segment)))
      .toEqual(Array.from(segmenter.segment(text), ({ segment }) => segment))
  })

  it('reporte le surlignage de la dernière page sur les indices locaux et permet le clic vers la source', () => {
    const text = Array.from({ length: 20 }, (_, index) => `Parole${index} Amen${index}`).join('\n')
    const sourceTokens = text.split(/(\s+)/)
    const marked = sourceTokens.indexOf('Amen19')
    const source = item(text, { emphasis: [`0:${marked}`], emphasisColor: '#abc' })
    const pages = paginateSongItem(source)
    expect(pages.slice(0, -1).every((page) => page.emphasis === undefined)).toBe(true)
    const last = pages[pages.length - 1]
    const local = last.text.split(/(\s+)/).indexOf('Amen19')
    expect(last.emphasis).toEqual([`0:${local}`])
    expect(last.tokenIndices[local]).toBe(marked)
    expect(last.emphasisColor).toBe('#abc')
    expect(last.source).toBe(source)
    for (const page of pages) {
      const tokens = page.text.split(/(\s+)/)
      expect(page.tokenIndices).toHaveLength(tokens.length)
      tokens.forEach((token, index) => {
        if (token.trim()) expect(sourceTokens[page.tokenIndices[index]]).toBe(token)
      })
    }
  })
})

describe('paginateSongNavigator', () => {
  it('sélectionne la première page de la strophe demandée après aplatissement', () => {
    const first = item(Array.from({ length: 20 }, () => 'Alléluia').join('\n'))
    const second = item('Amen', { title: 'Grâce — Refrain' })
    const third = item(Array.from({ length: 8 }, () => 'Encore').join('\n'), { title: 'Grâce — Pont' })
    const pages = paginateSongNavigator({ items: [first, second, third], idx: 2 })
    expect(pages.items).toHaveLength(7)
    expect(pages.idx).toBe(5)
    expect(pages.items[pages.idx]).toMatchObject({ source: third, sourceIndex: 2, pageIndex: 0, pageCount: 2 })
  })

  it('gère un navigateur vide et les indices hors limites', () => {
    expect(paginateSongNavigator({ items: [], idx: 8 })).toEqual({ items: [], idx: 0 })
    const items = [item('A'), item('B')]
    expect(paginateSongNavigator({ items, idx: -5 }).idx).toBe(0)
    expect(paginateSongNavigator({ items, idx: 99 }).idx).toBe(1)
    expect(paginateSongNavigator({ items, idx: Number.NaN }).idx).toBe(0)
    expect(paginateSongNavigator({ items, idx: 1.7 }).idx).toBe(1)
  })
})
