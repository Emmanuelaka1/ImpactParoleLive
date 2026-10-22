import { describe, it, expect } from 'vitest'
import { PER_PAGE_OPTIONS, derouleIcon, mediaBackground, perPageLabel } from '@/lib/derouleUi'
import { translate } from '@/lib/i18n'

describe('derouleUi', () => {
  it('donne une icône à chaque type, avec repli pour les types hérités', () => {
    expect(derouleIcon('verse')).toBe('ti-book')
    expect(derouleIcon('black')).toBe('ti-square-x')
    expect(derouleIcon('text')).toBe('ti-file-text')
    expect(derouleIcon('passage')).toBe('ti-file-text')
    expect(derouleIcon('constructor')).toBe('ti-file-text')
    expect(derouleIcon('toString')).toBe('ti-file-text')
  })

  it('convertit un média en fond propre avec le voile par défaut', () => {
    const media = { id: 1, title: 'Aube', category: 'Fonds', color: '#000', src: 'media://m/1' }
    expect(mediaBackground({ ...media, type: 'image' })).toEqual({ src: 'media://m/1', mediaType: 'image', scrim: 0.45 })
    expect(mediaBackground({ ...media, type: 'video' })).toEqual({ src: 'media://m/1', mediaType: 'video', scrim: 0.45 })
  })

  it('traduit les options « versets par page »', () => {
    expect(PER_PAGE_OPTIONS.map((value) => perPageLabel(value, (key, params) => translate('fr', key, params))))
      .toEqual(['Auto', '1/page', '2/page', '3/page', '4/page', '5/page', '6/page'])
    expect(perPageLabel(3, (key, params) => translate('en', key, params))).toBe('3/page')
  })
})
