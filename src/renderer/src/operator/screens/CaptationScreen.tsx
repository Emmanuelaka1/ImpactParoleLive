import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import { formatDuration as fmt } from '@/lib/format'

interface Recording { id: number; url: string; seconds: number; label: string }

/**
 * Module Captation & enregistrement (§36, V2/V3) — volet audio fonctionnel via MediaRecorder
 * (enregistre l'entrée audio par défaut). La captation vidéo multi-caméra via clients mobiles
 * nécessite le serveur de session (V3) et est ici signalée comme telle.
 */
export default function CaptationScreen(): JSX.Element {
  const t = useT()
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const recRef = useRef<Recording[]>([])
  recRef.current = recordings // pour révoquer les blob URLs au démontage

  useEffect(() => {
    if (!recording) return
    const id = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(id)
  }, [recording])
  useEffect(() => () => {
    recRef.current.forEach((r) => URL.revokeObjectURL(r.url))
    recorder.current?.stream.getTracks().forEach((tr) => tr.stop())
  }, [])

  const start = async (): Promise<void> => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunks.current = []
      mr.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      mr.onstop = () => {
        const url = URL.createObjectURL(new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' }))
        const seconds = Math.round((performance.now() - startedAt.current) / 1000)
        setRecordings((r) => [{ id: Date.now(), url, seconds, label: `Enregistrement ${r.length + 1}` }, ...r])
        stream.getTracks().forEach((tr) => tr.stop())
      }
      startedAt.current = performance.now()
      mr.start()
      recorder.current = mr
      setElapsed(0)
      setRecording(true)
    } catch {
      setError(t('rec.noMic'))
    }
  }
  const stop = (): void => { recorder.current?.stop(); setRecording(false) }
  const remove = (id: number): void => setRecordings((r) => {
    const rec = r.find((x) => x.id === id)
    if (rec) URL.revokeObjectURL(rec.url)
    return r.filter((x) => x.id !== id)
  })

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-microphone-2" /> {t('rec.audioTitle')}</div>
        <div className="big-timer" style={recording ? { color: 'var(--danger, #e24b4a)' } : undefined}>
          {recording && <span className="rec-dot" />}{fmt(elapsed)}
        </div>
        <div className="timer-ctrls">
          {recording
            ? <button className="btn primary" onClick={stop}><i className="ti ti-player-stop" /> {t('rec.stop')}</button>
            : <button className="btn primary" onClick={() => void start()}><i className="ti ti-player-record" /> {t('rec.start')}</button>}
        </div>
        {error && <div className="flashline" style={{ color: 'var(--danger, #e24b4a)' }}><i className="ti ti-alert-triangle" /> {error}</div>}
        <p className="pcap"><i className="ti ti-device-mobile" /> {t('rec.cameraNote')}</p>
      </div>

      <div className="card">
        <div className="ch"><i className="ti ti-microphone-2" /> {t('rec.recordings')}</div>
        {recordings.length === 0 ? (
          <div className="empty">{t('rec.empty')}</div>
        ) : (
          recordings.map((r) => (
            <div className="res" key={r.id}>
              <div className="r">{r.label} <span className="meta">{fmt(r.seconds)}</span></div>
              <audio controls src={r.url} style={{ width: '100%', marginTop: 8 }} />
              <div className="acts" style={{ marginTop: 8 }}>
                <a className="btn" href={r.url} download={`${r.label}.webm`}><i className="ti ti-download" /> {t('rec.download')}</a>
                <button className="btn" onClick={() => remove(r.id)} style={{ color: 'var(--danger, #e24b4a)' }}><i className="ti ti-trash" /> {t('poll.delete')}</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
