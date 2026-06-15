import { createContext, useContext } from 'react'

export type Lang = 'fr' | 'en'

/** Déduit la langue d'interface depuis le réglage `appLanguage` (« Français »/« English »/« fr »/« en »). */
export const toLang = (appLanguage: string | undefined): Lang => (/^en|eng|angl/i.test(appLanguage ?? '') ? 'en' : 'fr')

/** Dictionnaire des libellés d'interface (chrome + paramètres). Chaque clé porte ses 2 langues. */
export const DICT: Record<string, { fr: string; en: string }> = {
  // Navigation
  'nav.bible': { fr: 'Bible', en: 'Bible' },
  'nav.chants': { fr: 'Chants', en: 'Songs' },
  'nav.medias': { fr: 'Médias', en: 'Media' },
  'nav.deroule': { fr: 'Déroulé', en: 'Service plan' },
  'nav.minuteurs': { fr: 'Minuteurs', en: 'Timers' },
  'nav.projection': { fr: 'Projection', en: 'Projection' },
  'nav.parametres': { fr: 'Paramètres', en: 'Settings' },
  // Barre supérieure & moniteurs
  'app.operator': { fr: 'opérateur', en: 'operator' },
  'mon.preview': { fr: 'Aperçu', en: 'Preview' },
  'mon.live': { fr: 'EN DIRECT', en: 'LIVE' },
  'mon.nothing': { fr: '— rien projeté —', en: '— nothing projected —' },
  'mon.previewEmpty': { fr: '— sélectionne un contenu —', en: '— select content —' },
  'mon.emphasize': { fr: 'Mettre en valeur', en: 'Highlight' },
  'mon.update': { fr: 'Mettre à jour', en: 'Update' },
  'mon.toDeroule': { fr: '+ Déroulé', en: '+ Plan' },
  // Paramètres
  'set.langBible': { fr: 'Langue & Bible', en: 'Language & Bible' },
  'set.appLang': { fr: "Langue de l'application", en: 'Application language' },
  'set.bibleLang': { fr: 'Langue biblique par défaut', en: 'Default Bible language' },
  'set.defaultVersion': { fr: 'Version par défaut', en: 'Default version' },
  'set.importBible': { fr: 'Importer une Bible', en: 'Import a Bible' },
  'set.importBibleHint': { fr: "fichier JSON / OSIS d'une Bible", en: 'Bible JSON / OSIS file' },
  'set.display': { fr: 'Affichage', en: 'Display' },
  'set.theme': { fr: 'Thème', en: 'Theme' },
  'set.themeHint': { fr: "habillage de l'interface", en: 'interface skin' },
  'set.screens': { fr: 'Écrans', en: 'Screens' },
  'set.projectionScreen': { fr: 'Fenêtre de projection', en: 'Projection window' },
  'set.returnScreen': { fr: 'Écran de retour pasteur', en: 'Pastor return screen' },
  'set.dataFolders': { fr: 'Dossiers & données', en: 'Folders & data' },
  'set.mediaFolder': { fr: 'Dossier médias', en: 'Media folder' },
  'set.backup': { fr: 'Sauvegarde', en: 'Backup' },
  'set.save': { fr: 'Sauvegarder', en: 'Save' },
  'set.restore': { fr: 'Restaurer', en: 'Restore' },
  'set.saveSettings': { fr: 'Enregistrer les paramètres', en: 'Save settings' },
  'set.saved': { fr: 'Enregistré', en: 'Saved' },
  'set.loading': { fr: 'Chargement des paramètres…', en: 'Loading settings…' },
  'common.french': { fr: 'Français', en: 'French' },
  'common.english': { fr: 'Anglais', en: 'English' }
}

/** Traduction pure (testable) : renvoie la clé brute si absente du dictionnaire. */
export function translate(lang: Lang, key: string): string {
  return DICT[key]?.[lang] ?? key
}

export const LangContext = createContext<Lang>('fr')

/** Hook : renvoie une fonction de traduction liée à la langue courante. */
export function useT(): (key: string) => string {
  const lang = useContext(LangContext)
  return (key: string) => translate(lang, key)
}
