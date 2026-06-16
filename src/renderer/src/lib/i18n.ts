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
  'nav.sondages': { fr: 'Sondages', en: 'Polls' },
  'nav.audio': { fr: 'IA Audio', en: 'Audio AI' },
  'nav.visuels': { fr: 'IA Visuels', en: 'AI Visuals' },
  'nav.captation': { fr: 'Captation', en: 'Recording' },
  // Sections de navigation
  'navsec.content': { fr: 'Contenu', en: 'Content' },
  'navsec.ia': { fr: 'IA & interaction', en: 'AI & interaction' },
  'navsec.live': { fr: 'Direct', en: 'Live' },
  'navsec.system': { fr: 'Système', en: 'System' },
  // Captation
  'rec.audioTitle': { fr: "Enregistrement audio du culte", en: 'Service audio recording' },
  'rec.start': { fr: 'Démarrer', en: 'Start' },
  'rec.stop': { fr: 'Arrêter', en: 'Stop' },
  'rec.recordings': { fr: 'Enregistrements', en: 'Recordings' },
  'rec.empty': { fr: 'Aucun enregistrement. Démarre une captation.', en: 'No recording. Start a capture.' },
  'rec.download': { fr: 'Télécharger', en: 'Download' },
  'rec.noMic': { fr: "Micro indisponible ou accès refusé.", en: 'Microphone unavailable or access denied.' },
  'rec.cameraNote': { fr: 'Captation vidéo multi-caméra via smartphones = serveur de session (V3).', en: 'Multi-camera capture via smartphones = session server (V3).' },
  // IA Visuels
  'visual.title': { fr: 'Génération de visuels', en: 'Visual generation' },
  'visual.prompt': { fr: 'Décris le visuel souhaité (ex. « lumière douce, montagne au lever du jour »)…', en: 'Describe the desired visual (e.g. “soft light, mountain at dawn”)…' },
  'visual.style': { fr: 'Style', en: 'Style' },
  'visual.ratio': { fr: 'Format', en: 'Ratio' },
  'visual.generate': { fr: 'Générer', en: 'Generate' },
  'visual.gallery': { fr: 'Bibliothèque générée', en: 'Generated library' },
  'visual.preview': { fr: 'Aperçu', en: 'Preview' },
  'visual.empty': { fr: 'Génère un visuel, puis sélectionne-le ici.', en: 'Generate a visual, then select it here.' },
  'visual.mockNote': { fr: 'Générateur de démonstration (visuel SVG stylisé). Brancher une API de génération réelle = V2.', en: 'Demo generator (styled SVG). Wiring a real generation API = V2.' },
  'visual.validate': { fr: 'Valide le visuel avant de le projeter (contrôle humain, §21.6).', en: 'Validate the visual before projecting it (human control, §21.6).' },
  // IA Audio
  'audio.title': { fr: 'Transcription en direct', en: 'Live transcription' },
  'audio.listen': { fr: "Démarrer l'écoute", en: 'Start listening' },
  'audio.stop': { fr: "Arrêter l'écoute", en: 'Stop listening' },
  'audio.listening': { fr: 'Écoute en cours…', en: 'Listening…' },
  'audio.noSpeech': { fr: 'Reconnaissance vocale indisponible — saisie manuelle.', en: 'Speech recognition unavailable — manual input.' },
  'audio.placeholder': { fr: 'La transcription apparaît ici… (ou colle/saisis le texte prononcé)', en: 'Transcription appears here… (or paste/type the spoken text)' },
  'audio.safety': { fr: 'Les versets proposés proviennent de la Bible embarquée (jamais inventés) et exigent ta validation avant projection.', en: 'Suggested verses come from the embedded Bible (never invented) and require your validation before projection.' },
  'audio.detected': { fr: 'Références détectées', en: 'Detected references' },
  'audio.none': { fr: 'Aucune référence détectée pour l’instant.', en: 'No reference detected yet.' },
  // Sondages
  'poll.title': { fr: 'Sondages', en: 'Polls' },
  'poll.new': { fr: 'Nouveau sondage', en: 'New poll' },
  'poll.empty': { fr: 'Aucun sondage. Crée-en un.', en: 'No poll. Create one.' },
  'poll.selectHint': { fr: 'Sélectionne un sondage, ou crée-en un.', en: 'Select a poll, or create one.' },
  'poll.edit': { fr: 'Édition du sondage', en: 'Edit poll' },
  'poll.question': { fr: 'Question…', en: 'Question…' },
  'poll.addOption': { fr: 'Ajouter une option', en: 'Add an option' },
  'poll.resetVotes': { fr: 'Réinitialiser les votes', en: 'Reset votes' },
  'poll.total': { fr: 'Total votes', en: 'Total votes' },
  'poll.delete': { fr: 'Supprimer', en: 'Delete' },
  'poll.open': { fr: 'Ouvrir', en: 'Open' },
  'poll.close': { fr: 'Fermer', en: 'Close' },
  'poll.project': { fr: 'Projeter les résultats', en: 'Project results' },
  'poll.s_draft': { fr: 'Brouillon', en: 'Draft' },
  'poll.s_open': { fr: 'Ouvert', en: 'Open' },
  'poll.s_closed': { fr: 'Fermé', en: 'Closed' },
  'poll.qrNote': { fr: 'Vote des fidèles par QR code = backend de votes (V2). Ici, votes saisis par l’opérateur pour démonstration.', en: 'Audience QR-code voting needs the votes backend (V2). Here votes are entered by the operator for demo.' },
  // Barre supérieure & moniteurs
  'app.operator': { fr: 'opérateur', en: 'operator' },
  'mon.preview': { fr: 'Aperçu', en: 'Preview' },
  'mon.live': { fr: 'EN DIRECT', en: 'LIVE' },
  'mon.nothing': { fr: '— rien projeté —', en: '— nothing projected —' },
  'mon.previewEmpty': { fr: '— sélectionne un contenu —', en: '— select content —' },
  'mon.emphasize': { fr: 'Mettre en valeur', en: 'Highlight' },
  'mon.update': { fr: 'Mettre à jour', en: 'Update' },
  'mon.toDeroule': { fr: '+ Déroulé', en: '+ Plan' },
  'mon.previewPastor': { fr: 'Aperçu Pasteur', en: 'Pastor preview' },
  'mon.livePastor': { fr: 'En Direct Pasteur', en: 'Pastor live' },
  'mon.returnIdle': { fr: 'En attente…', en: 'Standby…' },
  'mon.pushScreen': { fr: "Projection (assemblée)", en: 'Projection (room)' },
  'mon.pushPastor': { fr: 'Écran pasteur', en: 'Pastor screen' },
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
  'set.returnNone': { fr: 'Aucun', en: 'None' },
  'set.dataFolders': { fr: 'Dossiers & données', en: 'Folders & data' },
  'set.mediaFolder': { fr: 'Dossier médias', en: 'Media folder' },
  'set.backup': { fr: 'Sauvegarde', en: 'Backup' },
  'set.save': { fr: 'Sauvegarder', en: 'Save' },
  'set.restore': { fr: 'Restaurer', en: 'Restore' },
  'set.saveSettings': { fr: 'Enregistrer les paramètres', en: 'Save settings' },
  'set.saved': { fr: 'Enregistré', en: 'Saved' },
  'set.loading': { fr: 'Chargement des paramètres…', en: 'Loading settings…' },
  'common.french': { fr: 'Français', en: 'French' },
  'common.english': { fr: 'Anglais', en: 'English' },
  // Boutons communs
  'btn.preview': { fr: 'Aperçu', en: 'Preview' },
  'btn.project': { fr: 'Projeter', en: 'Project' },
  'btn.toDeroule': { fr: '+ Déroulé', en: '+ Plan' },
  'btn.edit': { fr: 'Modifier', en: 'Edit' },
  'btn.new': { fr: 'Nouveau', en: 'New' },
  'btn.create': { fr: 'Créer', en: 'Create' },
  'btn.import': { fr: 'Importer', en: 'Import' },
  'btn.export': { fr: 'Exporter', en: 'Export' },
  // Bible
  'bible.search': { fr: 'Recherche', en: 'Search' },
  'bible.browse': { fr: 'Parcourir', en: 'Browse' },
  'bible.compare': { fr: 'Comparer', en: 'Compare' },
  'bible.searchTitle': { fr: 'Recherche biblique', en: 'Bible search' },
  'bible.serviceList': { fr: 'Déroulé du culte', en: 'Service plan' },
  'bible.compareTitle': { fr: 'Comparer un verset entre versions', en: 'Compare a verse across versions' },
  'bible.compareEmpty': { fr: "Saisis la référence d'un verset (ex. « Jean 3:16 ») pour le comparer dans toutes les versions.", en: 'Enter a verse reference (e.g. “John 3:16”) to compare it across all versions.' },
  'bible.noResults': { fr: 'Aucun résultat. Saisis une référence (ex. « Psaume 23 ») ou des mots-clés.', en: 'No result. Enter a reference (e.g. “Psalm 23”) or keywords.' },
  // Chants
  'songs.library': { fr: 'Bibliothèque', en: 'Library' },
  'songs.title': { fr: 'Chants', en: 'Songs' },
  'songs.placeholder': { fr: 'Titre ou parole…', en: 'Title or lyrics…' },
  'songs.newSong': { fr: 'Nouveau chant', en: 'New song' },
  'songs.importOL': { fr: 'Importer (OpenLyrics)', en: 'Import (OpenLyrics)' },
  'songs.collections': { fr: 'Recueils :', en: 'Collections:' },
  'songs.empty': { fr: 'Sélectionne un chant, ou crée-en un avec « Nouveau ».', en: 'Select a song, or create one with “New”.' },
  // Médias
  'media.library': { fr: 'Médiathèque', en: 'Media library' },
  'media.importBtn': { fr: 'Importer (images / vidéos)', en: 'Import (images / videos)' },
  'media.metadata': { fr: 'Métadonnées', en: 'Metadata' },
  'media.category': { fr: 'Catégorie', en: 'Category' },
  'media.rights': { fr: "Droits d'utilisation", en: 'Usage rights' },
  'media.tags': { fr: 'Tags', en: 'Tags' },
  'media.empty': { fr: "Sélectionne un média pour l'aperçu, puis projette-le.", en: 'Select a media to preview, then project it.' },
  // Déroulé
  'deroule.title': { fr: 'Déroulé — Culte du dimanche', en: 'Service plan — Sunday service' },
  'deroule.duplicate': { fr: 'Dupliquer', en: 'Duplicate' },
  'deroule.launch': { fr: 'Lancer', en: 'Start' },
  'deroule.empty': { fr: 'Aucun élément. Ajoute-en ci-dessous.', en: 'No item. Add one below.' },
  'deroule.addItem': { fr: 'Ajouter un élément', en: 'Add an item' },
  // Minuteurs
  'timer.type': { fr: 'Type de minuteur', en: 'Timer type' },
  'timer.clock': { fr: 'Horloge', en: 'Clock' },
  'timer.countdown': { fr: 'Compte à rebours (durée)', en: 'Countdown (duration)' },
  'timer.target': { fr: 'Compte à rebours (heure cible)', en: 'Countdown (target time)' },
  'timer.stopwatch': { fr: 'Chronomètre', en: 'Stopwatch' },
  'timer.speaker': { fr: 'Décompteur de parole', en: 'Speaking-time counter' },
  'timer.start': { fr: 'Démarrer', en: 'Start' },
  'timer.pause': { fr: 'Pause', en: 'Pause' },
  'timer.reset': { fr: 'Réinit.', en: 'Reset' },
  'timer.onReturnOff': { fr: 'Afficher (pasteur)', en: 'Show (pastor)' },
  'timer.onReturnOn': { fr: 'Sur écran pasteur', en: 'On pastor screen' },
  'timer.pastorOnly': { fr: "Les minuteurs s'affichent sur l'écran de retour du pasteur — pas sur l'écran de l'assemblée.", en: 'Timers are shown on the pastor’s return screen — not on the congregation screen.' },
  // Projection
  'proj.title': { fr: "Fenêtre de projection — fond d'image & voile de lisibilité", en: 'Projection window — background image & readability scrim' },
  'proj.scrim': { fr: 'Voile de lisibilité', en: 'Readability scrim' },
  'proj.noBg': { fr: 'Aucun fond', en: 'No background' },
  'proj.projectText': { fr: 'Projeter ce texte', en: 'Project this text' }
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
