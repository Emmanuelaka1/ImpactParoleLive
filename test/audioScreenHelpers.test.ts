// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { translate } from '@/lib/i18n'
import {
  blobToBase64,
  countWords,
  micStatusText,
  normalizeSpaces,
  preferredMimeType,
  realtimeIssueText,
  speechErrorText
} from '@/operator/screens/audio/helpers'

const fr = (key: string, params?: Record<string, string | number>): string => translate('fr', key, params)

describe('IA Audio — logique pure', () => {
  afterEach(() => { Reflect.deleteProperty(globalThis, 'MediaRecorder') })

  it('ramène les espaces et retours à la ligne à un seul espace', () => {
    expect(normalizeSpaces('  Jean\n 3:16 \t amen ')).toBe('Jean 3:16 amen')
    expect(normalizeSpaces(' \n ')).toBe('')
  })

  it('compte les mots de la transcription', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   ')).toBe(0)
    expect(countWords(' Car Dieu  a tant\naimé ')).toBe(5)
  })

  it('choisit le premier format d’enregistrement accepté', () => {
    expect(preferredMimeType()).toBe('')
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      value: { isTypeSupported: (type: string) => type === 'audio/webm' }
    })
    expect(preferredMimeType()).toBe('audio/webm')
  })

  it('encode un enregistrement en base64 sans l’en-tête data:', async () => {
    await expect(blobToBase64(new Blob(['recorded-audio'], { type: 'audio/webm' }), 'lecture impossible'))
      .resolves.toBe('cmVjb3JkZWQtYXVkaW8=')
  })

  it('traduit les codes Web Speech connus et garde un message inconnu tel quel', () => {
    expect(speechErrorText(fr, 'not-allowed')).toBe(fr('audio.speechError.not-allowed'))
    expect(speechErrorText(fr, 'not-allowed')).not.toBe('not-allowed')
    expect(speechErrorText(fr, 'Erreur inattendue')).toBe('Erreur inattendue')
  })

  it('traduit une fin de direct codée et garde un message brut', () => {
    expect(realtimeIssueText(fr, null)).toBe('')
    expect(realtimeIssueText(fr, { code: null, detail: 'Permission refusée' })).toBe('Permission refusée')
    expect(realtimeIssueText(fr, { code: 'closed', detail: '' })).toBe(fr('audio.realtimeError.closed', { detail: fr('audio.browserSpeechUnknown') }))
    expect(realtimeIssueText(fr, { code: 'connection_failed', detail: 'ICE' })).toBe(fr('audio.realtimeError.connection_failed', { detail: 'ICE' }))
  })

  it('libelle chaque état du micro', () => {
    expect(micStatusText(fr, 'ready')).toBe(fr('audio.micReady'))
    expect(micStatusText(fr, 'blocked')).toBe(fr('audio.micBlocked'))
    expect(micStatusText(fr, 'unsupported')).toBe(fr('audio.micUnsupported'))
    expect(micStatusText(fr, 'unknown')).toBe(fr('audio.micNeedPermission'))
  })
})
