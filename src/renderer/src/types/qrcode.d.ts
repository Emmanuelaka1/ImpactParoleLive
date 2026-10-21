// Types navigateur du paquet `qrcode`, substitués à @types/qrcode par `paths` (tsconfig.web.json) :
// ce dernier référence les types Node (flux, Buffer), qui fuiraient alors dans tout le renderer.
// Seule la génération d'une data-URL est utilisée côté renderer (QR des sondages).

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

declare const QRCode: { toDataURL: typeof toDataURL }
export default QRCode
