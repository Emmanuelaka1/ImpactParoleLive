import { useEffect, useRef, useState } from 'react'
import type { ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { DEFAULT_EMPHASIS_COLOR, emphasisSet, renderEmphasis as renderVerse } from '@/lib/emphasis'
import { useOutputSettings } from '@/lib/useOutputSettings'
import { useOutputTextFit } from '@/lib/useOutputTextFit'
import { VerseReference } from '@/components/VerseReference'
import { VerseRows } from '@/components/OutputLayers'

export default function Projection(): JSX.Element {
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  const { bg, verseLineBreak } = useOutputSettings('projection')
  useEffect(() => api.projection.onUpdate(setPayload), [])
  const isVersePayload = payload?.kind === 'verse'
  const effectiveVerseLineBreak = isVersePayload ? payload.verseLineBreak ?? verseLineBreak : verseLineBreak

  const { frameRef: pcRef, textRef: txtRef, titleRef } = useOutputTextFit({
    enabled: !!payload && ['verse', 'song', 'text'].includes(payload.kind),
    content: payload,
    layout: effectiveVerseLineBreak,
    maxFontSize: 64
  })

  // Contrôle de la vidéo projetée depuis l'opérateur.
  const videoRef = useRef<HTMLVideoElement>(null)
  const liveCaptureRef = useRef<HTMLVideoElement>(null)
  const [liveCaptureError, setLiveCaptureError] = useState('')
  useEffect(() => {
    if (payload?.kind !== 'liveCapture') return
    let active = true
    let stream: MediaStream | null = null
    setLiveCaptureError('')
    const desktopVideo = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: payload.sourceId, maxFrameRate: 30 } }
    void navigator.mediaDevices.getUserMedia({ video: desktopVideo, audio: false } as unknown as MediaStreamConstraints)
      .then((nextStream) => {
        if (!active) { nextStream.getTracks().forEach((track) => track.stop()); return }
        stream = nextStream
        if (liveCaptureRef.current) {
          liveCaptureRef.current.srcObject = nextStream
          void liveCaptureRef.current.play().catch(() => undefined)
        }
      })
      .catch(() => { if (active) setLiveCaptureError('La fenêtre partagée n’est plus disponible.') })
    return () => {
      active = false
      stream?.getTracks().forEach((track) => track.stop())
      if (liveCaptureRef.current) liveCaptureRef.current.srcObject = null
    }
  }, [payload])
  useEffect(
    () =>
      api.projection.onControl((cmd) => {
        const v = videoRef.current
        if (!v) return
        switch (cmd.action) {
          // play() rejette si un pause/stop l'interrompt (enchaînement Lecture puis Stop) : sans conséquence.
          case 'toggle': if (v.paused) v.play().catch(() => undefined); else v.pause(); break
          case 'play': v.play().catch(() => undefined); break
          case 'pause': v.pause(); break
          case 'stop': v.pause(); v.currentTime = 0; break
          case 'mute': v.muted = cmd.value === 1; break
          case 'volume': v.volume = Math.max(0, Math.min(1, cmd.value ?? 1)); v.muted = (cmd.value ?? 1) === 0; break
          case 'loop': v.loop = cmd.value === 1; break
          case 'seek': v.currentTime = Math.max(0, cmd.value ?? 0); break
        }
      }),
    []
  )

  const kind = payload?.kind ?? 'welcome'
  const verseLayoutClass = isVersePayload ? (effectiveVerseLineBreak ? ' verse-lines' : ' verse-inline') : ''
  const cls = `${kind === 'black' ? 'pscreen black' : kind === 'blank' ? 'pscreen blank' : kind === 'home' ? 'pscreen home' : 'pscreen'}${verseLayoutClass}`
  const showScrim = kind !== 'black' && kind !== 'blank' && kind !== 'image' && kind !== 'liveCapture'
  const effectiveBg = payload?.kind === 'home' && payload.background ? payload.background : bg
  const hasTextBg = !!effectiveBg.src && showScrim // fond d'image derrière le texte / accueil (§15.1)
  // Ensemble construit une fois par rendu (et non une fois par verset).
  const emph = payload?.kind === 'verse' || payload?.kind === 'song' ? emphasisSet(payload.emphasis) : undefined

  return (
    <div className={cls}>
      {payload?.kind === 'image' && payload.src ? (
        payload.mediaType === 'video' ? (
          <video ref={videoRef} className="pbg pmedia" src={payload.src} poster={payload.poster} autoPlay playsInline />
        ) : (
          <img className="pbg pmedia" src={payload.src} alt="" />
        )
      ) : payload?.kind === 'image' ? (
        <div className="pbg" style={{ background: payload.color ?? '#0e1019' }} />
      ) : kind !== 'black' ? (
        hasTextBg ? (
          effectiveBg.mediaType === 'video' ? (
            <video className="pbg pmedia" src={effectiveBg.src} autoPlay loop muted playsInline />
          ) : (
            <img className="pbg pmedia" src={effectiveBg.src} alt="" />
          )
        ) : (
          <div className="pbg" />
        )
      ) : null}
      {showScrim && <div className="pscrim" style={hasTextBg ? { opacity: effectiveBg.scrim } : undefined} />}

      {(kind === 'welcome' || kind === 'clear' || payload == null) && (
        <div className="pc"><div className="pwelcome">Bienvenue<small>Que la grâce et la paix vous soient données</small></div></div>
      )}

      {payload?.kind === 'verse' && (
        <div className="pc text-fit verse-content" ref={pcRef} style={{ '--emph': payload.emphasisColor ?? DEFAULT_EMPHASIS_COLOR } as React.CSSProperties}>
          <VerseReference className="pref" ref={titleRef} reference={payload.reference} />
          {payload.verses ? (
            <div className="pverse vlines" ref={txtRef}><VerseRows verses={payload.verses} emphasis={emph} /></div>
          ) : (
            <div className="pverse" ref={txtRef}>{renderVerse(payload.text, 0, emph)}</div>
          )}
        </div>
      )}

      {payload?.kind === 'song' && (
        <div className="pc text-fit" ref={pcRef} style={{ '--emph': payload.emphasisColor ?? DEFAULT_EMPHASIS_COLOR } as React.CSSProperties}>
          <div className="pverse" ref={txtRef} style={{ whiteSpace: 'pre-line' }}>{renderVerse(payload.text, 0, emph)}</div>
          <div className="pref" ref={titleRef}>{payload.title}</div>
        </div>
      )}

      {payload?.kind === 'image' && !payload.src && (
        <div className="pc"><div className="pwelcome">{payload.label}</div></div>
      )}

      {payload?.kind === 'liveCapture' && (
        liveCaptureError
          ? <div className="pc"><div className="pwelcome">Direct interrompu<small>{liveCaptureError}</small></div></div>
          : <video ref={liveCaptureRef} className="pbg pmedia live-capture-video" autoPlay muted playsInline />
      )}

      {payload?.kind === 'timer' && (
        <div className="pc">
          <div className="ptimer">{payload.text}</div>
          {payload.label && <div className="pref">{payload.label}</div>}
        </div>
      )}

      {payload?.kind === 'text' && (
        <div className="pc text-fit" ref={pcRef}><div className="pverse" ref={txtRef} style={{ whiteSpace: 'pre-line' }}>{payload.text}</div></div>
      )}

      {payload?.kind === 'poll' && (
        <div className={`pc ppollc poll-mode-${payload.mode ?? 'live'}`}>
          <div className="pquestion">{payload.question}</div>
          {payload.mode === 'qr' ? (
            <div className="poll-join">
              {payload.qrDataUrl && <img src={payload.qrDataUrl} alt="QR code de participation" />}
              <div>
                <strong>Scannez pour voter</strong>
                {payload.joinUrl && <span>{payload.joinUrl}</span>}
              </div>
            </div>
          ) : payload.mode === 'counter' ? (
            <div className="poll-counter">
              <strong>{payload.total}</strong>
              <span>{payload.total === 1 ? 'vote reçu' : 'votes reçus'}</span>
            </div>
          ) : payload.mode === 'question' ? (
            <div className="poll-question-options">
              {payload.options.map((option, index) => <span key={index}>{option.label}</span>)}
            </div>
          ) : (
            <div className="ppoll">
              {payload.options.map((option, index) => (
                <div className="poll-o" key={index}>
                  <div className="poll-h"><span>{option.label}</span><span>{option.pct}%</span></div>
                  <div className="poll-bar"><span style={{ width: `${option.pct}%` }} /></div>
                </div>
              ))}
            </div>
          )}
          {(payload.mode === 'live' || payload.mode === 'final' || payload.mode == null) && (
            <div className="pref">{payload.mode === 'final' ? 'Résultat final · ' : ''}{payload.total} votes</div>
          )}
        </div>
      )}

      {kind !== 'black' && kind !== 'blank' && kind !== 'home' && kind !== 'liveCapture' && <div className="plogo">Église</div>}
    </div>
  )
}
