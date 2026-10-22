import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { AppSettingsView, CustomTheme, MediaItem } from '@shared/types'
import { api } from '@/lib/api'
import { LangContext, useT, type Translator } from '@/lib/i18n'
import { customThemeRef, THEMES, themeOverrides } from '@/lib/theme'
import { auditThemeContrast, repairThemeContrast, type ThemeContrastIssue } from '@/lib/themeBuilder'
import {
  colorInputValue, CONSOLE_COLOR_TOKENS, contrastIssueKeys, customThemeVars, EXTRA_COLOR_TOKENS, formatContrastRatio,
  isThemeNameTaken, MAX_CUSTOM_THEMES, normalizeHex, PROJECTION_ALIGNS, PROJECTION_COLOR_TOKENS, PROJECTION_FONTS,
  projectionAlign, projectionFontId, rebaseTheme, sameTheme, setThemeVar, shadowFromIntensity, shadowIntensity,
  THEME_NAME_MAX, themeBase, themeTokenLabelKey, upsertTheme
} from '@/lib/themeEditor'
import { ThemeLivePreview } from './ThemePreviews'

const BUILTIN_THEMES = Object.keys(THEMES)
const ALIGN_ICONS = { left: 'ti-align-left', center: 'ti-align-center', right: 'ti-align-right' } as const

const errorMessage = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason))

/** Couleur éditable : sélecteur natif et code hexadécimal synchronisés, tous deux nommés. */
function ColorField({ token, value, onChange, t }: { token: string; value: string; onChange: (hex: string) => void; t: Translator }): JSX.Element {
  const id = useId()
  const label = t(themeTokenLabelKey(token))
  const [text, setText] = useState(value)
  // Valeur changée ailleurs (sélecteur, base, correction des contrastes) : le champ la reprend. Une
  // saisie qui désigne déjà cette couleur reste telle quelle : « #abc » (= #aabbcc) n'est pas réécrit
  // pendant la frappe, sans quoi « #abcdef » ne pourrait plus être tapé (7 caractères au plus).
  useEffect(() => {
    setText((current) => {
      const typed = normalizeHex(current)
      return typed != null && typed === normalizeHex(value) ? current : value
    })
  }, [value])
  const invalid = normalizeHex(text) == null
  return (
    <div className="theme-color-field">
      <label htmlFor={`${id}-picker`}>{label}</label>
      <div className="theme-color-inputs">
        <input id={`${id}-picker`} type="color" value={colorInputValue(value)} onChange={(event) => onChange(event.target.value)} />
        <input
          className="finput"
          type="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          value={text}
          aria-label={t('themes.hexLabel', { label })}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          onChange={(event) => {
            setText(event.target.value)
            const hex = normalizeHex(event.target.value)
            if (hex) onChange(hex)
          }}
          onBlur={() => setText(value)}
        />
      </div>
      {invalid && <span className="theme-field-error" id={`${id}-error`}>{t('themes.hexInvalid')}</span>}
    </div>
  )
}

export interface ThemeEditorProps {
  /** Brouillon de départ (thème enregistré, ou généré / dupliqué et pas encore enregistré). */
  initial: CustomTheme
  isNew: boolean
  /** Liste complète enregistrée : `settings.save` la remplace entièrement. */
  themes: readonly CustomTheme[]
  /** Référence du thème appliqué (`Studio`, `custom:<id>`…). */
  activeTheme: string
  backgrounds: readonly MediaItem[]
  defaultBackgroundId: number | null
  scrim: number
  onSaved: (next: AppSettingsView) => void
  onDeleted: (next: AppSettingsView, notice: string) => void
  onClose: () => void
  /** Libellé d'une référence de thème (intégré ou de l'utilisateur) dans une liste donnée. */
  labelOf: (ref: string, themes: readonly CustomTheme[]) => string
}

/**
 * Amène `element` en haut de la liste des réglages qui défile (`.settings-sections`) en ne faisant
 * défiler qu'elle : scrollIntoView remonte tous les ancêtres défilables, et décalait la racine du
 * document (barre du haut hors écran jusqu'au changement d'onglet).
 */
export function scrollToSettingsTop(element: Pick<HTMLElement, 'closest' | 'getBoundingClientRect'> | null): void {
  const scroller = element?.closest<HTMLElement>('.settings-sections')
  if (!element || !scroller) return
  scroller.scrollTop += element.getBoundingClientRect().top - scroller.getBoundingClientRect().top
}

/** Éditeur de thème : brouillon local tant qu'il n'est pas enregistré, aperçu et contrastes en direct. */
export default function ThemeEditor({
  initial, isNew: initiallyNew, themes, activeTheme, backgrounds, defaultBackgroundId, scrim, onSaved, onDeleted, onClose, labelOf
}: ThemeEditorProps): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  const ids = useId()
  const [draft, setDraft] = useState(initial)
  const [baseline, setBaseline] = useState(initial)
  const [isNew, setIsNew] = useState(initiallyNew)
  const [nameTouched, setNameTouched] = useState(false)
  const [busy, setBusy] = useState<'save' | 'apply' | 'delete' | null>(null)
  // Garde synchrone : deux clics traités avant le rendu suivant n'envoient qu'un enregistrement.
  const busyRef = useRef(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const mounted = useRef(true)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const rootRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const contrastHeadingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    mounted.current = true
    // L'éditeur remplace la galerie : il vient en haut de la zone qui défile et le focus le suit
    // (lecteurs d'écran, clavier).
    scrollToSettingsTop(rootRef.current)
    headingRef.current?.focus({ preventScroll: true })
    return () => { mounted.current = false }
  }, [])

  const vars = useMemo(() => customThemeVars(draft), [draft])
  const issues = useMemo(() => auditThemeContrast(vars), [vars])
  const dirty = !sameTheme(draft, baseline)
  const trimmedName = draft.name.trim()
  const nameError = !trimmedName ? t('themes.nameRequired') : isThemeNameTaken(trimmedName, themes, draft.id) ? t('themes.nameTaken') : ''
  const showNameError = !!nameError && (nameTouched || !!trimmedName)
  const base = themeBase(draft.base)
  const ref = customThemeRef(draft.id)

  // Fond de l'aperçu : celui d'où vient le thème, sinon le fond par défaut de la projection.
  const background = useMemo(() => {
    const pick = (id: number | null | undefined): MediaItem | undefined => (id == null ? undefined : backgrounds.find((media) => media.id === id))
    const media = pick(draft.source?.mediaId) ?? pick(defaultBackgroundId)
    const src = media ? (media.type === 'video' ? media.poster : media.src) : undefined
    return media && src ? { src, title: media.title } : undefined
  }, [backgrounds, defaultBackgroundId, draft.source?.mediaId])

  const edit = (next: (theme: CustomTheme) => CustomTheme): void => {
    setStatus('')
    setError('')
    setDraft(next)
  }
  const setVar = (key: string, value: string): void => edit((theme) => setThemeVar(theme, key, value))

  const issueText = (issue: ThemeContrastIssue): string => {
    const keys = contrastIssueKeys(issue)
    const token = t(keys.token)
    const ratios = { ratio: formatContrastRatio(issue.ratio, lang), min: formatContrastRatio(issue.min, lang) }
    if (keys.against == null) return issue.ratio > 0 ? t('themes.issueStandalone', { token, ...ratios }) : t('themes.issueStandaloneInvalid', { token })
    const against = t(keys.against)
    return issue.ratio > 0 ? t('themes.issue', { token, against, ...ratios }) : t('themes.issueInvalid', { token, against })
  }

  const repair = (): void => {
    setDraft((theme) => ({ ...theme, vars: themeOverrides(repairThemeContrast(customThemeVars(theme)), themeBase(theme.base)) }))
    setError('')
    setStatus(t('themes.contrastFixed'))
    // Le bouton disparaît avec les écarts : le focus clavier passe au titre du bilan.
    contrastHeadingRef.current?.focus()
  }

  const revert = (): void => {
    if (busyRef.current || !dirty) return
    setDraft(baseline)
    setNameTouched(false)
    setError('')
    setStatus('')
  }

  const close = (): void => {
    if (busyRef.current) return
    if ((dirty || isNew) && !window.confirm(t('themes.discardConfirm'))) return
    onClose()
  }

  const commit = async (apply: boolean): Promise<void> => {
    if (busyRef.current) return
    if (nameError) {
      setNameTouched(true)
      nameRef.current?.focus()
      return
    }
    if (isNew && themes.length >= MAX_CUSTOM_THEMES) {
      setError(t('themes.limit'))
      return
    }
    const submitted = draft
    const theme: CustomTheme = { ...submitted, name: trimmedName.slice(0, THEME_NAME_MAX) }
    const list = upsertTheme(themes, theme)
    busyRef.current = true
    setBusy(apply ? 'apply' : 'save')
    setError('')
    setStatus(t('themes.saving'))
    try {
      const next = await api.settings.save(apply ? { customThemes: list, theme: customThemeRef(theme.id) } : { customThemes: list })
      // La liste enregistrée rejoint Paramètres et la régie même si l'écran a été quitté entre-temps :
      // sinon le prochain enregistrement repartirait d'une liste périmée (thème perdu ou ressuscité).
      onSaved(next)
      if (!mounted.current) return
      const saved = (next.customThemes ?? []).find((entry) => entry.id === theme.id) ?? theme
      setBaseline(saved)
      // Modifications faites pendant l'enregistrement : elles restent dans le brouillon.
      if (draftRef.current === submitted) setDraft(saved)
      setIsNew(false)
      setNameTouched(false)
      setStatus(t(apply ? 'themes.savedApplied' : 'themes.saved'))
    } catch (reason) {
      if (!mounted.current) return
      setStatus('')
      setError(t('themes.saveError', { message: errorMessage(reason) }))
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(null)
    }
  }

  const remove = async (): Promise<void> => {
    if (busyRef.current) return
    const name = baseline.name.trim() || t('app.untitledTheme')
    if (!window.confirm(t('themes.deleteConfirm', { name }))) return
    busyRef.current = true
    setBusy('delete')
    setError('')
    setStatus(t('themes.deleting'))
    try {
      const next = await api.settings.save({ customThemes: themes.filter((entry) => entry.id !== draft.id) })
      // Relayé même si l'écran a été quitté entre-temps (liste à jour, retour éventuel à Studio).
      // Thème actif supprimé : le main repasse au thème par défaut, la réponse fait foi.
      const notice = activeTheme === ref && next.theme !== ref
        ? t('themes.deletedFallback', { name, active: labelOf(next.theme, next.customThemes ?? []) })
        : t('themes.deleted', { name })
      onDeleted(next, notice)
    } catch (reason) {
      busyRef.current = false
      if (!mounted.current) return
      setStatus('')
      setError(t('themes.deleteError', { message: errorMessage(reason) }))
      setBusy(null)
    }
  }

  const fontId = projectionFontId(vars['--p-font'])
  const align = projectionAlign(vars['--p-align'])
  const uppercase = vars['--p-ref-transform'] === 'uppercase'
  const shadow = shadowIntensity(vars['--p-shadow'])
  const nameErrorId = `${ids}-name-error`

  return (
    <section className="theme-editor" ref={rootRef} aria-labelledby={`${ids}-title`} aria-busy={busy != null}>
      <header className="theme-editor-head">
        <button type="button" className="btn mini" aria-disabled={busy != null} onClick={close}><i className="ti ti-arrow-left" aria-hidden="true" /> {t('themes.back')}</button>
        <h3 id={`${ids}-title`} ref={headingRef} tabIndex={-1}>
          {isNew ? t('themes.editorNew') : t('themes.editorEdit', { name: baseline.name.trim() || t('app.untitledTheme') })}
        </h3>
        {(dirty || isNew) && <span className="theme-unsaved"><i className="ti ti-point-filled" aria-hidden="true" /> {t('themes.unsaved')}</span>}
      </header>
      <p className="theme-editor-hint">{t('themes.draftHint')}</p>

      <div className="theme-editor-body">
        <div className="theme-editor-form">
          <fieldset className="theme-fieldset">
            <legend>{t('themes.identity')}</legend>
            <div className="theme-identity">
              <div className="theme-field">
                <label htmlFor={`${ids}-name`}>{t('themes.name')}</label>
                <input
                  id={`${ids}-name`}
                  ref={nameRef}
                  className="finput theme-name-input"
                  type="text"
                  required
                  maxLength={THEME_NAME_MAX}
                  value={draft.name}
                  aria-invalid={showNameError}
                  aria-describedby={showNameError ? nameErrorId : undefined}
                  onChange={(event) => edit((theme) => ({ ...theme, name: event.target.value }))}
                  onBlur={() => setNameTouched(true)}
                />
                {showNameError && <span className="theme-field-error" id={nameErrorId}>{nameError}</span>}
              </div>
              <div className="theme-field">
                <label htmlFor={`${ids}-base`}>{t('themes.base')}</label>
                <select
                  id={`${ids}-base`}
                  className="fselect"
                  value={base}
                  aria-describedby={`${ids}-base-hint`}
                  onChange={(event) => edit((theme) => rebaseTheme(theme, event.target.value))}
                >
                  {BUILTIN_THEMES.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
                <span className="theme-field-hint" id={`${ids}-base-hint`}>{t('themes.baseHint')}</span>
              </div>
            </div>
          </fieldset>

          <fieldset className="theme-fieldset">
            <legend>{t('themes.consoleColors')}</legend>
            <div className="theme-color-grid">
              {CONSOLE_COLOR_TOKENS.map((token) => <ColorField key={token} token={token} value={vars[token]} onChange={(hex) => setVar(token, hex)} t={t} />)}
            </div>
          </fieldset>

          <fieldset className="theme-fieldset">
            <legend>{t('themes.projectionColors')}</legend>
            <div className="theme-color-grid">
              {PROJECTION_COLOR_TOKENS.map((token) => <ColorField key={token} token={token} value={vars[token]} onChange={(hex) => setVar(token, hex)} t={t} />)}
            </div>
          </fieldset>

          <details className="theme-fieldset theme-more-colors">
            <summary>{t('themes.moreColors')}</summary>
            <div className="theme-color-grid">
              {EXTRA_COLOR_TOKENS.map((token) => <ColorField key={token} token={token} value={vars[token]} onChange={(hex) => setVar(token, hex)} t={t} />)}
            </div>
          </details>

          <fieldset className="theme-fieldset">
            <legend>{t('themes.typography')}</legend>
            <div className="theme-typography">
              <div className="theme-field">
                <label htmlFor={`${ids}-font`}>{t('themes.font')}</label>
                <select
                  id={`${ids}-font`}
                  className="fselect"
                  value={fontId}
                  onChange={(event) => {
                    const font = PROJECTION_FONTS.find((entry) => entry.id === event.target.value)
                    if (font) setVar('--p-font', font.value)
                  }}
                >
                  {PROJECTION_FONTS.map((font) => <option key={font.id} value={font.id}>{t(font.labelKey)}</option>)}
                  {fontId === 'custom' && <option value="custom">{t('themes.font.custom')}</option>}
                </select>
              </div>
              <div className="theme-field theme-field-inline">
                <span className="theme-field-label" id={`${ids}-upper`}>{t('themes.refUppercase')}</span>
                <span className="theme-switch-row">
                  <button
                    type="button"
                    className={`tog ${uppercase ? '' : 'off'}`}
                    role="switch"
                    aria-checked={uppercase}
                    aria-labelledby={`${ids}-upper`}
                    onClick={() => setVar('--p-ref-transform', uppercase ? 'none' : 'uppercase')}
                  />
                  <span className="theme-switch-state" aria-hidden="true">{uppercase ? t('themes.yes') : t('themes.no')}</span>
                </span>
              </div>
              <fieldset className="theme-field theme-seg-field">
                <legend className="theme-field-label">{t('themes.align')}</legend>
                <div className="theme-seg">
                  {PROJECTION_ALIGNS.map((value) => (
                    <label key={value} className={align === value ? 'on' : ''}>
                      <input type="radio" name={`${ids}-align`} value={value} checked={align === value} onChange={() => setVar('--p-align', value)} />
                      <i className={`ti ${ALIGN_ICONS[value]}`} aria-hidden="true" /> {t(`themes.align.${value}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="theme-field">
                <label htmlFor={`${ids}-shadow`}>{t('themes.shadow')}</label>
                <span className="theme-range">
                  <input
                    id={`${ids}-shadow`}
                    className="vvol"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={shadow}
                    aria-valuetext={shadow === 0 ? t('themes.shadowNone') : `${shadow} %`}
                    onChange={(event) => setVar('--p-shadow', shadowFromIntensity(Number(event.target.value)))}
                  />
                  <span className="vttime">{shadow === 0 ? t('themes.shadowNone') : `${shadow} %`}</span>
                </span>
              </div>
            </div>
          </fieldset>
        </div>

        <aside className="theme-editor-side" aria-label={t('themes.preview')}>
          <div className="theme-side-head">
            <h4>{t('themes.preview')}</h4>
            <span>{t('themes.previewHint')}</span>
          </div>
          <ThemeLivePreview vars={vars} background={background} scrim={scrim} t={t} />
          <section className={`theme-contrast${issues.length ? ' has-issues' : ''}`} aria-labelledby={`${ids}-contrast`}>
            <h4 id={`${ids}-contrast`} ref={contrastHeadingRef} tabIndex={-1}><i className="ti ti-contrast-2" aria-hidden="true" /> {t('themes.contrast')}</h4>
            {issues.length === 0
              ? <p className="theme-contrast-ok"><i className="ti ti-circle-check" aria-hidden="true" /> {t('themes.contrastOk')}</p>
              : (
                <>
                  <p className="theme-contrast-summary">{t('themes.contrastIssues', { count: issues.length })}</p>
                  <ul className="theme-contrast-list">
                    {issues.map((issue) => <li key={`${issue.token}|${issue.against}`}>{issueText(issue)}</li>)}
                  </ul>
                  <button type="button" className="btn" onClick={repair}><i className="ti ti-wand" aria-hidden="true" /> {t('themes.fixContrast')}</button>
                </>
              )}
          </section>
        </aside>
      </div>

      {/* aria-disabled plutôt que disabled : le bouton activé au clavier garde le focus pendant l'enregistrement. */}
      <footer className="theme-editor-actions">
        <button type="button" className="btn primary" aria-disabled={busy != null} aria-busy={busy === 'save'} onClick={() => void commit(false)}>
          <i className="ti ti-device-floppy" aria-hidden="true" /> {t('themes.save')}
        </button>
        <button type="button" className="btn" aria-disabled={busy != null} aria-busy={busy === 'apply'} onClick={() => void commit(true)}>
          <i className="ti ti-palette" aria-hidden="true" /> {t('themes.saveApply')}
        </button>
        <button type="button" className="btn" aria-disabled={busy != null || !dirty} onClick={revert}>
          <i className="ti ti-arrow-back-up" aria-hidden="true" /> {t('themes.revert')}
        </button>
        {!isNew && (
          <button type="button" className="btn danger theme-delete" aria-disabled={busy != null} aria-busy={busy === 'delete'} onClick={() => void remove()}>
            <i className="ti ti-trash" aria-hidden="true" /> {t('themes.delete')}
          </button>
        )}
        <span className="theme-editor-feedback" role="status" aria-live="polite">{status}</span>
        {error && <span className="theme-editor-feedback danger" role="alert">{error}</span>}
      </footer>
    </section>
  )
}
