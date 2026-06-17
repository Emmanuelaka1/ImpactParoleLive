import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { BibleVersion } from '@shared/types'
import { BIBLE_VERSION_CATALOG, BUNDLED_BIBLE_CODES } from '@shared/bibleCatalog'
import { filterVisibleBibleVersions, orderBibleVersions, pickDefaultBibleVersion, versionCode } from '@/lib/bibleVersions'

const EXPECTED_FRENCH_CODES = [
  'LSG',
  'SEM',
  'S21',
  'CLB',
  'DRB',
  'Sacy',
  'FRC97',
  'BDS',
  'BEX',
  'THU',
  'FMAR',
  'NBS',
  'NEG79',
  'NFC',
  'OST',
  'PDV',
  'PV',
  'TFM',
  'TOB'
]

const EXPECTED_BUNDLED_CODES = ['LSG', 'S21', 'CLB', 'DRB', 'FRC97', 'BDS', 'FMAR', 'NBS', 'OST', 'PDV', 'TOB', 'KJV', 'WEB', 'ASV']

const EXPECTED_BUNDLED_FILES: Record<string, number> = {
  S21: 31168,
  CLB: 30761,
  FRC97: 30742,
  BDS: 31111,
  NBS: 31122,
  PDV: 30657,
  TOB: 31094
}

describe('Bible versions catalog', () => {
  it('expose toutes les versions françaises prévues dans l’ordre attendu', () => {
    expect(BIBLE_VERSION_CATALOG.filter((v) => v.language === 'fr').map((v) => v.code)).toEqual(EXPECTED_FRENCH_CODES)
  })

  it('garde uniquement les versions réellement embarquées dans la liste de chargement automatique', () => {
    expect(BUNDLED_BIBLE_CODES).toEqual(EXPECTED_BUNDLED_CODES)
  })

  it('embarque les fichiers convertis au format importable', () => {
    for (const [code, count] of Object.entries(EXPECTED_BUNDLED_FILES)) {
      const data = JSON.parse(gunzipSync(readFileSync(`bibles/${code}.json.gz`)).toString('utf8')) as {
        code: string
        license: string
        verses: Array<{ osis: string; chapter: number; verse: number; text: string }>
      }

      expect(data.code).toBe(code)
      expect(data.license.length).toBeGreaterThan(3)
      expect(data.verses).toHaveLength(count)
      expect(data.verses.find((v) => v.osis === 'JHN' && v.chapter === 3 && v.verse === 16)?.text).toContain('Dieu')
    }
  })

  it('place LSG en premier et sélectionne LSG par défaut', () => {
    const shuffled: BibleVersion[] = [
      { id: 4, code: 'CLB', name: 'Colombe', language: 'fr' },
      { id: 20, code: 'KJV', name: 'King James Version', language: 'en' },
      { id: 5, code: 'DRB', name: 'Darby', language: 'fr' },
      { id: 1, code: 'LSG', name: 'Louis Segond 1910', language: 'fr' }
    ]

    const ordered = orderBibleVersions(shuffled)
    expect(ordered.map((v) => v.code)).toEqual(['LSG', 'CLB', 'DRB', 'KJV'])
    expect(pickDefaultBibleVersion(shuffled)?.code).toBe('LSG')
  })

  it('filtre les versions visibles en conservant la version par défaut', () => {
    const versions: BibleVersion[] = [
      { id: 1, code: 'LSG', name: 'Louis Segond 1910', language: 'fr' },
      { id: 2, code: 'S21', name: 'Bible Segond 21', language: 'fr' },
      { id: 3, code: 'TOB', name: 'Traduction Œcuménique de la Bible', language: 'fr' }
    ]

    expect(filterVisibleBibleVersions(versions, ['TOB'], 'S21').map((v) => v.code)).toEqual(['S21', 'TOB'])
    expect(filterVisibleBibleVersions(versions).map((v) => v.code)).toEqual(['LSG', 'S21', 'TOB'])
  })

  it('extrait les codes mixtes comme Sacy depuis un libellé de paramétrage', () => {
    expect(versionCode('Évangile de Saint Matthieu 1855, de Sacy (Sacy)')).toBe('Sacy')
  })
})
