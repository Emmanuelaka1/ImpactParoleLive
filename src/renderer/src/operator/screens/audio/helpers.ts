/**
 * Logique pure de l'écran IA Audio : format d'enregistrement, encodage, texte
 * transcrit et messages d'état traduits. Sans React ni IPC.
 */
import type { RealtimeErrorCode } from '@/lib/realtimeTranscription'
import type { Translator } from '@/lib/i18n'

export type MicStatus = 'unknown' | 'ready' | 'blocked' | 'unsupported'

/** Erreur Realtime gardée en code et traduite au rendu ; code null = message brut (micro, IPC). */
export interface RealtimeIssue {
  code: RealtimeErrorCode | 'closed' | null
  detail: string
}

/** Premier format d'enregistrement accepté par MediaRecorder ('' = format par défaut). */
export function preferredMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  return candidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? ''
}

/** Contenu base64 d'un enregistrement, sans l'en-tête `data:…;base64,`. */
export function blobToBase64(blob: Blob, readError: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error(readError))
    reader.onload = () => {
      const value = String(reader.result ?? '')
      resolve(value.includes(',') ? value.split(',', 2)[1] : value)
    }
    reader.readAsDataURL(blob)
  })
}

/** Espaces consécutifs (retours à la ligne compris) ramenés à un seul, bords retirés. */
export function normalizeSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

/** Codes Web Speech (« not-allowed », « no-speech »…) traduits ; un autre message reste brut. */
export function speechErrorText(t: Translator, code: string): string {
  const key = `audio.speechError.${code}`
  return t(key) === key ? code : t(key)
}

export function realtimeIssueText(t: Translator, issue: RealtimeIssue | null): string {
  if (!issue) return ''
  if (!issue.code) return issue.detail
  return t(`audio.realtimeError.${issue.code}`, { detail: issue.detail || t('audio.browserSpeechUnknown') })
}

export function micStatusText(t: Translator, status: MicStatus): string {
  if (status === 'ready') return t('audio.micReady')
  if (status === 'blocked') return t('audio.micBlocked')
  if (status === 'unsupported') return t('audio.micUnsupported')
  return t('audio.micNeedPermission')
}
