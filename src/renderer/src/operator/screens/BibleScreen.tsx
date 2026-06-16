import { useEffect, useState } from 'react'
import type { BibleVersion, VerseResult, VerseComparison, DerouleItem, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { refRange } from '@/lib/verses'
import { addToDeroule } from '@/lib/deroule'
import { useT } from '@/lib/i18n'
import { projectDerouleItem, type Stage } from '../stage'
import BibleBrowser from './BibleBrowser'

/** Numéro de verset en exposant Unicode (16 → "¹⁶") pour la projection groupée. */
const sup = (n: number): string => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')

export default function BibleScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [versions, setVersions] = useState<BibleVersion[]>([])
  const [active, setActive] = useState<number | null>(null)
  const [mode, setMode] = useState<'search' | 'browse' | 'compare'>('search')
  const [query, setQuery] = useState('Jean 3:16')
  const [results, setResults] = useState<VerseResult[]>([])
  const [comparison, setComparison] = useState<VerseComparison[]>([])
  const [deroule, setDeroule] = useState<DerouleItem[]>([])
  const [flash, setFlash] = useState('')
  const addDer = (label: string, payload: ProjectionPayload): void => {
    void addToDeroule(label, 'verse', payload).then(() => {
      setFlash(`Ajouté au déroulé : ${label}`)
      window.setTimeout(() => setFlash(''), 1800)
    })
  }

  useEffect(() => {
    api.bible.versions().then((v) => {
      setVersions(v)
      setActive((v.find((x) => x.language === 'fr') ?? v[0])?.id ?? null)
    })
    api.deroule.current().then(setDeroule)
  }, [])

  useEffect(() => {
    if (active == null || mode !== 'search') return
    const id = setTimeout(() => api.bible.search(query, active).then(setResults), 180)
    return () => clearTimeout(id)
  }, [query, active, mode])

  useEffect(() => {
    if (mode !== 'compare') return
    const id = setTimeout(() => api.bible.compare(query).then(setComparison), 200)
    return () => clearTimeout(id)
  }, [query, mode])

  /** Projette un verset d'une version donnée (depuis la comparaison). */
  const projectOne = (reference: string, code: string, text: string): void => {
    const title = `${reference} · ${code}`
    stage.go({ kind: 'verse', text, reference: title }, { title, text })
  }

  // Versets d'un même chapitre (référence type "Jean 3:16-19" ou "Jean 3:16;18;20") → projection groupée possible.
  const multi =
    results.length > 1 && results.every((r) => r.book === results[0].book && r.chapter === results[0].chapter)
  const groupRef = multi ? `${results[0].book} ${results[0].chapter}:${refRange(results.map((r) => r.verse))} · ${results[0].versionCode}` : ''
  const groupVerses = multi ? results.map((r) => ({ n: r.verse, text: r.text })) : []
  const groupText = multi ? results.map((r) => `${sup(r.verse)} ${r.text}`).join(' ') : '' // repli texte
  const groupLabel = multi ? `${results[0].book} ${results[0].chapter}:${refRange(results.map((r) => r.verse))} (${results[0].versionCode})` : ''

  return (
    <div className="bible-screen">
      <div className="bible-head">
        <div className="chips">
          {versions.map((v) => (
            <button key={v.id} className={`cp${v.id === active ? ' on' : ''}`} onClick={() => setActive(v.id)} title={v.name}>{v.code}</button>
          ))}
        </div>
        <div className="seg">
          <button className={mode === 'search' ? 'on' : ''} onClick={() => setMode('search')}><i className="ti ti-search" /> {t('bible.search')}</button>
          <button className={mode === 'browse' ? 'on' : ''} onClick={() => setMode('browse')}><i className="ti ti-books" /> {t('bible.browse')}</button>
          <button className={mode === 'compare' ? 'on' : ''} onClick={() => setMode('compare')}><i className="ti ti-columns" /> {t('bible.compare')}</button>
        </div>
      </div>

      {mode === 'browse' ? (
        active != null && <BibleBrowser versionId={active} stage={stage} />
      ) : mode === 'compare' ? (
        <div className="card">
          <div className="ch"><i className="ti ti-columns" /> {t('bible.compareTitle')}</div>
          <div className="search">
            <i className="ti ti-search" />
            <input autoFocus value={query} placeholder="Référence d'un verset (ex. Jean 3:16)" onChange={(e) => setQuery(e.target.value)} />
          </div>
          {comparison.length === 0 ? (
            <div className="empty">{t('bible.compareEmpty')}</div>
          ) : (
            comparison.map((c) => (
              <div className="cmp" key={c.reference}>
                <div className="cmp-h">{c.reference} <span className="badge">{c.rows.length} versions</span></div>
                {c.rows.map((row) => (
                  <div className="cmp-row" key={row.versionCode}>
                    <span className="cmp-v" data-lang={row.language} title={row.language === 'en' ? 'Anglais' : 'Français'}>{row.versionCode}</span>
                    <span className="cmp-t">{row.text}</span>
                    <button className="btn icon-only" title="Projeter cette version" aria-label="Projeter cette version" onClick={() => projectOne(c.reference, row.versionCode, row.text)}><i className="ti ti-device-tv" /></button>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="grid2">
          <div className="card">
            <div className="ch"><i className="ti ti-search" /> {t('bible.searchTitle')}</div>
            <div className="search">
              <i className="ti ti-search" />
              <input autoFocus value={query} placeholder="Jean 3:16 · Jean 3:17-19 · Jean 3:16;18;20 · ou un mot-clé…" onChange={(e) => setQuery(e.target.value)} />
            </div>
            {flash ? (
              <div className="flashline"><i className="ti ti-check" /> {flash}</div>
            ) : (
              <div className="hintline">Plages (<code>3:17-19</code>) et listes (<code>3:16;18;20</code>) prises en charge.</div>
            )}

            {multi && (
              <div className="res group">
                <div className="r">{groupRef} <span className="badge">{results.length} versets</span></div>
                <div className="acts">
                  <button className="btn icon-only" title="Aperçu groupé" aria-label="Aperçu groupé" onClick={() => stage.preview({ title: groupRef, text: groupText, verses: groupVerses }, { kind: 'verse', text: groupText, reference: groupRef, verses: groupVerses })}><i className="ti ti-eye" /></button>
                  <button className="btn icon-only" title="Ajouter au déroulé" aria-label="Ajouter au déroulé" onClick={() => addDer(groupLabel, { kind: 'verse', text: groupText, reference: groupRef, verses: groupVerses })}><i className="ti ti-list-check" /></button>
                  <button className="btn primary icon-only" title={`Projeter les ${results.length} versets`} aria-label={`Projeter les ${results.length} versets`} onClick={() => stage.go({ kind: 'verse', text: groupText, reference: groupRef, verses: groupVerses }, { title: groupRef, text: groupText, verses: groupVerses })}><i className="ti ti-device-tv" /></button>
                </div>
              </div>
            )}

            {results.length === 0 ? (
              <div className="empty">{t('bible.noResults')}</div>
            ) : (
              results.map((r, i) => {
                const title = `${r.reference} · ${r.versionCode}`
                return (
                  <div className="res" key={`${r.reference}-${i}`}>
                    <div className="r">
                      {r.reference} — {r.versionCode}
                      {r.score != null && <span className="badge">Score {Math.round(r.score)}</span>}
                    </div>
                    <div className="t">{r.text}</div>
                    <div className="acts">
                      <button className="btn icon-only" title="Aperçu" aria-label="Aperçu" onClick={() => stage.preview({ title, text: r.text }, { kind: 'verse', text: r.text, reference: title })}><i className="ti ti-eye" /></button>
                      <button className="btn icon-only" title="Ajouter au déroulé" aria-label="Ajouter au déroulé" onClick={() => addDer(`${r.reference} (${r.versionCode})`, { kind: 'verse', text: r.text, reference: title })}><i className="ti ti-list-check" /></button>
                      <button className="btn primary icon-only" title="Projeter" aria-label="Projeter" onClick={() => stage.go({ kind: 'verse', text: r.text, reference: title }, { title, text: r.text })}><i className="ti ti-device-tv" /></button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="card">
            <div className="ch"><i className="ti ti-list-check" /> {t('bible.serviceList')}</div>
            {deroule.length === 0 ? (
              <div className="empty">Aucun déroulé. Crée-le dans l'onglet Déroulé.</div>
            ) : (
              deroule.slice(0, 6).map((d) => (
                <div className="row clk" key={d.id} style={{ cursor: 'pointer' }} title="Projeter cet élément" onClick={() => projectDerouleItem(d, stage)}>
                  <span className="n">{d.order}</span><i className="ti ti-point" /> {d.label}{d.duration && <span className="meta">{d.duration}</span>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
