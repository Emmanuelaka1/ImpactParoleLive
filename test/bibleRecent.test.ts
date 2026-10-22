// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VerseResult } from '@shared/types'
import {
  BIBLE_RECENT_KEY,
  BIBLE_RECENT_LIMIT,
  readRecentReferences,
  recentReferenceLabel,
  withRecentReference,
  writeRecentReferences
} from '@/lib/bibleRecent'

const verse = (book: string, chapter: number, n: number): VerseResult => ({
  reference: `${book} ${chapter}:${n}`, versionCode: 'LSG', text: '…', book, chapter, verse: n
})

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('historique des références bibliques', () => {
  it('place la plus récente en tête, sans doublon (casse et espaces ignorés), limitée à 8', () => {
    let list: string[] = []
    for (let i = 1; i <= 10; i++) list = withRecentReference(list, `Psaumes ${i}`)
    expect(list).toHaveLength(BIBLE_RECENT_LIMIT)
    expect(list[0]).toBe('Psaumes 10')
    list = withRecentReference(list, '  psaumes   5 ')
    expect(list[0]).toBe('psaumes 5')
    expect(list.filter((item) => item.toLowerCase() === 'psaumes 5')).toHaveLength(1)
    expect(withRecentReference(list, '   ')).toBe(list)
  })

  it('relit la liste écrite et ignore un contenu corrompu', () => {
    writeRecentReferences(['Jean 3:16', 'Romains 8:28-39'])
    expect(readRecentReferences()).toEqual(['Jean 3:16', 'Romains 8:28-39'])
    window.localStorage.setItem(BIBLE_RECENT_KEY, '{pas du json')
    expect(readRecentReferences()).toEqual([])
    window.localStorage.setItem(BIBLE_RECENT_KEY, JSON.stringify({ a: 1 }))
    expect(readRecentReferences()).toEqual([])
    window.localStorage.setItem(BIBLE_RECENT_KEY, JSON.stringify(['Jean 1:1', 3, '', ' Marc  2 ']))
    expect(readRecentReferences()).toEqual(['Jean 1:1', 'Marc 2'])
    // Doublons d'un stockage retouché : la première occurrence (la plus récente) reste seule.
    window.localStorage.setItem(BIBLE_RECENT_KEY, JSON.stringify(['Jean 1:1', ' jean  1:1', 'Marc 2', 'JEAN 1:1']))
    expect(readRecentReferences()).toEqual(['Jean 1:1', 'Marc 2'])
  })

  it('retombe sur une liste vide quand le stockage est bloqué', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('QuotaExceededError') }
    })
    expect(readRecentReferences()).toEqual([])
    expect(() => writeRecentReferences(['Jean 3:16'])).not.toThrow()
  })

  it('mémorise la référence résolue plutôt que la saisie brute', () => {
    expect(recentReferenceLabel([verse('Jean', 3, 16)], 'jn 3v16')).toBe('Jean 3:16')
    expect(recentReferenceLabel([16, 17, 18, 20].map((n) => verse('Jean', 3, n)), 'jean 3:16-18;20')).toBe('Jean 3:16-18;20')
    // Plusieurs chapitres : la saisie (nettoyée) reste la seule écriture fidèle.
    expect(recentReferenceLabel([verse('Jean', 3, 16), verse('Jean', 4, 1)], ' Jean 3:16 ;  4:1 ')).toBe('Jean 3:16 ; 4:1')
    expect(recentReferenceLabel([], 'Jean 3:16')).toBe('Jean 3:16')
  })
})
