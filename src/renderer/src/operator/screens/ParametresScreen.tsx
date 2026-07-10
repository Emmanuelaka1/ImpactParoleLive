import { useEffect, useState } from 'react'
import type { AppSettingsView, BibleVersion, DisplayInfo, MediaItem } from '@shared/types'
import { api } from '@/lib/api'
import { useT, toLang } from '@/lib/i18n'
import { orderBibleVersions, versionCode } from '@/lib/bibleVersions'
import { THEMES as THEME_MAP } from '@/lib/theme'

const THEMES = Object.keys(THEME_MAP)

export default function ParametresScreen({ onSaved, onThemeChange }: { onSaved?: (s: AppSettingsView) => void; onThemeChange?: (theme: string) => void }): JSX.Element {
  const t = useT()
  const [s, setS] = useState<AppSettingsView | null>(null)
  const [versions, setVersions] = useState<BibleVersion[]>([])
  const [screens, setScreens] = useState<DisplayInfo[]>([])
  const [backgrounds, setBackgrounds] = useState<MediaItem[]>([])
  const [saved, setSaved] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    api.settings.get().then(setS)
    api.bible.versions().then((v) => setVersions(orderBibleVersions(v)))
    api.screens.list().then(setScreens)
    api.media.list('Tous').then((m) => setBackgrounds(m.filter((x) => x.type === 'image' || x.type === 'video')))
  }, [])

  if (!s) return <div className="empty">{t('set.loading')}</div>

  const set = (patch: Partial<AppSettingsView>): void => setS({ ...s, ...patch })
  const selectId = (value: string): number | null => value ? Number(value) : null
  const pct = (value: number): number => Math.round(value * 100)
  const suggestedProjectionScreen = String((screens.find((x) => !x.primary) ?? screens[0])?.id ?? '')
  const projectionScreenValue = s.projectionScreen || suggestedProjectionScreen
  const returnScreenValue = s.returnScreen ?? ''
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
  const applyScreens = (settings: AppSettingsView): void => {
    const projectionId = Number(settings.projectionScreen || suggestedProjectionScreen)
    if (Number.isFinite(projectionId)) void api.screens.setProjection(projectionId)
    const returnId = settings.returnScreen ? Number(settings.returnScreen) : null
    void api.screens.setReturn(Number.isFinite(returnId) ? returnId : null)
  }
  const save = async (): Promise<void> => {
    const next = await api.settings.save({ ...s, projectionScreen: projectionScreenValue || s.projectionScreen })
    setS(next)
    applyScreens(next)
    onSaved?.(next)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }
  const run = async (fn: () => Promise<{ message: string }>): Promise<void> => {
    const r = await fn()
    setMsg(r.message)
    setTimeout(() => setMsg(''), 5000)
  }
  return (
    <div className="card">
      <div className="sectitle">{t('set.langBible')}</div>
      <div className="frow"><div className="lb">{t('set.appLang')}</div>
        <select className="fselect" value={toLang(s.appLanguage)} onChange={(e) => set({ appLanguage: e.target.value })}>
          <option value="fr">{t('common.french')}</option><option value="en">{t('common.english')}</option>
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.bibleLang')}</div>
        <select className="fselect" value={toLang(s.bibleLanguage)} onChange={(e) => set({ bibleLanguage: e.target.value })}>
          <option value="fr">{t('common.french')}</option><option value="en">{t('common.english')}</option>
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.defaultVersion')}</div>
        <select className="fselect" value={defaultVersionValue} onChange={(e) => setDefaultVersion(e.target.value)}>
          {versions.map((v) => <option key={v.id} value={v.code}>{v.name} ({v.code})</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.visibleVersions')}<small>{t('set.visibleVersionsHint')}</small></div>
        <div className="version-picker">
          <div className="version-picker-actions">
            <span className="badge">{selectedVisibleCount}/{versions.length}</span>
            <button className="btn mini" onClick={showAllVersions} type="button"><i className="ti ti-eye" /> {t('set.showAllVersions')}</button>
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
        <button className="btn" onClick={() => void run(api.bible.import)}><i className="ti ti-book-upload" /> {t('set.importBible')}</button>
      </div>

      <div className="sectitle">{t('set.display')}</div>
      <div className="frow"><div className="lb">{t('set.theme')}<small>{t('set.themeHint')}</small></div>
        <select className="fselect" value={s.theme} onChange={(e) => { set({ theme: e.target.value }); onThemeChange?.(e.target.value) }}>
          {THEMES.map((th) => <option key={th}>{th}</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.verseLineBreak')}<small>{t('set.verseLineBreakHint')}</small></div>
        <button
          type="button"
          className={`tog ${s.verseLineBreak ? '' : 'off'}`}
          role="switch"
          aria-checked={s.verseLineBreak}
          title={s.verseLineBreak ? t('set.verseLineBreakOn') : t('set.verseLineBreakOff')}
          onClick={() => set({ verseLineBreak: !s.verseLineBreak })}
        />
        <span className="sel setting-state">{s.verseLineBreak ? t('set.verseLineBreakOn') : t('set.verseLineBreakOff')}</span>
      </div>
      <div className="sectitle">{t('set.defaultBackgrounds')}</div>
      <div className="frow"><div className="lb">{t('set.defaultProjectionBg')}<small>{t('set.defaultBgHint')}</small></div>
        <div className="fcontrols">
          <select className="fselect" value={s.defaultProjectionBackgroundId?.toString() ?? ''} onChange={(e) => set({ defaultProjectionBackgroundId: selectId(e.target.value) })} aria-label={`${t('set.defaultBgSelect')} ${t('set.defaultProjectionBg')}`}>
            <option value="">{t('proj.noBg')}</option>
            {backgrounds.map((m) => <option key={m.id} value={m.id.toString()}>{m.title} ({m.type === 'video' ? 'video' : 'image'})</option>)}
          </select>
          <span className="frange">
            <span>{t('set.defaultBgScrim')}</span>
            <input className="vvol" type="range" min={0} max={100} step={5} value={pct(s.defaultProjectionScrim)} onChange={(e) => set({ defaultProjectionScrim: Number(e.target.value) / 100 })} />
            <span className="vttime">{pct(s.defaultProjectionScrim)} %</span>
          </span>
        </div>
      </div>
      <div className="frow"><div className="lb">{t('set.defaultHomeBg')}<small>{t('set.defaultBgHint')}</small></div>
        <div className="fcontrols">
          <select className="fselect" value={s.defaultHomeBackgroundId?.toString() ?? ''} onChange={(e) => set({ defaultHomeBackgroundId: selectId(e.target.value) })} aria-label={`${t('set.defaultBgSelect')} ${t('set.defaultHomeBg')}`}>
            <option value="">{t('proj.noBg')}</option>
            {backgrounds.map((m) => <option key={m.id} value={m.id.toString()}>{m.title} ({m.type === 'video' ? 'video' : 'image'})</option>)}
          </select>
          <span className="frange">
            <span>{t('set.defaultBgScrim')}</span>
            <input className="vvol" type="range" min={0} max={100} step={5} value={pct(s.defaultHomeScrim ?? 0.45)} onChange={(e) => set({ defaultHomeScrim: Number(e.target.value) / 100 })} />
            <span className="vttime">{pct(s.defaultHomeScrim ?? 0.45)} %</span>
          </span>
        </div>
      </div>
      <div className="frow"><div className="lb">{t('set.defaultReturnBg')}<small>{t('set.defaultBgHint')}</small></div>
        <div className="fcontrols">
          <select className="fselect" value={s.defaultReturnBackgroundId?.toString() ?? ''} onChange={(e) => set({ defaultReturnBackgroundId: selectId(e.target.value) })} aria-label={`${t('set.defaultBgSelect')} ${t('set.defaultReturnBg')}`}>
            <option value="">{t('proj.noBg')}</option>
            {backgrounds.map((m) => <option key={m.id} value={m.id.toString()}>{m.title} ({m.type === 'video' ? 'video' : 'image'})</option>)}
          </select>
          <span className="frange">
            <span>{t('set.defaultBgScrim')}</span>
            <input className="vvol" type="range" min={0} max={100} step={5} value={pct(s.defaultReturnScrim)} onChange={(e) => set({ defaultReturnScrim: Number(e.target.value) / 100 })} />
            <span className="vttime">{pct(s.defaultReturnScrim)} %</span>
          </span>
        </div>
      </div>
      <div className="frow"><div className="lb">{t('set.defaultReturnHomeBg')}<small>{t('set.defaultBgHint')}</small></div>
        <div className="fcontrols">
          <select className="fselect" value={s.defaultReturnHomeBackgroundId?.toString() ?? ''} onChange={(e) => set({ defaultReturnHomeBackgroundId: selectId(e.target.value) })} aria-label={`${t('set.defaultBgSelect')} ${t('set.defaultReturnHomeBg')}`}>
            <option value="">{t('proj.noBg')}</option>
            {backgrounds.map((m) => <option key={m.id} value={m.id.toString()}>{m.title} ({m.type === 'video' ? 'video' : 'image'})</option>)}
          </select>
          <span className="frange">
            <span>{t('set.defaultBgScrim')}</span>
            <input className="vvol" type="range" min={0} max={100} step={5} value={pct(s.defaultReturnHomeScrim ?? 0.45)} onChange={(e) => set({ defaultReturnHomeScrim: Number(e.target.value) / 100 })} />
            <span className="vttime">{pct(s.defaultReturnHomeScrim ?? 0.45)} %</span>
          </span>
        </div>
      </div>

      <div className="sectitle">{t('set.screens')}</div>
      <div className="frow"><div className="lb">{t('set.projectionScreen')}</div>
        <select className="fselect" value={projectionScreenValue} onChange={(e) => {
          set({ projectionScreen: e.target.value })
          const id = Number(e.target.value)
          if (Number.isFinite(id)) void api.screens.setProjection(id)
        }}>
          {screens.map((m) => <option key={m.id} value={m.id.toString()}>{m.label} ({m.width}×{m.height})</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.returnScreen')}</div>
        <select className="fselect" value={returnScreenValue} onChange={(e) => {
          const value = e.target.value
          set({ returnScreen: value || null })
          const id = value ? Number(value) : null
          void api.screens.setReturn(Number.isFinite(id) ? id : null)
        }}>
          <option value="">{t('set.returnNone')}</option>
          {screens.map((m) => <option key={m.id} value={m.id.toString()}>{m.label}</option>)}
        </select>
      </div>

      <div className="sectitle">{t('set.dataFolders')}</div>
      <div className="frow"><div className="lb">{t('set.mediaFolder')}</div><div className="sel" style={{ maxWidth: 340 }}>{s.mediaFolder} <i className="ti ti-folder" /></div></div>
      <div className="frow"><div className="lb">{t('set.backup')}</div>
        <span style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => void run(api.backup.create)}><i className="ti ti-download" /> {t('set.save')}</button>
          <button className="btn" onClick={() => void run(api.backup.restore)}><i className="ti ti-upload" /> {t('set.restore')}</button>
        </span>
      </div>

      <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn primary" onClick={() => void save()}><i className="ti ti-device-floppy" /> {t('set.saveSettings')}</button>
        {saved && <span style={{ color: 'var(--accent2)', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}><i className="ti ti-check" /> {t('set.saved')}</span>}
        {msg && <span style={{ color: 'var(--muted)', fontSize: 13 }}>{msg}</span>}
      </div>
    </div>
  )
}
