import { useEffect, useRef, useState } from 'react'
import type { ProjectionPayload } from '@shared/types'
import { effectiveReferencePosition } from '@shared/referenceStyle'
import { churchBrandLayout } from '@shared/churchBrand'
import { api } from '@/lib/api'
import { DEFAULT_EMPHASIS_COLOR, emphasisSet, renderEmphasis as renderVerse } from '@/lib/emphasis'
import { translate, type Translator } from '@/lib/i18n'
import { useOutputSettings } from '@/lib/useOutputSettings'
import { useOutputTextFit } from '@/lib/useOutputTextFit'
import { VerseReference } from '@/components/VerseReference'
import { VerseRows } from '@/components/OutputLayers'
import { ProjectedCountdown } from '@/components/TimerDisplay'
import { ChurchBrandMark } from '@/components/ChurchBrandMark'

export default function Projection(): JSX.Element {
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  const { bg, verseLineBreak, lang, referenceStyle, timerStyle, churchBrand } = useOutputSettings('projection')
  // Langue d'interface enregistrée (relue quand la régie la change) : la salle suit la régie.
  const t: Translator = (key, params) => translate(lang, key, params)
  useEffect(() => api.projection.onUpdate(setPayload), [])
  const isVersePayload = payload?.kind === 'verse'
  const effectiveVerseLineBreak = isVersePayload ? payload.verseLineBreak ?? verseLineBreak : verseLineBreak
  // Place de la référence dans le cadre du verset (le bandeau impose le bas, le classique suit le texte).
  const referencePosition = effectiveReferencePosition(referenceStyle)
  // Identité de l'église : le texte ajusté lui laisse son bord (styles/churchBrand.css).
  const brandLayout = churchBrandLayout(churchBrand, payload?.kind ?? 'welcome', isVersePayload ? referenceStyle : null)

  const { frameRef: pcRef, textRef: txtRef, titleRef } = useOutputTextFit({
    enabled: !!payload && ['verse', 'song', 'text'].includes(payload.kind),
    content: payload,
    // Un autre style ou une autre place de la référence (ou de l'identité) change la place laissée au texte.
    layout: `${effectiveVerseLineBreak}|${referenceStyle.preset}|${referencePosition}|${referenceStyle.size}|${referenceStyle.version}|${brandLayout}`,
    maxFontSize: 64
  })

  // Contrôle de la vidéo projetée depuis l'opérateur.
  const videoRef = useRef<HTMLVideoElement>(null)
  const liveCaptureRef = useRef<HTMLVideoElement>(null)
  const [liveCaptureFailed, setLiveCaptureFailed] = useState(false)
  useEffect(() => {
    if (payload?.kind !== 'liveCapture') return
    let active = true
    let stream: MediaStream | null = null
    setLiveCaptureFailed(false)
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
      .catch(() => { if (active) setLiveCaptureFailed(true) })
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
        <div className="pc"><div className="pwelcome">{t('proj.welcome')}<small>{t('proj.welcomeSub')}</small></div></div>
      )}

      {payload?.kind === 'verse' && (
        <div
          className="pc text-fit verse-content"
          ref={pcRef}
          data-ref-style={referenceStyle.preset}
          data-ref-position={referencePosition}
          style={{ '--emph': payload.emphasisColor ?? DEFAULT_EMPHASIS_COLOR } as React.CSSProperties}
        >
          <VerseReference className="pref" ref={titleRef} reference={payload.reference} referenceStyle={referenceStyle} />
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
        liveCaptureFailed
          ? <div className="pc"><div className="pwelcome">{t('proj.liveInterrupted')}<small>{t('proj.liveUnavailable')}</small></div></div>
          : <video ref={liveCaptureRef} className="pbg pmedia live-capture-video" autoPlay muted playsInline />
      )}

      {payload?.kind === 'timer' && <ProjectedCountdown text={payload.text} label={payload.label} style={timerStyle.countdown} />}

      {payload?.kind === 'text' && (
        <div className="pc text-fit" ref={pcRef}><div className="pverse" ref={txtRef} style={{ whiteSpace: 'pre-line' }}>{payload.text}</div></div>
      )}

      {payload?.kind === 'poll' && (
        <div className={`pc ppollc poll-mode-${payload.mode ?? 'live'}`}>
          <div className="pquestion">{payload.question}</div>
          {payload.mode === 'qr' ? (
            <div className="poll-join">
              {payload.qrDataUrl && <img src={payload.qrDataUrl} alt={t('proj.pollQrAlt')} />}
              <div>
                <strong>{t('poll.scanTitle')}</strong>
                {payload.joinUrl && <span>{payload.joinUrl}</span>}
              </div>
            </div>
          ) : payload.mode === 'counter' ? (
            <div className="poll-counter">
              <strong>{payload.total}</strong>
              <span>{t(payload.total === 1 ? 'proj.voteReceived' : 'proj.votesReceived')}</span>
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
            <div className="pref">{payload.mode === 'final' ? `${t('poll.modeFinal')} · ` : ''}{t('proj.votes', { count: payload.total })}</div>
          )}
        </div>
      )}

      {/* Identité de l'église : coin choisi, sauf celui de la référence du verset (et le bas pour le bandeau). */}
      <ChurchBrandMark brand={churchBrand} screen={kind} reference={isVersePayload ? referenceStyle : null} />
    </div>
  )
}
