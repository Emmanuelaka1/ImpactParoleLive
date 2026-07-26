import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ProjectionPayload, ProjectionBackground } from '@shared/types'
import { api } from '@/lib/api'
import { applyTheme } from '@/lib/theme'
import { renderEmphasis as renderVerse } from '@/lib/emphasis'
import { backgroundFromSettings } from '@/lib/backgrounds'
import { stageReference } from '@/lib/format'

export default function Projection(): JSX.Element {
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  const [bg, setBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [verseLineBreak, setVerseLineBreak] = useState(false)
  useEffect(() => api.projection.onUpdate(setPayload), [])
  useEffect(() => api.projection.onBackground(setBg), [])
  useEffect(() => {
    void Promise.all([api.settings.get(), api.media.list('Tous')]).then(([s, media]) => {
      applyTheme(s.theme)
      setVerseLineBreak(s.verseLineBreak)
      setBg(backgroundFromSettings(s, media, 'projection'))
    })
  }, [])
  useEffect(() => api.projection.onTheme(applyTheme), [])
  const isVersePayload = payload?.kind === 'verse'
  const effectiveVerseLineBreak = isVersePayload ? payload.verseLineBreak ?? verseLineBreak : verseLineBreak

  // Auto-ajustement : réduit la taille du texte (verset, chant, texte) pour que tout
  // tienne à l'écran sans être tronqué ; recalcul au redimensionnement.
  const pcRef = useRef<HTMLDivElement>(null)
  const txtRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!payload || !['verse', 'song', 'text'].includes(payload.kind)) return
    const pc = pcRef.current
    const txt = txtRef.current
    if (!pc || !txt) return
    const fit = (): void => {
      const target = window.innerHeight * 0.94
      let lo = 22
      let hi = 64
      let best = 22
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        txt.style.fontSize = `${mid}px`
        if (pc.scrollHeight <= target) {
          best = mid
          lo = mid + 1
        } else {
          hi = mid - 1
        }
      }
      txt.style.fontSize = `${best}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [payload, effectiveVerseLineBreak])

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
          case 'toggle': if (v.paused) void v.play(); else v.pause(); break
          case 'play': void v.play(); break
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
        <div className="pc" ref={pcRef} style={{ '--emph': payload.emphasisColor ?? '#f1c875' } as React.CSSProperties}>
          {payload.verses ? (
            <div className="pverse vlines" ref={txtRef}>
              {payload.verses.map((v) => (
                <div className="vrow" key={v.n}><span className="vbadge">{v.n}</span><span>{renderVerse(v.text, v.n, payload.emphasis ? new Set(payload.emphasis) : undefined)}</span></div>
              ))}
            </div>
          ) : (
            <div className="pverse" ref={txtRef}>{renderVerse(payload.text, 0, payload.emphasis ? new Set(payload.emphasis) : undefined)}</div>
          )}
          <div className="pref verse-ref">{stageReference(payload.reference)}</div>
        </div>
      )}

      {payload?.kind === 'song' && (
        <div className="pc" ref={pcRef} style={{ '--emph': payload.emphasisColor ?? '#f1c875' } as React.CSSProperties}>
          <div className="pverse" ref={txtRef} style={{ whiteSpace: 'pre-line' }}>{renderVerse(payload.text, 0, payload.emphasis ? new Set(payload.emphasis) : undefined)}</div>
          <div className="pref">{payload.title}</div>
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
        <div className="pc" ref={pcRef}><div className="pverse" ref={txtRef} style={{ whiteSpace: 'pre-line' }}>{payload.text}</div></div>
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
