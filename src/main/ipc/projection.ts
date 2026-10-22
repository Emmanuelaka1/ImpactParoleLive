import { ipcMain } from 'electron'
import type { WindowManager } from '../windows'
import type { ProjectionBackground, ProjectionPayload, ReturnTimer, VideoControl } from '../../shared/types'
import { anyNumber, boolean, finite, nullable, object, oneOf, optional, record, text, type Validator } from './validate'
import { themePayload } from './themeValidation'
import { referenceStyle } from './referenceStyleValidation'
import { timerStyle } from './timerStyleValidation'
import { projectedChurchBrand } from './churchBrandValidation'

const PAYLOAD_KINDS = ['verse', 'song', 'image', 'timer', 'poll', 'text', 'liveCapture', 'home', 'black', 'blank', 'clear'] as const

/**
 * Contenu projeté : relayé tel quel aux sorties (jamais à SQLite ni au disque), seule sa
 * nature est vérifiée pour écarter un envoi qui n'est pas un contenu de projection.
 */
export const projectionPayload: Validator<ProjectionPayload> = (value, label) => {
  const payload = record(value, label)
  oneOf(PAYLOAD_KINDS)(payload.kind, `${label}, champ « kind »`)
  return payload as unknown as ProjectionPayload
}

const showOptions = optional(object<{ preserveReturn?: boolean }>({ preserveReturn: optional(boolean) }))

/** Fond d'image/vidéo + voile (le renderer borne le voile entre 0 et 1). */
export const projectionBackground = object<ProjectionBackground>({
  src: optional(text(100_000)),
  mediaType: optional(oneOf(['image', 'video'] as const)),
  scrim: anyNumber
})

export const videoControl = object<VideoControl>({
  action: oneOf(['toggle', 'play', 'pause', 'stop', 'mute', 'volume', 'loop', 'seek'] as const),
  value: optional(finite())
})

export const returnTimer = object<ReturnTimer>({
  text: text(1_000),
  label: optional(text(1_000)),
  alert: optional(oneOf(['warn', 'over'] as const)),
  // Part écoulée de la durée, pour la barre de progression (le moteur la borne entre 0 et 1).
  progress: optional(finite(0, 1))
})

/**
 * Relais opérateur → sorties : projection assemblée, écran de retour pasteur, commandes vidéo,
 * thème, style de la référence biblique et styles de l'horloge et des minuteurs.
 */
export function registerProjectionIpc(windows: WindowManager): void {
  ipcMain.handle('projection:show', (_e, payload: unknown, options: unknown) =>
    windows.showProjection(projectionPayload(payload, 'Contenu projeté'), showOptions(options, 'Options de projection')))
  ipcMain.handle('projection:control', (_e, command: unknown) =>
    windows.relayToOutputs('projection:control', videoControl(command, 'Commande vidéo')))
  // Thème : référence et variables résolues par la régie, vérifiées avant d'être posées sur :root.
  ipcMain.handle('projection:theme', (_e, theme: unknown) =>
    windows.relayToOutputs('projection:theme', themePayload(theme, 'Thème')))
  // Style de la référence biblique : mémorisé par le main et rejoué aux sorties qui (re)chargent.
  ipcMain.handle('projection:referenceStyle', (_e, style: unknown) =>
    windows.setReferenceStyle(referenceStyle(style, 'Style de référence')))
  // Styles de l'horloge, du minuteur pasteur et du compte à rebours : même mémorisation et rejeu.
  ipcMain.handle('projection:timerStyle', (_e, style: unknown) =>
    windows.setTimerStyle(timerStyle(style, 'Style des minuteurs')))
  // Identité de l'église (nom, logo déjà résolu en media://m/<id>) : même mémorisation et rejeu.
  ipcMain.handle('projection:churchBrand', (_e, brand: unknown) =>
    windows.setChurchBrand(projectedChurchBrand(brand, 'Identité de l’église')))
  ipcMain.handle('projection:background', (_e, background: unknown) =>
    windows.setProjectionBackground(projectionBackground(background, 'Fond de projection')))
  ipcMain.handle('return:timer', (_e, timer: unknown) => windows.setReturnTimer(returnTimer(timer, 'Décompteur pasteur')))
  ipcMain.handle('return:content', (_e, payload: unknown) =>
    windows.setReturnContent(nullable(projectionPayload)(payload, 'Contenu pasteur')))
  ipcMain.handle('return:background', (_e, background: unknown) =>
    windows.setReturnBackground(projectionBackground(background, 'Fond pasteur')))
}
