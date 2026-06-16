import { useEffect, useState } from 'react'
import type { AppSettingsView, BibleVersion, DisplayInfo } from '@shared/types'
import { api } from '@/lib/api'
import { useT, toLang } from '@/lib/i18n'

const THEMES = ['Studio', 'Aurora', 'Daylight', 'Sanctuary']

export default function ParametresScreen({ onSaved, onThemeChange }: { onSaved?: (s: AppSettingsView) => void; onThemeChange?: (theme: string) => void }): JSX.Element {
  const t = useT()
  const [s, setS] = useState<AppSettingsView | null>(null)
  const [versions, setVersions] = useState<BibleVersion[]>([])
  const [screens, setScreens] = useState<DisplayInfo[]>([])
  const [saved, setSaved] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    api.settings.get().then(setS)
    api.bible.versions().then(setVersions)
    api.screens.list().then(setScreens)
  }, [])

  if (!s) return <div className="empty">{t('set.loading')}</div>

  const set = (patch: Partial<AppSettingsView>): void => setS({ ...s, ...patch })
  const save = async (): Promise<void> => {
    const next = await api.settings.save(s)
    setS(next)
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
        <select className="fselect" value={s.defaultVersion} onChange={(e) => set({ defaultVersion: e.target.value })}>
          {versions.map((v) => <option key={v.id}>{v.name} ({v.code})</option>)}
        </select>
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

      <div className="sectitle">{t('set.screens')}</div>
      <div className="frow"><div className="lb">{t('set.projectionScreen')}</div>
        <select className="fselect" value={s.projectionScreen} onChange={(e) => set({ projectionScreen: e.target.value })}>
          {screens.map((m) => <option key={m.id}>{m.label} ({m.width}×{m.height})</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">{t('set.returnScreen')}</div>
        <select className="fselect" value={s.returnScreen ?? ''} onChange={(e) => {
          const label = e.target.value
          set({ returnScreen: label || null })
          const d = screens.find((m) => m.label === label)
          void api.screens.setReturn(d ? d.id : null)
        }}>
          <option value="">{t('set.returnNone')}</option>
          {screens.map((m) => <option key={m.id}>{m.label}</option>)}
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
