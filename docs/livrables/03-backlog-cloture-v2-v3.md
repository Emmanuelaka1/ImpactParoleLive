# Backlog de cloture V2/V3

Ce backlog transforme les ecarts des 16 objectifs principaux en chantiers livrables.

**Revu le 2026-10-20 — version applicative `2.0.0-alpha.5`.** Les procédures P0 sont disponibles mais BL-001 à BL-004 restent ouverts jusqu'à collecte des preuves terrain. Les tests locaux ne constituent pas une recette pilote. La [revue fonctionnelle ACT-120](12-revue-fonctionnelle.md) décrit les corrections par écran ; le [lot Chants ACT-121](13-chants-brouillons-pagination.md) ajoute la conservation des brouillons entre onglets et la pagination des longues strophes.

La revue a rétabli le caractère obligatoire des modèles et de la duplication d'un déroulé complet (BL-042, `REQ-SVC-006/007`). Le lot du 19 octobre livre et vérifie les copies intégrales et les modèles nommés conservés dans SQLite ; BL-042 est clôturé dans ce périmètre.

Le mode Mots-clés de Bible accepte désormais un mot d'au moins deux caractères, deux mots et les expressions (`REQ-BIB-009`, BL-045 clôturé). Le seuil de trois mots est retiré ; les résultats conservent le filtre de pertinence ≥ 20 %. Les preuves du lot sont consignées dans le [rapport](01-rapport-couverture-objectifs.md#validation-du-lot-bible-et-modèles-de-déroulé).

## Priorite P0 - Fiabilite live avant pilote

| ID | Chantier | Objectifs | Livrable attendu | Critere de fin |
|---|---|---|---|---|
| BL-001 | Recette multi-ecran reelle | 1, 7, 8, 12, 15, 16 | Rapport de recette sur poste cible avec projection + retour pasteur. | REC bloquants OK, anomalies classees. |
| BL-002 | Bancs de performance | 1, 2, 3, 8, 16 | Script/rapport p95 : recherche ref, FTS, projection, video, demarrage. | Mesures comparees aux cibles §21.1. |
| BL-003 | Packaging et distribution | 16 | Build `npm run dist`, installateur Windows, procedure d'installation. | Installation sur machine vierge + lancement OK. |
| BL-004 | Procedure incident/repli | 16 | Fiche operateur : IA indisponible, micro bloque, video muette, ecran perdu, restauration backup. | Fiche testee pendant repetition. |

### Préparation P0 disponible — exécution à clôturer

| ID | Livrable produit | Statut |
|---|---|---|
| BL-001 | [05-recette-pilote-multi-ecran.md](05-recette-pilote-multi-ecran.md) + criteres go/no-go dans [04-runbook-live-p0.md](04-runbook-live-p0.md). | Pret a executer sur poste cible. |
| BL-002 | `npm run bench:core`, `npm run bench:electron`, `npm run bench:startup` + [07-performance-preflight.md](07-performance-preflight.md). | ACT-118 : import initial 65,30 → 41,62 s (n=1), démarrage p95 9,60 → 8,09 s (10 lancements par build, sans débogueur). Cible < 5 s non atteinte ; rendu, mémoire, endurance et qualification matérielle ouverts. ACT-124 : import des Bibles en worker, première ouverture de la console 34,27 → 3,53 s (n=1), console prête vers 10 s comme aux redémarrages. |
| BL-003 | [06-packaging-distribution.md](06-packaging-distribution.md), `preflight`, `dist:portable`, `test:packaged`. | Intégrité du ZIP final du 19 octobre valide ; exécutable bloqué par Device Guard avant Electron (4551). Un smoke antérieur a réussi mais ne valide pas cette archive. NSIS échoue à la création du désinstalleur ; diagnostic par exécution refusé par la validation automatique. Installation machine vierge, désinstallation et signature ouvertes. Aucun nouveau paquet le 20 octobre. |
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

### Livraison de l'atelier visuels du 19 octobre

Le [guide de l'atelier](11-atelier-visuels.md) précise le parcours et les limites.
BL-030/032 disposent du contrat de génération/retouche avec images locales et
confirmation des droits ; tests JSON/multipart et recette Electron avec serveur
simulé, qualité du fournisseur réel à confirmer. BL-031/034 ajoutent une composition
locale texte/logo/cadrage, copie PNG et original préservé. BL-033 propose une à
quatre variantes sélectionnables et retirables de l'historique ; les fichiers des
déroulés restent conservés. BL-035 enregistre prompt, modèle, date, sources,
parent et droits déclarés dans SQLite. Le lot ACT-120 ajoute trois modèles de
description FR/EN (accueil, prédication, annonce), avec application explicite et
restauration de la description précédente. Les modèles personnels persistants,
les calques multiples rééditables et les outils avancés du cahier restent ouverts.

## Priorite P2 - Raffinements fonctionnels

| ID | Chantier | Objectifs | Livrable attendu | Critere de fin |
|---|---|---|---|---|
| BL-040 | Navigation des chants par sections et pages | 7, 12, 16 | Navigation précédente/suivante, séparation des paragraphes et pagination d'affichage interne aux longues strophes. | Implémenté dans ACT-121 ; lisibilité et parcours sur les écrans du site à qualifier en recette terrain. |
| BL-041 | Posters video | 8, 16 | Generation poster via FFmpeg ou capture frame. | Grille media lisible pour les videos. |
| BL-042 | Modèles et duplication du déroulé complet — clôturé le 2026-10-19 | 12 | Modèles nommés comme copies enregistrées dans SQLite ; création d'un nouveau programme depuis modèle sans écraser l'original ; duplication complète indépendante (`REQ-SVC-006/007`). | Vérifié : noms/compteurs, contenus, ordre, fonds/voiles et durées conservés ; modifications indépendantes ; modèles et choix du service courant retrouvés après relance. |
| BL-043 | Traductions profondes/tooltips | 14 | Completer libelles profonds et aides contextuelles. | Revue i18n FR/EN sans cle brute visible. |
| BL-044 | Versions bibliques protegees | 13 | Decision API/import/licence pour versions non PD. | Validation juridique et technique. |
| BL-045 | Recherche Bible sur mots-clés courts — clôturé le 2026-10-19 | 3 | Recherche déclenchée dès un mot d'au moins deux caractères ; expressions et filtre de pertinence conservés (`REQ-BIB-009`). | Vérifié : `amour`, `foi`, `car dieu` et phrases ; absence de recherche sur saisie vide/ponctuation/mots d'un caractère ; aide cohérente. |
| BL-046 | Brouillons de chants lors de la navigation — clôturé le 2026-10-20 | 7, 16 | ACT-121 : restauration automatique du brouillon après changement d'onglet, tant que la fenêtre opérateur reste ouverte sans rechargement. | Titre, métadonnées, paroles exactes et mode d'édition retrouvés ; sauvegarde en cours ou échouée suivie ; version modifiée/supprimée protégée avec option d'enregistrer une copie. Enregistrement explicite requis avant fermeture/rechargement. |
| BL-047 | Recherche de chants avec accents | 7, 16 | Appliquer la même normalisation à la requête et aux titres/paroles recherchés dans SQLite. | Un titre ou des paroles accentués sont retrouvés avec ou sans accents ; régression sur base réelle. Constat ACT-121, non corrigé dans le lot brouillons/pagination. |

### Traitement des raffinements

| ID | Statut |
|---|---|
| BL-040 | Navigation livrée : boutons transport et PageUp/PageDown ; une ligne vide sépare les strophes, les retours simples restent internes. Anciennes sections normalisées à la lecture, persistées seulement à l'enregistrement. ACT-121 ajoute la pagination interne des longues strophes, à raison de six lignes visuelles estimées par page, et l'auto-ajustement en sortie. Les pages conservent les paroles et leur emphase ; elles ne créent pas de nouvelles strophes enregistrées. La source entière reste ajoutable au déroulé. [Périmètre et preuves](13-chants-brouillons-pagination.md) ; lisibilité sur écrans réels à qualifier. |
| BL-046 | Livré dans ACT-121 : brouillon en mémoire de la session opérateur, restauration au retour dans Chants et maintien des confirmations internes. Les résultats de sauvegarde restent suivis après navigation ; une version modifiée ou supprimée est détectée avant écriture et peut être conservée via une copie. La fermeture ou le rechargement de la fenêtre met fin au brouillon ; aucun enregistrement automatique dans la bibliothèque. [Détails](13-chants-brouillons-pagination.md). |
| BL-047 | Livré (ACT-123) : la requête et les titres/paroles passent par la même normalisation (fonction SQL `ipl_norm` enregistrée sur la connexion), testée dans `dbStartup`. Constat d'origine : `src/main/db.ts:listSongs` retire les accents de la requête, tandis que la comparaison SQLite applique seulement `lower()` au titre et aux paroles. Le titre « Chant long conservé E2E » est bien enregistré et présent dans la liste complète, mais sa recherche exacte ne le retrouve pas. Corriger et tester cette asymétrie dans un lot consacré à la recherche Chants ; elle ne remet pas en cause la conservation du brouillon ni la pagination livrées dans ACT-121. |
| BL-042 | Livré et vérifié : 20 tests du composant Déroulé, 14 tests du dépôt SQLite/mock ; E2E sur création/modification/relance et suppression du modèle préservant les copies. Deux nouveaux goldens Modèles normale/compacte revus ; comparaisons finales sans actualisation réussies. |
| BL-045 | Livré et vérifié : 19 tests Bible et recherches réelles `amour`, `foi`, `car dieu` dans le parcours Electron. Le lot complet passe 299 tests dans 47 fichiers. |
| BL-041 | Vignettes PNG persistantes via Chromium embarqué, génération à l'import et rattrapage de l'existant ; fichiers absents/codecs/timeout et nouvelle tentative gérés. Validation par cache, pixels et redémarrage dans les tests dédiés. |
| BL-043 | Passe FR/EN étendue aux écrans de régie et au studio visuels, avec tests de libellés et de parcours. Les contenus utilisateur et messages renvoyés par un fournisseur externe gardent leur langue. |
| BL-044 | Validation juridique des versions protégées toujours ouverte ; le paquet conserve les 14 fichiers existants, dont 7 indiqués sous licence par le catalogue. Leur présence technique ne prouve pas une autorisation de redistribution. |

## Ordre recommande

1. P0 : recette live, packaging, perf, procedure incident.
2. Vérifier les autres critères V1 et faire valider le périmètre par le commanditaire ; BL-042, BL-045 et BL-046 sont clôturés dans leurs périmètres documentés, sans clôture implicite du P0. La pagination BL-040 est implémentée ; la recette de lisibilité reste à consigner.
3. P1 IA audio : enrichir le corpus audio réel et qualifier la latence du prototype ; scoring et historique sont déjà implémentés.
4. P1 sondages : qualifier le réseau réel, puis réponses libres/modération si retenues.
5. P1 TTS : recette locale avec les trois références autorisées ; validation des droits et des performances, puis recette cloud seulement si le fournisseur optionnel est retenu.
6. P1 IA images : qualifier les générations réelles et les extensions au-delà de l'atelier simple livré.
7. P2 : confort operateur et finition.
