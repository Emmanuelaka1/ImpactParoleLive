import { useSyncExternalStore } from 'react'
import type { SongDetail } from '@shared/types'

export interface SongDraftSession {
  song: SongDetail | null
  draft: SongDetail | null
  editMode: 'structured' | 'sections'
  structuredText: string
  saving: boolean
  working: boolean
  saveIssue: 'conflict' | 'failed' | null
}

const emptySession = (): SongDraftSession => ({
  song: null, draft: null, editMode: 'structured', structuredText: '', saving: false, working: false, saveIssue: null
})

// The operator owns one editor for the lifetime of its window. Keeping it outside
// the tab also lets an in-flight save finish safely while that tab is unmounted.
// This is deliberately a draft, not an automatic write to the song library.
let session = emptySession()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const getSnapshot = (): SongDraftSession => session

export const updateSongDraftSession = (patch: Partial<SongDraftSession>): void => {
  session = { ...session, ...patch }
  listeners.forEach((listener) => listener())
}

export const clearSongDraftSession = (): void => {
  session = emptySession()
  listeners.forEach((listener) => listener())
}

export const useSongDraftSession = (): SongDraftSession => useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

// Compare values rather than property insertion order (IPC and imports may
// construct otherwise identical objects in a different order).
export const sameSongContent = (left: SongDetail, right: SongDetail): boolean =>
  left.id === right.id && left.title === right.title && left.author === right.author
  && left.language === right.language && left.ccli === right.ccli
  && left.sections.length === right.sections.length
  && left.sections.every((section, index) => {
    const other = right.sections[index]
    return section.type === other.type && section.order === other.order && section.lyrics === other.lyrics
  })
