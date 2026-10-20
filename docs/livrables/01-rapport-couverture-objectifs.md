# Rapport de couverture des 16 objectifs principaux

**Projet :** ImpactParoleLive  
**Date de revue :** 2026-10-20
**Reference :** cahier des charges §2, version 2.0-alpha.5
**But :** qualifier chaque objectif en livrable, partiel ou restant a finaliser, avec preuves et criteres d'acceptation.

## Synthese

| Statut | Nombre | Objectifs |
|---|---:|---|
| Livré / vérifiable dans le périmètre décrit | 13 | 1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14, 15 |
| Partiel / écart à clôturer | 3 | 5, 9, 16 |
| Non couvert | 0 | Aucun objectif n'est totalement absent, mais plusieurs attendent leur forme V2/V3 complete. |

« Livré » décrit les fonctions implémentées et vérifiées dans le périmètre ci-dessous, pas une conformité à toutes les exigences du module ni une recette terrain réussie. Les recherches Bible courtes et les modèles/copies de déroulé complet sont validés localement : les objectifs 3 et 12 rejoignent les objectifs livrés. Le périmètre V1 et la recette terrain ne sont pas déclarés entièrement clôturés.

## Vérifications du 19 octobre 2026 — avant le lot Bible et modèles

La revue porte sur le code et les modifications locales de `2.0.0-alpha.5`, non commitées. Elle ne constitue pas un audit exhaustif de chaque exigence.

| Contrôle | Résultat et portée |
|---|---|
| `npm run typecheck` et `npm run build` | Réussis le même jour après le correctif Chants ; aucun code applicatif modifié durant la passe documentaire. |
| `npm run test:coverage` | **266 tests / 46 fichiers réussis**. Une première exécution restreinte bloquait quatre connexions localhost (`EACCES`) ; la relance autorisée a réussi. |
| Couverture Vitest | **97,15 %** lignes/déclarations, **89,18 %** branches, **97,95 %** fonctions sur les **17 modules explicitement inclus** dans `vitest.config.ts`. Seuil agrégé de 80 % ; ce n'est pas la couverture de toute l'application ni du seul nouveau code. |
| Goldens Chromium | **29 scénarios validés** : 27 comparaisons réussies lors de la passe complète, puis 2 références obsolètes revues et actualisées (Projection sans verset présélectionné, sélecteur de sorties avec la navigation actuelle). Recomparaison ciblée sans actualisation réussie. |
| E2E Electron | Parcours réel réussi le même jour après le correctif Chants, avec SQLite temporaire, deux strophes, projection, persistance et accueil identique via bouton/H. Les services IA y sont simulés ; aucune validation cloud réelle déduite. |
| Vérification dans l'app utilisateur | Relance effective à 11 h 56 ; « Predication » affiche deux strophes, liste conservée dans la seconde. Cette observation ne remplace pas une recette multi-écran physique. |
| `npm run preflight` | **0 FAIL, 1 WARN** : ElevenLabs optionnel non configuré. Contrôle statique des prérequis, sans preuve de qualité TTS ni de validité d'un installateur. |

Les résultats historiques des autres documents sont datés et ne remplacent pas ce bilan. Aucun nouvel installateur, benchmark terrain, appel IA facturable ou exercice pilote n'a été réalisé pendant cette revue. Les limites des suites sont détaillées dans [tests Electron](../tests-electron.md) et [tests visuels](../tests-visuels.md).

## Validation du lot Bible et modèles de déroulé

**Résultats du 19 octobre 2026 :** BL-042/045 et ACT-109/111 sont clôturés pour
les fonctions décrites. Le bilan précédent est conservé comme état antérieur.

| Contrôle | Résultat du lot |
|---|---|
| Typage et build | `npm run typecheck` réussi ; build de production réussi dans `npm run test:e2e`. `git diff --check` réussi. |
| `npm run test:coverage` | **299 tests / 47 fichiers réussis**, dont 19 tests Bible, 20 tests du composant Déroulé et 14 tests du dépôt SQLite/mock. |
| Couverture Vitest | **97,11 %** lignes/déclarations, **90,64 %** branches, **97,77 %** fonctions sur les **20 modules explicitement inclus** dans `vitest.config.ts`. Le dépôt SQLite, le mock et la validation du déroulé rejoignent le seuil agrégé de 80 %. Ces chiffres ne représentent ni toute l'application ni le seul nouveau code. |
| Bible | Tests composants réussis sur recherches courtes et phrases, saisies non admissibles, version et réponses obsolètes. Le parcours Electron recherche réellement `amour`, `foi` et `car dieu` via IPC et FTS5. |
| Déroulé | Tests composants et dépôt/mock réussis : modèles nommés, copies intégrales indépendantes, ordre/contenus/fonds/durées conservés, erreurs de sauvegarde. |
| `npm run test:e2e` | Build puis **parcours réel réussi (55,8 s)** : modèle créé dans l'UI, copie complète, égalité des éléments ordonnés, modification d'une copie sans altérer l'original, création depuis modèle, fermeture/relance avec service courant et modèle persistants, suppression du modèle préservant les copies. Base SQLite temporaire ; aucune donnée utilisateur modifiée par le test. |
| Goldens Chromium | **31 scénarios validés** : 26 comparaisons réussies à la passe initiale, puis 3 références Déroulé actualisées après revue de la nouvelle barre d'outils et 2 nouvelles vues Modèles normale/compacte créées et revues. Les **5 comparaisons ciblées sans actualisation réussissent (15,3 s)**. Il ne s'agit pas de 31 comparaisons initialement réussies sans changement de référence. |
| Vérification dans l'app utilisateur | Application relancée le **19 octobre à 13 h 34 (Europe/Paris)** après fermeture normale. `amour` affiche 24 résultats ; le déroulé existant de 13 éléments est retrouvé, avec les actions Dupliquer le déroulé et Modèles visibles. Application laissée ouverte sur Déroulé/Modèles ; aucun modèle ni programme de test créé dans les données utilisateur. |

La recette P0 sur poste cible reste ouverte quel que soit le résultat de ces
contrôles locaux. L'inventaire documentaire ACT-112 est vérifié séparément dans
[10-inventaire-exigences.md](10-inventaire-exigences.md).

## Validation du lot visuels, vidéos et langues

**19 octobre 2026 — ACT-113 à ACT-117.** Version inchangée ; modifications locales
non commitées. Les bilans précédents décrivent les étapes antérieures.

| Contrôle | Résultat et portée |
|---|---|
| Typage et production | Typage main/renderer et build réussis. |
| Tests et couverture | **352 tests / 50 fichiers réussis** ; **97,56 %** lignes/déclarations, **90,48 %** branches, **97,47 %** fonctions sur les **24 modules explicitement inclus**, seuil agrégé de 80 %. Ces chiffres ne couvrent pas toute l'application. |
| Electron | **3 parcours réussis** : régie (49,6 s), atelier visuels (18,3 s), vignettes vidéo (27,0 s). SQLite et fichiers temporaires, persistance après redémarrage, contrôle des pixels des compositions et posters. Les appels images utilisent un serveur local simulé ; aucune génération cloud facturable réalisée. |
| Comparaisons visuelles | **33 scénarios réussis** sans actualisation à la passe finale (35,5 s). La référence IA Visuels et les deux nouvelles vues de composition normale/compacte ont été revues auparavant. |
| Performance Electron | 14 versions, p95 référence **44,3–49,2 ms**, mots-clés **162,1–193,7 ms**, projection **17,8 ms**, première frame vidéo **55,9 ms**. Démarrage à profil existant **13,68 s** : cible de 5 s non atteinte dans ce banc instrumenté. [Méthode et limites](07-performance-preflight.md). |
| Paquet Windows | ZIP portable construit et intégrité vérifiée ; smoke test dédié de l'exécutable packagé. Détails et limites dans [06-packaging-distribution.md](06-packaging-distribution.md). L'installateur NSIS n'est pas validé. |
| Application utilisateur | Ancienne instance fermée normalement, nouvelle instance démarrée à **14 h 30 min 49 s (Europe/Paris)**, PID 28392. Déroulé de **13 éléments** retrouvé ; application laissée ouverte sur le nouvel atelier IA Visuels avec Variantes, Images de référence et Historique visibles. Aucun visuel de test généré dans ce profil. |

Preuves locales : `artifacts/verification-unit.log`, `verification-electron.log`,
`verification-electron-features.log`, `verification-golden.log`,
`artifacts/performance/2026-10-19T12-00-42-769Z/report.json` et
`artifacts/packaging/`. Les validations matérielles, la qualité IA réelle et la
signature restent ouvertes.

## Validation du lot démarrage — ACT-118

Le typage main/renderer et le build passent. La suite complète réussit avec
**373 tests dans 53 fichiers** : couverture des **26 modules explicitement
inclus** de **97,67 %** lignes/déclarations, **90,80 %** branches et **97,70 %**
fonctions. `db.ts` reste hors du pourcentage agrégé ; ses 10 tests de démarrage
vérifient idempotence, ordre des livres, imports, index FTS et rollback simulé.
Les tests du chargement différé et du cache preload couvrent aussi les erreurs,
les abonnements tardifs et la priorité du contenu pasteur.

Les **33 comparaisons visuelles passent sans actualisation**. Le test clavier
attend désormais le chargement effectif de Projection, avec une attente
conditionnelle bornée, au lieu de supposer un montage synchrone. Journaux :
`artifacts/startup-unit.log`, `startup-golden.log`, `startup-build.log`.

Les **3 parcours Electron passent** (50,7 / 18,9 / 25,8 s). La perte possible
d'une projection reçue avant l'abonnement React est corrigée par rétention du
dernier état dans le preload ; la sortie retrouve aussi le contenu après
rechargement, sans second envoi. Les commandes vidéo ne sont pas rejouées.
Preuve : `artifacts/startup-electron.log` et parcours atelier visuels renforcé.

Après revue, le parcours principal renforcé repasse en **44,3 s** : l'effacement
explicite du retour pasteur reste vide après recharge, puis une nouvelle
projection reprend le miroir et survit elle aussi à une recharge. Preuve :
`artifacts/startup-electron-final.log`. Le typage main et le build final passent.

La campagne de démarrage et ses limites sont détaillées dans le
[rapport de performance](07-performance-preflight.md). Le gain ne clôture pas
la cible de 5 secondes, ni la recette sur le matériel réel.

Le ZIP final est reconstruit et son intégrité vérifiée, mais son exécution est
**bloquée par Device Guard (code 4551)** avant le lancement d'Electron : ce paquet
n'est donc pas déclaré validé par le smoke test. La passe précédente avait
réussi sur le build précédant le dernier correctif pasteur. [État du paquet et
empreintes](06-packaging-distribution.md).

L'application de développement habituelle a été relancée le **19 octobre 2026
à 16 h 14 min 56 s (Europe/Paris)**, PID **9940**. L'écran Bible affiche les
14 versions et le déroulé existant de **13 éléments**. Les sorties projection
et retour sont ouvertes ; aucun contenu de test n'a été créé dans ce profil.

## Validation du décompteur — ACT-119, 20 octobre 2026

Le moteur calculait une seconde par callback et pouvait donc perdre du temps
lors d'un retard de la boucle JavaScript. Il utilise maintenant le temps monotone
écoulé, conserve les fractions pendant pause/reprise et ajout, et se recale à la
reprise de visibilité. Les fenêtres opérateur et retour gardent leurs timers
actifs en arrière-plan. La publication redondante de l'ancienne valeur est retirée.
Recliquer le type sélectionné ne met plus en pause ; la tuile `09:58` de Projection
ouvre désormais les réglages réels du compte à rebours.

Typages et build réussis ; **389 tests / 54 fichiers** passent, avec 12 tests
spécifiques du moteur. Couverture des **27 modules explicitement inclus** :
**97,60 %** lignes/déclarations, **90,29 %** branches, **97,77 %** fonctions.
`timer.tsx` atteint 96,87 % lignes, 84,61 % branches et 100 % fonctions.
Le parcours Electron principal passe en **55,2 s** : console du test masquée,
retour avançant pendant au moins trois secondes, puis rattrapage après blocage JS
simulé de 2,3 s. Les **2 comparaisons ciblées Projection/Minuteurs passent sans
actualisation** (17,8 s). Les 33 goldens et les deux autres E2E du lot antérieur
n'ont pas été réexécutés pour ce correctif.

Preuves : `artifacts/timer-typecheck.log`, `timer-build.log`, `timer-unit.log`,
`timer-electron.log`, `timer-golden.log`. L'application de développement a été
relancée, avec les 13 éléments utilisateur conservés, puis laissée sur Minuteurs.
Le raccourci a aussi été contrôlé visuellement après défilement. Aucun compteur
de test n'a été créé dans ce profil. Le cas intermittent exact signalé reste
à confirmer ; cette validation ne couvre pas la veille matérielle ni l'endurance.

## Tableau de couverture

La passe **ACT-120 du 20 octobre** est détaillée dans le
[rapport de revue des 13 écrans](12-revue-fonctionnelle.md). Elle corrige les
réponses Bible périmées, les ajouts rapprochés au déroulé, les ressources audio
tardives, les réglages et cibles de projection, ainsi que le suivi des sondages
après navigation. Trois modèles de description visuelle FR/EN sont ajoutés.

Typages/build et **473 tests / 58 fichiers** réussis ; couverture des **29 modules
inclus** : **97,76 % lignes/instructions, 91,03 % branches, 97,87 % fonctions**.
Les **35 comparaisons visuelles** et **3 parcours Electron** réussissent
(deux parcours complémentaires puis relance du parcours principal après
correction d'un sélecteur de test). Preflight : **0 FAIL, 1 WARN** pour la clé
ElevenLabs optionnelle absente. Preuves et limites détaillées dans le rapport 12.
La recette terrain, le packaging signé et le seuil de démarrage restent ouverts.

| # | Objectif | Statut | Couverture actuelle | Preuves principales | Ecarts restants |
|---:|---|---|---|---|---|
| 1 | Projeter rapidement des versets bibliques | Livre | Recherche, apercu, projection immediate, ecran noir/vide, pagination passages longs. | `BibleScreen.tsx`, `App.tsx`, `Projection.tsx`, `stage.test.ts`, `Projection.test.tsx` | Recette terrain multi-ecran a consigner. |
| 2 | Rechercher un verset par reference | Livre | References simples, chapitres, plages, listes, variantes FR/EN, livres numerotes. | `src/main/refs.ts`, `src/main/db.ts`, `refdetect.ts`, `refs.test.ts`, `refdetect.test.ts` | Corpus supplementaire d'abreviations a enrichir en continu. |
| 3 | Rechercher un verset par mot-clé ou fragment de texte | Livré | Mode Mots-clés : un mot d'au moins deux caractères, deux mots ou une expression déclenchent FTS5. Score 0–100, filtre ≥ 20 %, aperçu/projection dans la ligne et le menu contextuel. | `BibleScreen.tsx`, `BibleScreen.test.tsx`, `db.ts`, `e2e/electron.spec.ts`, ACT-111 | BL-045 clôturé ; performance de bout en bout sur poste réel à mesurer. |
| 4 | Reconnaitre automatiquement des references bibliques prononcees a l'oral | Livre | OpenAI Realtime/WebRTC avec fragments continus, transcription d'extrait et Web Speech en replis ; formes "Jean chapitre trois verset seize". | `IAAudioScreen.tsx`, `realtimeTranscription.ts`, `openai.ts`, `refdetect.ts`, ACT-094 | Valider le p95 et la qualité sur corpus audio réel. |
| 5 | Reconnaitre des fragments de versets prononces a l'oral | Partiel avance | Fragments courts et expressions exactes transcrites declenchent la recherche biblique. La V2 classe chaque résultat par preuve et confiance ; un corpus initial FR/EN couvre 16 cas. | `audioFragments.ts`, `audioSuggestions.ts`, `test/fixtures/audio-corpus-v2.json`, tests associés, ACT-093 | Recherche semantique/paraphrase avancee et campagne audio réelle à mesurer. |
| 6 | Proposer les references bibliques correspondantes | Livre | Suggestions issues uniquement de la Bible embarquée, projection après validation humaine, explication du score et historique SQLite avec statut opérateur. | `IAAudioScreen.tsx`, `audioSuggestions.ts`, `audio_suggestion_history`, ACT-093 | Mesurer la qualité sur un corpus audio réel et affiner les seuils. |
| 7 | Projeter les paroles de chants | Livré | CRUD, OpenLyrics, sections et pages projetables, navigation précédente/suivante. Une ligne vide sépare les strophes ; les retours simples et listes restent groupés. ACT-121 conserve les brouillons entre onglets, protège les versions modifiées/supprimées et pagine les longues strophes sur six lignes visuelles estimées, avec auto-ajustement en sortie. La source entière reste conservée dans la bibliothèque et le déroulé. | `songText.ts`, `songDraftSession.ts`, `songPagination.ts`, tests Chants/pagination/projection, [lot ACT-121](13-chants-brouillons-pagination.md) ; historique ACT-105/107 conservé. | Brouillon limité à la session opérateur sans fermeture/rechargement ; Enregistrer reste requis. Les pages d'affichage ne créent pas de strophes enregistrées. Lisibilité et formats d'écran à qualifier en recette terrain. |
| 8 | Diffuser des images et videos | Livré | Import, Range vidéo, transport et vignettes PNG persistantes via Chromium ; capture à l'import, rattrapage et repli codec/fichier manquant. | `mediaPosters.ts`, `videoPosterCapture.ts`, tests unitaires et `e2e/media-posters.spec.ts` | Qualifier codecs des fichiers utilisateur et lecture longue durée sur poste cible. |
| 9 | Générer, modifier et gérer des images IA | Partiel avancé | Références et rôles, retouche sur copie, 1–4 variantes, texte/logo/cadrage local, PNG et historique SQLite avec provenance/droits déclarés. | `imageStudio.ts`, `IAImagesScreen.tsx`, `imageComposition.ts`, `e2e/image-studio.spec.ts`, [guide](11-atelier-visuels.md) | Qualité cloud réelle ; modèles de prompts et outils avancés du cahier. Les copies sont aplaties et l'archivage ne purge pas les médias utilisés. |
| 10 | Creer, lancer et gerer des sondages interactifs | Livre P1 | Création/édition, serveur Wi-Fi local, QR/lien, page mobile, vote anonyme anti double-vote, fermeture et correction régie. | `pollServer.ts`, `SondagesScreen.tsx`, `pollServer.test.ts`, `SondagesScreen.test.tsx`, ACT-095 | Réponses libres/modération, pause/reprise et backend cloud restent des extensions. Recette multi-téléphones réelle requise. |
| 11 | Afficher les resultats de sondages en direct ou apres cloture | Livre P1 | Synchronisation SSE, question/QR/compteur/live/final projetés séparément, exports CSV/JSON et archive agrégée supprimable. | `Projection.tsx`, `pollServer.ts`, `Projection.test.tsx`, parcours Electron | Mesurer la latence < 500 ms et la charge sur le réseau du site pilote. |
| 12 | Préparer un déroulé de culte | Livré | Édition ordonnée et projection exacte ; modèles nommés enregistrés comme copies dans SQLite, création d'un nouveau programme depuis modèle et duplication du programme complet. Noms/compteurs, ordre, contenus, fonds et durées conservés ; copies indépendantes et service courant persistant. | `DerouleScreen.tsx`, `derouleRepository.ts`, `DerouleScreen.test.tsx`, `derouleRepository.test.ts`, `e2e/electron.spec.ts`, ACT-109 | BL-042 clôturé ; recette opérateur sur poste pilote ouverte. |
| 13 | Gérer plusieurs versions bibliques en français et anglais | Livré techniquement | 14 fichiers embarqués présents, dont les 7 versions domaine public historiques ; auto-import, comparaison et import JSON. | `bibleCatalog.ts`, `bibles/*.json.gz`, tests et banc Electron | Les 7 versions indiquées sous licence dans le catalogue restent soumises à validation juridique (BL-044) ; disponibilité technique et droit de redistribution sont distincts. |
| 14 | Choisir la langue d'exploitation de l'application | Livré | i18n FR/EN et bascule réactive ; libellés, erreurs, confirmations et aides étendus à Bible, Chants, Déroulé, Médias, Visuels, Sorties, Direct, Captation, Minuteurs, Projection et TTS. | `i18n.ts`, tests des composants FR/EN, ACT-115 | Relecture linguistique par un opérateur anglophone ; les contenus saisis et noms enregistrés ne sont pas traduits automatiquement. |
| 15 | Afficher une horloge, un compte à rebours, un chronomètre ou un décompteur | Livré | Modes Minuteurs et retour pasteur ; comptes à rebours enregistrables dans SQLite et rechargeables après relance. | `MinuteursScreen.test.tsx`, `ReturnView.tsx`, `e2e/electron.spec.ts`, ACT-110 | Le préréglage est persistant, pas le décompte actif. Recette sur le matériel réel à consigner. |
| 16 | Fonctionner de manière fiable pendant un événement en direct | Partiel avancé | Electron + SQLite, tests automatisés, backup/restore, multi-écran, repli local, banc jusqu'au rendu, démarrage optimisé et paquet portable. | `bench-electron.mjs`, `bench-startup.mjs`, `smoke-packaged.mjs`, livrables 06/07, ACT-116/117/118 | Démarrage, mémoire et lecture longue durée à qualifier ; installateur/signature, UAT pilote et exercice incident/reprise ouverts. |

## Decision de livraison

### Livrable V2 alpha utilisable

L'application `2.0.0-alpha.5` conserve le socle de projection locale, l’IA Audio alpha.2 et les Sondages alpha.3, puis ajoute le Text to Speech local Chatterbox avec modèles vocaux MP3/WAV privés, confirmation des droits, historique et export WAV. Le fournisseur ElevenLabs alpha.4 reste disponible en option.

### A ne pas presenter comme "termine complet"

- Conformité intégrale V1 : critères restants et recette terrain à vérifier malgré la clôture locale du lot Bible/modèles.
- Garantie de charge et de latence des sondages sur le Wi-Fi et les téléphones réels du site.
- Qualification de la qualité d'une génération/retouche cloud réelle ; extensions avancées d'édition au-delà de la composition simple.
- Garantie terrain de transcription audio continue avec latence p95 < 2 s.
- Packaging signe et recette evenement live formalisee.

## Criteres de sortie pour une livraison pilote

1. Installer et lancer l'application sur le poste cible sans outil de compilation.
2. Verifier la projection sur le moniteur assemblee et le retour pasteur.
3. Charger les 7 Bibles et rechercher `Jean 3:16`, `Psaume 23`, puis `amour`, `foi`, `car dieu` et `Dieu a tant aime` en Mots-clés.
4. Projeter un verset, un passage multi-versets, un chant, une image, une video, un minuteur.
5. Tester `Enregistrer OpenAI` avec micro/console et valider les suggestions bibliques.
6. Scanner un sondage depuis au moins deux téléphones sur le Wi-Fi du site, voter, clôturer et exporter.
7. Effectuer une sauvegarde, restaurer sur copie, puis relancer.
8. Executer la recette de [02-recette-objectifs-principaux.md](02-recette-objectifs-principaux.md).
