# Backlog de cloture V2/V3

Ce backlog transforme les ecarts des 16 objectifs principaux en chantiers livrables.

## Priorite P0 - Fiabilite live avant pilote

| ID | Chantier | Objectifs | Livrable attendu | Critere de fin |
|---|---|---|---|---|
| BL-001 | Recette multi-ecran reelle | 1, 7, 8, 12, 15, 16 | Rapport de recette sur poste cible avec projection + retour pasteur. | REC bloquants OK, anomalies classees. |
| BL-002 | Bancs de performance | 1, 2, 3, 8, 16 | Script/rapport p95 : recherche ref, FTS, projection, video, demarrage. | Mesures comparees aux cibles §21.1. |
| BL-003 | Packaging et distribution | 16 | Build `npm run dist`, installateur Windows, procedure d'installation. | Installation sur machine vierge + lancement OK. |
| BL-004 | Procedure incident/repli | 16 | Fiche operateur : IA indisponible, micro bloque, video muette, ecran perdu, restauration backup. | Fiche testee pendant repetition. |

### Traitement P0 livre

| ID | Livrable produit | Statut |
|---|---|---|
| BL-001 | [05-recette-pilote-multi-ecran.md](05-recette-pilote-multi-ecran.md) + criteres go/no-go dans [04-runbook-live-p0.md](04-runbook-live-p0.md). | Pret a executer sur poste cible. |
| BL-002 | `npm run bench:core` + [07-performance-preflight.md](07-performance-preflight.md). | Banc core automatise ; video/demarrage a mesurer en recette reelle. |
| BL-003 | [06-packaging-distribution.md](06-packaging-distribution.md) + controle `npm run preflight`. | Procedure prete ; installation machine vierge a realiser. |
| BL-004 | [04-runbook-live-p0.md](04-runbook-live-p0.md) + [08-procedure-incident-repli.md](08-procedure-incident-repli.md). | Fiche prete ; a tester en repetition. |

## Priorite P1 - Completer l'IA audio

| ID | Chantier | Objectifs | Livrable attendu | Critere de fin |
|---|---|---|---|---|
| BL-010 | Corpus audio de reference | 4, 5, 6, 16 | Jeu de phrases/audio : references explicites, fragments exacts, fragments ambigus, paraphrases. | Tests documentes avec taux de bonne suggestion. |
| BL-011 | Scoring IA audio | 5, 6 | Score/raison d'une suggestion : reference exacte, fragment exact, score FTS, version. | L'operateur comprend pourquoi un verset est propose. |
| BL-012 | Historique des detections | 4, 5, 6 | Liste horodatee des suggestions, statut ignore/valide/projete. | Relecture possible apres sermon. |
| BL-013 | Flux temps reel | 4, 5, 16 | Prototype Realtime/WebRTC ou streaming transcription. | Latence fin de phrase -> suggestion < 2 s en p95. |
| BL-014 | Mode offline optionnel | 4, 5, 16 | Evaluation Whisper/Vosk local. | Decision produit : integrer, reporter ou abandonner. |

### Traitement IA Audio V2

| ID | Livraison V2 | Statut |
|---|---|---|
| BL-010 | `test/fixtures/audio-corpus-v2.json` : 16 cas FR/EN, références, fragments, ambiguïtés, paraphrases et négatifs. | Corpus initial livré ; campagne audio réelle à poursuivre. |
| BL-011 | `audioSuggestions.ts` : preuve, confiance 0–100, déduplication et tri stable. | Livré et testé. |
| BL-012 | Historique SQLite avec transcription, suggestion, score, preuve, date et statut opérateur. | Livré dans `2.0.0-alpha.1`. |
| BL-013 | Session OpenAI Realtime `gpt-realtime-whisper` via secret éphémère + WebRTC, VAD local, texte partiel et mesures transcription/suggestion p50-p95. | Prototype livré dans `2.0.0-alpha.2` ; cible p95 < 2 s à confirmer sur corpus audio et poste réels. |
| BL-014 | [Décision de transcription offline](09-decision-transcription-offline.md) : `whisper.cpp` retenu comme candidat optionnel, Vosk challenger ; modèles non embarqués avant qualification. | Décision produit prise ; intégration reportée après campagne audio réelle. |

## Priorite P1 - Completer les sondages interactifs

| ID | Chantier | Objectifs | Livrable attendu | Critere de fin |
|---|---|---|---|---|
| BL-020 | Mini-serveur local votes | 10, 11, 16 | ✅ Alpha.3 : serveur HTTP/SSE intégré, port éphémère, jeton aléatoire, synchronisation régie. | Parcours automatisé validé ; réception < 500 ms à confirmer sur le Wi-Fi et les téléphones du site pilote. |
| BL-021 | QR code et page participant | 10, 11 | ✅ Alpha.3 : QR projetable, lien copiable et page mobile responsive. | Navigation réelle automatisée : ouverture, vote, confirmation ; scan caméra sur téléphone réel à confirmer. |
| BL-022 | Anti double-vote et anonymat | 10, 11, 16 | ✅ Alpha.3 : cookie aléatoire `HttpOnly`, anonyme par défaut, identifiants absents des archives. | Double vote refusé et archive supprimable testés ; durée de conservation globale à décider dans ACT-008. |
| BL-023 | Modes d'affichage resultats | 11 | ✅ Alpha.3 : question, QR, compteur, résultats live et final séparés. | Choix opérateur testé par composant, projection et régression visuelle. |
| BL-024 | Export et archivage | 10, 11 | ✅ Alpha.3 : exports CSV/JSON, archive agrégée à la clôture, suppression depuis la régie. | Formats et absence d’identifiants testés automatiquement. |

## Priorite P1 - Text to Speech

| ID | Chantier | Livraison actuelle | Critere de fin |
|---|---|---|---|
| BL-025 | Synthèse à partir d’un modèle vocal audio | ✅ Alpha.5 : Chatterbox Multilingual V3 local, MP3/WAV de référence, français/anglais, réglages, génération et lecture WAV sans clé API. | Qualifier fidélité, temps CPU et mémoire avec les trois voix fournies sur le poste cible. |
| BL-026 | Historique et fichiers privés | ✅ Alpha.5 : fournisseur historisé dans SQLite, export/suppression et références privées sans téléversement. | Vérifier le cycle génération, relance, export et purge sur le poste pilote. |
| BL-027 | Droits et consentement | ✅ Alpha.5 : sélection explicite du modèle et confirmation obligatoire des droits à chaque session ; aucun entraînement ni téléversement. | Faire valider le parcours et la politique d’usage des voix par le commanditaire. |
| BL-028 | Fournisseur cloud optionnel | ✅ Alpha.4 conservé : catalogue ElevenLabs, trois modèles, réglages et génération MP3. | Si retenu, valider une génération réelle, les coûts et plafonds avec le compte cible. |

## Priorite P1 - Completer IA images

| ID | Chantier | Objectifs | Livrable attendu | Critere de fin |
|---|---|---|---|---|
| BL-030 | Images de reference | 9 | Import/selection d'images source et roles : style, couleur, base a modifier. | Generation influencee par source, droits confirmes. |
| BL-031 | Logos et charte graphique | 9 | Bibliotheque logo, position/taille/opacite, zone de securite. | Logo non deforme et option avec/sans logo. |
| BL-032 | Edition d'image existante | 9 | Flux "modifier cette image" avec prompt d'edition. | Avant/apres sauvegardable et projetable. |
| BL-033 | Variantes multiples | 9 | Generation N propositions, comparaison, selection. | L'utilisateur conserve/efface chaque variante. |
| BL-034 | Editeur post-generation | 9 | Calques simples texte/logo/recadrage. | Ajustement final sans regenerer l'image. |
| BL-035 | Historique prompts et droits | 9, 16 | Stockage prompt, modele, date, sources, logo, droits. | Audit possible avant diffusion publique. |

## Priorite P2 - Raffinements fonctionnels

| ID | Chantier | Objectifs | Livrable attendu | Critere de fin |
|---|---|---|---|---|
| BL-040 | Pagination des chants par sections | 7, 12, 16 | Navigation page/section pour chants longs. | Pas de texte tronque en projection. |
| BL-041 | Posters video | 8, 16 | Generation poster via FFmpeg ou capture frame. | Grille media lisible pour les videos. |
| BL-042 | Modeles de deroule | 12 | Sauvegarder/charger un modele de culte. | Reutilisation sans ressaisie. |
| BL-043 | Traductions profondes/tooltips | 14 | Completer libelles profonds et aides contextuelles. | Revue i18n FR/EN sans cle brute visible. |
| BL-044 | Versions bibliques protegees | 13 | Decision API/import/licence pour versions non PD. | Validation juridique et technique. |

### Traitement des raffinements

| ID | Statut |
|---|---|
| BL-040 | Livré : navigation section précédente/suivante pour les chants, boutons transport et PageUp/PageDown. |
| BL-041 à BL-044 | Restent à traiter. |

## Ordre recommande

1. P0 : recette live, packaging, perf, procedure incident.
2. P1 IA audio : corpus + scoring avant streaming.
3. P1 sondages : qualifier le réseau réel, puis réponses libres/modération si retenues.
4. P1 TTS : recette locale avec les trois références autorisées ; validation des droits et des performances, puis recette cloud seulement si le fournisseur optionnel est retenu.
5. P1 IA images : reference/logo puis edition.
6. P2 : confort operateur et finition.
