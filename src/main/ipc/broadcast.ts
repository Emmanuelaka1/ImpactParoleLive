import { ipcMain } from 'electron'
import { answerBroadcastOffer, startBroadcastServer, stopBroadcastServer, takeBroadcastOffers } from '../liveBroadcast'
import type { BrowserBroadcastAnswer } from '../../shared/types'
import { object, oneOf, text } from './validate'

/** Réponse SDP de la régie à une offre WebRTC d'un spectateur. */
export const broadcastAnswer = object<BrowserBroadcastAnswer>({
  sdp: text(1_000_000),
  type: oneOf(['answer'] as const)
})

export function registerBroadcastIpc(): void {
  ipcMain.handle('broadcast:start', () => startBroadcastServer())
  ipcMain.handle('broadcast:stop', () => stopBroadcastServer())
  ipcMain.handle('broadcast:offers', () => takeBroadcastOffers())
  ipcMain.handle('broadcast:answer', (_e, id: unknown, answer: unknown) =>
    answerBroadcastOffer(text(200, 1)(id, 'Offre de diffusion'), broadcastAnswer(answer, 'Réponse de diffusion')))
}
