# Revue fonctionnelle des écrans — 20 octobre 2026

Application `2.0.0-alpha.5`, version inchangée. La passe porte sur les
**13 écrans opérateur**, leurs appels asynchrones et les sorties partagées.
Elle combine lecture du code, corrections ciblées et tests de régression.
Elle ne constitue pas une validation des 344 exigences du cahier des charges.

## Résultat par module

| Module | Périmètre revu et résultat concret |
|---|---|
| Bible | Navigation livres/chapitres, recherche, comparaison et projection. Les réponses d'une ancienne version ou d'un ancien chapitre sont ignorées ; le passage précédent est retiré pendant le chargement. Les erreurs de navigation et de comparaison offrent une nouvelle tentative. Effacer une recherche empêche une comparaison tardive de la réafficher. |
| Chants | Édition, sauvegarde, recueils et séparation des strophes relus. Les ajouts rapides de plusieurs strophes au déroulé bénéficient de la sérialisation des écritures : chaque ajout reprend le document actualisé. Le brouillon non enregistré reste perdu en quittant l'onglet. |
| Médias | Import, recherche combinée catégorie/titre/tags sans accents, sélection, métadonnées, suppression, posters et pilotage vidéo relus. Les gardes de chargement et de mutation ainsi que le traitement séquentiel des posters sont déjà présents. Les 14 tests ciblés passent ; aucun changement de production dans ce module pour ce lot. |
| Déroulé | Sélection, duplication, modèles, clavier et écritures rapprochées relus. Les ajouts et éditions partagent une file ; les identifiants sont calculés sur le document relu. Le service visé est capturé au clic et un changement de cible fait refuser l'écriture. Une erreur ne bloque pas les opérations suivantes. |
| Projection | Chargement des réglages, cibles assemblée/pasteur et commandes texte/noir revus. Les réglages et l'accueil attendent le chargement ; une erreur permet de réessayer. La cible choisie est respectée et le contenu exact est conservé, y compris versets et emphases. Le noir du retour masque aussi son fond et son horloge, sans arrêter le moteur du minuteur. |
| Direct | Partage et arrêt relus. Le partage actif est retrouvé après navigation, avec son bouton d'arrêt ; son état passe hors ligne lorsqu'un autre contenu le remplace. Arrêter continue d'envoyer un écran vide, sans restauration automatique du contenu précédent. |
| IA Audio | Détection biblique, historique, écoute navigateur, enregistrement OpenAI, Realtime et test micro relus. Un flux autorisé après départ de l'écran est fermé immédiatement. Les ouvertures d'enregistrement concurrentes sont bloquées ; les erreurs du vumètre libèrent le micro. Quitter l'écran arrête la capture sans la convertir ni l'envoyer ; le bouton Arrêter OpenAI conserve la transcription volontaire. |
| IA Visuels | Références, variantes, retouche, composition, archivage et projection relus. Trois modèles de description FR/EN sont ajoutés : accueil, prédication et annonce. La sélection prévisualise ; l'application explicite remplit description/style/format, avec restauration du brouillon précédent. Aucun modèle ne lance une génération ou une projection. |
| Text to Speech | Voix locales/cloud, consentement, modèles, vitesse et amélioration du texte relus. Une réponse IA ne s'applique qu'au texte, à la langue, au fournisseur et au modèle qui l'ont demandée. Une ancienne erreur ne perturbe pas une demande plus récente. Le texte actuel reste inchangé tant que l'opérateur n'applique pas une proposition valide. |
| Minuteurs | Moteur partagé, pause/reprise, ajouts, dépassement et retour pasteur relus. Le moteur monotone livré dans la passe précédente conserve le temps réellement écoulé et les fractions ; le raccourci de Projection ouvre le réglage sans lancer le décompteur. Aucun nouveau changement du moteur dans cette revue. |
| Sondages | Création, lancement, résultats, arrêt et actualisation relus. Le suivi des résultats/compteurs d'une session projetée reste monté avec la régie, même après changement d'onglet. Il ne remplace jamais un autre contenu, ne suit pas une nouvelle session à l'insu de l'opérateur et ne superpose pas les requêtes. Les votes manuels locaux restent actualisables tant que leur projection demeure active. Les réponses de suivi périmées sont ignorées ; les erreurs d'arrêt, de remise à zéro et de suppression sont affichées. |
| Captation | Démarrage/arrêt du flux et acquisition des ressources relus. Les doubles démarrages et les réponses d'autorisation tardives après démontage sont traités ; les flux sont libérés en cas d'échec. |
| Paramètres | Chargement, sauvegarde et édition pendant une requête relus. Le chargement peut être réessayé ; une sauvegarde en erreur ne produit pas de faux succès et sa réponse ne remplace pas les modifications saisies entre-temps. Les erreurs liées aux écrans, imports et sauvegardes de données sont affichées. |

Les réglages des sorties partagés reçoivent également une protection : un fond
ou un thème reçu en direct garde la priorité sur une ancienne réponse de
chargement initial. Cette protection concerne les fenêtres de projection et de
retour. L'aperçu pasteur reflète également le nouvel état d'écran noir.

## Contrôles exécutés par lot ciblé

Les nombres ci-dessous portent sur des commandes ciblées ; ils ne sont pas à
additionner aux résultats de la suite globale.

| Lot | Résultat observé | Couverture du contrôle |
|---|---|---|
| Bible, Chants et Déroulé | **77 tests réussis** : BibleBrowser 4, BibleScreen 25, helpers déroulé 10, Chants 17, DerouleScreen 21 | Réponses hors ordre, erreurs/réessai, éditions et ajouts rapprochés, conservation des parcours existants. |
| Helpers de déroulé | **10 tests réussis**, couverture **100 % lignes/branches/fonctions** sur le helper | File d'écriture, ciblage du service et reprise après erreur. Cette mesure ne décrit pas toute l'application. |
| Médias | **14 tests réussis** | Posters, filtre, import, sélection, métadonnées, suppression et transport vidéo. |
| Atelier visuels | **10 tests réussis**, dont **2 nouveaux** | Modèles FR/EN, application/restauration, absence de génération automatique et parcours existants. |
| Text to Speech | **13 tests réussis**, dont **5 nouveaux** | Réponses périmées après édition ou changement de réglages, erreurs anciennes et parcours existants. |
| IA Audio | **9 tests réussis**, dont **6 nouveaux** | Autorisations tardives, doubles ouvertures, fermeture au démontage, erreurs du vumètre et transcription sur arrêt volontaire. |
| Captation, Direct, Paramètres, Sondages et Minuteurs | **53 tests réussis dans 6 fichiers**, avant extraction du suivi persistant des sondages | Flux tardifs, libération des ressources, arrêt Direct après navigation, erreurs et modifications pendant sauvegarde. La dernière correction sondage est incluse dans la validation globale ci-dessous. |
| Suivi persistant des sondages | **30 tests réussis** : 17 hook, 13 écran | Votes après démontage de l'onglet, réponses tardives, changements de session et de contenu, compteurs et votes locaux. |

Les tests de composants remplacent les fournisseurs IA et les périphériques
par des doubles contrôlés. Les contrôles ciblés de ce lot n'ont utilisé ni
compte cloud, ni microphone physique, ni données du profil utilisateur.

## Validation globale ACT-120

- Typages main/web et build réussis : `artifacts/review-typecheck-complete.log`
  et `artifacts/review-build-complete.log`.
- **473 tests dans 58 fichiers réussis** en 80,24 s. Sur les **29 modules
  explicitement inclus**, couverture **97,76 % lignes/instructions,
  91,03 % branches, 97,87 % fonctions** : `artifacts/review-unit-complete.log`.
  Les écrans React et l'ensemble de l'application ne sont pas inclus dans
  ce pourcentage. La première passe a identifié des mocks à corriger et des
  connexions localhost interdites dans le sandbox ; la passe finale utilise
  l'autorisation des serveurs de test locaux.
- **35 comparaisons visuelles réussies sans actualisation** en 1,3 min :
  `artifacts/review-golden-final.log`. Avant cela, les deux nouvelles vues de
  modèles et les deux changements attendus de l'atelier ont été revus puis
  actualisés (`review-golden-first.log`, `review-golden-update.log`).
- Preflight : **0 FAIL, 1 WARN**, correspondant à l'absence de clé du fournisseur
  TTS cloud optionnel ElevenLabs (`artifacts/review-preflight.log`).
- **Trois parcours Electron réussis** : atelier 19,9 s, posters 26,3 s
  (`artifacts/review-electron.log`), régie principale 1,7 min
  (`artifacts/review-electron-final.log`). Le premier parcours principal avait
  échoué sur un sélecteur devenu ambigu depuis la conversion de la vignette
  Accueil en bouton ; le sélecteur du bandeau a été précisé puis le parcours
  entier relancé. Il vérifie notamment les votes après navigation, l'écran noir
  assemblée non remplacé, le noir pasteur indépendant préservé pendant les votes
  et après rechargement, ainsi que la persistance après redémarrage.
- `git diff --check` réussi. Aucun nouveau paquet, commit ou appel cloud réel.
- Application de développement relancée avec le build de ce lot (PID 37596) :
  les 13 éléments du déroulé utilisateur sont présents, projection et retour
  ouverts. Contrôle visuel natif de l'atelier effectué ; l'app est laissée
  sur « Modèles de description », sans appliquer de modèle ni générer d'image.

## Limites conservées

- **Mise à jour ACT-121 :** les brouillons Chants sont désormais conservés
  entre onglets pendant la session, et les longues strophes sont paginées.
  Le [livrable 13](13-chants-brouillons-pagination.md) détaille les corrections,
  les preuves et leurs limites. Les textes libres très longs et la recette
  de lisibilité sur matériel réel restent à qualifier.
- **IA réelle :** les tests locaux ne mesurent ni qualité artistique, ni
  intelligibilité d'une voix clonée, ni précision/latence d'une transcription
  en salle. Les modèles et voix autorisées doivent être essayés sur le poste
  cible avec une validation humaine.
- **Site et matériel :** réseau Wi-Fi, vote depuis des téléphones, charge,
  diffusion audiovisuelle, microphones et véritable configuration multi-écran
  nécessitent encore la recette terrain.
- **Distribution :** signature et installation sur poste cible restent
  ouvertes. Le paquet final précédent a été bloqué au lancement par Device
  Guard ; la revue présente ne lève pas ce blocage et n'a effectué aucun
  contournement.
- **Démarrage :** les optimisations précédentes restent acquises, mais
  l'objectif de cinq secondes n'est pas déclaré atteint. Les mesures et leurs
  limites restent celles du [livrable performance](07-performance-preflight.md)
  jusqu'à une nouvelle campagne explicitement documentée.

Les parcours propres à l'atelier et les limites de ses ressources sont
détaillés dans [Atelier visuels](11-atelier-visuels.md). La recette sur site
reste à renseigner dans le [rapport pilote multi-écran](05-recette-pilote-multi-ecran.md).
