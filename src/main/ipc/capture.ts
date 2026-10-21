import { desktopCapturer, ipcMain } from 'electron'
import type { WindowManager } from '../windows'
import type { DesktopCaptureSource } from '../../shared/types'
import { oneOf } from './validate'

export function registerCaptureIpc(windows: WindowManager): void {
  ipcMain.handle('capture:sources', async (_e, rawKind: unknown): Promise<DesktopCaptureSource[]> => {
    const kind = oneOf(['screen', 'window'] as const)(rawKind, 'Type de source')
    const sources = await desktopCapturer.getSources({ types: [kind], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true })
    // La console elle-même n'est jamais proposée comme source (capture en miroir infini).
    const operatorSource = windows.operator()?.getMediaSourceId()
    return sources
      .filter((source) => source.id !== operatorSource)
      .map((source) => ({ id: source.id, name: source.name, kind, thumbnail: source.thumbnail.toDataURL() }))
  })
}
