import { useEffect, useRef, useState } from 'react'
import type { BibleVersion, VerseResult, VerseComparison, DerouleItem, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { refRange } from '@/lib/verses'
import { addToDeroule } from '@/lib/deroule'
import { useT } from '@/lib/i18n'
import { orderBibleVersions, pickDefaultBibleVersion } from '@/lib/bibleVersions'
import { projectDerouleItem, type Stage } from '../stage'
import BibleBrowser from './BibleBrowser'

/** Numéro de verset en exposant Unicode (16 → "¹⁶") pour la projection groupée. */
const sup = (n: number): string => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')
const MIN_SEARCH_CHARS = 2
const MIN_KEYWORD_WORDS = 7
const MAX_RENDERED_RESULTS = 40
const searchableLength = (q: string): number => q.replace(/[^\p{L}\p{N}]/gu, '').length
const keywordWordCount = (q: string): number => q.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}'’-]/gu, '')).filter((w) => w.length > 1).length
const hasReferenceSignal = (q: string): boolean => /\d/.test(q) && searchableLength(q) >= MIN_SEARCH_CHARS
type SearchKind = 'reference' | 'keywords'

export default function BibleScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [versions, setVersions] = useState<BibleVersion[]>([])
  const [active, setActive] = useState<number | null>(null)
  const [mode, setMode] = useState<'search' | 'browse' | 'compare'>('search')
  const [searchKind, setSearchKind] = useState<SearchKind>('reference')
  const [query, setQuery] = useState('Jean 3:16')
  const [results, setResults] = useState<VerseResult[]>([])
  const [comparison, setComparison] = useState<VerseComparison[]>([])
  const [deroule, setDeroule] = useState<DerouleItem[]>([])
  const [flash, setFlash] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const searchSeq = useRef(0)
  const addDer = (label: string, payload: ProjectionPayload): void => {
    void addToDeroule(label, 'verse', payload).then(() => {
      setFlash(`Ajouté au déroulé : ${label}`)
      window.setTimeout(() => setFlash(''), 1800)
    })
  }

  useEffect(() => {
    Promise.all([api.bible.versions(), api.settings.get().catch(() => null)]).then(([v, settings]) => {
      const ordered = orderBibleVersions(v)
      setVersions(ordered)
      setActive(pickDefaultBibleVersion(ordered, settings?.defaultVersion)?.id ?? null)
    })
    api.deroule.current().then(setDeroule)
  }, [])

  useEffect(() => {
    if (mode !== 'search') return
    const seq = ++searchSeq.current
    const trimmed = query.trim()
    const ready = searchKind === 'reference' ? hasReferenceSignal(trimmed) : keywordWordCount(trimmed) >= MIN_KEYWORD_WORDS
    if (active == null || !ready) {
      setResults([])
      setSearching(false)
      setSearchError('')
      return
    }
    setSearching(true)
    setSearchError('')
    const id = setTimeout(() => {
      const search = searchKind === 'reference' ? api.bible.searchReference : api.bible.search
      search(trimmed, active)
        .then((r) => {
          if (seq === searchSeq.current) setResults(r)
        })
        .catch(() => {
          if (seq === searchSeq.current) {
            setResults([])
            setSearchError('Recherche interrompue. Réduis la requête ou réessaie.')
          }
        })
        .finally(() => {
          if (seq === searchSeq.current) setSearching(false)
        })
    }, searchKind === 'reference' ? 180 : 360)
    return () => clearTimeout(id)
  }, [query, active, mode, searchKind])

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
  const visibleResults = results.slice(0, MAX_RENDERED_RESULTS)
  const hiddenResultCount = Math.max(0, results.length - visibleResults.length)
  const words = keywordWordCount(query.trim())
  const searchReady = searchKind === 'reference' ? hasReferenceSignal(query.trim()) : words >= MIN_KEYWORD_WORDS
  const searchPlaceholder = searchKind === 'reference'
    ? 'Jean 3:16 · Jean 3v16 · Jean 3:17-19 · Psaumes 23'
    : 'Recherche par mots-clés : au moins 7 mots…'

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
            <div className="search-mode seg" role="tablist" aria-label="Mode de recherche biblique">
              <button type="button" className={searchKind === 'reference' ? 'on' : ''} onClick={() => setSearchKind('reference')}><i className="ti ti-book" /> Référence</button>
              <button type="button" className={searchKind === 'keywords' ? 'on' : ''} onClick={() => setSearchKind('keywords')}><i className="ti ti-key" /> Mots-clés</button>
            </div>
            <div className="search">
              <i className="ti ti-search" />
              <input autoFocus value={query} list={searchKind === 'reference' ? 'bible-reference-suggestions' : undefined} placeholder={searchPlaceholder} onChange={(e) => setQuery(e.target.value)} />
              <datalist id="bible-reference-suggestions">
                <option value="Jean 3v16" />
                <option value="Jean 14v6" />
                <option value="Psaumes 23" />
                <option value="Romains 8v28" />
                <option value="Matthieu 11v28" />
                <option value="Philippiens 4v13" />
              </datalist>
            </div>
            {flash ? (
              <div className="flashline"><i className="ti ti-check" /> {flash}</div>
            ) : searchError ? (
              <div className="hintline danger"><i className="ti ti-alert-triangle" /> {searchError}</div>
            ) : searching ? (
              <div className="hintline"><i className="ti ti-loader-2 spin" /> Recherche en cours…</div>
            ) : searchKind === 'reference' && !searchReady ? (
              <div className="hintline">Mode référence par défaut : saisis une référence avec chapitre ou verset, ex. <code>Jean 3v16</code>.</div>
            ) : searchKind === 'keywords' && !searchReady ? (
              <div className="hintline">Mode mots-clés activé : saisis au moins {MIN_KEYWORD_WORDS} mots avant la recherche ({words}/{MIN_KEYWORD_WORDS}).</div>
            ) : searchKind === 'keywords' ? (
              <div className="hintline">Recherche par mots-clés active : résultats limités pour garder l’interface fluide.</div>
            ) : (
              <div className="hintline">Mode référence : plages (<code>3:17-19</code>), listes (<code>3:16;18;20</code>) et format <code>Jean 3v16</code> pris en charge.</div>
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

            {searching || !searchReady ? null : results.length === 0 ? (
              <div className="empty">{t('bible.noResults')}</div>
            ) : (
              visibleResults.map((r, i) => {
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
            {hiddenResultCount > 0 && (
              <div className="hintline">Résultats limités à {visibleResults.length} lignes affichées pour garder l’interface fluide.</div>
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
