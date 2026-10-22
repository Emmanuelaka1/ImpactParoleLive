import { useEffect, useRef, useState } from 'react'
import type { AppSettingsView, BibleVersion, DisplayInfo, MediaItem } from '@shared/types'
import { api } from '@/lib/api'
import { useT, toLang, type Translator } from '@/lib/i18n'
import { orderBibleVersions, versionCode } from '@/lib/bibleVersions'
import { setCustomThemes } from '@/lib/theme'
import { BACKGROUND_SETTING_KEYS, DEFAULT_SCRIM, backgroundSettingsPatch, type BackgroundTarget } from '@/lib/backgrounds'
import { returnAfterProjectionChange, returnScreenOptions } from '@/lib/outputScreens'
import ThemeSection from './settings/ThemeSection'
import { ReferenceStyleSettings } from '../settings/ReferenceStyleSettings'
import { TimerStyleSettings } from '../settings/TimerStyleSettings'
import { ChurchBrandSettings } from '../settings/ChurchBrandSettings'
import { LiveStatus } from '../LiveStatus'

const BACKGROUND_ROWS: { target: BackgroundTarget; labelKey: string }[] = [
  { target: 'projection', labelKey: 'set.defaultProjectionBg' },
  { target: 'home', labelKey: 'set.defaultHomeBg' },
  { target: 'return', labelKey: 'set.defaultReturnBg' },
  { target: 'returnHome', labelKey: 'set.defaultReturnHomeBg' }
]

/** Fond par défaut + voile d'une cible ; les clés de réglages viennent de la table partagée de lib/backgrounds. */
function DefaultBackgroundRow({ t, target, labelKey, settings, backgrounds, onChange }: {
  t: Translator
  target: BackgroundTarget
  labelKey: string
  settings: AppSettingsView
  backgrounds: MediaItem[]
  onChange: (patch: Partial<AppSettingsView>) => void
}): JSX.Element {
  const keys = BACKGROUND_SETTING_KEYS[target]
  const label = t(labelKey)
  const bgId = settings[keys.id] ?? null
  const scrim = settings[keys.scrim] ?? DEFAULT_SCRIM
  const pct = Math.round(scrim * 100)
  return (
    <div className="frow"><div className="lb">{label}<small>{t('set.defaultBgHint')}</small></div>
      <div className="fcontrols">
        <select className="fselect" value={bgId?.toString() ?? ''} onChange={(e) => onChange(backgroundSettingsPatch(target, e.target.value ? Number(e.target.value) : null, scrim))} aria-label={`${t('set.defaultBgSelect')} ${label}`}>
          <option value="">{t('proj.noBg')}</option>
          {backgrounds.map((m) => <option key={m.id} value={m.id.toString()}>{m.title} ({t(m.type === 'video' ? 'set.mediaVideo' : 'set.mediaImage')})</option>)}
        </select>
        <span className="frange">
          <span>{t('set.defaultBgScrim')}</span>
          <input className="vvol" type="range" min={0} max={100} step={5} value={pct} onChange={(e) => onChange(backgroundSettingsPatch(target, bgId, Number(e.target.value) / 100))} aria-label={`${t('set.defaultBgScrim')} — ${label}`} aria-valuetext={`${pct} %`} />
          <span className="vttime">{pct} %</span>
        </span>
      </div>
    </div>
  )
}

export default function ParametresScreen({ activeTheme, onSaved, onThemeChange, onReturnScreenChange }: {
  /** Thème appliqué par la régie (il peut changer depuis l'entête pendant que l'écran est ouvert). */
  activeTheme?: string
  onSaved?: (s: AppSettingsView) => void
  onThemeChange?: (theme: string) => void
  /** Écran de retour réellement appliqué (dès le choix, sans attendre « Enregistrer ») : la régie le partage. */
  onReturnScreenChange?: (id: number | null) => void
}): JSX.Element {
  const t = useT()
  const [s, setS] = useState<AppSettingsView | null>(null)
  const [versions, setVersions] = useState<BibleVersion[]>([])
  const [screens, setScreens] = useState<DisplayInfo[]>([])
  const [backgrounds, setBackgrounds] = useState<MediaItem[]>([])
  // Médiathèque complète : logos proposés par la section « Identité de l'église ».
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([])
  const [saved, setSaved] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const savePending = useRef(false)
  const editRevision = useRef(0)
  // Champs modifiés dans cet écran depuis le dernier enregistrement réussi : seuls eux partent en base.
  const dirty = useRef<Partial<AppSettingsView>>({})
  const mounted = useRef(false)
  const savedTimer = useRef<ReturnType<typeof setTimeout>>()
  const messageTimer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(savedTimer.current)
      clearTimeout(messageTimer.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setError('')
    void Promise.all([api.settings.get(), api.bible.versions(), api.screens.list(), api.media.list('Tous')])
      .then(([settings, availableVersions, displays, media]) => {
        if (cancelled) return
        setS(settings)
        setVersions(orderBibleVersions(availableVersions))
        setScreens(displays)
        setBackgrounds(media.filter((item) => item.type === 'image' || item.type === 'video'))
        setMediaItems(media)
      })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)) })
    return () => { cancelled = true }
  }, [loadAttempt])

  if (!s) return <div className="empty">{error
    ? <><div className="flashline danger" role="alert">{error}</div><button className="btn" onClick={() => setLoadAttempt((value) => value + 1)}>{t('core.retry')}</button></>
    : t('set.loading')}</div>

  const set = (patch: Partial<AppSettingsView>): void => {
    editRevision.current++
    dirty.current = { ...dirty.current, ...patch }
    setSaved(false)
    setS((current) => current ? { ...current, ...patch } : current)
  }
  const reportError = (reason: unknown): void => {
    if (mounted.current) setError(reason instanceof Error ? reason.message : String(reason))
  }
  // Comme le sélecteur du bandeau : le thème s'applique et s'enregistre aussitôt, sans attendre « Enregistrer ».
  const changeTheme = (theme: string): void => {
    setS((current) => current ? { ...current, theme } : current)
    onThemeChange?.(theme)
    void api.settings.save({ theme }).catch(reportError)
  }
  const appliedTheme = activeTheme ?? s.theme
  // Liste des thèmes de l'utilisateur enregistrée (éditeur) : le moteur la reçoit, et la régie
  // réapplique et relaie le thème actif s'il a changé ; le main peut avoir repassé le thème à Studio.
  const themesSaved = (next: AppSettingsView): void => {
    const list = next.customThemes ?? []
    setCustomThemes(list)
    setS((current) => current ? { ...current, customThemes: list, theme: next.theme } : current)
    if (next.theme !== appliedTheme) onThemeChange?.(next.theme)
  }
  const suggestedProjectionScreen = String((screens.find((x) => !x.primary) ?? screens[0])?.id ?? '')
  const projectionScreenValue = s.projectionScreen || suggestedProjectionScreen
  const projectionId = projectionScreenValue ? Number(projectionScreenValue) : null
  // Mêmes garde-fous que le sélecteur de sorties : jamais le retour pasteur sur l'écran de projection.
  // L'écran principal reste un choix explicite ici (signalé « console opérateur »).
  const returnOptions = returnScreenOptions(screens, Number.isFinite(projectionId) ? projectionId : null, true)
  const returnScreenValue = s.returnScreen && returnOptions.some((m) => m.id.toString() === s.returnScreen) ? s.returnScreen : ''
  const chooseProjection = (value: string): void => {
    const returnScreen = returnAfterProjectionChange(s.returnScreen, value)
    set(returnScreen === s.returnScreen ? { projectionScreen: value } : { projectionScreen: value, returnScreen })
    const id = Number(value)
    if (Number.isFinite(id)) void api.screens.setProjection(id).catch(reportError)
    if (returnScreen !== s.returnScreen) {
      void api.screens.setReturn(null).catch(reportError)
      onReturnScreenChange?.(null)
    }
  }
  const chooseReturn = (value: string): void => {
    set({ returnScreen: value || null })
    const id = value ? Number(value) : null
    const next = id !== null && Number.isFinite(id) ? id : null
    void api.screens.setReturn(next).catch(reportError)
    onReturnScreenChange?.(next)
  }
  const defaultVersionValue = versionCode(s.defaultVersion)
  const allVersionCodes = versions.map((v) => v.code)
  const configuredVisibleCodes = s.visibleBibleVersionCodes?.length ? s.visibleBibleVersionCodes : allVersionCodes
  const visibleVersionCodes = defaultVersionValue && !configuredVisibleCodes.includes(defaultVersionValue)
    ? [...configuredVisibleCodes, defaultVersionValue]
    : configuredVisibleCodes
  const visibleVersionSet = new Set(visibleVersionCodes)
  const selectedVisibleCount = versions.filter((v) => visibleVersionSet.has(v.code)).length
  const orderedVisibleCodes = (codes: Set<string>): string[] => versions.filter((v) => codes.has(v.code)).map((v) => v.code)
  const setDefaultVersion = (code: string): void => {
    const next = new Set(visibleVersionCodes)
    next.add(code)
    set({ defaultVersion: code, visibleBibleVersionCodes: orderedVisibleCodes(next) })
  }
  const toggleVisibleVersion = (code: string): void => {
    const next = new Set(visibleVersionCodes)
    if (next.has(code)) {
      if (next.size <= 1 || code === defaultVersionValue) return
      next.delete(code)
    } else {
      next.add(code)
    }
    if (defaultVersionValue) next.add(defaultVersionValue)
    set({ visibleBibleVersionCodes: orderedVisibleCodes(next) })
  }
  const showAllVersions = (): void => set({ visibleBibleVersionCodes: allVersionCodes })
  // Ne réapplique que les écrans modifiés ici : une projection ou un retour choisis entre-temps
  // depuis le bandeau ne sont ni déplacés ni fermés.
  const applyScreens = async (patch: Partial<AppSettingsView>): Promise<void> => {
    const pending: Promise<void>[] = []
    const projection = patch.projectionScreen ? Number(patch.projectionScreen) : null
    if (projection !== null && Number.isFinite(projection)) pending.push(api.screens.setProjection(projection))
    if ('returnScreen' in patch) {
      const returnId = patch.returnScreen ? Number(patch.returnScreen) : null
      pending.push(api.screens.setReturn(Number.isFinite(returnId) ? returnId : null))
    }
    await Promise.all(pending)
  }
  const save = async (): Promise<void> => {
    if (savePending.current) return
    savePending.current = true
    setSaving(true)
    setSaved(false)
    setError('')
    const revision = editRevision.current
    // Patch partiel : le main le fusionne avec la base et renvoie la vue complète. Le thème ou les écrans
    // changés depuis le bandeau pendant que cet écran est ouvert ne sont donc pas réécrits.
    const patch: Partial<AppSettingsView> = { ...dirty.current }
    try {
      // Premier enregistrement : mémorise l'écran de projection suggéré, relu juste avant pour ne pas
      // écraser (ni déplacer) une projection choisie entre-temps depuis le bandeau.
      if (!s.projectionScreen && suggestedProjectionScreen && !('projectionScreen' in patch)) {
        const current = await api.settings.get()
        if (!current.projectionScreen) patch.projectionScreen = suggestedProjectionScreen
      }
      const next = await api.settings.save(patch)
      if (!mounted.current) return
      if (revision === editRevision.current) {
        setS(next)
        dirty.current = {}
      }
      onSaved?.(next)
      // Le retour enregistré ici est réappliqué : la régie le reprend, même si le bandeau en a choisi
      // un autre entre-temps (écran débranché depuis : aucun retour).
      if ('returnScreen' in patch) {
        const id = patch.returnScreen ? Number(patch.returnScreen) : null
        onReturnScreenChange?.(id !== null && screens.some((m) => m.id === id) ? id : null)
      }
      await applyScreens(patch)
      if (!mounted.current) return
      setSaved(revision === editRevision.current)
      clearTimeout(savedTimer.current)
      savedTimer.current = setTimeout(() => setSaved(false), 2000)
    } catch (reason) {
      reportError(reason)
    } finally {
      savePending.current = false
      if (mounted.current) setSaving(false)
    }
  }
  const run = async (fn: () => Promise<{ message: string }>): Promise<void> => {
    setError('')
    setMsg('')
    try {
      const r = await fn()
      if (!mounted.current) return
      setMsg(r.message)
      clearTimeout(messageTimer.current)
      messageTimer.current = setTimeout(() => setMsg(''), 5000)
    } catch (reason) {
      reportError(reason)
    }
  }
  return (
    <div className="settings-workspace">
      {error && <div className="flashline danger" role="alert">{error}</div>}
      <div className="settings-sections">
      <section className="card settings-section" aria-labelledby="settings-language-title">
      <h2 className="sectitle" id="settings-language-title"><i className="ti ti-language" aria-hidden="true" /> {t('set.langBible')}</h2>
      <div className="frow"><div className="lb">{t('set.appLang')}</div>
        <select className="fselect" aria-label={t('set.appLang')} value={toLang(s.appLanguage)} onChange={(e) => set({ appLanguage: e.target.value })}>
          <option value="fr">{t('common.french')}</option><option value="en">{t('common.english')}</option>
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.bibleLang')}</div>
        <select className="fselect" aria-label={t('set.bibleLang')} value={toLang(s.bibleLanguage)} onChange={(e) => set({ bibleLanguage: e.target.value })}>
          <option value="fr">{t('common.french')}</option><option value="en">{t('common.english')}</option>
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.defaultVersion')}</div>
        <select className="fselect" aria-label={t('set.defaultVersion')} value={defaultVersionValue} onChange={(e) => setDefaultVersion(e.target.value)}>
          {versions.map((v) => <option key={v.id} value={v.code}>{v.name} ({v.code})</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.visibleVersions')}<small>{t('set.visibleVersionsHint')}</small></div>
        <div className="version-picker">
          <div className="version-picker-actions">
            <span className="badge">{selectedVisibleCount}/{versions.length}</span>
            <button className="btn mini" onClick={showAllVersions} type="button"><i className="ti ti-eye" aria-hidden="true" /> {t('set.showAllVersions')}</button>
          </div>
          <div className="version-chip-grid" role="group" aria-label={t('set.visibleVersions')}>
            {versions.map((v) => {
              const selected = visibleVersionSet.has(v.code)
              const isDefault = v.code === defaultVersionValue
              return (
                <button
                  key={v.id}
                  type="button"
                  className={`version-choice${selected ? ' on' : ''}${isDefault ? ' def' : ''}`}
                  aria-pressed={selected}
                  title={`${v.name}${isDefault ? ` · ${t('set.defaultVersion')}` : ''}`}
                  onClick={() => toggleVisibleVersion(v.code)}
                >
                  <span>{v.code}</span>
                  {isDefault && <i className="ti ti-star-filled" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <div className="frow"><div className="lb">{t('set.importBible')}<small>{t('set.importBibleHint')}</small></div>
        <button className="btn" onClick={() => void run(api.bible.import)}><i className="ti ti-book-upload" aria-hidden="true" /> {t('set.importBible')}</button>
      </div>

      </section>
      <section className="card settings-section settings-themes" aria-labelledby="settings-themes-title" aria-describedby="settings-themes-hint">
      <h2 className="sectitle" id="settings-themes-title"><i className="ti ti-palette" aria-hidden="true" /> {t('themes.title')}</h2>
      <p className="settings-section-hint" id="settings-themes-hint">{t('themes.hint')}</p>
      <ThemeSection settings={s} activeTheme={appliedTheme} backgrounds={backgrounds} onApply={changeTheme} onThemesSaved={themesSaved} />
      </section>
      <section className="card settings-section" aria-labelledby="settings-display-title">
      <h2 className="sectitle" id="settings-display-title"><i className="ti ti-layout" aria-hidden="true" /> {t('set.display')}</h2>
      <div className="frow"><div className="lb">{t('set.verseLineBreak')}<small>{t('set.verseLineBreakHint')}</small></div>
        <button
          type="button"
          className={`tog ${s.verseLineBreak ? '' : 'off'}`}
          role="switch"
          aria-checked={s.verseLineBreak}
          aria-label={t('set.verseLineBreak')}
          title={s.verseLineBreak ? t('set.verseLineBreakOn') : t('set.verseLineBreakOff')}
          onClick={() => set({ verseLineBreak: !s.verseLineBreak })}
        />
        <span className="sel setting-state">{s.verseLineBreak ? t('set.verseLineBreakOn') : t('set.verseLineBreakOff')}</span>
      </div>
      </section>
      <ChurchBrandSettings initial={s.churchBrand} media={mediaItems} />
      <ReferenceStyleSettings initial={s.referenceStyle} />
      <TimerStyleSettings initial={s.timerStyle} />
      <section className="card settings-section" aria-labelledby="settings-backgrounds-title">
      <h2 className="sectitle" id="settings-backgrounds-title"><i className="ti ti-photo" aria-hidden="true" /> {t('set.defaultBackgrounds')}</h2>
      {BACKGROUND_ROWS.map((row) => (
        <DefaultBackgroundRow key={row.target} t={t} target={row.target} labelKey={row.labelKey} settings={s} backgrounds={backgrounds} onChange={set} />
      ))}

      </section>
      <section className="card settings-section" aria-labelledby="settings-screens-title">
      <h2 className="sectitle" id="settings-screens-title"><i className="ti ti-devices" aria-hidden="true" /> {t('set.screens')}</h2>
      <div className="frow"><div className="lb">{t('set.projectionScreen')}</div>
        <select className="fselect" aria-label={t('set.projectionScreen')} value={projectionScreenValue} onChange={(e) => chooseProjection(e.target.value)}>
          {screens.map((m) => <option key={m.id} value={m.id.toString()}>{m.label} ({m.width}×{m.height})</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.returnScreen')}</div>
        <select className="fselect" aria-label={t('set.returnScreen')} value={returnScreenValue} onChange={(e) => chooseReturn(e.target.value)}>
          <option value="">{t('set.returnNone')}</option>
          {returnOptions.map((m) => <option key={m.id} value={m.id.toString()}>{m.label}{m.primary ? ` — ${t('set.operatorScreen')}` : ''}</option>)}
        </select>
      </div>

      </section>
      <section className="card settings-section" aria-labelledby="settings-data-title">
      <h2 className="sectitle" id="settings-data-title"><i className="ti ti-folder" aria-hidden="true" /> {t('set.dataFolders')}</h2>
      <div className="frow"><div className="lb">{t('set.mediaFolder')}</div><div className="sel" style={{ maxWidth: 340 }}>{s.mediaFolder} <i className="ti ti-folder" aria-hidden="true" /></div></div>
      <div className="frow"><div className="lb">{t('set.backup')}</div>
        <span style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => void run(api.backup.create)}><i className="ti ti-download" aria-hidden="true" /> {t('set.save')}</button>
          <button className="btn" onClick={() => void run(api.backup.restore)}><i className="ti ti-upload" /> {t('set.restore')}</button>
        </span>
      </div>

      </section>
      </div>
      <div className="settings-savebar">
        <button className="btn primary" disabled={saving} aria-busy={saving} onClick={() => void save()}><i className="ti ti-device-floppy" aria-hidden="true" /> {t('set.saveSettings')}</button>
        <LiveStatus as="span" className="settings-feedback success">{saved && <><i className="ti ti-check" aria-hidden="true" /> {t('set.saved')}</>}</LiveStatus>
        <LiveStatus as="span" className="settings-feedback">{msg}</LiveStatus>
      </div>
    </div>
  )
}
