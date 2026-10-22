import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { AppSettingsView, CustomTheme, MediaItem, ThemeVars } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { customThemeRef, THEMES } from '@/lib/theme'
import { themeFromBackground, type ThemeMode } from '@/lib/themeBuilder'
import {
  customThemeVars, duplicateThemeDraft, generatedThemeDraft, MAX_CUSTOM_THEMES, mediaDisplayTitle, newThemeId, uniqueThemeName
} from '@/lib/themeEditor'
import { defaultBackgroundId, defaultBackgroundScrim } from '@/lib/backgrounds'
import ThemeEditor from './ThemeEditor'
import { ThemeSwatch } from './ThemePreviews'
import { LiveStatus } from '../../LiveStatus'
import './themes.css'

interface GalleryEntry { ref: string; name: string; vars: ThemeVars; custom?: CustomTheme }
interface EditorState { draft: CustomTheme; isNew: boolean }
interface Notice { kind: 'status' | 'alert'; text: string }

/** Fond dont on peut lire les couleurs : image présente, ou vidéo dotée d'une vignette. */
const hasColorSource = (media: MediaItem): boolean => (media.type === 'image' && !!media.src) || (media.type === 'video' && !!media.poster)
const thumbnailOf = (media: MediaItem): string | undefined => (media.type === 'video' ? media.poster : media.src)

export interface ThemeSectionProps {
  settings: AppSettingsView
  /** Référence du thème réellement appliqué (celui de la régie, à jour même s'il change depuis l'entête). */
  activeTheme: string
  /** Images et vidéos de la médiathèque. */
  backgrounds: readonly MediaItem[]
  /** Applique et enregistre un thème, comme le sélecteur de l'entête. */
  onApply: (ref: string) => void
  /** Réponse de `settings.save` après un changement de la liste des thèmes de l'utilisateur. */
  onThemesSaved: (next: AppSettingsView) => void
}

/**
 * Paramètres › Thèmes : galerie des thèmes intégrés et de l'utilisateur (aperçus locaux, clic =
 * appliquer), création d'un thème accordé à un fond de la médiathèque, duplication et éditeur.
 */
export default function ThemeSection({ settings, activeTheme, backgrounds, onApply, onThemesSaved }: ThemeSectionProps): JSX.Element {
  const t = useT()
  const ids = useId()
  const themes = useMemo(() => settings.customThemes ?? [], [settings.customThemes])
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  // undefined : recherche en cours ; null : aucun fond exploitable.
  const [mostUsed, setMostUsed] = useState<MediaItem | null | undefined>(undefined)
  const [chosen, setChosen] = useState<MediaItem | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [mode, setMode] = useState<ThemeMode>('dark')
  const [generating, setGenerating] = useState(false)
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const mounted = useRef(true)
  // Génération en cours : son résultat n'ouvre l'éditeur que si aucun autre brouillon (dupliquer,
  // modifier) ne s'est ouvert entre-temps — il remplacerait sinon, sans confirmation, celui en cours.
  const generation = useRef(0)
  const sectionRef = useRef<HTMLDivElement>(null)
  const generateRef = useRef<HTMLButtonElement>(null)
  // Carte à refocaliser à la fermeture de l'éditeur ('' : bouton de création ; null : rien à faire).
  const returnFocus = useRef<string | null>(null)

  useEffect(() => {
    mounted.current = true
    let cancelled = false
    Promise.resolve()
      .then(() => api.media.mostUsedBackground())
      .then((media) => { if (!cancelled) setMostUsed(media) })
      .catch(() => { if (!cancelled) setMostUsed(null) })
    return () => { cancelled = true; mounted.current = false }
  }, [])

  const entries = useMemo<GalleryEntry[]>(() => [
    ...Object.keys(THEMES).map((name) => ({ ref: name, name, vars: THEMES[name] })),
    ...themes.map((custom) => ({ ref: customThemeRef(custom.id), name: custom.name.trim() || t('app.untitledTheme'), vars: customThemeVars(custom), custom }))
  ], [themes, t])
  const builtinCount = Object.keys(THEMES).length
  const activeIndex = Math.max(0, entries.findIndex((entry) => entry.ref === activeTheme))
  const current = focusIndex != null && focusIndex < entries.length ? focusIndex : activeIndex

  // Retour à la galerie : le focus revient sur la carte du thème édité (ou sur la création).
  useEffect(() => {
    if (editor || returnFocus.current === null) return
    const target = returnFocus.current
    returnFocus.current = null
    const card = Array.from(sectionRef.current?.querySelectorAll<HTMLButtonElement>('[data-theme-ref]') ?? []).find((button) => button.dataset.themeRef === target)
    ;(card ?? generateRef.current)?.focus()
  }, [editor])

  const labelOf = (ref: string, list: readonly CustomTheme[]): string => {
    const custom = list.find((theme) => customThemeRef(theme.id) === ref)
    return custom ? custom.name.trim() || t('app.untitledTheme') : ref
  }

  const source = chosen ?? mostUsed ?? null
  const pickable = useMemo(() => backgrounds.filter(hasColorSource), [backgrounds])

  const openEditor = (draft: CustomTheme, isNew: boolean): void => {
    generation.current++
    setNotice(null)
    setPickerOpen(false)
    setEditor({ draft, isNew })
  }

  const limitReached = (): boolean => {
    if (themes.length < MAX_CUSTOM_THEMES) return false
    setNotice({ kind: 'alert', text: t('themes.limit') })
    return true
  }

  const generate = async (): Promise<void> => {
    if (!source || generating || limitReached()) return
    const run = ++generation.current
    setGenerating(true)
    setNotice(null)
    const generated = await themeFromBackground(source, { mode }).catch(() => null)
    if (!mounted.current) return
    setGenerating(false)
    if (run !== generation.current) return
    if (!generated) {
      setNotice({ kind: 'alert', text: t(source.type === 'video' ? 'themes.videoNoPoster' : 'themes.generateError') })
      return
    }
    const title = mediaDisplayTitle(source.title)
    openEditor(generatedThemeDraft({
      id: newThemeId(themes.map((theme) => theme.id)),
      name: uniqueThemeName(t('themes.generatedName', { title }), themes),
      mode,
      vars: generated.vars,
      media: { id: source.id, title: source.title }
    }), true)
  }

  const duplicate = (entry: GalleryEntry): void => {
    if (limitReached()) return
    returnFocus.current = entry.ref
    const id = newThemeId(themes.map((theme) => theme.id))
    const name = uniqueThemeName(t('themes.copyName', { name: entry.name }), themes)
    openEditor(duplicateThemeDraft(entry.custom ?? entry.ref, id, name), true)
  }

  const edit = (entry: GalleryEntry): void => {
    if (!entry.custom) return
    returnFocus.current = entry.ref
    openEditor(entry.custom, false)
  }

  const closeEditor = (): void => {
    const draft = editor?.draft
    if (returnFocus.current === null) returnFocus.current = draft && themes.some((theme) => theme.id === draft.id) ? customThemeRef(draft.id) : ''
    setEditor(null)
  }

  /** Flèches, Début et Fin entre les cartes ; haut et bas d'une rangée à l'autre de la grille. */
  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const buttons = Array.from(sectionRef.current?.querySelectorAll<HTMLButtonElement>('[data-theme-ref]') ?? [])
    const columns = (): number => {
      const grid = event.currentTarget.closest('ul')
      const items = Array.from(grid?.querySelectorAll<HTMLButtonElement>('[data-theme-ref]') ?? [])
      const top = items[0]?.offsetTop ?? 0
      return Math.max(1, items.filter((item) => item.offsetTop === top).length)
    }
    let next = index
    if (event.key === 'ArrowRight') next = index + 1
    else if (event.key === 'ArrowLeft') next = index - 1
    else if (event.key === 'ArrowDown') next = index + columns()
    else if (event.key === 'ArrowUp') next = index - columns()
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = buttons.length - 1
    else return
    event.preventDefault()
    next = Math.min(buttons.length - 1, Math.max(0, next))
    setFocusIndex(next)
    buttons[next]?.focus()
  }

  const renderCard = (entry: GalleryEntry, index: number): JSX.Element => {
    const active = entry.ref === activeTheme
    const tabIndex = index === current ? 0 : -1
    const light = entry.vars['--color-scheme'] === 'light'
    const metaId = `${ids}-meta-${index}`
    return (
      <li key={entry.ref} className={`theme-card${active ? ' active' : ''}${entry.custom ? ' custom' : ''}`} onFocus={() => setFocusIndex(index)}>
        <button
          type="button"
          className="theme-card-apply"
          data-theme-ref={entry.ref}
          aria-pressed={active}
          aria-label={entry.name}
          aria-describedby={metaId}
          tabIndex={tabIndex}
          onClick={() => { if (!active) onApply(entry.ref) }}
          onKeyDown={(event) => moveFocus(event, index)}
        >
          <ThemeSwatch vars={entry.vars} t={t} />
          <span className="theme-card-name">{entry.name}</span>
          <span className="theme-card-meta" id={metaId}>
            {active && <span className="theme-card-active"><i className="ti ti-check" aria-hidden="true" /> {t('themes.active')}</span>}
            <span>{t(light ? 'themes.light' : 'themes.dark')}</span>
            {entry.custom?.source && <span className="theme-card-source">{t('themes.fromSource', { title: mediaDisplayTitle(entry.custom.source.title) })}</span>}
          </span>
        </button>
        <span className="theme-card-actions">
          {entry.custom && (
            <button type="button" className="btn mini icon" tabIndex={tabIndex} aria-label={t('themes.editNamed', { name: entry.name })} title={t('themes.edit')} onClick={() => edit(entry)}>
              <i className="ti ti-pencil" aria-hidden="true" />
            </button>
          )}
          <button type="button" className="btn mini icon" tabIndex={tabIndex} aria-label={t('themes.duplicateNamed', { name: entry.name })} title={t('themes.duplicate')} onClick={() => duplicate(entry)}>
            <i className="ti ti-copy" aria-hidden="true" />
          </button>
        </span>
      </li>
    )
  }

  return (
    <div className="theme-settings" ref={sectionRef}>
      {/* Succès : région toujours montée. Erreur : role=alert, annoncé dès son insertion. */}
      <LiveStatus as="p" className="theme-notice">
        {notice?.kind === 'status' && <><i className="ti ti-check" aria-hidden="true" /> {notice.text}</>}
      </LiveStatus>
      {notice?.kind === 'alert' && (
        <p className="theme-notice danger" role="alert"><i className="ti ti-alert-triangle" aria-hidden="true" /> {notice.text}</p>
      )}
      {editor ? (
        <ThemeEditor
          key={editor.draft.id}
          initial={editor.draft}
          isNew={editor.isNew}
          themes={themes}
          activeTheme={activeTheme}
          backgrounds={backgrounds}
          defaultBackgroundId={defaultBackgroundId(settings, 'projection')}
          scrim={defaultBackgroundScrim(settings, 'projection')}
          labelOf={labelOf}
          onSaved={onThemesSaved}
          onDeleted={(next, text) => {
            onThemesSaved(next)
            returnFocus.current = next.theme
            setEditor(null)
            setNotice({ kind: 'status', text })
          }}
          onClose={closeEditor}
        />
      ) : (
        <>
          <section className="theme-create" aria-labelledby={`${ids}-create`}>
            <div className="theme-create-intro">
              <h3 id={`${ids}-create`}><i className="ti ti-sparkles" aria-hidden="true" /> {t('themes.create')}</h3>
              <p>{t('themes.createHint')}</p>
            </div>
            <div className="theme-create-row">
              <div className="theme-source">
                {mostUsed === undefined && !chosen
                  ? <span className="theme-source-empty">{t('themes.loadingBg')}</span>
                  : source
                    ? (
                      <>
                        {thumbnailOf(source) ? <img className="theme-source-thumb" src={thumbnailOf(source)} alt="" /> : <span className="theme-source-thumb" />}
                        <span className="theme-source-meta">
                          <span className="theme-eyebrow">{t(chosen ? 'themes.chosenBg' : 'themes.mostUsed')}</span>
                          <strong>{mediaDisplayTitle(source.title)}</strong>
                          {source.type === 'video' && <span className="theme-source-kind">{t('set.mediaVideo')}</span>}
                        </span>
                      </>
                    )
                    : <span className="theme-source-empty">{t('themes.noBg')}</span>}
              </div>
              <fieldset className="theme-mode">
                <legend className="theme-field-label">{t('themes.mode')}</legend>
                <div className="theme-seg">
                  {(['dark', 'light'] as const).map((value) => (
                    <label key={value} className={mode === value ? 'on' : ''}>
                      <input type="radio" name={`${ids}-mode`} value={value} checked={mode === value} onChange={() => setMode(value)} />
                      <i className={`ti ${value === 'dark' ? 'ti-moon' : 'ti-sun'}`} aria-hidden="true" /> {t(value === 'dark' ? 'themes.dark' : 'themes.light')}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="theme-create-actions">
                <button ref={generateRef} type="button" className="btn primary" disabled={!source} aria-disabled={generating} aria-busy={generating} onClick={() => void generate()}>
                  <i className={`ti ${generating ? 'ti-loader-2' : 'ti-wand'}`} aria-hidden="true" /> {t(chosen ? 'themes.createFromChosen' : 'themes.createFromMostUsed')}
                </button>
                <button type="button" className="btn" aria-expanded={pickerOpen} aria-controls={`${ids}-picker`} onClick={() => setPickerOpen((open) => !open)}>
                  <i className="ti ti-photo" aria-hidden="true" /> {t('themes.otherBg')}
                </button>
                {chosen && mostUsed && (
                  <button type="button" className="btn mini" onClick={() => setChosen(null)}>{t('themes.backToMostUsed')}</button>
                )}
              </div>
            </div>
            <LiveStatus as="p" className="theme-notice">{generating && <><i className="ti ti-loader-2" aria-hidden="true" /> {t('themes.generating')}</>}</LiveStatus>
            {pickerOpen && (
              <div className="theme-bg-picker" id={`${ids}-picker`} role="group" aria-labelledby={`${ids}-picker-title`}>
                <div className="theme-bg-picker-head">
                  <h4 id={`${ids}-picker-title`}>{t('themes.pickBg')}</h4>
                  <span>{t('themes.pickBgHint')}</span>
                  <button type="button" className="btn mini icon" aria-label={t('themes.close')} title={t('themes.close')} onClick={() => setPickerOpen(false)}>
                    <i className="ti ti-x" aria-hidden="true" />
                  </button>
                </div>
                {pickable.length === 0
                  ? <p className="theme-source-empty">{t('themes.pickNone')}</p>
                  : (
                    <ul className="theme-bg-grid">
                      {pickable.map((media) => (
                        <li key={media.id}>
                          <button
                            type="button"
                            className="theme-bg-choice"
                            aria-pressed={source?.id === media.id}
                            onClick={() => {
                              setChosen(media)
                              setPickerOpen(false)
                              generateRef.current?.focus()
                            }}
                          >
                            <img src={thumbnailOf(media)} alt="" loading="lazy" />
                            <span>{mediaDisplayTitle(media.title)}{media.type === 'video' ? ` · ${t('set.mediaVideo')}` : ''}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            )}
          </section>

          <div className="theme-gallery" role="group" aria-labelledby={`${ids}-gallery`} aria-describedby={`${ids}-gallery-hint`}>
            <div className="theme-gallery-head">
              <h3 id={`${ids}-gallery`}>{t('themes.builtin')}</h3>
              <span id={`${ids}-gallery-hint`}>{t('themes.galleryHint')}</span>
            </div>
            <ul className="theme-grid" aria-labelledby={`${ids}-gallery`}>
              {entries.slice(0, builtinCount).map((entry, index) => renderCard(entry, index))}
            </ul>
            <div className="theme-gallery-head">
              <h3 id={`${ids}-mine`}>{t('themes.mine')} <span className="badge">{themes.length}</span></h3>
            </div>
            {themes.length === 0
              ? <p className="theme-empty">{t('themes.mineEmpty')}</p>
              : (
                <ul className="theme-grid" aria-labelledby={`${ids}-mine`}>
                  {entries.slice(builtinCount).map((entry, index) => renderCard(entry, builtinCount + index))}
                </ul>
              )}
          </div>
        </>
      )}
    </div>
  )
}
