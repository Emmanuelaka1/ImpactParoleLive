// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { composeImage, textLines } from '@/lib/imageComposition'
import { DEFAULT_COMPOSITION } from '@shared/imageStudio'

const context = {
  drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(), fillText: vi.fn(),
  measureText: vi.fn((value: string) => ({ width: value.length * 20 })),
  globalAlpha: 1, font: '', textBaseline: '', fillStyle: '', shadowColor: '', shadowBlur: 0
}
let canvas: HTMLCanvasElement
beforeEach(() => {
  vi.clearAllMocks()
  context.globalAlpha = 1
  vi.stubGlobal('Image', class {
    onload?: () => void
    onerror?: () => void
    naturalWidth = 1600
    naturalHeight = 900
    set src(value: string) {
      if (value === 'tall-logo') { this.naturalWidth = 100; this.naturalHeight = 2000 }
      if (value === 'bad') this.onerror?.(); else this.onload?.()
    }
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvas = this
    return context as unknown as CanvasRenderingContext2D
  } as typeof HTMLCanvasElement.prototype.getContext)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,copy')
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('composition PNG locale', () => {
  it('recadre sans déformer vers un carré et dessine le texte exact, sans générateur IA', async () => {
    const png = await composeImage({ source: 'base', ratio: '1:1', composition: { ...DEFAULT_COMPOSITION, text: 'Grâce & paix\nJean 3:16', textY: 50 } })
    expect(png).toBe('data:image/png;base64,copy')
    expect([canvas.width, canvas.height]).toEqual([1024, 1024])
    expect(context.drawImage.mock.calls[0].slice(1)).toEqual([350, 0, 900, 900, 0, 0, 1024, 1024])
    expect(context.fillText.mock.calls.map((call) => call[0])).toEqual(['Grâce & paix', 'Jean 3:16'])
    expect(canvas.toDataURL).toHaveBeenCalledWith('image/png')
  })
  it('conserve le logo séparé, son ratio et son opacité', async () => {
    await composeImage({ source: 'base', logoSource: 'logo', ratio: '16:9', composition: { ...DEFAULT_COMPOSITION, logoWidth: 25, logoOpacity: .5, logoX: 10, logoY: 20 } })
    expect(context.drawImage).toHaveBeenCalledTimes(2)
    expect(context.drawImage.mock.calls[1].slice(1)).toEqual([128, 144, 320, 180])
    expect(context.globalAlpha).toBe(.5)
    expect(context.save).toHaveBeenCalledOnce()
    expect(context.restore).toHaveBeenCalledOnce()
  })
  it('refuse une image illisible et le texte débordant au lieu de sauvegarder une copie tronquée', async () => {
    await expect(composeImage({ source: 'bad', ratio: '16:9', composition: DEFAULT_COMPOSITION })).rejects.toThrow('image-load')
    await expect(composeImage({ source: 'base', ratio: '16:9', composition: { ...DEFAULT_COMPOSITION, text: 'Une ligne\nDeux lignes', textY: 90, fontSize: 100 } })).rejects.toThrow('text-overflow')
    expect(HTMLCanvasElement.prototype.toDataURL).not.toHaveBeenCalled()
  })
  it('garde un logo très haut dans les marges même avec une position hors cadre', async () => {
    await composeImage({ source: 'base', logoSource: 'tall-logo', ratio: '16:9', composition: { ...DEFAULT_COMPOSITION, logoWidth: 50, logoX: 90, logoY: 90 } })
    const [, x, y, width, height] = context.drawImage.mock.calls[1]
    expect(x).toBeGreaterThanOrEqual(1280 * .03)
    expect(y).toBeGreaterThanOrEqual(720 * .03 - .0001)
    expect(x + width).toBeLessThanOrEqual(1280 * .97 + .0001)
    expect(y + height).toBeLessThanOrEqual(720 * .97 + .0001)
    expect(width / height).toBeCloseTo(100 / 2000)
  })
  it('préserve paragraphes et mots lors du retour à la ligne', () => {
    expect(textLines('Un texte long\n\nDernière ligne', 8, (text) => text.length)).toEqual(['Un texte', 'long', '', 'Dernière', 'ligne'])
  })
})
