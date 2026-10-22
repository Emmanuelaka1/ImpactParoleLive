import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WindowManager } from '../src/main/windows'

// Faux ipcMain : on récupère les gestionnaires enregistrés par registerScreensIpc pour les appeler
// comme le ferait le renderer, sans lancer Electron ni la vraie gestion des fenêtres.
const ipc = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>()
}))
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => { ipc.handlers.set(channel, handler) }
  }
}))

import { registerScreensIpc } from '../src/main/ipc/screens'

type ScreenMethods = Pick<WindowManager, 'listDisplays' | 'setProjectionDisplay' | 'setReturnDisplay' | 'setMirrorDisplays'>

const windows = {
  listDisplays: vi.fn<ScreenMethods['listDisplays']>(),
  setProjectionDisplay: vi.fn<ScreenMethods['setProjectionDisplay']>(),
  setReturnDisplay: vi.fn<ScreenMethods['setReturnDisplay']>(),
  setMirrorDisplays: vi.fn<ScreenMethods['setMirrorDisplays']>()
} satisfies ScreenMethods

const invoke = (channel: string, ...args: unknown[]): unknown => {
  const handler = ipc.handlers.get(channel)
  if (!handler) throw new Error(`Canal IPC absent : ${channel}`)
  return handler({ sender: {} }, ...args)
}

// Sous Linux/X11, l'identifiant d'écran dérivé de l'EDID dépasse 2^53 : il arrive au processus principal
// arrondi (nombre non « sûr »), mais stable d'un appel à l'autre. Number() évite le littéral trop précis.
const X11_DISPLAY_ID = Number('21442238669925630')

beforeEach(() => {
  vi.clearAllMocks()
  ipc.handlers.clear()
  registerScreensIpc(windows as unknown as WindowManager)
})

describe('IPC écrans : identifiants d’écran', () => {
  it('part d’un identifiant X11 qui dépasse bien les entiers sûrs tout en restant un nombre fini', () => {
    expect(X11_DISPLAY_ID).toBeGreaterThan(Number.MAX_SAFE_INTEGER)
    expect(Number.isSafeInteger(X11_DISPLAY_ID)).toBe(false)
    expect(Number.isFinite(X11_DISPLAY_ID)).toBe(true)
  })

  it('transmet un identifiant au-delà de Number.MAX_SAFE_INTEGER à l’écran de projection', () => {
    invoke('screens:setProjection', X11_DISPLAY_ID)
    expect(windows.setProjectionDisplay).toHaveBeenCalledTimes(1)
    expect(windows.setProjectionDisplay).toHaveBeenCalledWith(X11_DISPLAY_ID)
  })

  it('transmet un identifiant au-delà de Number.MAX_SAFE_INTEGER à l’écran de retour pasteur', () => {
    invoke('screens:setReturn', X11_DISPLAY_ID)
    expect(windows.setReturnDisplay).toHaveBeenCalledTimes(1)
    expect(windows.setReturnDisplay).toHaveBeenCalledWith(X11_DISPLAY_ID)
  })

  it('transmet aux miroirs les identifiants au-delà de Number.MAX_SAFE_INTEGER, mêlés à des identifiants ordinaires', () => {
    invoke('screens:setMirror', [2, X11_DISPLAY_ID, -1])
    expect(windows.setMirrorDisplays).toHaveBeenCalledTimes(1)
    expect(windows.setMirrorDisplays).toHaveBeenCalledWith([2, X11_DISPLAY_ID, -1])
  })

  it('accepte toujours les identifiants négatifs documentés', () => {
    invoke('screens:setProjection', -1)
    invoke('screens:setReturn', -10)
    expect(windows.setProjectionDisplay).toHaveBeenCalledWith(-1)
    expect(windows.setReturnDisplay).toHaveBeenCalledWith(-10)
  })

  it('refuse une chaîne comme identifiant sur chaque canal, sans atteindre la gestion des fenêtres', () => {
    expect(() => invoke('screens:setProjection', '3')).toThrow(/Écran de projection invalide/)
    expect(() => invoke('screens:setReturn', '3')).toThrow(/Écran de retour invalide/)
    expect(() => invoke('screens:setMirror', ['3'])).toThrow(/Écrans miroirs, élément 1 invalide/)
    expect(windows.setProjectionDisplay).not.toHaveBeenCalled()
    expect(windows.setReturnDisplay).not.toHaveBeenCalled()
    expect(windows.setMirrorDisplays).not.toHaveBeenCalled()
  })

  it.each([
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['null', null],
    ['undefined', undefined],
    ['un objet', { id: 2 }]
  ])('refuse %s comme identifiant de l’écran de projection', (_libelle, valeur) => {
    expect(() => invoke('screens:setProjection', valeur)).toThrow(/Écran de projection invalide/)
    expect(windows.setProjectionDisplay).not.toHaveBeenCalled()
  })

  it('désigne l’entrée fautive des miroirs et ne transmet rien dès qu’un identifiant est invalide', () => {
    expect(() => invoke('screens:setMirror', [2, X11_DISPLAY_ID, Number.NaN])).toThrow(/Écrans miroirs, élément 3 invalide/)
    expect(() => invoke('screens:setMirror', '1')).toThrow('Écrans miroirs invalide : liste attendue.')
    expect(windows.setMirrorDisplays).not.toHaveBeenCalled()
  })

  it('ferme l’écran de retour pasteur quand l’identifiant est null ou absent', () => {
    invoke('screens:setReturn', null)
    invoke('screens:setReturn')
    expect(windows.setReturnDisplay).toHaveBeenNthCalledWith(1, null)
    expect(windows.setReturnDisplay).toHaveBeenNthCalledWith(2, null)
  })
})
