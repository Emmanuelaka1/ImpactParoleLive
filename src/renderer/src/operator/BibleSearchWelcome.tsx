import { useId } from 'react'
import { translate, useT, type Lang } from '@/lib/i18n'

export type BibleSearchKind = 'reference' | 'keywords'

const EXAMPLES: Record<BibleSearchKind, string[]> = {
  reference: ['bible.exampleRef1', 'bible.exampleRef2', 'bible.exampleRef3'],
  keywords: ['bible.exampleWord1', 'bible.exampleWord2', 'bible.exampleWord3']
}

/** Raccourcis rappelés sous la recherche : touches (une ou plusieurs) puis effet. */
const SHORTCUTS: Array<{ keys: string[]; action: string }> = [
  { keys: ['bible.keyEnter'], action: 'bible.shortcutProject' },
  { keys: ['bible.keyPageUp', 'bible.keyPageDown'], action: 'bible.shortcutPages' },
  { keys: ['bible.keyShiftClick'], action: 'bible.shortcutRange' },
  { keys: ['bible.keyMenu'], action: 'bible.shortcutMenu' }
]

interface BibleSearchWelcomeProps {
  kind: BibleSearchKind
  /** Langue de la Bible active : les exemples doivent exister dans ses noms de livres et son texte. */
  bibleLang: Lang
  /** Dernières références trouvées, la plus récente en tête. */
  recent: string[]
  /** Remplit le champ et lance la recherche (une référence récente repasse en mode référence). */
  onRun: (query: string, kind: BibleSearchKind) => void
  onClearRecent: () => void
}

/**
 * Accueil de la recherche biblique sans requête : exemples cliquables, dernières références
 * trouvées sur ce poste et rappel discret des raccourcis.
 */
export default function BibleSearchWelcome({ kind, bibleLang, recent, onRun, onClearRecent }: BibleSearchWelcomeProps): JSX.Element {
  const t = useT()
  const examplesId = useId()
  const recentId = useId()
  const shortcutsId = useId()
  return (
    <div className="bible-welcome">
      <section className="bible-welcome-group" aria-labelledby={examplesId}>
        <h3 id={examplesId} className="bible-welcome-label"><i className="ti ti-bulb" aria-hidden="true" /> {t('bible.welcomeExamples')}</h3>
        <ul className="bible-welcome-chips">
          {EXAMPLES[kind].map((key) => {
            const query = translate(bibleLang, key)
            return (
              <li key={key}>
                <button type="button" className="bible-welcome-chip" title={t('bible.welcomeRun', { query })} onClick={() => onRun(query, kind)}>{query}</button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="bible-welcome-group" aria-labelledby={recentId}>
        <div className="bible-welcome-head">
          <h3 id={recentId} className="bible-welcome-label"><i className="ti ti-history" aria-hidden="true" /> {t('bible.welcomeRecent')}</h3>
          {recent.length > 0 && (
            <button type="button" className="bible-welcome-clear" aria-label={t('bible.welcomeClearLabel')} title={t('bible.welcomeClearLabel')} onClick={onClearRecent}>
              <i className="ti ti-eraser" aria-hidden="true" /> {t('bible.welcomeClear')}
            </button>
          )}
        </div>
        {recent.length > 0 ? (
          <ul className="bible-welcome-chips">
            {recent.map((reference) => (
              <li key={reference}>
                <button type="button" className="bible-welcome-chip recent" title={t('bible.welcomeRun', { query: reference })} onClick={() => onRun(reference, 'reference')}>{reference}</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="bible-welcome-empty">{t('bible.welcomeRecentEmpty')}</p>
        )}
      </section>

      <section className="bible-welcome-keys" aria-labelledby={shortcutsId}>
        <h3 id={shortcutsId} className="bible-welcome-label"><i className="ti ti-keyboard" aria-hidden="true" /> {t('bible.welcomeShortcuts')}</h3>
        <ul>
          {SHORTCUTS.map(({ keys, action }) => (
            <li key={action}>
              <span className="bible-welcome-kbds">{keys.map((key) => <kbd key={key}>{t(key)}</kbd>)}</span>
              <span>{t(action)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
