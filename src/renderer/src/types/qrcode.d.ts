// Types du point d'entrée navigateur du paquet `qrcode`. Le renderer importe `qrcode/lib/browser`
// directement : @types/qrcode référence les types Node (flux, Buffer), qui fuiraient sinon dans tout
// le renderer. Seule la génération d'une data-URL est utilisée côté renderer (QR des sondages).
declare module 'qrcode/lib/browser' {
  export type QRCodeErrorCorrectionLevel = 'low' | 'medium' | 'quartile' | 'high' | 'L' | 'M' | 'Q' | 'H'

  export interface QRCodeToDataURLOptions {
    version?: number
    errorCorrectionLevel?: QRCodeErrorCorrectionLevel
    /** Format de la data-URL (PNG par défaut). */
    type?: 'image/png' | 'image/jpeg' | 'image/webp'
    rendererOpts?: { quality?: number }
    /** Largeur de la zone de silence, en modules. */
    margin?: number
    scale?: number
    /** Largeur imposée de l'image, en pixels. */
    width?: number
    color?: { dark?: string; light?: string }
  }

  /** Data-URL de l'image du QR code. */
  export function toDataURL(text: string, options?: QRCodeToDataURLOptions): Promise<string>
}
