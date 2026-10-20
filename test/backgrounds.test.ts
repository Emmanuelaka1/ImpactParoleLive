import { describe, expect, it } from 'vitest'
import type { AppSettingsView, MediaItem } from '@shared/types'
import {
  BACKGROUND_SETTING_KEYS,
  BACKGROUND_TARGETS,
  DEFAULT_SCRIM,
  backgroundFromSettings,
  backgroundSettingsPatch,
  buildProjectionBackground,
  clampScrim,
  defaultBackgroundId,
  defaultBackgroundScrim
} from '@/lib/backgrounds'

const settings: AppSettingsView = {
  appLanguage: 'fr', bibleLanguage: 'fr', defaultVersion: 'LSG', theme: 'Studio',
  projectionScreen: '2', returnScreen: null, mediaFolder: 'media',
  defaultProjectionBackgroundId: 1, defaultProjectionScrim: 0.3,
  defaultReturnBackgroundId: 2, defaultReturnScrim: 0.7, verseLineBreak: false
}

describe('fonds par cible', () => {
  it('décrit les quatre cibles avec des clés de réglages distinctes', () => {
    expect(BACKGROUND_TARGETS).toEqual(['projection', 'home', 'return', 'returnHome'])
    const keys = BACKGROUND_TARGETS.flatMap((target) => Object.values(BACKGROUND_SETTING_KEYS[target]))
    expect(new Set(keys).size).toBe(8)
  })

  it('lit le fond et le voile de chaque cible, avec la valeur par défaut si absente', () => {
    expect(defaultBackgroundId(settings, 'projection')).toBe(1)
    expect(defaultBackgroundId(settings, 'home')).toBeNull()
    expect(defaultBackgroundId(settings, 'return')).toBe(2)
    expect(defaultBackgroundScrim(settings, 'projection')).toBe(0.3)
    expect(defaultBackgroundScrim(settings, 'returnHome')).toBe(DEFAULT_SCRIM)
  })

  it('borne le voile entre 0 et 1', () => {
    expect(clampScrim(2)).toBe(1)
    expect(clampScrim(-1)).toBe(0)
    expect(clampScrim(Number.NaN)).toBe(DEFAULT_SCRIM)
  })

  it('construit un patch limité aux deux clés de la cible', () => {
    expect(backgroundSettingsPatch('home', 4, 0.6)).toEqual({ defaultHomeBackgroundId: 4, defaultHomeScrim: 0.6 })
    expect(backgroundSettingsPatch('returnHome', null, 0.45)).toEqual({ defaultReturnHomeBackgroundId: null, defaultReturnHomeScrim: 0.45 })
  })

  it('construit le fond projeté depuis les réglages en ignorant les médias non projetables', () => {
    const media: MediaItem[] = [
      { id: 1, type: 'video', title: 'Vidéo', category: 'Fonds', color: '#000', src: 'media://1' },
      { id: 3, type: 'logo', title: 'Logo', category: 'Logos', color: '#000', src: 'media://3' }
    ]
    expect(backgroundFromSettings(settings, media, 'projection')).toEqual({ scrim: 0.3, src: 'media://1', mediaType: 'video' })
    expect(buildProjectionBackground(media, '3', 0.5)).toEqual({ scrim: 0.5 })
  })
})
