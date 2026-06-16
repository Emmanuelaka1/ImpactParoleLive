import { useEffect, useRef, useState } from 'react'
import type { VerseResult } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { detectReferences } from '@/lib/refdetect'
import { addToDeroule } from '@/lib/deroule'
import type { Stage } from '../stage'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SpeechRec = (typeof window !== 'undefined' && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)) || null

/**
 * Module IA audio (§7) — transcription en direct (Web Speech API si disponible, sinon saisie manuelle)
 * + détection de références bibliques. Le texte projeté provient **toujours** de la Bible embarquée
 * (récupéré par la recherche), jamais inventé (§7.6), et requiert une **validation humaine** (§7.5).
 */
export default function IAAudioScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [transcript, setTranscript] = useState('')
  const [listening, setListening] = useState(false)
  const [hits, setHits] = useState<VerseResult[]>([])
  const reco = useRef<any>(null)

  // Détection (déclenchée à chaque pause de frappe/transcription) → validation via la vraie Bible.
  useEffect(() => {
    const id = setTimeout(async () => {
      const refs = detectReferences(transcript).slice(0, 8)
      // Recherches indépendantes → en parallèle.
      const results = await Promise.all(refs.map((r) => api.bible.search(r.reference)))
      const seen = new Set<string>()
      const found = results
        .map((res) => res[0])
        .filter((h): h is VerseResult => !!h && !seen.has(h.reference) && (seen.add(h.reference), true))
      setHits(found)
    }, 400)
    return () => clearTimeout(id)
  }, [transcript])

  const startListening = (): void => {
    if (!SpeechRec) return
    const r = new SpeechRec()
    r.lang = 'fr-FR'; r.continuous = true; r.interimResults = false
    r.onresult = (e: any): void => {
      let s = ''
      for (let i = e.resultIndex; i < e.results.length; i++) s += e.results[i][0].transcript
      setTranscript((prev) => `${prev} ${s}`.trim())
    }
    r.onend = (): void => setListening(false)
    r.onerror = (): void => setListening(false)
    r.start(); reco.current = r; setListening(true)
  }
  const stopListening = (): void => { reco.current?.stop(); setListening(false) }
  useEffect(() => () => reco.current?.stop(), [])

  const projectHit = (h: VerseResult): void => {
    const title = `${h.reference} · ${h.versionCode}`
    stage.go({ kind: 'verse', text: h.text, reference: title }, { title, text: h.text })
  }
  const addHit = (h: VerseResult): void => { void addToDeroule(`${h.reference} (${h.versionCode})`, 'verse', { kind: 'verse', text: h.text, reference: `${h.reference} · ${h.versionCode}` }) }

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-microphone" /> {t('audio.title')}
          <span className="ch-r">
            {SpeechRec ? (
              listening
                ? <button className="btn primary" onClick={stopListening}><i className="ti ti-player-stop" /> {t('audio.stop')}</button>
                : <button className="btn" onClick={startListening}><i className="ti ti-microphone" /> {t('audio.listen')}</button>
            ) : (
              <span className="hint">{t('audio.noSpeech')}</span>
            )}
          </span>
        </div>
        {listening && <div className="flashline"><span className="rec-dot" /> {t('audio.listening')}</div>}
        <textarea className="ftext" style={{ minHeight: 240 }} value={transcript} placeholder={t('audio.placeholder')} onChange={(e) => setTranscript(e.target.value)} />
        <p className="pcap"><i className="ti ti-shield-check" /> {t('audio.safety')}</p>
      </div>

      <div className="card">
        <div className="ch"><i className="ti ti-list-search" /> {t('audio.detected')}</div>
        {hits.length === 0 ? (
          <div className="empty">{t('audio.none')}</div>
        ) : (
          hits.map((h, i) => {
            const title = `${h.reference} · ${h.versionCode}`
            return (
              <div className="res" key={`${h.reference}-${i}`}>
                <div className="r">{h.reference} — {h.versionCode}</div>
                <div className="t">{h.text}</div>
                <div className="acts">
                  <button className="btn" onClick={() => stage.preview({ title, text: h.text }, { kind: 'verse', text: h.text, reference: title })}><i className="ti ti-eye" /> {t('btn.preview')}</button>
                  <button className="btn" onClick={() => addHit(h)}><i className="ti ti-list-check" /> {t('btn.toDeroule')}</button>
                  <button className="btn primary" onClick={() => projectHit(h)}><i className="ti ti-player-play" /> {t('btn.project')}</button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
