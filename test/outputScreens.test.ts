import { describe, expect, it } from 'vitest'
import type { DisplayInfo } from '@shared/types'
import { returnAfterProjectionChange, returnScreenOptions } from '@/lib/outputScreens'

const monitors: DisplayInfo[] = [
  { id: 1, label: 'Moniteur 1', width: 1920, height: 1080, primary: true },
  { id: 2, label: 'Moniteur 2', width: 1920, height: 1080, primary: false },
  { id: 3, label: 'Moniteur 3', width: 1280, height: 720, primary: false }
]

describe('écrans de sortie', () => {
  it('exclut la console opérateur et la projection des choix du retour pasteur', () => {
    expect(returnScreenOptions(monitors, 2).map((m) => m.id)).toEqual([3])
    expect(returnScreenOptions(monitors, null).map((m) => m.id)).toEqual([2, 3])
  })

  it('garde la console en choix explicite, mais jamais l’écran de projection', () => {
    expect(returnScreenOptions(monitors, 2, true).map((m) => m.id)).toEqual([1, 3])
  })

  it('laisse tout superposer sur un poste à écran unique quand la console est permise', () => {
    expect(returnScreenOptions([monitors[0]], 1, true).map((m) => m.id)).toEqual([1])
    expect(returnScreenOptions([monitors[0]], 1)).toEqual([])
  })

  it('libère le retour pasteur quand la projection rejoint son écran', () => {
    expect(returnAfterProjectionChange('3', '3')).toBeNull()
    expect(returnAfterProjectionChange('3', '2')).toBe('3')
    expect(returnAfterProjectionChange<number>(null, 2)).toBeNull()
  })
})
