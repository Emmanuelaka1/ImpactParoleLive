import { describe, expect, it } from 'vitest'
import type { ChurchBrand, MediaItem, ProjectedChurchBrand } from '../src/shared/types'
import {
  CHURCH_BRAND_DISPLAYS,
  CHURCH_BRAND_POSITIONS,
  CHURCH_BRAND_SIZES,
  CHURCH_NAME_MAX_LENGTH,
  DEFAULT_CHURCH_BRAND,
  churchBrandLayout,
  churchBrandParts,
  churchBrandPlacement,
  churchBrandShownOn,
  findChurchLogo,
  isChurchLogoCandidate,
  normalizeChurchBrand,
  normalizeChurchName,
  normalizeProjectedChurchBrand,
  projectChurchBrand,
  sameChurchBrand
} from '../src/shared/churchBrand'
import { DEFAULT_REFERENCE_STYLE } from '../src/shared/referenceStyle'
import { churchBrand, projectedChurchBrand } from '../src/main/ipc/churchBrandValidation'

const grace: ChurchBrand = { name: 'Église de la Grâce', logoMediaId: 6, display: 'both', position: 'top-left', size: 'large', showOnHome: true }
const media: MediaItem[] = [
  { id: 5, type: 'video', title: 'Clip', category: 'Fonds', color: '#000', src: 'media://m/5' },
  { id: 6, type: 'logo', title: 'Logo église', category: 'Logos', color: '#000', src: 'media://m/6' },
  { id: 7, type: 'image', title: 'Photo', category: 'Fonds', color: '#000', src: 'media://m/7' },
  { id: 8, type: 'image', title: 'Fichier déplacé', category: 'Fonds', color: '#000' }
]

describe('identité de l’église : modèle partagé', () => {
  it('shows nothing by default, at the historic bottom-right corner, never on the home screen', () => {
    expect(DEFAULT_CHURCH_BRAND).toEqual({ name: '', logoMediaId: null, display: 'both', position: 'bottom-right', size: 'medium', showOnHome: false })
    expect(Object.isFrozen(DEFAULT_CHURCH_BRAND)).toBe(true)
    expect(CHURCH_BRAND_DISPLAYS).toEqual(['both', 'name', 'logo', 'hidden'])
    expect(CHURCH_BRAND_POSITIONS).toEqual(['bottom-right', 'bottom-left', 'top-right', 'top-left'])
    expect(CHURCH_BRAND_SIZES).toEqual(['small', 'medium', 'large'])
  })

  it('keeps a valid identity as a detached copy, and replaces each unknown field by the default one', () => {
    const brand = normalizeChurchBrand(grace)
    expect(brand).toEqual(grace)
    expect(brand).not.toBe(grace)
    for (const value of [null, undefined, 42, 'Église', [], {}]) expect(normalizeChurchBrand(value), String(value)).toEqual(DEFAULT_CHURCH_BRAND)
    expect(normalizeChurchBrand({
      name: 12, logoMediaId: 'C:/logo.png', display: 'banner', position: 'center', size: 'xl', showOnHome: 'oui', futur: true
    })).toEqual(DEFAULT_CHURCH_BRAND)
    for (const logoMediaId of [0, -3, 1.5, Number.NaN, Number.MAX_VALUE]) expect(normalizeChurchBrand({ logoMediaId }).logoMediaId).toBeNull()
  })

  it('keeps the name on one trimmed line of 80 characters at most', () => {
    expect(normalizeChurchName('  Église de la Grâce \n')).toBe('Église de la Grâce')
    expect(normalizeChurchName('Église\nde la\tGrâce')).toBe('Église de la Grâce')
    expect(normalizeChurchName(null)).toBe('')
    const long = normalizeChurchName(`${'a'.repeat(79)}  ${'b'.repeat(10)}`)
    expect(long).toBe('a'.repeat(79))
    expect(normalizeChurchName('é'.repeat(120))).toHaveLength(CHURCH_NAME_MAX_LENGTH)
  })

  it('keeps the relayed logo source only with a chosen logo, and compares identities field by field', () => {
    const projected: ProjectedChurchBrand = { ...grace, logoSrc: 'media://m/6' }
    expect(normalizeProjectedChurchBrand(projected)).toEqual(projected)
    expect(normalizeProjectedChurchBrand({ ...projected, logoMediaId: null })).toEqual({ ...grace, logoMediaId: null })
    expect(normalizeProjectedChurchBrand({ ...grace, logoSrc: '  ' })).toEqual(grace)
    expect(normalizeProjectedChurchBrand({ ...grace, logoSrc: 42 })).toEqual(grace)
    expect(normalizeProjectedChurchBrand(null)).toEqual(DEFAULT_CHURCH_BRAND)
    expect(sameChurchBrand(projected, { ...projected })).toBe(true)
    expect(sameChurchBrand(projected, grace)).toBe(false)
    expect(sameChurchBrand(grace, { ...grace, size: 'small' })).toBe(false)
  })

  it('resolves the logo in the media library: images and logos with a readable file, never a video', () => {
    expect(media.filter(isChurchLogoCandidate).map((item) => item.id)).toEqual([6, 7, 8])
    expect(findChurchLogo(media, 6)?.title).toBe('Logo église')
    expect(findChurchLogo(media, 5)).toBeUndefined()
    expect(findChurchLogo(media, null)).toBeUndefined()
    expect(projectChurchBrand(grace, media)).toEqual({ ...grace, logoSrc: 'media://m/6' })
    expect(projectChurchBrand({ ...grace, logoMediaId: 7 }, media).logoSrc).toBe('media://m/7')
    // Vidéo, fichier introuvable, média supprimé : pas de logo, sans erreur.
    for (const logoMediaId of [5, 8, 99]) expect(projectChurchBrand({ ...grace, logoMediaId }, media)).toEqual({ ...grace, logoMediaId })
    expect(projectChurchBrand(undefined, media)).toEqual(DEFAULT_CHURCH_BRAND)
  })

  it('shows only what the display mode asks for and what is filled in', () => {
    const projected = { ...grace, logoSrc: 'media://m/6' }
    expect(churchBrandParts(projected)).toEqual({ logo: true, name: true })
    expect(churchBrandParts({ ...projected, display: 'name' })).toEqual({ logo: false, name: true })
    expect(churchBrandParts({ ...projected, display: 'logo' })).toEqual({ logo: true, name: false })
    expect(churchBrandParts({ ...projected, display: 'hidden' })).toEqual({ logo: false, name: false })
    expect(churchBrandParts({ ...grace, name: '' })).toEqual({ logo: false, name: false })
    expect(churchBrandParts({ ...grace, display: 'logo' })).toEqual({ logo: false, name: false })
  })

  it('stays off the black, blank and shared-window screens, and off the home screen unless asked', () => {
    for (const screen of ['welcome', 'clear', 'verse', 'song', 'text', 'image', 'timer', 'poll'] as const) expect(churchBrandShownOn(screen, false), screen).toBe(true)
    for (const screen of ['black', 'blank', 'liveCapture'] as const) expect(churchBrandShownOn(screen, true), screen).toBe(false)
    expect(churchBrandShownOn('home', false)).toBe(false)
    expect(churchBrandShownOn('home', true)).toBe(true)
  })

  it('moves to the opposite vertical corner when the reference holds the same edge or the lower third holds the bottom', () => {
    expect(churchBrandPlacement('top-left', null)).toBe('top-left')
    expect(churchBrandPlacement('top-left', DEFAULT_REFERENCE_STYLE)).toBe('bottom-left')
    expect(churchBrandPlacement('bottom-right', DEFAULT_REFERENCE_STYLE)).toBe('bottom-right')
    expect(churchBrandPlacement('bottom-right', { preset: 'capsule', position: 'bottom-right' })).toBe('top-right')
    expect(churchBrandPlacement('top-right', { preset: 'minimal', position: 'top-right' })).toBe('bottom-right')
    // Même bord : une référence centrée, ou longue au coin opposé, s'étend jusqu'à l'identité.
    expect(churchBrandPlacement('top-right', { preset: 'badge', position: 'top-center' })).toBe('bottom-right')
    expect(churchBrandPlacement('bottom-left', { preset: 'capsule', position: 'bottom-center' })).toBe('top-left')
    expect(churchBrandPlacement('bottom-right', { preset: 'capsule', position: 'bottom-center' })).toBe('top-right')
    expect(churchBrandPlacement('top-right', DEFAULT_REFERENCE_STYLE)).toBe('bottom-right')
    expect(churchBrandPlacement('bottom-left', { preset: 'encadre', position: 'top-center' })).toBe('bottom-left')
    // « Sous le verset » n'occupe aucun bord.
    expect(churchBrandPlacement('bottom-left', { preset: 'classique', position: 'bottom-left' })).toBe('bottom-left')
    expect(churchBrandPlacement('top-right', { preset: 'classique', position: 'top-right' })).toBe('top-right')
    // Le bandeau occupe tout le bas, quelle que soit la position enregistrée.
    expect(churchBrandPlacement('bottom-left', { preset: 'bandeau', position: 'top-left' })).toBe('top-left')
    expect(churchBrandPlacement('bottom-right', { preset: 'bandeau', position: 'top-left' })).toBe('top-right')
    expect(churchBrandPlacement('top-right', { preset: 'bandeau', position: 'top-right' })).toBe('top-right')
  })

  it('describes the room the fitted text leaves to the shown identity, and nothing when it is not shown', () => {
    const shown: ProjectedChurchBrand = { ...grace, position: 'bottom-right', size: 'medium', showOnHome: false, logoSrc: 'media://m/6' }
    expect(churchBrandLayout(shown, 'verse', null)).toBe('bottom-right:medium:logo')
    expect(churchBrandLayout({ ...shown, display: 'name' }, 'text')).toBe('bottom-right:medium:name')
    expect(churchBrandLayout({ ...shown, logoSrc: undefined }, 'song')).toBe('bottom-right:medium:name')
    // Le coin évité suit la référence : le bandeau renvoie l'identité en haut.
    expect(churchBrandLayout({ ...shown, size: 'large' }, 'verse', { preset: 'bandeau', position: 'top-left' })).toBe('top-right:large:logo')
    expect(churchBrandLayout(shown, 'black')).toBe('')
    expect(churchBrandLayout(shown, 'home')).toBe('')
    expect(churchBrandLayout({ ...shown, display: 'hidden' }, 'verse')).toBe('')
    expect(churchBrandLayout({ ...shown, name: '', logoSrc: undefined }, 'verse')).toBe('')
  })
})

describe('identité de l’église : validation IPC', () => {
  it('accepts a complete identity as a detached copy without unknown fields', () => {
    expect(churchBrand({ ...grace, futur: 1 }, 'Identité')).toEqual(grace)
    expect(churchBrand({ ...grace, logoMediaId: null }, 'Identité')).toEqual({ ...grace, logoMediaId: null })
  })

  it('refuses a partial identity, an unknown value, a long name or a path instead of a media id', () => {
    expect(() => churchBrand({ name: 'Église' }, 'Identité')).toThrow('Identité, champ « logoMediaId » invalide')
    expect(() => churchBrand({ ...grace, position: 'center' }, 'Identité')).toThrow('Identité, champ « position » invalide')
    expect(() => churchBrand({ ...grace, name: 'a'.repeat(81) }, 'Identité')).toThrow('80 caractères au plus')
    expect(() => churchBrand({ ...grace, logoMediaId: 'C:/logo.png' }, 'Identité')).toThrow('entier positif attendu')
    expect(() => churchBrand({ ...grace, showOnHome: 1 }, 'Identité')).toThrow('booléen attendu')
  })

  it('relays only a media:// logo source to the outputs', () => {
    expect(projectedChurchBrand({ ...grace, logoSrc: 'media://m/6' }, 'Identité')).toEqual({ ...grace, logoSrc: 'media://m/6' })
    expect(projectedChurchBrand(grace, 'Identité')).toEqual(grace)
    for (const logoSrc of ['C:\\logos\\eglise.png', 'file:///C:/eglise.png', 'media://m/', 'media://poster/6', 'data:image/png;base64,AAAA', 6]) {
      expect(() => projectedChurchBrand({ ...grace, logoSrc }, 'Identité'), String(logoSrc)).toThrow('Identité, champ « logoSrc » invalide')
    }
  })
})
