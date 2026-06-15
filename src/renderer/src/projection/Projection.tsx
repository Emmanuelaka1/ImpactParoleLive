import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ProjectionPayload, ProjectionBackground } from '@shared/types'
import { api } from '@/lib/api'
import { applyTheme } from '@/lib/theme'

/** Met en valeur les mots par position (clé `<vid>:<index>`) — couche d'affichage (§15.1). */
function renderVerse(text: string, vid: number, emphasis?: Set<string>): React.ReactNode {
  if (!emphasis || emphasis.size === 0) return text
  return text.split(/(\s+)/).map((tok, i) =>
    tok.trim() !== '' && emphasis.has(`${vid}:${i}`) ? <span className="hl" key={i}>{tok}</span> : <span key={i}>{tok}</span>
  )
}

export default function Projection(): JSX.Element {
  const [payload, setPayload] = useState<ProjectionPayload | null>(null)
  const [bg, setBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  useEffect(() => api.projection.onUpdate(setPayload), [])
  useEffect(() => api.projection.onBackground(setBg), [])
  useEffect(() => { void api.settings.get().then((s) => applyTheme(s.theme)) }, [])
  useEffect(() => api.projection.onTheme(applyTheme), [])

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
  }, [payload])

  // Contrôle de la vidéo projetée depuis l'opérateur.
  const videoRef = useRef<HTMLVideoElement>(null)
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
  const cls = kind === 'black' ? 'pscreen black' : kind === 'blank' ? 'pscreen blank' : 'pscreen'
  const showScrim = kind !== 'black' && kind !== 'blank' && kind !== 'image'
  const hasTextBg = !!bg.src && showScrim // fond d'image derrière le texte (§15.1)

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
          bg.mediaType === 'video' ? (
            <video className="pbg pmedia" src={bg.src} autoPlay loop muted playsInline />
          ) : (
            <img className="pbg pmedia" src={bg.src} alt="" />
          )
        ) : (
          <div className="pbg" />
        )
      ) : null}
      {showScrim && <div className="pscrim" style={hasTextBg ? { opacity: bg.scrim } : undefined} />}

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
          <div className="pref">{payload.reference}</div>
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
        <div className="pc ppollc">
          <div className="pquestion">{payload.question}</div>
          <div className="ppoll">
            {payload.options.map((o, i) => (
              <div className="poll-o" key={i}>
                <div className="poll-h"><span>{o.label}</span><span>{o.pct}%</span></div>
                <div className="poll-bar"><span style={{ width: `${o.pct}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="pref">{payload.total} votes</div>
        </div>
      )}

      {kind !== 'black' && kind !== 'blank' && <div className="plogo">Église</div>}
    </div>
  )
}
