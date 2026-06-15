import { contextBridge, ipcRenderer } from 'electron'
import type {
  BibleVersion,
  BibleBook,
  VerseResult,
  VerseComparison,
  VideoControl,
  ProjectionBackground,
  DisplayInfo,
  ProjectionPayload,
  Song,
  SongDetail,
  SongCollection,
  MediaItem,
  MediaPatch,
  DerouleItem,
  AppSettingsView,
  CurrentService,
  ActionResult
} from '../shared/types'

const api = {
  bible: {
    versions: (): Promise<BibleVersion[]> => ipcRenderer.invoke('bible:versions'),
    search: (query: string, versionId?: number): Promise<VerseResult[]> =>
      ipcRenderer.invoke('bible:search', query, versionId),
    books: (versionId?: number): Promise<BibleBook[]> => ipcRenderer.invoke('bible:books', versionId),
    chapterVerses: (versionId: number, bookId: number, chapter: number): Promise<VerseResult[]> =>
      ipcRenderer.invoke('bible:chapterVerses', versionId, bookId, chapter),
    compare: (query: string): Promise<VerseComparison[]> => ipcRenderer.invoke('bible:compare', query),
    import: (): Promise<ActionResult> => ipcRenderer.invoke('bible:import')
  },
  service: {
    current: (): Promise<CurrentService> => ipcRenderer.invoke('service:current')
  },
  backup: {
    create: (): Promise<ActionResult> => ipcRenderer.invoke('backup:create'),
    restore: (): Promise<ActionResult> => ipcRenderer.invoke('backup:restore')
  },
  songs: {
    list: (query?: string): Promise<Song[]> => ipcRenderer.invoke('songs:list', query),
    get: (id: number): Promise<SongDetail | null> => ipcRenderer.invoke('songs:get', id),
    create: (title: string): Promise<SongDetail> => ipcRenderer.invoke('songs:create', title),
    save: (song: SongDetail): Promise<SongDetail> => ipcRenderer.invoke('songs:save', song),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('songs:remove', id),
    importFile: (): Promise<SongDetail | null> => ipcRenderer.invoke('songs:importFile'),
    exportFile: (id: number): Promise<ActionResult> => ipcRenderer.invoke('songs:exportFile', id),
    collections: (id: number): Promise<number[]> => ipcRenderer.invoke('songs:collections', id),
    setCollections: (id: number, ids: number[]): Promise<void> => ipcRenderer.invoke('songs:setCollections', id, ids)
  },
  collections: {
    list: (): Promise<SongCollection[]> => ipcRenderer.invoke('collections:list'),
    create: (name: string): Promise<SongCollection> => ipcRenderer.invoke('collections:create', name),
    rename: (id: number, name: string): Promise<void> => ipcRenderer.invoke('collections:rename', id, name),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('collections:remove', id),
    songs: (id: number): Promise<Song[]> => ipcRenderer.invoke('collections:songs', id),
    add: (collectionId: number, songId: number): Promise<void> => ipcRenderer.invoke('collections:add', collectionId, songId),
    reorder: (collectionId: number, songIds: number[]): Promise<void> => ipcRenderer.invoke('collections:reorder', collectionId, songIds)
  },
  media: {
    list: (category?: string): Promise<MediaItem[]> => ipcRenderer.invoke('media:list', category),
    import: (): Promise<MediaItem[]> => ipcRenderer.invoke('media:import'),
    update: (id: number, patch: MediaPatch): Promise<MediaItem | null> => ipcRenderer.invoke('media:update', id, patch)
  },
  deroule: {
    current: (): Promise<DerouleItem[]> => ipcRenderer.invoke('deroule:current'),
    save: (items: DerouleItem[]): Promise<void> => ipcRenderer.invoke('deroule:save', items)
  },
  settings: {
    get: (): Promise<AppSettingsView> => ipcRenderer.invoke('settings:get'),
    save: (patch: Partial<AppSettingsView>): Promise<AppSettingsView> => ipcRenderer.invoke('settings:save', patch)
  },
  projection: {
    show: (payload: ProjectionPayload): Promise<boolean> =>
      ipcRenderer.invoke('projection:show', payload),
    // Souscription côté fenêtre de projection
    onUpdate: (cb: (payload: ProjectionPayload) => void): (() => void) => {
      const handler = (_e: unknown, payload: ProjectionPayload): void => cb(payload)
      ipcRenderer.on('projection:update', handler)
      return () => ipcRenderer.removeListener('projection:update', handler)
    },
    // Contrôle de la vidéo projetée
    control: (cmd: VideoControl): Promise<void> => ipcRenderer.invoke('projection:control', cmd),
    onControl: (cb: (cmd: VideoControl) => void): (() => void) => {
      const handler = (_e: unknown, cmd: VideoControl): void => cb(cmd)
      ipcRenderer.on('projection:control', handler)
      return () => ipcRenderer.removeListener('projection:control', handler)
    },
    // Fond d'image/voile (opérateur → projection)
    setBackground: (bg: ProjectionBackground): Promise<void> => ipcRenderer.invoke('projection:background', bg),
    onBackground: (cb: (bg: ProjectionBackground) => void): (() => void) => {
      const handler = (_e: unknown, bg: ProjectionBackground): void => cb(bg)
      ipcRenderer.on('projection:background', handler)
      return () => ipcRenderer.removeListener('projection:background', handler)
    },
    // Thème (opérateur → projection, application à chaud)
    setTheme: (theme: string): Promise<void> => ipcRenderer.invoke('projection:theme', theme),
    onTheme: (cb: (theme: string) => void): (() => void) => {
      const handler = (_e: unknown, theme: string): void => cb(theme)
      ipcRenderer.on('projection:theme', handler)
      return () => ipcRenderer.removeListener('projection:theme', handler)
    }
  },
  screens: {
    list: (): Promise<DisplayInfo[]> => ipcRenderer.invoke('screens:list'),
    setProjection: (displayId: number): Promise<void> => ipcRenderer.invoke('screens:setProjection', displayId),
    setMirror: (displayIds: number[]): Promise<void> => ipcRenderer.invoke('screens:setMirror', displayIds)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
