# Rapport de couverture des 16 objectifs principaux

**Projet :** ImpactParoleLive  
**Date :** 2026-06-16  
**Reference :** cahier des charges §2, version 1.14  
**But :** qualifier chaque objectif en livrable, partiel ou restant a finaliser, avec preuves et criteres d'acceptation.

## Synthese

| Statut | Nombre | Objectifs |
|---|---:|---|
| Livre / verifiable | 11 | 1, 2, 3, 4, 6, 7, 8, 12, 13, 14, 15 |
| Partiel avance | 5 | 5, 9, 10, 11, 16 |
| Non couvert | 0 | Aucun objectif n'est totalement absent, mais plusieurs attendent leur forme V2/V3 complete. |

## Tableau de couverture

| # | Objectif | Statut | Couverture actuelle | Preuves principales | Ecarts restants |
|---:|---|---|---|---|---|
| 1 | Projeter rapidement des versets bibliques | Livre | Recherche, apercu, projection immediate, ecran noir/vide, pagination passages longs. | `BibleScreen.tsx`, `App.tsx`, `Projection.tsx`, `stage.test.ts`, `Projection.test.tsx` | Recette terrain multi-ecran a consigner. |
| 2 | Rechercher un verset par reference | Livre | References simples, chapitres, plages, listes, variantes FR/EN, livres numerotes. | `src/main/refs.ts`, `src/main/db.ts`, `refdetect.ts`, `refs.test.ts`, `refdetect.test.ts` | Corpus supplementaire d'abreviations a enrichir en continu. |
| 3 | Rechercher un verset par mot-cle ou fragment de texte | Livre | FTS5 SQLite, recherche mock navigateur, score 0-100, affichage reference/version/texte/actions. | `searchVerses` dans `db.ts`, `BibleScreen.tsx`, `VerseResult.score`, ACT-089 | Mesures de performance p95 a produire sur machine cible. |
| 4 | Reconnaitre automatiquement des references bibliques prononcees a l'oral | Livre | Web Speech en repli, OpenAI transcription avec `OPENAI_API_KEY`, formes "Jean chapitre trois verset seize". | `IAAudioScreen.tsx`, `openai.ts`, `refdetect.ts`, ACT-087/088/090 | Mode streaming temps reel Realtime/WebRTC non livre. |
| 5 | Reconnaitre des fragments de versets prononces a l'oral | Partiel avance | Fragments courts et expressions exactes transcrites declenchent la recherche biblique. `car dieu` propose `Jean 3:16`. | `audioFragments.ts`, `IAAudioScreen.tsx`, `audioFragments.test.ts`, ACT-090 | Recherche semantique/paraphrase avancee, corpus audio de mesure, scoring dedie IA audio. |
| 6 | Proposer les references bibliques correspondantes | Livre | Suggestions bibliques validees uniquement depuis la Bible embarquee, projection apres validation humaine. | `IAAudioScreen.tsx`, `api.bible.search`, `addToDeroule`, ACT-088/090 | Historique des suggestions et explication du score a ajouter. |
| 7 | Projeter les paroles de chants | Livre | CRUD chants, import/export OpenLyrics, sections projetables, emphase, ajout au deroule. | `ChantsScreen.tsx`, `openlyrics.ts`, ACT-039/053 | Pagination section par section encore proposee. |
| 8 | Diffuser des images et videos | Livre | Import images/videos, protocole `media://`, Range video, controles lecture/pause/seek/volume/boucle. | `MediasScreen.tsx`, `media.ts`, `Projection.tsx`, `media.test.ts`, `MediasScreen.test.tsx` | Generation de poster video via FFmpeg non livree. |
| 9 | Generer, modifier et gerer des images IA a partir de textes, images de reference et logos | Partiel avance | Generation texte via OpenAI, sauvegarde dans userData, inscription mediathque, projection et deroule. | `IAImagesScreen.tsx`, `openai.ts`, `visuals.ts`, ACT-087 | Edition d'image, images de reference, logos, variantes multiples, calques texte/logo, historique complet prompts. |
| 10 | Creer, lancer et gerer des sondages interactifs | Partiel | Creation/edition, ouverture/fermeture, votes saisis par operateur, reset, projection. | `SondagesScreen.tsx`, `polls.ts`, `polls.test.ts`, ACT-059 | Vote participant QR/lien, mini-serveur ou backend, anti double-vote, persistance/archive. |
| 11 | Afficher les resultats de sondages en direct ou apres cloture | Partiel | Resultats en barres, pourcentages, total votes, projection plein ecran. | `Projection.tsx`, `SondagesScreen.tsx`, `tallyPoll` | Resultats temps reel depuis appareils participants, mode "masquer pendant collecte", exports CSV/JSON. |
| 12 | Preparer un deroule de culte | Livre | Ajout/suppression/reordonnancement, duplication, payload exact, reprise depuis Bible/Chants/Medias/IA. | `DerouleScreen.tsx`, `deroule.ts`, `stage.ts`, ACT-037/042/043 | Modeles de deroule sauvegardes a formaliser si besoin. |
| 13 | Gerer plusieurs versions bibliques en francais et en anglais | Livre | 7 versions domaine public FR/EN embarquees, auto-import, comparaison interversions, import JSON. | `bibles/*.json.gz`, `db.ts`, `compareVerses`, ACT-022/052 | Acces API/licences pour versions protegees a obtenir juridiquement. |
| 14 | Choisir la langue d'exploitation de l'application | Livre | i18n FR/EN, bascule reactive via Parametres, dictionnaire et tests. | `i18n.ts`, `ParametresScreen.tsx`, `i18n.test.ts`, ACT-054/057 | Quelques libelles profonds/tooltips peuvent etre etendus. |
| 15 | Afficher une horloge, un compte a rebours, un chronometre ou un decompteur | Livre | Ecran Minuteurs, horloge, countdown, target time, stopwatch, speaking timer, ecran retour pasteur. | `MinuteursScreen.tsx`, `ReturnView.tsx`, `timer.tsx`, `MinuteursScreen.test.tsx` | Recette sur vrai retour pasteur multi-ecran. |
| 16 | Fonctionner de maniere fiable pendant un evenement en direct | Partiel avance | Electron + SQLite sans compilation native, tests automatises, backup/restore, multi-ecran, fallback local si IA absente. | `package.json`, `index.ts`, `media.ts`, tests Vitest, ACT-049/050/055/087 | Packaging signe, UAT eglise pilote, bancs de perf, observabilite, procedure incident/reprise. |

## Decision de livraison

### Livrable V1/V1.14 utilisable

L'application est utilisable pour une projection locale hors-ligne avec Bible, chants, medias, deroule, minuteurs, langue FR/EN, multi-ecran, backup et suggestions IA audio/images si la cle OpenAI est configuree.

### A ne pas presenter comme "termine complet"

- Sondages interactifs participants par QR code.
- Edition IA d'images a partir de logos/images de reference.
- Transcription audio continue temps reel avec latence garantie < 2 s.
- Packaging signe et recette evenement live formalisee.

## Criteres de sortie pour une livraison pilote

1. Installer et lancer l'application sur le poste cible sans outil de compilation.
2. Verifier la projection sur le moniteur assemblee et le retour pasteur.
3. Charger les 7 Bibles et rechercher `Jean 3:16`, `Psaume 23`, `Dieu a tant aime`.
4. Projeter un verset, un passage multi-versets, un chant, une image, une video, un minuteur.
5. Tester `Enregistrer OpenAI` avec micro/console et valider les suggestions bibliques.
6. Effectuer une sauvegarde, restaurer sur copie, puis relancer.
7. Executer la recette de [02-recette-objectifs-principaux.md](02-recette-objectifs-principaux.md).

