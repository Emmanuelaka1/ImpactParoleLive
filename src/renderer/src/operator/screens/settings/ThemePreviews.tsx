import type { CSSProperties } from 'react'
import type { ThemeVars } from '@shared/types'
import type { Translator } from '@/lib/i18n'
import { themePreviewVars } from '@/lib/themeEditor'

/**
 * Aperçus d'un thème sans toucher à :root : ses variables sont posées sur l'élément lui-même
 * (style local), la console autour garde le thème actif.
 */
const previewStyle = (vars: ThemeVars): CSSProperties => ({ ...themePreviewVars(vars) }) as CSSProperties

/** Miniature d'une carte de la galerie : console (fond, panneau, accents, textes) et bloc de projection. */
export function ThemeSwatch({ vars, t }: { vars: ThemeVars; t: Translator }): JSX.Element {
  return (
    <span className="theme-swatch" style={previewStyle(vars)} aria-hidden="true">
      <span className="ts-nav"><span className="ts-dot on" /><span className="ts-dot" /><span className="ts-dot" /></span>
      <span className="ts-main">
        <span className="ts-panel">
          <span className="ts-line txt" />
          <span className="ts-line muted" />
          <span className="ts-actions"><span className="ts-btn accent"><span className="ts-ink" /></span><span className="ts-btn accent2" /></span>
        </span>
        <span className="ts-slide">
          <span className="ts-verse"><span className="ts-badge">16</span>{t('themes.specimen')}</span>
          <span className="ts-ref">{t('themes.sampleRef')}</span>
        </span>
      </span>
    </span>
  )
}

/**
 * Aperçu en direct de l'éditeur : mini-console et mini-projection posée sur l'image du fond
 * d'origine (ou du fond par défaut de la projection) sous son voile, verset et badge d'exemple.
 */
export function ThemeLivePreview({ vars, background, scrim, t }: {
  vars: ThemeVars
  background?: { src: string; title: string }
  scrim: number
  t: Translator
}): JSX.Element {
  const style = previewStyle(vars)
  return (
    <div className="theme-live">
      <div className="tl-caption">{t('themes.previewConsole')}</div>
      <div className="tl-console" style={style} role="img" aria-label={`${t('themes.preview')} — ${t('themes.previewConsole')}`}>
        <div className="tl-nav">
          <span className="tl-nav-item on" /><span className="tl-nav-item" /><span className="tl-nav-item" /><span className="tl-nav-item" />
        </div>
        <div className="tl-body">
          <div className="tl-top"><strong>{t('themes.sampleTitle')}</strong><span className="tl-live">{t('themes.sampleLive')}</span></div>
          <div className="tl-card">
            <span className="tl-ref">{t('themes.sampleRef')}</span>
            <span className="tl-text">{t('themes.sampleVerse')}</span>
            <span className="tl-muted">{t('themes.sampleNext')}</span>
            <span className="tl-actions">
              <span className="tl-btn primary">{t('themes.sampleProject')}</span>
              <span className="tl-btn">{t('themes.samplePreview')}</span>
            </span>
          </div>
        </div>
      </div>
      <div className="tl-caption">
        {t('themes.previewProjection')}
        {background && <span className="tl-caption-bg">{t('themes.previewBg', { title: background.title })}</span>}
      </div>
      <div className="tl-projection" style={style} role="img" aria-label={`${t('themes.preview')} — ${t('themes.previewProjection')}`}>
        {background && <img className="tl-bg" src={background.src} alt="" />}
        {background && <span className="tl-scrim" style={{ opacity: scrim }} />}
        <span className="tl-pc">
          <span className="tl-verse"><span className="tl-badge">16</span>{t('themes.sampleVerse')}</span>
          <span className="tl-pref">{t('themes.sampleRef')}</span>
        </span>
      </div>
    </div>
  )
}
