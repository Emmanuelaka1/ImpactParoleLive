# Rapport de couverture des 16 objectifs principaux

**Projet :** ImpactParoleLive  
**Date :** 2026-07-25
**Reference :** cahier des charges §2, version 2.0-alpha.5
**But :** qualifier chaque objectif en livrable, partiel ou restant a finaliser, avec preuves et criteres d'acceptation.

## Synthese

| Statut | Nombre | Objectifs |
|---|---:|---|
| Livre / verifiable | 13 | 1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14, 15 |
| Partiel avance | 3 | 5, 9, 16 |
| Non couvert | 0 | Aucun objectif n'est totalement absent, mais plusieurs attendent leur forme V2/V3 complete. |

## Tableau de couverture

| # | Objectif | Statut | Couverture actuelle | Preuves principales | Ecarts restants |
|---:|---|---|---|---|---|
| 1 | Projeter rapidement des versets bibliques | Livre | Recherche, apercu, projection immediate, ecran noir/vide, pagination passages longs. | `BibleScreen.tsx`, `App.tsx`, `Projection.tsx`, `stage.test.ts`, `Projection.test.tsx` | Recette terrain multi-ecran a consigner. |
| 2 | Rechercher un verset par reference | Livre | References simples, chapitres, plages, listes, variantes FR/EN, livres numerotes. | `src/main/refs.ts`, `src/main/db.ts`, `refdetect.ts`, `refs.test.ts`, `refdetect.test.ts` | Corpus supplementaire d'abreviations a enrichir en continu. |
| 3 | Rechercher un verset par mot-cle ou fragment de texte | Livre | FTS5 SQLite, recherche mock navigateur, score 0-100, affichage reference/version/texte/actions. | `searchVerses` dans `db.ts`, `BibleScreen.tsx`, `VerseResult.score`, ACT-089 | Mesures de performance p95 a produire sur machine cible. |
| 4 | Reconnaitre automatiquement des references bibliques prononcees a l'oral | Livre | OpenAI Realtime/WebRTC avec fragments continus, transcription d'extrait et Web Speech en replis ; formes "Jean chapitre trois verset seize". | `IAAudioScreen.tsx`, `realtimeTranscription.ts`, `openai.ts`, `refdetect.ts`, ACT-094 | Valider le p95 et la qualité sur corpus audio réel. |
| 5 | Reconnaitre des fragments de versets prononces a l'oral | Partiel avance | Fragments courts et expressions exactes transcrites declenchent la recherche biblique. La V2 classe chaque résultat par preuve et confiance ; un corpus initial FR/EN couvre 16 cas. | `audioFragments.ts`, `audioSuggestions.ts`, `test/fixtures/audio-corpus-v2.json`, tests associés, ACT-093 | Recherche semantique/paraphrase avancee et campagne audio réelle à mesurer. |
| 6 | Proposer les references bibliques correspondantes | Livre | Suggestions issues uniquement de la Bible embarquée, projection après validation humaine, explication du score et historique SQLite avec statut opérateur. | `IAAudioScreen.tsx`, `audioSuggestions.ts`, `audio_suggestion_history`, ACT-093 | Mesurer la qualité sur un corpus audio réel et affiner les seuils. |
| 7 | Projeter les paroles de chants | Livre | CRUD chants, import/export OpenLyrics, sections projetables, emphase, ajout au deroule. | `ChantsScreen.tsx`, `openlyrics.ts`, ACT-039/053 | Pagination section par section encore proposee. |
| 8 | Diffuser des images et videos | Livre | Import images/videos, protocole `media://`, Range video, controles lecture/pause/seek/volume/boucle. | `MediasScreen.tsx`, `media.ts`, `Projection.tsx`, `media.test.ts`, `MediasScreen.test.tsx` | Generation de poster video via FFmpeg non livree. |
| 9 | Generer, modifier et gerer des images IA a partir de textes, images de reference et logos | Partiel avance | Generation texte via OpenAI, sauvegarde dans userData, inscription mediathque, projection et deroule. | `IAImagesScreen.tsx`, `openai.ts`, `visuals.ts`, ACT-087 | Edition d'image, images de reference, logos, variantes multiples, calques texte/logo, historique complet prompts. |
| 10 | Creer, lancer et gerer des sondages interactifs | Livre P1 | Création/édition, serveur Wi-Fi local, QR/lien, page mobile, vote anonyme anti double-vote, fermeture et correction régie. | `pollServer.ts`, `SondagesScreen.tsx`, `pollServer.test.ts`, `SondagesScreen.test.tsx`, ACT-095 | Réponses libres/modération, pause/reprise et backend cloud restent des extensions. Recette multi-téléphones réelle requise. |
| 11 | Afficher les resultats de sondages en direct ou apres cloture | Livre P1 | Synchronisation SSE, question/QR/compteur/live/final projetés séparément, exports CSV/JSON et archive agrégée supprimable. | `Projection.tsx`, `pollServer.ts`, `Projection.test.tsx`, parcours Electron | Mesurer la latence < 500 ms et la charge sur le réseau du site pilote. |
| 12 | Preparer un deroule de culte | Livre | Ajout/suppression/reordonnancement, duplication, payload exact, reprise depuis Bible/Chants/Medias/IA. | `DerouleScreen.tsx`, `deroule.ts`, `stage.ts`, ACT-037/042/043 | Modeles de deroule sauvegardes a formaliser si besoin. |
| 13 | Gerer plusieurs versions bibliques en francais et en anglais | Livre | 7 versions domaine public FR/EN embarquees, auto-import, comparaison interversions, import JSON. | `bibles/*.json.gz`, `db.ts`, `compareVerses`, ACT-022/052 | Acces API/licences pour versions protegees a obtenir juridiquement. |
| 14 | Choisir la langue d'exploitation de l'application | Livre | i18n FR/EN, bascule reactive via Parametres, dictionnaire et tests. | `i18n.ts`, `ParametresScreen.tsx`, `i18n.test.ts`, ACT-054/057 | Quelques libelles profonds/tooltips peuvent etre etendus. |
| 15 | Afficher une horloge, un compte a rebours, un chronometre ou un decompteur | Livre | Ecran Minuteurs, horloge, countdown, target time, stopwatch, speaking timer, ecran retour pasteur. | `MinuteursScreen.tsx`, `ReturnView.tsx`, `timer.tsx`, `MinuteursScreen.test.tsx` | Recette sur vrai retour pasteur multi-ecran. |
| 16 | Fonctionner de maniere fiable pendant un evenement en direct | Partiel avance | Electron + SQLite sans compilation native, tests automatises, backup/restore, multi-ecran, fallback local si IA absente. | `package.json`, `index.ts`, `media.ts`, tests Vitest, ACT-049/050/055/087 | Packaging signe, UAT eglise pilote, bancs de perf, observabilite, procedure incident/reprise. |

## Decision de livraison

### Livrable V2 alpha utilisable

L'application `2.0.0-alpha.5` conserve le socle de projection locale, l’IA Audio alpha.2 et les Sondages alpha.3, puis ajoute le Text to Speech local Chatterbox avec modèles vocaux MP3/WAV privés, confirmation des droits, historique et export WAV. Le fournisseur ElevenLabs alpha.4 reste disponible en option.

### A ne pas presenter comme "termine complet"

- Garantie de charge et de latence des sondages sur le Wi-Fi et les téléphones réels du site.
- Edition IA d'images a partir de logos/images de reference.
- Garantie terrain de transcription audio continue avec latence p95 < 2 s.
- Packaging signe et recette evenement live formalisee.

## Criteres de sortie pour une livraison pilote

1. Installer et lancer l'application sur le poste cible sans outil de compilation.
2. Verifier la projection sur le moniteur assemblee et le retour pasteur.
3. Charger les 7 Bibles et rechercher `Jean 3:16`, `Psaume 23`, `Dieu a tant aime`.
4. Projeter un verset, un passage multi-versets, un chant, une image, une video, un minuteur.
5. Tester `Enregistrer OpenAI` avec micro/console et valider les suggestions bibliques.
6. Scanner un sondage depuis au moins deux téléphones sur le Wi-Fi du site, voter, clôturer et exporter.
7. Effectuer une sauvegarde, restaurer sur copie, puis relancer.
8. Executer la recette de [02-recette-objectifs-principaux.md](02-recette-objectifs-principaux.md).
