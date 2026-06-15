import { useEffect, useState } from 'react'
import type { AppSettingsView, BibleVersion, DisplayInfo } from '@shared/types'
import { api } from '@/lib/api'

const THEMES = ['Studio', 'Aurora', 'Daylight', 'Sanctuary']

export default function ParametresScreen(): JSX.Element {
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

  if (!s) return <div className="empty">Chargement des paramètres…</div>

  const set = (patch: Partial<AppSettingsView>): void => setS({ ...s, ...patch })
  const save = async (): Promise<void> => {
    setS(await api.settings.save(s))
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
      <div className="sectitle">Langue &amp; Bible</div>
      <div className="frow"><div className="lb">Langue de l'application</div>
        <select className="fselect" value={s.appLanguage} onChange={(e) => set({ appLanguage: e.target.value })}>
          <option>Français</option><option>English</option>
        </select>
      </div>
      <div className="frow"><div className="lb">Langue biblique par défaut</div>
        <select className="fselect" value={s.bibleLanguage} onChange={(e) => set({ bibleLanguage: e.target.value })}>
          <option>Français</option><option>English</option>
        </select>
      </div>
      <div className="frow"><div className="lb">Version par défaut</div>
        <select className="fselect" value={s.defaultVersion} onChange={(e) => set({ defaultVersion: e.target.value })}>
          {versions.map((v) => <option key={v.id}>{v.name} ({v.code})</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">Importer une version<small>fichier JSON / OSIS d'une Bible</small></div>
        <button className="btn" onClick={() => void run(api.bible.import)}><i className="ti ti-book-upload" /> Importer une Bible</button>
      </div>

      <div className="sectitle">Affichage</div>
      <div className="frow"><div className="lb">Thème<small>habillage de l'interface</small></div>
        <select className="fselect" value={s.theme} onChange={(e) => set({ theme: e.target.value })}>
          {THEMES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div className="sectitle">Écrans</div>
      <div className="frow"><div className="lb">Fenêtre de projection</div>
        <select className="fselect" value={s.projectionScreen} onChange={(e) => set({ projectionScreen: e.target.value })}>
          {screens.map((m) => <option key={m.id}>{m.label} ({m.width}×{m.height})</option>)}
        </select>
      </div>
      <div className="frow"><div className="lb">Écran de retour pasteur</div>
        <button className={`tog${s.returnScreen ? '' : ' off'}`} aria-label="Bascule" onClick={() => set({ returnScreen: s.returnScreen ? null : 'Moniteur 3' })} />
      </div>

      <div className="sectitle">Dossiers &amp; données</div>
      <div className="frow"><div className="lb">Dossier médias</div><div className="sel" style={{ maxWidth: 340 }}>{s.mediaFolder} <i className="ti ti-folder" /></div></div>
      <div className="frow"><div className="lb">Sauvegarde</div>
        <span style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => void run(api.backup.create)}><i className="ti ti-download" /> Sauvegarder</button>
          <button className="btn" onClick={() => void run(api.backup.restore)}><i className="ti ti-upload" /> Restaurer</button>
        </span>
      </div>

      <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn primary" onClick={() => void save()}><i className="ti ti-device-floppy" /> Enregistrer les paramètres</button>
        {saved && <span style={{ color: 'var(--accent2)', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}><i className="ti ti-check" /> Enregistré</span>}
        {msg && <span style={{ color: 'var(--muted)', fontSize: 13 }}>{msg}</span>}
      </div>
    </div>
  )
}
