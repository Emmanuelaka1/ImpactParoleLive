# Cahier des charges — Application de projection biblique, chants et médias

**Projet :** ImpactParoleLive — application de projection pour église, culte, conférence et événement chrétien  
**Version :** 2.0-alpha.5
**Date :** 2026-07-26
**Mise à jour documentaire :** 2026-10-20 — décompteur, revue fonctionnelle de la régie, brouillons et pagination des chants ; version 2.0-alpha.5 inchangée
**Statut :** V2 en cours — Text to Speech local et sondages participants P1 livrés, validations terrain à planifier et à consigner
**Langues prévues :** Français et anglais en priorité  

---

## Historique des versions

| Version | Date | Principales évolutions |
|---|---|---|
| 2.0-alpha.5 (chants) | 2026-10-20 | **ACT-121** : brouillons retrouvés après changement d'onglet pendant la session de la fenêtre opérateur, suivi d'une sauvegarde en cours et copie proposée en cas de version modifiée/supprimée. Pagination des longues strophes sur six lignes visuelles estimées par page, navigation PageUp/PageDown, conservation de l'emphase et ajustement de taille en sortie ; la source entière reste dans la bibliothèque et le déroulé. La fermeture/recharge ne conserve pas le brouillon. [Périmètre, preuves et limites](livrables/13-chants-brouillons-pagination.md). Recette terrain ouverte ; version inchangée. |
| 2.0-alpha.5 (revue fonctionnelle) | 2026-10-20 | **ACT-119/120** : décompteur recalé sur le temps écoulé, navigation/comparaison Bible et ajouts rapides au déroulé fiabilisés, priorité des fonds/thèmes live, cible de projection respectée, cycle de vie micro et suivi sondages sécurisés, modèles de description visuelle FR/EN réversibles. Bilan par module, résultats exécutés et limites dans le [livrable 12](livrables/12-revue-fonctionnelle.md). Aucune clôture implicite des 344 exigences ni de la recette terrain. Version inchangée. |
| 2.0-alpha.5 (démarrage) | 2026-10-19 | **ACT-118** : index SQL des livres, initialisation idempotente, import FTS groupé sur profil neuf et chargement différé des écrans. Réception d'une projection avant montage et après recharge de sortie fiabilisée. 373 tests, 3 parcours Electron, 33 comparaisons visuelles réussis. Mesures et limites dans le livrable 07 ; cible de démarrage < 5 s et recette terrain toujours ouvertes. Version inchangée. |
| 2.0-alpha.5 (suivi) | 2026-10-19 | **Corrections de régie** : découpage des chants par blocs séparés par une ligne vide, normalisation des anciens paragraphes en lecture sans migration de base, parité bouton/H pour l'accueil sans texte et utilisation du fond d'accueil de la destination. Précisions sur la robustesse des écrans Chants, Médias, Déroulé et les gardes clavier. Les vérifications automatisées sont distinguées de la recette terrain ; aucune nouvelle version n'est déclarée par cette mise à jour. |
| 2.0-alpha.5 (lot complémentaire) | 2026-10-19 | **Modèles et copies de déroulé, recherche Bible courte, atelier visuels, posters et FR/EN** : noyau fonctionnel vérifié localement (352 tests, 3 parcours Electron, 33 comparaisons visuelles). Banc jusqu'au rendu et ZIP portable contrôlé ; démarrage, NSIS, signature et recette terrain encore ouverts. Version inchangée ; guides et limites mis à jour. |
| 2.0-alpha.5 | 2026-07-26 | **Text to Speech local avec modèles vocaux audio** : Chatterbox Multilingual V3 devient le fournisseur par défaut sans clé API. Les MP3/WAV importés servent directement de références de timbre, restent sur le poste et produisent des WAV filigranés. Ajout du choix Local/ElevenLabs, de la langue, des réglages Chatterbox, d'une installation Python isolée et d'une confirmation obligatoire des droits et du consentement. ElevenLabs reste un fournisseur cloud optionnel. |
| 2.0-alpha.4 | 2026-07-25 | **Text to Speech ElevenLabs** : catalogue des voix du compte, choix du modèle, réglages vocaux, génération et lecture MP3, historique SQLite, export et suppression contrôlée. Les exports audio fournis peuvent être importés comme aperçus privés, copiés dans les données locales de l'application sans téléversement ni clonage implicite. La clé API reste dans le processus principal. Une validation avec une vraie clé et les voix du compte cible reste requise avant pilote. |
| 2.0-alpha.3 | 2026-07-25 | **Sondages participants P1** : mini-serveur HTTP/SSE intégré sur le Wi-Fi local, lien à jeton aléatoire et QR code, page mobile responsive, vote anonyme par cookie technique `HttpOnly` anti double-vote, synchronisation des résultats dans la régie, cinq modes projetés (question, QR, compteur, live, final), exports CSV/JSON et archive agrégée supprimable. Le parcours complet est couvert par tests serveur, composant, projection et Electron ; le scan sur téléphone réel et la cible réseau < 500 ms restent à qualifier sur le site pilote. |
| 2.0-alpha.2 | 2026-07-25 | **IA Audio Realtime/WebRTC** : session de transcription `gpt-realtime-whisper` ouverte avec un secret éphémère généré côté processus principal, VAD local, texte partiel/final et mesure p50/p95 fin de phrase → suggestion. La transcription d'extrait et Web Speech restent disponibles en repli. Décision BL-014 : `whisper.cpp` est retenu comme futur moteur hors ligne optionnel après qualification terrain ; Vosk reste challenger. |
| 2.0-alpha.1 | 2026-07-25 | **Passage en V2 — IA Audio explicable et historisée** : chaque suggestion biblique porte un niveau de confiance et une preuve (`référence explicite`, `fragment exact`, `mots-clés`). Ajout d’un historique SQLite conservant transcription, verset, preuve, score et statut opérateur (`détecté`, `prévisualisé`, `au déroulé`, `projeté`, `ignoré`), avec relecture et purge confirmée depuis l’interface. Ajout d’un corpus initial FR/EN de 16 cas couvrant références, fragments, ambiguïtés, paraphrases et cas négatifs. Les chantiers V2 suivants restent le streaming audio continu, les sondages participants QR et l’édition IA d’images. |
| 1.14 | 2026-06-16 | **Modules IA branchés sur OpenAI (`OPENAI_API_KEY`, ACT-087)** : ajout d'un service `src/main/openai.ts` côté processus principal (clé non exposée au renderer). **IA Visuels** : appel Image API (`OPENAI_IMAGE_MODEL`, défaut `gpt-image-1-mini`), génération PNG, sauvegarde dans `userData/generated-images`, inscription dans la médiathèque (`media://`) puis projection / + déroulé avec validation humaine. **IA Audio** : enregistrement d'un extrait micro/console, transcription via Audio Transcriptions (`OPENAI_TRANSCRIBE_MODEL`, défaut `gpt-4o-transcribe`), recherche par références et fragments prononcés dans la Bible embarquée ; le texte projeté reste toujours issu de SQLite. Repli local sans clé conservé pour ne pas bloquer la projection. |
| 1.0 → 1.3 | — | Définition initiale des modules : projection biblique, IA audio, chants, médias, génération d'images IA, horloge/minuteurs, sondages ; modèle de données ; phasage MVP ; critères d'acceptation. |
| 1.4 | 2026-06-15 | **Légal & Bibles** : classification des versions par statut de licence (§6.4), section conformité RGPD (§29). **Rigueur technique** : exigences non fonctionnelles chiffrées (§21), complément du modèle de données — utilisateurs/rôles, annonces, historique de projection, store vectoriel, tokenizer FTS5, canons, clés étrangères (§19.15–19.19), architecture de capture audio temps réel (§30), exploitation et signature de code (§31). **Traçabilité** : table des matières, glossaire (§35), convention d'identification des exigences, **annotation complète des sections §5–§14 (256 identifiants fonctionnels `REQ-*` + 13 NFR)**, critères d'acceptation du déroulé (§24.8) et matrice de traçabilité avec plages d'identifiants (§34). **Complétude** : matrice des rôles et permissions (§28), analyse concurrentielle (§33), stratégie de tests et de recette (§32). |
| 1.13 | 2026-06-15 | **§5.1/§5.5 — Références multi-versets + navigateur de livres avec sélection multiple** (`REQ-BIB-007` étendu, `REQ-BIB-039/040/041`, matrice §34 → 041) : recherche de **plages** (`Jean 3:17-19`) et **listes** (`Jean 3:16;18;20`) ; nouveau **navigateur** livre → chapitre → verset (grille colorée par section, volet de lecture) ; **sélection multiple de versets** souris (clic / Maj+clic / Ctrl+clic) **et clavier** (flèches, Maj+flèches, Ctrl+A, Échap, Entrée). Projection **groupée** : un verset par ligne, numéro en **badge coloré**. **Ajout au déroulé** en un clic (`REQ-BIB-042`, bouton « + Déroulé ») avec mémorisation du contenu projetable (`service_items.payload` JSON + migration) → **relancer depuis le déroulé reprojette le passage à l'identique**. **Auto-ajustement de la taille du texte** (`REQ-DISP-005`) + **pagination** des passages trop longs (`REQ-DISP-006`, défilement ◀ ▶ + clavier + sélecteur versets/page) à la projection : un passage de n'importe quelle longueur reste lisible et n'est jamais tronqué. **Mise en valeur de mots** dans l'aperçu (`REQ-DISP-003`) : sélection **positionnelle** (un mot précis, pas les occurrences identiques), **Maj+clic = phrase**, **couleur au choix** (palette) ; éditable depuis le déroulé. Implémenté V1 (`bible:books`/`bible:chapterVerses`, payload `verse.verses[]`), vérifié dans le vrai schéma et au rendu. |
| 1.12 | 2026-06-15 | **§6.5 — Les 7 Bibles du domaine public sont livrées avec l'application** (ACT-022) : ≈ 218 000 versets chargés et embarqués (`bibles/*.json.gz`, ~9,6 Mo), **auto-importés au 1er lancement** (`seedBundledBibles`). Sources à licence redistribuable explicite (eBible.org pour LSG/KJV/Ostervald, getbible.net pour Darby/Martin/WEB/ASV) ; modules CrossWire GPL écartés (§6.4). Chaîne reproductible (`download/build/gzip/verify`) ; recherche FTS5 insensible aux accents vérifiée sur les 7 versions. |
| 1.11 | 2026-06-15 | **Choix d'accès SQLite révisé** (§17.1, §26) : passage de `better-sqlite3` (module natif) à **`node:sqlite`** (intégré à Node/Electron, FTS5 inclus) → **suppression de toute compilation native** (plus de Python/VS Build Tools requis, ni pour le dev ni pour les utilisateurs). Décision actée et vérifiée (Electron 41 / Node 24). |
| 1.10 | 2026-06-15 | **§4.4 — Sélection et duplication des sorties de projection** (`REQ-SCR-001 → 005`, V1) : choisir le moniteur de projection, réassignation à chaud, projection **miroir multi-écran** ; contenu indépendant par écran en V2+. `app_settings` complété (affectation des écrans). Maquette : sélecteur de sorties dans la barre supérieure. |
| 1.9 | 2026-06-15 | **§15.1 — Fond d'image et mise en valeur de mots** (`REQ-DISP-001 → 004`, V1) : image/vidéo de fond par élément + voile de lisibilité réglable ; emphase de mots à la projection (couche d'affichage, sans modifier le texte source). Maquette de projection mise à jour. |
| 1.8 | 2026-06-15 | **Périmètre V1 (MVP) figé** (§23.1, ACT-017) : V1 = outil de projection 100 % hors-ligne ; **génération d'images IA et sondages reportés en V2** (§23.2) ; matrice §34 mise à jour (REQ-IMG et REQ-POLL → V2). Convention de nommage stabilisée (nom de fichier fixe). |
| 1.7 | 2026-06-15 | **Décision de stack de développement actée** (§17.1, ACT-019) : application desktop figée sur **Electron + React + TypeScript** (langage = TypeScript) ; **backend cloud futur optionnel = Spring Boot/Java** (§23.3, §26). |
| 1.6 | 2026-06-15 | **§6.5 — Catalogue biblique retenu pour le MVP** (décision ACT-002) : socle embarqué 100 % domaine public (FR : LSG par défaut, Darby, Ostervald 1877, Martin ; EN : KJV par défaut, WEB, ASV) ; Crampon et versions protégées renvoyées vers API/import. Alignement de la stratégie §6.4. |
| 1.5 | 2026-06-15 | **Nouveau module §36 — Captation et enregistrement audio/vidéo** : enregistrement de l'audio du culte depuis la table de mixage et captation vidéo multi-caméra via clients mobiles (smartphones/tablettes), synchronisation audio/vidéo, enregistrement multipiste, intégration médiathèque et déroulé du culte. Tables `capture_sessions`, `camera_clients`, `recordings`, `recording_tracks` (§19.20–19.23). Exigences `REQ-REC-001 → 043`. Phasage MVP mis à jour (§23). Volet RGPD / droit à l'image (§29). |

---

## Table des matières

1. [Présentation du projet](#1-présentation-du-projet)
2. [Objectifs principaux](#2-objectifs-principaux)
3. [Utilisateurs cibles](#3-utilisateurs-cibles)
4. [Interfaces attendues](#4-interfaces-attendues)
5. [Module de projection biblique](#5-module-de-projection-biblique)
6. [Gestion multi-versions de la Bible](#6-gestion-multi-versions-de-la-bible)
7. [Module IA de recherche audio en direct](#7-module-ia-de-recherche-audio-en-direct)
8. [Module de projection des chants](#8-module-de-projection-des-chants)
9. [Module médias : images et vidéos](#9-module-médias--images-et-vidéos)
10. [Module de génération intelligente d'images par IA](#10-module-de-génération-intelligente-dimages-par-ia)
11. [Module horloge, compte à rebours, chronomètre et décompteur](#11-module-horloge-compte-à-rebours-chronomètre-et-décompteur)
12. [Module de création et gestion des sondages](#12-module-de-création-et-gestion-des-sondages)
13. [Choix de la langue d'exploitation](#13-choix-de-la-langue-dexploitation)
14. [Déroulé du culte](#14-déroulé-du-culte)
15. [Personnalisation de l'affichage](#15-personnalisation-de-laffichage)
16. [Sauvegarde, restauration et import/export](#16-sauvegarde-restauration-et-importexport)
17. [Choix techniques recommandés](#17-choix-techniques-recommandés)
18. [Architecture proposée](#18-architecture-proposée)
19. [Modèle de données proposé](#19-modèle-de-données-proposé)
20. [Règles de recherche biblique](#20-règles-de-recherche-biblique)
21. [Exigences non fonctionnelles](#21-exigences-non-fonctionnelles)
22. [Raccourcis clavier recommandés](#22-raccourcis-clavier-recommandés)
23. [MVP recommandé](#23-mvp-recommandé)
24. [Critères d'acceptation](#24-critères-dacceptation)
25. [Risques et points d'attention](#25-risques-et-points-dattention)
26. [Résumé des choix techniques finaux](#26-résumé-des-choix-techniques-finaux)
27. [Références techniques utiles](#27-références-techniques-utiles)
28. [Matrice des rôles et permissions](#28-matrice-des-rôles-et-permissions)
29. [Conformité RGPD et protection des données](#29-conformité-rgpd-et-protection-des-données)
30. [Architecture de capture et de transcription audio temps réel](#30-architecture-de-capture-et-de-transcription-audio-temps-réel)
31. [Exploitation : multi-écran, mises à jour, signature de code et observabilité](#31-exploitation--multi-écran-mises-à-jour-signature-de-code-et-observabilité)
32. [Stratégie de tests et de recette](#32-stratégie-de-tests-et-de-recette)
33. [Analyse concurrentielle et positionnement](#33-analyse-concurrentielle-et-positionnement)
34. [Identification et traçabilité des exigences](#34-identification-et-traçabilité-des-exigences)
35. [Glossaire](#35-glossaire)
36. [Module de captation et d'enregistrement audio/vidéo](#36-module-de-captation-et-denregistrement-audiovidéo)
37. [Formulation courte du projet](#37-formulation-courte-du-projet)

> **Convention d'exigences :** à partir de la v1.4, les exigences vérifiables sont identifiées par un code `REQ-<MODULE>-<NNN>` (voir §34). La matrice de traçabilité relie chaque exigence à sa version MVP cible et à son critère d'acceptation.

---

## 1. Présentation du projet

Le projet consiste à développer une application permettant à une église de gérer et projeter en direct :

- des versets bibliques ;
- des passages bibliques complets ;
- des paroles de chants ;
- des images ;
- un module IA de génération, modification et gestion de visuels à partir de textes, images de référence et logos ;
- des vidéos ;
- des annonces ;
- des sondages interactifs, votes en direct et résultats projetables ;
- une horloge ;
- des comptes à rebours ;
- des chronomètres ;
- des décompteurs de temps de parole.

L'application devra être utilisée par l'équipe technique pendant les cultes, réunions de prière, conférences, séminaires et événements spéciaux.

Elle devra proposer une interface opérateur pour la préparation et le contrôle, ainsi qu'une interface de projection séparée destinée à l'assemblée.

Une fonctionnalité avancée d'intelligence artificielle devra permettre d'écouter l'audio du pasteur en direct afin de proposer automatiquement des versets, même lorsque le pasteur ne donne pas explicitement la référence biblique.

Exemples :

```text
Le pasteur dit : Dieu a tant aimé
L'application propose : Jean 3:16

Le pasteur dit : L'Éternel est mon berger
L'application propose : Psaume 23:1

Le pasteur dit : Ne crains point
L'application propose plusieurs passages possibles
```

---

## 2. Objectifs principaux

L'application devra permettre de :

1. projeter rapidement des versets bibliques ;
2. rechercher un verset par référence ;
3. rechercher un verset par mot-clé ou fragment de texte ;
4. reconnaître automatiquement des références bibliques prononcées à l'oral ;
5. reconnaître des fragments de versets prononcés à l'oral ;
6. proposer les références bibliques correspondantes ;
7. projeter les paroles de chants ;
8. diffuser des images et vidéos ;
9. générer, modifier et gérer des images avec l'IA à partir de textes, images de référence et logos ;
10. créer, lancer et gérer des sondages interactifs ;
11. afficher les résultats de sondages en direct ou après clôture ;
12. préparer un déroulé de culte ;
13. gérer plusieurs versions bibliques en français et en anglais ;
14. choisir la langue d'exploitation de l'application ;
15. afficher une horloge, un compte à rebours, un chronomètre ou un décompteur ;
16. fonctionner de manière fiable pendant un événement en direct.

---

## 3. Utilisateurs cibles

### 3.1. Administrateur

L'administrateur pourra :

- configurer l'application ;
- gérer les versions bibliques ;
- gérer les langues ;
- importer des chants ;
- importer des médias ;
- créer, modifier, clôturer, archiver et exporter des sondages ;
- gérer les images importées, les logos, les prompts, les visuels générés, les catégories, les tags et les droits d'utilisation ;
- gérer les paramètres audio ;
- sauvegarder et restaurer les données ;
- gérer les licences et droits d'utilisation des contenus.

### 3.2. Opérateur projection

L'opérateur projection pourra :

- rechercher des versets ;
- recevoir des suggestions venant de l'IA audio ;
- prévisualiser un contenu avant projection ;
- générer ou modifier une image à partir d'une description texte, d'une image de référence ou d'un logo ;
- lancer un sondage, afficher un QR code de participation et projeter les résultats ;
- projeter un verset, un chant, une image ou une vidéo ;
- lancer un compte à rebours ;
- passer d'un élément à l'autre dans le déroulé du culte.

### 3.3. Pasteur ou intervenant

Le pasteur pourra bénéficier d'un écran de retour optionnel affichant :

- le temps restant ;
- le chronomètre ;
- les versets en cours ;
- les informations utiles pour la prédication ;
- les sondages ou questions en cours si l'équipe décide de les afficher.

---

## 4. Interfaces attendues

L'application devra gérer au minimum deux fenêtres :

### 4.1. Fenêtre opérateur

Interface utilisée par l'équipe technique.

Elle devra contenir :

- la recherche biblique ;
- la recherche de chants ;
- la médiathèque ;
- la génération et la gestion d'images par IA ;
- la création et la gestion des sondages ;
- le déroulé du culte ;
- les suggestions IA issues de l'audio ;
- l'aperçu avant projection ;
- les boutons de contrôle ;
- les paramètres rapides ;
- les outils d'horloge et de minuteurs.

### 4.2. Fenêtre de projection

Fenêtre affichée sur le vidéoprojecteur, l'écran LED ou la sortie HDMI.

Elle devra afficher uniquement le contenu destiné à l'assemblée :

- versets ;
- chants ;
- images ;
- vidéos ;
- annonces ;
- questions de sondage, QR codes et résultats ;
- horloge ;
- compte à rebours ;
- écran noir ;
- écran vide.

### 4.3. Écran de retour optionnel

Une troisième sortie pourra être prévue pour le pasteur ou les intervenants.

Elle pourra afficher :

- le temps restant ;
- le chronomètre ;
- le programme en cours ;
- les alertes de temps ;
- le verset actuellement projeté ;
- le sondage en cours ou le nombre de réponses reçues, si nécessaire.

> ✅ **Écran de retour livré (2026-06-16, ACT-065)** — initialement prévu V3, avancé. Fenêtre Electron dédiée ([return.html](../src/renderer/return.html) → [ReturnView.tsx](../src/renderer/src/return/ReturnView.tsx)) plein écran sur le moniteur choisi (sélecteur dans Paramètres → `screens:setReturn`), affichant **l'horloge**, le **miroir du contenu projeté** (verset/chant/texte) et le **décompteur de temps de parole** (poussé par l'écran Minuteurs, bascule « écran de retour »). Reçoit aussi le **thème** à chaud. Reste possible : afficher le sondage en cours.

### 4.4. Sélection et duplication des sorties de projection

L'opérateur devra pouvoir choisir sur quel écran projeter et, si besoin, projeter sur plusieurs écrans à la fois. Pour la robustesse en direct (détection, déconnexion à chaud), voir §31.1.

- **REQ-SCR-001** — l'opérateur devra pouvoir choisir, depuis l'interface, le **moniteur affecté à la fenêtre de projection** (sélecteur listant les écrans détectés avec leur résolution).
- **REQ-SCR-002** — il devra pouvoir **réassigner ce moniteur en cours d'événement**, sans redémarrer l'application ni interrompre la session (réassignation à chaud).
- **REQ-SCR-003** — il devra pouvoir **projeter simultanément sur plusieurs moniteurs en miroir** (même contenu assemblée, ex. écran principal + foyer + balcon).
- **REQ-SCR-004** — l'application devra **détecter le branchement/débranchement** d'un moniteur et en informer l'opérateur sans se figer (cohérent §31.1).
- **REQ-SCR-005** — l'**affectation des écrans** (projection, miroir, retour) devra être mémorisée dans les paramètres et restaurée au démarrage.

> **Évolution V2+ :** afficher un **contenu indépendant par écran** (ex. paroles d'un côté, verset de l'autre). L'écran de retour pasteur (§4.3) en est le premier cas. Techniquement, chaque sortie est une fenêtre Electron plein écran assignée à un `display` ; le miroir duplique le contenu, le mode indépendant alimente chaque fenêtre séparément.

---

## 5. Module de projection biblique

### 5.1. Recherche par référence

**REQ-BIB-001** — L'application devra permettre de rechercher rapidement un passage biblique par référence.

Exemples :

```text
Jean 3:16
Jean 3:16-18
Jean 3:16;18;20
Jean 3:16-18;20
Psaume 23
Romains 8:28
Matthieu 5:1-12
1 Corinthiens 13
2 Timothée 1:7
```

L'application devra gérer :

- **REQ-BIB-002** — les noms complets des livres ;
- **REQ-BIB-003** — les abréviations ;
- **REQ-BIB-004** — les livres avec numéros : 1 Jean, 2 Jean, 1 Corinthiens, 2 Timothée ;
- **REQ-BIB-005** — les chapitres entiers ;
- **REQ-BIB-006** — les versets seuls ;
- **REQ-BIB-007** — les **plages** de versets (`3:17-19`) **et listes** de versets non contigus (`3:16;18;20`), y compris combinées (`3:16-18;20`) — projetables un à un ou **en groupe** sur un seul écran (**un verset par ligne**, **numéro dans un badge coloré**) ; ✅ implémenté V1 ;
- **REQ-BIB-008** — les références saisies en français ou en anglais.

### 5.2. Recherche par mots-clés

**REQ-BIB-009** — L'utilisateur devra pouvoir rechercher des mots ou expressions dans la Bible.

Exemples :

```text
amour
foi
grâce
Dieu a tant aimé
l'Éternel est mon berger
ne crains point
chemin vérité vie
```

Les résultats devront afficher :

- **REQ-BIB-010** — la référence ;
- **REQ-BIB-011** — la version biblique ;
- **REQ-BIB-012** — le texte du verset ;
- **REQ-BIB-013** — le score de pertinence ;
- **REQ-BIB-014** — un bouton de prévisualisation ;
- **REQ-BIB-015** — un bouton de projection.

**Lot du 2026-10-19 — livré et vérifié :** l'écran Bible démarre en mode
**Référence**, avec une saisie vide. Le mode **Mots-clés** doit être sélectionné
explicitement. Il accepte **un mot d'au moins deux caractères**, deux mots et les
expressions : `amour`, `foi`, `grâce`, `car dieu`, `Dieu a tant aimé`. Le seuil
précédent de trois mots est retiré ; une saisie vide, la ponctuation seule ou des
mots d'un seul caractère ne lancent pas de recherche. Les résultats de score
inférieur à **20 %** restent masqués (`MIN_KEYWORD_SCORE = 20`). `REQ-BIB-009`
conserve son périmètre ; BL-045 est clôturé par les tests composants et le parcours
Electron réel, consignés dans le [rapport](livrables/01-rapport-couverture-objectifs.md).
La mesure de performance de bout en bout sur poste cible reste ouverte.

### 5.3. Projection des versets

L'application devra permettre de :

- **REQ-BIB-016** — envoyer un verset vers la projection ;
- **REQ-BIB-017** — afficher un passage complet ;
- **REQ-BIB-018** — afficher un verset à la fois ou plusieurs versets ensemble ;
- **REQ-BIB-019** — afficher ou masquer la référence ;
- **REQ-BIB-020** — afficher ou masquer le code de version biblique ;
- **REQ-BIB-021** — personnaliser le style d'affichage ;
- **REQ-BIB-022** — garder un historique des versets projetés.

### 5.4. Comparaison de versions

**REQ-BIB-023** — L'application devra permettre de comparer un même verset dans plusieurs versions. ✅ implémenté V1 — onglet **« Comparer »** : la référence est résolue dans la version par défaut puis le verset est récupéré dans **toutes les versions actives** via le **livre canonique** (noms FR/EN unifiés). `compareVerses` / `bible:compare`.

Exemple :

```text
Jean 3:16 — LSG
Jean 3:16 — S21
Jean 3:16 — BDS
John 3:16 — KJV
John 3:16 — NLT
```

**REQ-BIB-024** — La comparaison pourra être affichée dans l'interface opérateur. La projection comparative pourra être optionnelle. ✅ implémenté V1 — tableau dans l'opérateur (code version coloré FR/EN + texte) ; **projection à la demande** de n'importe quelle version (bouton ▶ par ligne).

### 5.5. Navigateur de livres (parcourir)

**REQ-BIB-039** — En plus de la recherche, l'application devra offrir un **navigateur** permettant de parcourir la Bible sans saisir de référence : ✅ implémenté V1.

- **REQ-BIB-039a** — grille des **livres** organisée et **colorée par section** (Pentateuque, livres historiques, poétiques, prophètes, évangiles, Actes, épîtres, Apocalypse) ;
- **REQ-BIB-039b** — sélection d'un livre → liste de ses **chapitres** ; sélection d'un chapitre → liste de ses **versets** ;
- **REQ-BIB-039c** — volet de **lecture** du chapitre, chaque verset cliquable.

**REQ-BIB-040** — Depuis le navigateur, l'opérateur devra pouvoir **prévisualiser** ou **projeter** directement le ou les versets sélectionnés. ✅ implémenté V1.

**REQ-BIB-041** — Le navigateur devra permettre la **sélection multiple de versets**, à la souris et au clavier : ✅ implémenté V1.

- clic = 1 verset ; **Maj+clic** = plage contiguë ; **Ctrl/Cmd+clic** = ajout/retrait (versets non contigus) ;
- **flèches** ↑↓←→ pour naviguer, **Maj+flèches** pour étendre la sélection, **Ctrl/Cmd+A** = tout le chapitre, **Échap** = vider, **Entrée** = projeter ;
- les versets sélectionnés sont mis en évidence dans la grille **et** le volet de lecture ; la sélection est projetée en groupe (un verset par ligne, numéro en badge coloré, cf. REQ-BIB-007).

**REQ-BIB-042** — Depuis la recherche comme depuis le navigateur, l'opérateur devra pouvoir **ajouter le passage (verset, plage ou sélection) au déroulé du culte** en un clic (bouton « + Déroulé »), avec libellé automatique (`Genèse 1:2-5 (LSG)`) et confirmation. L'élément de déroulé **mémorise le contenu projetable exact** (référence, version, versets **et mots mis en valeur**) : le **relancer depuis le déroulé reprojette le passage à l'identique** (mise en page groupée, badges, emphase), sans ressaisie. Le bouton « + Déroulé » de l'**aperçu** capture l'emphase en cours d'édition. Un élément de déroulé pourra être **rouvert dans l'aperçu** (« Éditer ») pour **ajuster ses mots mis en valeur**, puis enregistré (« Mettre à jour ») sans le re-saisir. ✅ implémenté V1 — colonne `service_items.payload` (JSON), migration des bases existantes ; cf. §24, `REQ-SVC`.

---

## 6. Gestion multi-versions de la Bible

**REQ-BIB-025** — L'application devra prendre en charge plusieurs versions bibliques en français et en anglais.

L'utilisateur devra pouvoir :

- **REQ-BIB-026** — choisir une langue biblique par défaut ;
- **REQ-BIB-027** — choisir une version biblique par défaut ;
- **REQ-BIB-028** — activer ou désactiver certaines versions ;
- **REQ-BIB-029** — rechercher dans une version précise ;
- **REQ-BIB-030** — rechercher dans toutes les versions installées ;
- **REQ-BIB-031** — comparer plusieurs versions ;
- **REQ-BIB-032** — importer une nouvelle version biblique ;
- **REQ-BIB-033** — afficher clairement la version utilisée lors de la projection.

### 6.1. Versions françaises à prévoir

> ⚠️ **Cette liste décrit la cible d'architecture, pas ce qui peut être distribué avec l'application.** La majorité des versions ci-dessous sont protégées par le droit d'auteur et ne peuvent **pas** être embarquées par défaut. Le statut réel de chaque version et la stratégie d'accès (embarqué / API officielle / import par l'utilisateur) sont définis en **§6.4**.

Les versions françaises à prévoir dans l'architecture sont :

| Code | Version |
|---|---|
| SEM | Bible du Semeur |
| S21 | Bible Segond 21 |
| CLB | Colombe |
| DRB | Darby |
| Sacy | Évangile de Saint Matthieu 1855, de Sacy |
| FRC97 | Français courant |
| BDS | La Bible du Semeur 2015 |
| BEX | La Bible expliquée |
| THU | Lou Saint Evaindgile Suvant Saint Maitthieu 1864 |
| LSG | Louis Segond 1910 |
| FMAR | Martin 1744 |
| NBS | Nouvelle Bible Segond |
| NEG79 | Nouvelle Édition de Genève 1979 |
| NFC | Nouvelle Français courant |
| OST | Ostervald 1996 |
| PDV | Parole de Vie |
| PV | Parole Vivante |
| TFM | Traduction Française de Modèle |
| TOB | Traduction Œcuménique de la Bible |

### 6.2. Versions anglaises à prévoir

Les cinq versions anglaises prioritaires sont :

| Code | Version |
|---|---|
| NLT | New Living Translation |
| KJV | King James Version |
| NIV | New International Version |
| ESV | English Standard Version |
| NKJV | New King James Version |

### 6.3. Règle de droits d'utilisation

**REQ-BIB-034** — L'application ne devra intégrer par défaut que les versions bibliques autorisées légalement.

**REQ-BIB-035** — Pour chaque version, il faudra stocker :

- le nom de la version ;
- le code ;
- la langue ;
- la source ;
- le type de licence ;
- les informations de copyright ;
- les conditions d'utilisation ;
- le statut d'activation.

Règle importante :

```text
L'application ne doit pas intégrer une version biblique protégée sans licence, autorisation, API officielle ou import légal par l'utilisateur.
```

### 6.4. Classification des versions par statut de licence

Cette classification conditionne la faisabilité réelle du catalogue biblique. Elle doit être **vérifiée juridiquement** auprès de chaque détenteur de droits avant distribution ; les statuts ci-dessous sont indicatifs et reflètent la situation usuelle (droit français/UEMOA, hors cas particuliers).

Trois modes d'accès sont définis :

| Mode | Description | Exemple d'usage |
|---|---|---|
| **Embarqué** | Texte intégré dans la base SQLite livrée avec l'application. Réservé au domaine public ou aux licences explicitement permissives. | LSG 1910 livrée par défaut. |
| **API officielle** | Texte récupéré à la demande via une API sous licence (clé du détenteur de droits ou agrégateur). Nécessite internet et une convention. | NIV via l'API de l'éditeur. |
| **Import utilisateur** | L'utilisateur importe un fichier dont il détient les droits (achat, licence d'église, fichier fourni par l'éditeur). | Église disposant d'une licence S21. |

#### Versions françaises — domaine public (embarquables par défaut)

| Code | Version | Remarque |
|---|---|---|
| LSG | Louis Segond 1910 | Domaine public. **Version par défaut recommandée.** |
| DRB | Darby (français) | Domaine public. |
| FMAR | Martin 1744 | Domaine public. |
| OST | Ostervald | Domaine public pour l'édition **1877/1881** uniquement. La révision **« Ostervald 1996 »** listée en §6.1 est protégée → mode API/import. |
| Sacy | Lemaistre de Sacy | Domaine public. |
| — | Crampon 1923 | Domaine public, mais **proposée en import utilisateur** (contient les deutérocanoniques) — voir décision §6.5. |

#### Versions françaises — protégées (API officielle ou import utilisateur uniquement)

| Code | Version | Détenteur de droits indicatif |
|---|---|---|
| S21 | Segond 21 | Société Biblique de Genève |
| SEM / BDS | Bible du Semeur / Semeur 2015 | Biblica |
| NBS | Nouvelle Bible Segond | Bibli'O / Alliance biblique française |
| NEG79 | Nouvelle Édition de Genève 1979 | Société Biblique de Genève |
| CLB | Colombe (Segond révisée 1978) | Société Biblique de Genève |
| TOB | Traduction Œcuménique de la Bible | Cerf / Bibli'O |
| PDV | Parole de Vie | Bibli'O |
| FRC97 / NFC | Français courant / Nouvelle Français courant | Bibli'O / Alliance biblique |
| BEX | La Bible expliquée | Bibli'O |
| PV | Parole Vivante | Éditeur concerné |

#### Versions anglaises

| Code | Version | Statut |
|---|---|---|
| KJV | King James Version | Domaine public hors Royaume-Uni (au R.-U., *Crown copyright* perpétuel via les *letters patent*). Embarquable. |
| — | WEB (World English Bible) | Domaine public — option moderne embarquable recommandée. |
| — | ASV (American Standard Version 1901) | Domaine public — embarquable. |
| NIV | New International Version | Protégée — Biblica → API/import. |
| ESV | English Standard Version | Protégée — Crossway → API/import. |
| NLT | New Living Translation | Protégée — Tyndale → API/import. |
| NKJV | New King James Version | Protégée — Thomas Nelson → API/import. |

#### Stratégie recommandée pour le catalogue biblique

```text
1. Livrer par défaut un socle 100 % domaine public : LSG 1910, Darby, Martin,
   Ostervald 1877 (FR) + KJV, WEB, ASV (EN). Liste définitive retenue en §6.5.
   Crampon 1923 (domaine public, mais deutérocanonique) est proposée en import
   utilisateur plutôt qu'embarquée par défaut.
2. Pour les versions protégées : intégrer un connecteur d'API biblique sous licence
   (ex. agrégateur type scripture.api.bible, ou API directe de l'éditeur) activable
   par clé, et/ou un import de fichiers fourni par l'utilisateur disposant des droits.
3. Bloquer techniquement l'activation d'une version protégée tant que la preuve de
   droits (clé API valide ou licence importée) n'est pas présente.
4. Afficher systématiquement la mention de copyright requise par la licence lors de
   la projection (voir bible_versions.copyright et règle de droits §6.3).
```

> **Note de cadrage :** présenter au commanditaire un MVP avec uniquement le socle domaine public, puis ajouter les versions protégées au cas par cas selon les conventions obtenues. Ne pas promettre les 19 versions FR « clé en main ».

Exigences associées :

- **REQ-BIB-036** — l'application devra distinguer trois modes d'accès par version (embarqué / API officielle / import utilisateur) ;
- **REQ-BIB-037** — l'application devra bloquer techniquement l'activation d'une version protégée tant que la preuve de droits (clé API valide ou licence importée) n'est pas présente ;
- **REQ-BIB-038** — l'application devra afficher la mention de copyright requise par la licence lors de la projection.

### 6.5. Catalogue biblique retenu pour le MVP

> **Décision validée le 2026-06-15** (suivi : ACT-002). Le MVP **embarque uniquement des versions du domaine public**. Les versions protégées — et Crampon 1923, en raison des deutérocanoniques — sont accessibles via **API officielle** ou **import utilisateur** (§6.4), pas embarquées par défaut.

#### Versions embarquées dans le MVP (domaine public) — ✅ livrées (ACT-022)

> **État au 2026-06-15 :** les 7 versions sont **intégralement chargées et livrées avec
> l'application** (≈ 218 000 versets). Les fichiers (JSON gzippés, ~9,6 Mo) sont dans `bibles/`
> et importés automatiquement au premier lancement par `seedBundledBibles()` (`src/main/db.ts`).

| Code | Version | Langue | Par défaut | Source (édition) | Licence | Versets |
|---|---|---|:--:|---|---|--:|
| **LSG** | Louis Segond 1910 | FR | ✅ Défaut FR | eBible.org `fraLSG` | PD · Redistributable | 31 170 |
| DRB | Darby (français) | FR | | getbible.net `darby` | Public Domain | 31 167 |
| OST | Ostervald (français) | FR | | eBible.org `fra_fob` | PD · Redistributable | 31 107 |
| FMAR | Martin 1744 | FR | | getbible.net `martin` | Public Domain | 31 057 |
| **KJV** | King James Version | EN | ✅ Défaut EN | eBible.org `eng-kjv` | PD · Redistributable | 31 102 |
| WEB | World English Bible | EN | | getbible.net `web` | Public Domain | 31 095 |
| ASV | American Standard Version 1901 | EN | | getbible.net `asv` | Public Domain | 31 086 |

- **Choix des éditions (conformité §6.4).** LSG, KJV et Ostervald proviennent d'**eBible.org**,
  qui déclare explicitement `Redistributable = True / Copyright = public domain`. Les modules
  CrossWire/SWORD correspondants (licence **GPL** pour la KJV, « permission to CrossWire » pour
  Segond) ont été **écartés** pour la diffusion bien que le texte sous-jacent soit du domaine
  public. À faire valider par le commanditaire avant diffusion publique.
- **Langue/version par défaut au premier lancement :** interface selon le choix utilisateur ; **Bible par défaut = LSG (FR)** ou **KJV (EN)** selon la langue biblique choisie.
- **Canon :** les 7 versions embarquées suivent le canon protestant (66 livres, **sans deutérocanoniques**), ce qui simplifie le modèle au MVP. La table `canonical_books` (§19.2) reste en place pour accueillir les canons étendus (ex. Crampon) à l'import.
- **Recherche :** plein texte FTS5 insensible aux accents, vérifiée sur les 7 versions
  (index FTS synchronisé : 217 784 = 217 784). Chaîne de production reproductible :
  `scripts/download-bibles.sh` → `build-bibles.mjs` → `gzip-bibles.mjs` → `verify-import.mjs`.

#### Hors MVP — disponibles ultérieurement via API ou import

```text
FR : S21, Semeur/BDS, NBS, NEG79, Colombe, TOB, PDV, NFC, Crampon 1923
EN : NIV, ESV, NLT, NKJV
```

#### Sourcing des données (à l'import dans la base)

- Sources recommandées : **eBible.org** (WEB et nombreuses traductions du domaine public, formats USFM/OSIS propres), dépôts **Zefania XML** et modules **SWORD / CrossWire** pour LSG, Darby, Martin, Ostervald, KJV, ASV.
- Contrôles à l'intégration : **versification** (Segond et KJV diffèrent légèrement), encodage **UTF-8**, complétude des livres et chapitres, cohérence des noms de livres avec les alias de parsing (§5.1).

---

## 7. Module IA de recherche audio en direct

> ✅ **Module IA audio — OpenAI Realtime branché (2026-07-25, ACT-087/093/094).** Onglet **IA Audio** : session continue `gpt-realtime-whisper` via WebRTC et secret éphémère, transcription d'extrait OpenAI et Web Speech en replis, VAD local, détection de références/fragments, score explicable et historique SQLite. Les versets proposés sont **récupérés depuis SQLite** (jamais inventés, §7.6) et exigent une **validation humaine** avant projection (§7.5). L'écran mesure la latence fin de phrase → suggestion ; la cible p95 < 2 s reste à confirmer sur corpus audio et poste réels. Le mode offline est décidé mais reporté : `whisper.cpp` optionnel après qualification, Vosk challenger.

### 7.1. Objectif

**REQ-AUD-001** — L'application devra intégrer un module d'intelligence artificielle capable d'écouter l'audio du pasteur en direct et de proposer automatiquement des versets bibliques.

Le système devra gérer deux cas :

1. **REQ-AUD-002** — le pasteur donne une référence biblique explicite ;
2. **REQ-AUD-003** — le pasteur cite seulement un fragment ou une idée proche d'un verset biblique.

### 7.2. Cas 1 — Référence biblique prononcée

Exemples :

```text
Ouvrons dans Jean chapitre 3 verset 16
Prenons Romains 8 verset 28
Lis Psaume 23
1 Corinthiens chapitre 13
Matthieu 5 du verset 1 au verset 12
```

L'application devra détecter automatiquement :

- **REQ-AUD-004** — le livre ;
- **REQ-AUD-005** — le chapitre ;
- **REQ-AUD-006** — le verset ;
- **REQ-AUD-007** — la plage de versets si elle existe ;
- **REQ-AUD-008** — la langue probable ;
- **REQ-AUD-009** — la version active.

### 7.3. Cas 2 — Fragment de texte biblique prononcé

Le pasteur peut connaître une partie du texte sans donner la référence.

Exemples :

```text
Dieu a tant aimé
L'Éternel est mon berger
Ne crains point
Je suis le chemin, la vérité et la vie
Tout est possible à celui qui croit
For God so loved
The Lord is my shepherd
Fear not
I am the way, the truth, and the life
```

L'application devra :

1. **REQ-AUD-010** — transcrire l'audio ;
2. **REQ-AUD-011** — extraire les fragments bibliques probables ;
3. **REQ-AUD-012** — rechercher dans la version biblique active ;
4. **REQ-AUD-013** — élargir la recherche aux autres versions si nécessaire ;
5. **REQ-AUD-014** — classer les résultats par pertinence ;
6. **REQ-AUD-015** — afficher les suggestions à l'opérateur ;
7. **REQ-AUD-016** — attendre la validation humaine avant projection.

### 7.4. Recherche hybride recommandée

**REQ-AUD-017** — Le module audio devra utiliser une recherche hybride :

```text
Transcription audio
→ nettoyage du texte
→ détection de référence biblique
→ recherche exacte
→ recherche par fragment
→ recherche approximative
→ recherche sémantique optionnelle
→ classement des résultats
→ suggestion à l'opérateur
```

**REQ-AUD-018** — Méthodes à utiliser :

| Méthode | Utilité |
|---|---|
| Recherche par référence | Trouver Jean 3:16, Psaume 23, etc. |
| Recherche exacte | Trouver une phrase présente dans le texte biblique |
| Recherche plein texte | Trouver les mots importants |
| Recherche approximative | Corriger les petites erreurs de transcription |
| Recherche sémantique | Proposer un verset même si le pasteur paraphrase |

### 7.5. Validation humaine obligatoire

**REQ-AUD-019** — La projection automatique ne devra pas être activée par défaut.

Règle :

```text
L'IA propose, l'opérateur valide, l'application projette.
```

Pourquoi :

- le bruit de salle peut perturber la transcription ;
- le pasteur peut citer plusieurs versets ;
- certains fragments existent dans plusieurs passages ;
- une erreur de projection en direct doit être évitée.

### 7.6. L'IA ne doit pas inventer le texte biblique

**REQ-AUD-020** — L'IA ne devra jamais générer ou reformuler un verset pour la projection.

**REQ-AUD-021** — Le texte projeté devra toujours venir de la base biblique officielle installée dans l'application.

Règle :

```text
IA = écouter, transcrire, détecter, aider à retrouver.
Base biblique = source unique du texte projeté.
Opérateur = décision finale.
```

### 7.7. Langues de recherche audio

**REQ-AUD-022** — L'application devra permettre de choisir la langue de détection audio :

```text
Automatique
Français
Anglais
Français + Anglais
```

Exemples :

```text
Audio : Dieu a tant aimé
Recherche : versions françaises
Suggestion : Jean 3:16

Audio : For God so loved
Recherche : versions anglaises
Suggestion : John 3:16
```

### 7.8. Text to Speech — synthèse vocale

> ✅ **Étendu en V2 `2.0.0-alpha.5` (ACT-097).** Le module propose Chatterbox Multilingual V3 en local et ElevenLabs en option. Les MP3 de référence restent privés mais peuvent désormais servir directement de modèles vocaux locaux, après sélection explicite et confirmation obligatoire des droits et du consentement. Aucun téléversement n'est effectué. Le débit local est réellement appliqué au WAV avec conservation de la hauteur ; l’interface expose quatre préréglages, un réglage fin `0,70×`–`1,20×` et démarre sur le profil posé `0,80×`. Un assistant OpenAI optionnel améliore le texte avec aperçu et annulation : ponctuation/prosodie pour les moteurs sans balises, audio tags uniquement pour Eleven v3. Le texte est le seul contenu transmis à ce service.

**REQ-TTS-001** — L'application devra convertir un texte saisi par l'opérateur en fichier audio au moyen d'un modèle vocal local ou d'une voix disponible dans son compte fournisseur.

**REQ-TTS-002** — Le catalogue cloud et la bibliothèque de modèles vocaux locaux devront être consultables et filtrables depuis la régie.

**REQ-TTS-003** — L'opérateur devra pouvoir choisir un modèle de synthèse pris en charge, avec une indication de son compromis qualité, vitesse ou expressivité.

**REQ-TTS-004** — L'opérateur devra pouvoir régler, dans les limites acceptées par le fournisseur, la stabilité, la similarité, le style, la vitesse et l'amplification du locuteur.

**REQ-TTS-005** — Chaque génération réussie, locale ou cloud, devra être enregistrée localement avec son fournisseur, son texte, sa voix, son modèle, ses réglages, sa date et son chemin de fichier.

**REQ-TTS-006** — L'audio généré devra pouvoir être écouté avant toute utilisation ou export.

**REQ-TTS-007** — L'opérateur devra pouvoir exporter l'audio vers un emplacement choisi et supprimer l'exemplaire géré par l'application.

**REQ-TTS-008** — L'import d'un modèle vocal devra rester local et privé. Son utilisation pour reproduire une voix exigera une sélection explicite ainsi que la confirmation des droits et du consentement applicables à chaque session.

**REQ-TTS-009** — La clé API du fournisseur devra être lue uniquement dans le processus principal et ne jamais être exposée au renderer.

**REQ-TTS-010** — Une panne, une absence de clé cloud ou une absence de moteur local ne devra pas bloquer les fonctions de projection.

---

## 8. Module de projection des chants

L'application devra permettre de gérer une bibliothèque de chants.

### 8.1. Gestion des chants

L'utilisateur devra pouvoir :

- **REQ-SONG-001** — créer un chant ;
- **REQ-SONG-002** — modifier un chant ;
- **REQ-SONG-003** — supprimer un chant ;
- **REQ-SONG-004** — rechercher un chant par titre ;
- **REQ-SONG-005** — rechercher un chant par parole ;
- **REQ-SONG-006** — classer les chants par langue ;
- **REQ-SONG-007** — classer les chants par thème ;
- **REQ-SONG-008** — ajouter l'auteur ;
- **REQ-SONG-009** — ajouter les informations de copyright ;
- **REQ-SONG-010** — ajouter le numéro CCLI ou équivalent si nécessaire.

**État implémenté au 2026-10-19 — fiabilité de l'édition :** les réponses de recherche
ou de sélection périmées ne remplacent plus la sélection récente. Les chargements,
les résultats vides et les erreurs sont visibles, avec relance du chargement.
Un échec d'enregistrement conserve le brouillon ; les écritures concurrentes sont
bloquées et un titre vide ne peut pas être enregistré. Les actions internes à Chants
qui abandonnent une édition demandent confirmation, ainsi que les suppressions.
À cette date, cette garde n'interceptait pas la navigation vers un autre module
de l'application.

**Complément implémenté le 2026-10-20 — ACT-121 / BL-046 :** le brouillon est
désormais conservé lors du changement de module, avec titre, auteur, CCLI, paroles
exactes et mode Texte complet/Sections. Une sauvegarde en cours poursuit son
exécution et son résultat est retrouvé au retour ; son échec garde le brouillon.
Cette conservation reste limitée à la session de la fenêtre opérateur, **sans
fermeture ni rechargement**. L'action **Enregistrer** reste nécessaire pour
persister le contenu dans la bibliothèque. Avant l'écriture, une relecture détecte
un chant modifié ou supprimé depuis le début de l'édition et propose
**Enregistrer une copie**, sans écraser la version existante. Les confirmations
d'abandon internes sont conservées.

### 8.2. Structure d'un chant

**REQ-SONG-011** — Un chant devra pouvoir être organisé par sections :

```text
Couplet 1
Refrain
Couplet 2
Pont
Refrain final
```

**REQ-SONG-012** — Chaque section devra pouvoir être projetée séparément.

**Précision implémentée le 2026-10-19 (`REQ-SONG-011/012`) :** une strophe correspond
à un **bloc de paroles séparé du suivant par une ligne vide**. Un retour simple reste
dans le bloc ; le renvoi visuel d'une ligne longue ne crée pas de section. Les titres
explicites reconnus, notamment Strophe, Couplet, Refrain et Pont, délimitent aussi
les sections. Les lignes vides répétées et un titre suivi d'une ligne vide ne créent
pas de strophe vide sans paroles.

L'exemple suivant produit **exactement deux sections** ; la liste reste entièrement
dans la seconde :

```text
Strophe 1
Le mot édifier est le mot grecque "Oikodomeo"

Qui signifie :
▪ Bâtir, construire (depuis les fondations)
▪ Remettre en état, rebâtir, réparer
▪ Fortifier
```

Les chants existants sont normalisés à leur chargement dans l'écran Chants : les
paragraphes contenus dans une ancienne section deviennent des sections distinctes,
sans interpréter les mots de leurs paroles comme des titres. La première partie
conserve son type nommé (Refrain, Pont, etc.) ; les nouvelles parties reçoivent des
libellés Strophe et les numéros de strophes/ordres sont rendus cohérents. Une section
manuelle entièrement vide peut rester comme emplacement d'édition. Cette lecture
n'effectue **ni migration de schéma ni réécriture automatique de la base** ; seul un
enregistrement explicite persiste le résultat. Elle ne regroupe pas des sections
déjà séparées dépourvues de marqueurs permettant de retrouver les blocs d'origine.

### 8.3. Projection des chants

L'application devra permettre :

- **REQ-SONG-013** — de projeter les paroles ;
- **REQ-SONG-014** — de naviguer entre couplets et refrains ;
- **REQ-SONG-015** — d'utiliser des raccourcis clavier ;
- **REQ-SONG-016** — de personnaliser la police, la taille, la couleur et le fond ;
- **REQ-SONG-017** — d'afficher ou masquer les informations de copyright.

**REQ-SONG-019** — ✅ implémenté V1 : les sections de chant bénéficient du **même traitement de projection que les versets** — **auto-ajustement** de la taille du texte (`REQ-DISP-005`), **mise en valeur de mots** par position avec **couleur au choix** dans l'aperçu (`REQ-DISP-003`), et **ajout au déroulé** (avec libellé auto, rejouable et **éditable** depuis le déroulé, cf. `REQ-BIB-042`).

**Complément implémenté le 2026-10-20 — ACT-121 / BL-040 :** les longues strophes
sont réparties en pages d'affichage, avec une cible de six lignes visuelles
estimées par page. Une ligne de paroles qui tient sur une page reste entière ;
une ligne très longue peut être répartie sans perte de mots. Le titre et le
transport indiquent la progression, avec boutons précédente/suivante et touches
**PageUp/PageDown** hors des champs de saisie. L'emphase est conservée par page et
la taille du texte s'ajuste à l'espace disponible en sortie. Ces pages ne créent
**aucune nouvelle strophe enregistrée** : la bibliothèque et l'ajout au déroulé
conservent la source entière. La qualification de lisibilité sur les écrans et
formats réels reste à consigner ; le [livrable 13](livrables/13-chants-brouillons-pagination.md)
détaille le périmètre et les validations.

### 8.5. Recueils de chants (collections)

**REQ-SONG-020** — L'application devra permettre d'organiser les chants en **recueils** (collections nommées) : créer, renommer, supprimer un recueil ; un même chant peut appartenir à **plusieurs** recueils. ✅ implémenté V1 (tables `song_collections` / `song_collection_items`, affectation par cases depuis la fiche du chant).

**REQ-SONG-021** — Un onglet **« Parcourir »** devra présenter les recueils sous forme d'**arbre** (recueil → chants, avec compteur), en complément de la vue **« Bibliothèque »** (liste plate + recherche). ✅ implémenté V1.

**REQ-SONG-022** — La gestion des recueils devra se faire par **glisser-déposer** : (a) **déposer un chant sur un recueil** pour l'y ajouter (depuis un autre recueil ou via la poignée de la fiche du chant) ; (b) **réordonner les chants à l'intérieur d'un recueil** (ordre mémorisé via `display_order`). ✅ implémenté V1.

### 8.4. Import/export des chants

**REQ-SONG-018** — L'application devra prévoir l'import/export dans des formats standards, notamment :

```text
OpenLyrics   ✅ V1 (import + export)
CSV          (ultérieur)
JSON         (ultérieur)
TXT          (ultérieur)
```

> ✅ **OpenLyrics implémenté V1** : module [openlyrics.ts](../src/main/openlyrics.ts) (parseur léger sans DOM + sérialiseur 0.9, mapping des strophes v/c/b/p…↔Couplet/Refrain/Pont/Pré-refrain). Import par dialogue → nouveau chant (`songs:importFile` → `importSong`) ; export du chant courant en `.xml` (`songs:exportFile` → `toOpenLyrics`). Boutons « Importer (OpenLyrics) » et « Exporter » dans l'écran Chants. Aller-retour testé (titre/auteur/paroles/sections). CSV/JSON/TXT restent ultérieurs.

---

## 9. Module médias : images et vidéos

L'application devra permettre d'utiliser des images et vidéos pendant le culte.

### 9.1. Images

L'utilisateur devra pouvoir :

- **REQ-MED-001** — importer des images ;
- **REQ-MED-002** — organiser les images dans une médiathèque ;
- **REQ-MED-003** — afficher une image en plein écran ;
- **REQ-MED-004** — utiliser une image comme arrière-plan ;
- **REQ-MED-005** — créer des catégories : annonces, fonds, événements, prédication ;
- **REQ-MED-006** — prévisualiser une image avant projection ;
- **REQ-MED-021** — annoter chaque média de **tags** (mots-clés libres) et de **droits d'utilisation** (licence). ✅ implémenté V1 (images **et** vidéos) — éditeur de métadonnées dans l'aperçu (catégorie, droits via liste de présets, tags) ; stockage `image_assets.category`/`license_status` + table `image_tags` ; `media:update` (IPC).

**Améliorations implémentées au 2026-10-19 :** recherche combinée sur titre,
catégorie et tags, insensible aux accents ; conservation de la sélection et du
pilotage vidéo lors d'un changement de filtre ; visibilité du média après import
par remise à zéro des filtres. Les erreurs de chargement sont relançables, les
échecs de suppression ou de mise à jour des métadonnées sont signalés et les
écritures simultanées sont bloquées. Un échec de suppression conserve le média
sélectionné et le direct.

**REQ-MED-007** — Formats à prévoir :

```text
JPG
PNG
WEBP
GIF si nécessaire
```

### 9.2. Vidéos

L'utilisateur devra pouvoir :

- **REQ-MED-008** — importer des vidéos ;
- **REQ-MED-009** — lire une vidéo en projection ;
- **REQ-MED-010** — mettre en pause ;
- **REQ-MED-011** — reprendre ;
- **REQ-MED-012** — arrêter ;
- **REQ-MED-013** — régler le volume ;
- **REQ-MED-014** — mettre une vidéo en boucle ;
- **REQ-MED-015** — utiliser une vidéo comme arrière-plan ;
- **REQ-MED-016** — générer une miniature ;
- **REQ-MED-017** — prévisualiser la vidéo dans l'interface opérateur ;
- **REQ-MED-020** — piloter la vidéo projetée depuis l'aperçu, **curseur de position (seek)** compris.

**REQ-MED-019** — ✅ implémenté V1 (images **et** vidéos) : **import** par dialogue (détection auto image/vidéo selon l'extension) ; **médiathèque** avec **vignettes réelles** (image, ou 1ʳᵉ frame + badge ▶ pour la vidéo) ; **panneau d'aperçu** (image, ou **lecteur vidéo** avec contrôles) ; **projection plein écran** (`<img>` en `cover`, ou `<video>` autoplay/boucle/muet en arrière-plan). Les fichiers sont servis au renderer par un **protocole `media://`** (streaming, requêtes *Range* pour la vidéo) — pas de copie ni de base64. **Contrôles vidéo en projection** (`REQ-MED-010→014`) : depuis le moniteur « en direct », l'opérateur pilote la vidéo projetée — **lecture/pause**, **stop** (retour au début), **muet**, **volume**, **boucle** — via IPC `projection:control` (la fenêtre de projection a `autoplayPolicy: no-user-gesture-required`). **Pilotage depuis l'aperçu** (`REQ-MED-020`) : lorsque le média prévisualisé **est celui qui est projeté**, le lecteur d'aperçu **pilote la projection** via une **barre de transport** (lecture / pause / **déplacement du curseur — action `seek`**). Pour éviter tout doublon, les contrôles sont répartis sur **une seule source d'état partagée** : **lecture/pause** (synchronisés dans les deux sens) et **curseur** sur l'aperçu ; **volume / muet / boucle / stop** sur la barre « en direct ». Le son de l'aperçu est coupé pendant le pilotage (anti-écho), et un indicateur signale l'état « pilote ». Le protocole `media://` répond correctement aux requêtes **Range (`206 Partial Content`, `Accept-Ranges`)** — indispensable pour que la position de lecture (et donc le *seek*) fonctionne. **Lot du 2026-10-19 (ACT-114)** : poster PNG persistant généré à l’import via Chromium isolé, sans FFmpeg ; cache invalidé lorsque le fichier change, rattrapage des anciens médias et reprise explicite en cas d’échec. La grille affiche le poster sans ouvrir un lecteur par vignette. Pixels et persistance après relance vérifiés en Electron ; compatibilité des codecs utilisateur à qualifier.

**REQ-MED-018** — Formats à prévoir :

```text
MP4
MOV
AVI
WEBM
MKV si possible
```

### 9.3. Écrans rapides

**REQ-MED-022** — L'application devra offrir des actions rapides :

```text
Écran noir
Écran vide
Masquer texte
Afficher texte
Reprendre la projection
```

> **Correspondance ACT-112 (2026-10-19) :** cet énoncé de §9.3 portait aussi
> `REQ-MED-019`. Il devient `REQ-MED-022`, identifiant auparavant libre.
> `REQ-MED-019` reste réservé à l'import et à l'aperçu des médias en §9.2 ; les
> références historiques à ces fonctions sont conservées. La portée des deux
> énoncés ne change pas. Voir [l'inventaire](livrables/10-inventaire-exigences.md).

**Accueil sans texte — correction du 2026-10-19 :** le bouton rapide
« Accueil assemblée · sans texte » et **H** déclenchent la même action avec le fond
et le voile dédiés à l'accueil (`home`), y compris après leur modification.
Depuis l'écran Projection, la commande d'accueil utilise également le réglage
`home` pour l'assemblée ou `returnHome` pour le pasteur, selon la destination.
Elle ne réutilise pas le fond du contenu projeté (`projection`/`return`). Un accueil
réglé sur « Aucun fond » reste sans média, même si un fond de projection existe.

---


## 10. Module de génération intelligente d'images par IA

**REQ-IMG-001** — L'application devra intégrer un module permettant de créer, modifier, adapter et gérer des images à l'aide de l'intelligence artificielle.

**REQ-IMG-002** — Ce module ne devra pas seulement rechercher des images existantes. Il devra permettre à l'équipe de l'église de produire elle-même des visuels à partir d'informations fournies par l'utilisateur, notamment :

```text
- une description textuelle ;
- un texte à intégrer dans l'image ;
- une image de référence ;
- un logo ;
- une charte graphique ;
- des couleurs ;
- un style visuel ;
- un format de sortie ;
- une destination d'utilisation.
```

L'objectif est de permettre à l'équipe technique ou communication de créer rapidement des visuels adaptés aux cultes, annonces, conférences, chants, versets, écrans d'accueil, comptes à rebours et événements de l'église.

Exemple :

```text
Demande utilisateur : créer une image d'accueil pour le culte du dimanche, style moderne, fond bleu nuit et doré, avec le logo de l'église en bas à droite.
Résultat attendu : l'application génère un ou plusieurs visuels prêts à prévisualiser, sauvegarder et projeter.
```

---

> ✅ **Atelier IA Visuels — lot du 2026-10-19 (ACT-113).** Génération OpenAI (`OPENAI_IMAGE_MODEL`, défaut `gpt-image-1-mini`) ou repli local ; 1–4 variantes, jusqu’à quatre références style/couleur/base et confirmation des droits. Retouche sur copie via Image API, composition locale texte/logo/cadrage avec aperçu du PNG exact, enregistrement dans les médias et historique SQLite horodaté (prompt, modèle, sources, filiation, droits déclarés). Les originaux sont conservés ; les copies sont aplaties et l’archivage ne supprime pas les médias utilisés. Projection après validation humaine. Tests de stockage, appels JSON/multipart simulés, pixels et persistance Electron réussis ; aucune qualité cloud réelle déduite. **Restent** les modèles de prompts, outils avancés du cahier et qualification cloud. Voir [le guide de l’atelier](livrables/11-atelier-visuels.md).

### 10.1. Objectifs du module

Le module devra permettre de :

- **REQ-IMG-003** — générer une image à partir d'une description textuelle ;
- **REQ-IMG-004** — générer une image à partir d'un logo et d'une charte graphique ;
- **REQ-IMG-005** — générer une image à partir d'une ou plusieurs images de référence ;
- **REQ-IMG-006** — modifier une image existante à l'aide de l'IA ;
- **REQ-IMG-007** — ajouter ou intégrer du texte dans une image ;
- **REQ-IMG-008** — créer plusieurs variantes d'un même visuel ;
- **REQ-IMG-009** — adapter automatiquement un visuel aux formats de projection ;
- **REQ-IMG-010** — créer des fonds pour versets, chants, annonces et comptes à rebours ;
- **REQ-IMG-011** — enregistrer les images générées dans la médiathèque ;
- **REQ-IMG-012** — réutiliser un visuel généré dans le déroulé du culte ;
- **REQ-IMG-013** — conserver l'historique des prompts, images sources et paramètres utilisés ;
- **REQ-IMG-014** — garder une validation humaine avant toute projection publique.

---

### 10.2. Informations fournies par l'utilisateur

**REQ-IMG-015** — L'utilisateur devra pouvoir fournir plusieurs types d'informations pour guider la génération.

#### Description textuelle

Exemples :

```text
Créer un fond spirituel avec lumière douce, ambiance prière, sans texte.
Créer un visuel de bienvenue pour le culte du dimanche avec le logo de l'église.
Créer une image pour une soirée de prière, couleur bleu nuit et or.
Créer un arrière-plan pour afficher Jean 3:16, lumineux, sobre et chaleureux.
Créer un visuel pour un compte à rebours de 10 minutes avant le culte.
```

#### Texte à intégrer

**REQ-IMG-016** — L'utilisateur pourra préciser le texte à placer dans l'image.

Exemples :

```text
Bienvenue
Culte de célébration
Soirée de prière
Conférence des jeunes
Temps de louange
```

**REQ-IMG-017** — Le module devra permettre de choisir ou de préciser :

```text
- le texte exact ;
- la police ;
- la taille ;
- la couleur ;
- la position ;
- l'alignement ;
- le niveau de lisibilité souhaité.
```

#### Images de référence

**REQ-IMG-018** — L'utilisateur devra pouvoir importer une ou plusieurs images pour guider l'IA.

Ces images pourront servir à :

```text
- reprendre une ambiance ;
- reprendre une palette de couleurs ;
- s'inspirer d'une composition ;
- adapter un visuel déjà existant ;
- créer une variante dans le même style ;
- transformer une image au bon format.
```

#### Logos

**REQ-IMG-019** — L'utilisateur devra pouvoir importer un ou plusieurs logos de l'église ou de l'événement.

**REQ-IMG-020** — Le module devra permettre de :

```text
- intégrer le logo dans le visuel final ;
- choisir la position du logo ;
- régler la taille du logo ;
- choisir l'opacité ;
- utiliser le logo en filigrane ;
- conserver une zone de sécurité autour du logo ;
- éviter de déformer le logo.
```

#### Charte graphique

**REQ-IMG-021** — L'application devra permettre de définir une charte graphique pour l'église.

La charte pourra contenir :

```text
- couleurs principales ;
- couleurs secondaires ;
- polices recommandées ;
- style visuel préféré ;
- position habituelle du logo ;
- formats d'export par défaut ;
- consignes de lisibilité pour projection.
```

---

### 10.3. Types de visuels à générer

**REQ-IMG-022** — Le module devra permettre de générer plusieurs types de visuels :

```text
- écran de bienvenue ;
- fond de verset biblique ;
- fond de chant ;
- annonce d'événement ;
- visuel de conférence ;
- visuel pour culte spécial ;
- écran de pause ;
- écran de fin ;
- fond de prière ;
- fond pour compte à rebours ;
- visuel pour témoignage ;
- slide de communication ;
- affiche numérique ;
- bannière ;
- miniature pour diffusion en ligne.
```

**REQ-IMG-023** — Chaque type de visuel pourra avoir un modèle de prompt et des paramètres par défaut.

---

### 10.4. Génération d'image à partir d'un texte

**REQ-IMG-024** — L'utilisateur devra pouvoir saisir une demande en langage naturel.

Exemple :

```text
Créer un fond de projection chrétien, sobre, bleu et doré, avec une ambiance spirituelle, sans texte, avec le logo de l'église en bas à droite.
```

**REQ-IMG-025** — L'application devra :

```text
1. analyser la demande ;
2. compléter le prompt avec les règles de l'église ;
3. envoyer la demande au service IA ;
4. recevoir une ou plusieurs images ;
5. afficher les propositions ;
6. permettre la sélection, la modification ou la sauvegarde.
```

---

### 10.5. Génération à partir d'images de référence

**REQ-IMG-026** — L'utilisateur devra pouvoir sélectionner une image existante comme base de création.

Exemples d'actions attendues :

```text
- adapter cette image au format 16:9 ;
- créer une version plus lumineuse ;
- supprimer certains éléments ;
- ajouter un espace vide pour afficher un verset ;
- créer une variante avec les couleurs de l'église ;
- transformer une image verticale en arrière-plan horizontal ;
- améliorer la qualité pour projection.
```

**REQ-IMG-027** — L'application devra permettre de définir le rôle de chaque image importée :

```text
- image à modifier ;
- image d'inspiration ;
- référence de style ;
- référence de couleur ;
- logo ;
- arrière-plan existant.
```

---

### 10.6. Intégration du logo et de l'identité visuelle

**REQ-IMG-028** — Le module devra permettre d'intégrer les logos de manière contrôlée.

Fonctionnalités attendues :

```text
- bibliothèque de logos ;
- choix du logo à utiliser ;
- position prédéfinie : haut gauche, haut droit, bas gauche, bas droit, centre ;
- taille automatique ou manuelle ;
- opacité ;
- filigrane ;
- marge de sécurité ;
- vérification de contraste ;
- possibilité de générer une version avec ou sans logo.
```

**REQ-IMG-029** — Le logo devra rester lisible et ne pas être déformé par la génération.

---

### 10.7. Ajout de texte dans les visuels

**REQ-IMG-030** — Le module devra permettre de créer des visuels contenant du texte.

Exemples :

```text
Bienvenue
Culte de célébration
Début dans 10 minutes
Soirée de prière
Conférence des couples
```

**REQ-IMG-031** — Le système devra distinguer deux approches :

```text
1. Texte intégré par l'IA dans l'image générée.
2. Texte ajouté par l'application après génération, sous forme de calque modifiable.
```

La deuxième approche est recommandée pour les textes importants, car elle permet de corriger facilement les fautes, changer la police, ajuster la taille et garantir la lisibilité.

---

### 10.8. Formats de sortie

**REQ-IMG-032** — L'utilisateur devra pouvoir choisir le format du visuel.

Formats prioritaires :

```text
16:9 — projection écran, exemple 1920x1080
4:3 — anciens vidéoprojecteurs
1:1 — réseaux sociaux
4:5 — publication verticale
9:16 — story ou écran vertical
```

**REQ-IMG-033** — Le module devra aussi permettre :

```text
- export PNG ;
- export JPG ;
- export WEBP si nécessaire ;
- choix de la résolution ;
- recadrage automatique ;
- zone de sécurité pour le texte ;
- vérification de lisibilité sur grand écran.
```

---

### 10.9. Variantes et itérations

**REQ-IMG-034** — L'application devra permettre de générer plusieurs propositions pour une même demande.

Exemple :

```text
Variante 1 : sobre et élégante
Variante 2 : lumineuse et joyeuse
Variante 3 : moderne et dynamique
Variante 4 : fond sombre avec texte clair
```

**REQ-IMG-035** — L'utilisateur devra pouvoir :

```text
- choisir une variante ;
- demander une nouvelle version ;
- conserver le même style ;
- changer uniquement les couleurs ;
- changer uniquement le texte ;
- changer uniquement le format ;
- comparer les versions générées.
```

---

### 10.10. Éditeur simple après génération

**REQ-IMG-036** — Après génération, l'application devra proposer un éditeur simple permettant de finaliser l'image.

Fonctionnalités recommandées :

```text
- déplacer le texte ;
- modifier le texte ;
- changer la taille du texte ;
- changer la couleur du texte ;
- déplacer le logo ;
- modifier l'opacité du logo ;
- recadrer l'image ;
- ajuster la luminosité ;
- ajuster le contraste ;
- ajouter une zone sombre derrière le texte ;
- exporter le résultat final.
```

Ce module n'a pas besoin d'être un logiciel de design complet. Il doit rester simple et adapté à l'utilisation rapide par une équipe d'église.

---

### 10.11. Bibliothèque des visuels générés

**REQ-IMG-037** — Toutes les images générées devront pouvoir être enregistrées dans une bibliothèque.

Chaque visuel devra contenir :

```text
- titre ;
- description ;
- type de visuel ;
- catégorie ;
- événement lié ;
- prompt utilisé ;
- images de référence utilisées ;
- logo utilisé ;
- format ;
- date de génération ;
- utilisateur créateur ;
- statut : brouillon, validé, archivé ;
- droits et conditions d'utilisation ;
- chemin du fichier final.
```

**REQ-IMG-038** — Les visuels générés devront pouvoir être :

```text
- retrouvés par recherche ;
- classés par catégorie ;
- ajoutés au déroulé du culte ;
- utilisés comme fond de verset ;
- utilisés comme fond de chant ;
- utilisés comme écran d'accueil ;
- utilisés comme fond de compte à rebours ;
- projetés directement.
```

---

### 10.12. Modèles prédéfinis et prompts sauvegardés

**REQ-IMG-039** — L'application devra permettre de créer des modèles de génération.

Exemples de modèles :

```text
- fond de verset sobre ;
- annonce culte du dimanche ;
- visuel de prière ;
- écran de bienvenue ;
- fond de louange ;
- compte à rebours avant culte ;
- événement jeunesse ;
- conférence spéciale.
```

Chaque modèle pourra contenir :

```text
- un prompt de base ;
- un style ;
- des couleurs ;
- un format ;
- une position de logo ;
- une zone de texte ;
- des règles de lisibilité.
```

---

### 10.13. Workflow fonctionnel recommandé

**REQ-IMG-040** — Le module devra supporter le workflow fonctionnel suivant :

```text
1. L'utilisateur ouvre le module IA Images.
2. Il choisit le type de visuel à créer.
3. Il saisit une description.
4. Il ajoute éventuellement une image de référence.
5. Il ajoute éventuellement un logo.
6. Il choisit le format et les options visuelles.
7. Il lance la génération.
8. L'application affiche plusieurs propositions.
9. L'utilisateur sélectionne une proposition.
10. Il ajuste le texte, le logo ou le recadrage si nécessaire.
11. Il sauvegarde le visuel dans la médiathèque.
12. Il l'utilise dans la projection ou dans le déroulé du culte.
```

---

### 10.14. Intégration avec les autres modules

**REQ-IMG-041** — Les visuels générés devront pouvoir être utilisés dans :

```text
- le module de projection biblique ;
- le module de chants ;
- le module médias ;
- le module annonces ;
- le module horloge et compte à rebours ;
- le déroulé du culte ;
- l'écran d'accueil ;
- l'écran de pause ;
- l'écran de retour si nécessaire.
```

Exemples :

```text
- générer un fond pour Jean 3:16 ;
- générer un écran d'accueil du culte ;
- générer un fond pour les paroles de chants ;
- générer un visuel pour une annonce ;
- générer un écran de compte à rebours avant le culte.
```

---

### 10.15. Choix techniques pour ce module

**REQ-IMG-042** — Le module pourra s'appuyer sur :

```text
- une API de génération et d'édition d'images par IA ;
- un gestionnaire de prompts ;
- un système d'import de logos et images de référence ;
- une bibliothèque locale de résultats ;
- un éditeur simple de texte, logo et recadrage ;
- une base SQLite pour stocker les métadonnées ;
- un dossier média local pour stocker les fichiers générés.
```

**REQ-IMG-043** — Le service IA utilisé devra permettre au minimum :

```text
- la génération à partir d'un texte ;
- la génération ou l'édition à partir d'une image de référence ;
- l'utilisation d'éléments fournis par l'utilisateur ;
- la production d'images en haute résolution ;
- la récupération du fichier généré pour stockage local.
```

**REQ-IMG-044** — Les clés API devront être protégées et ne pas être exposées directement dans l'interface utilisateur.

---

### 10.16. Contrôle humain, droits et sécurité

**REQ-IMG-045** — Les images générées par IA devront toujours être validées par un utilisateur avant projection ou diffusion.

**REQ-IMG-046** — L'application devra prévoir :

```text
- une validation humaine avant utilisation ;
- un statut brouillon / validé / archivé ;
- la conservation du prompt et des sources ;
- la vérification de l'utilisation des logos ;
- le respect des droits sur les images de référence ;
- un avertissement sur les contenus générés automatiquement ;
- la possibilité de supprimer définitivement une génération.
```

**REQ-IMG-047** — L'application ne devra pas utiliser d'image de référence ou de logo sans autorisation de l'église ou du détenteur des droits.

---

### 10.17. Critères d'acceptation du module

Le module sera considéré comme fonctionnel si :

```text
1. L'utilisateur peut saisir une description d'image.
2. L'utilisateur peut ajouter un texte à intégrer au visuel.
3. L'utilisateur peut importer une image de référence.
4. L'utilisateur peut importer un logo.
5. L'utilisateur peut choisir le format du visuel.
6. L'application peut générer une ou plusieurs propositions.
7. L'utilisateur peut modifier le texte ou le logo après génération.
8. L'utilisateur peut sauvegarder le visuel généré.
9. Le visuel apparaît dans la médiathèque.
10. Le visuel peut être utilisé dans la projection ou le déroulé du culte.
11. L'historique du prompt et des sources est conservé.
12. L'utilisateur valide le visuel avant diffusion publique.
```

---

## 11. Module horloge, compte à rebours, chronomètre et décompteur

**REQ-TIME-001** — L'application devra intégrer un module complet de gestion du temps.

### 11.1. Horloge

Fonctions attendues :

- **REQ-TIME-002** — afficher l'heure actuelle ;
- **REQ-TIME-003** — choisir le format 24h ou 12h ;
- **REQ-TIME-004** — afficher ou masquer les secondes ;
- **REQ-TIME-005** — personnaliser la position ;
- **REQ-TIME-006** — personnaliser la police, la taille et la couleur ;
- **REQ-TIME-007** — afficher l'horloge seule ou en superposition.

Exemples :

```text
10:30
10:30:45
Sunday 10:30 AM
Dimanche 10:30
```

### 11.2. Compte à rebours par durée

**REQ-TIME-008** — L'utilisateur devra pouvoir définir une durée :

```text
5 minutes
10 minutes
30 minutes
1 heure
```

Fonctions :

- **REQ-TIME-009** — démarrer ;
- **REQ-TIME-010** — mettre en pause ;
- **REQ-TIME-011** — reprendre ;
- **REQ-TIME-012** — arrêter ;
- **REQ-TIME-013** — réinitialiser ;
- **REQ-TIME-014** — ajouter du temps ;
- **REQ-TIME-015** — retirer du temps ;
- **REQ-TIME-016** — afficher un message de fin ;
- **REQ-TIME-017** — déclencher une alerte visuelle.

### 11.3. Compte à rebours jusqu'à une heure précise

**REQ-TIME-018** — L'utilisateur devra pouvoir définir une heure cible.

Exemple :

```text
Début du culte : 10:00
Heure actuelle : 09:45
Compte à rebours affiché : 15:00
```

### 11.4. Chronomètre

Fonctions :

- **REQ-TIME-019** — démarrer ;
- **REQ-TIME-020** — mettre en pause ;
- **REQ-TIME-021** — reprendre ;
- **REQ-TIME-022** — arrêter ;
- **REQ-TIME-023** — remettre à zéro ;
- **REQ-TIME-024** — afficher le temps écoulé.

### 11.5. Décompteur de temps de parole

**REQ-TIME-025** — Le décompteur permettra de gérer le temps d'une intervention.

Exemples :

```text
Prédication : 45 minutes
Témoignage : 3 minutes
Annonce : 5 minutes
Conférence : 1 heure
```

Fonctions :

- **REQ-TIME-026** — nommer l'intervention ;
- **REQ-TIME-027** — définir la durée ;
- **REQ-TIME-028** — afficher le temps restant ;
- **REQ-TIME-029** — afficher une alerte à un seuil défini ;
- **REQ-TIME-030** — ajouter rapidement +1 min, +5 min ;
- **REQ-TIME-031** — afficher uniquement sur l'écran de retour si souhaité.

---


## 12. Module de création et gestion des sondages

**REQ-POLL-001** — L'application devra intégrer un module permettant de créer, gérer, lancer et projeter des sondages pendant les cultes, conférences, réunions, formations, séminaires et événements spéciaux.

**REQ-POLL-002** — Le module devra permettre à l'équipe de poser une question à l'assemblée, de recueillir les réponses depuis les téléphones des participants, puis d'afficher les résultats sous forme visuelle sur l'écran de projection.

> ✅ **Module Sondages — parcours participant P1 livré (2026-07-25, ACT-059/095).** Onglet **Sondages** : créer/éditer, ouvrir un mini-serveur sur le Wi-Fi local, afficher/copier un lien et son QR code, recevoir les votes depuis une page mobile, corriger les compteurs en régie, fermer, exporter CSV/JSON et supprimer l’archive agrégée. Le vote est anonyme par défaut : seul un cookie aléatoire `HttpOnly` est conservé en mémoire pendant la session pour limiter le double vote ; les archives ne contiennent aucun identifiant. La projection distingue question seule, QR, compteur, résultats live et résultat final. **Restent** : recette sur plusieurs téléphones et réseau du site (< 500 ms), réponses libres/modération, pause/reprise et backend cloud optionnel.

### 12.1. Objectifs du module

Le module sondage devra permettre de :

- **REQ-POLL-003** — créer des sondages avant ou pendant un événement ;
- **REQ-POLL-004** — lancer un sondage en direct ;
- **REQ-POLL-005** — permettre aux participants de répondre via un lien, un code ou un QR code ;
- **REQ-POLL-006** — afficher les résultats en temps réel ou seulement après clôture ;
- **REQ-POLL-007** — projeter la question, les options et les résultats ;
- **REQ-POLL-008** — utiliser les sondages dans le déroulé du culte ;
- **REQ-POLL-009** — archiver les sondages et les résultats ;
- **REQ-POLL-010** — exporter les réponses si nécessaire.

### 12.2. Types de sondages attendus

**REQ-POLL-011** — L'application devra prendre en charge plusieurs types de questions :

```text
Choix unique
Choix multiple
Oui / Non
Vrai / Faux
Question ouverte
Question avec réponse courte
Notation de 1 à 5
Notation de 1 à 10
Quiz avec bonne réponse
Nuage de mots
Demande de prière ou intention anonyme, optionnel
```

Exemples :

```text
Quel thème souhaitez-vous approfondir lors du prochain enseignement ?
- La prière
- La foi
- Le mariage
- La jeunesse

Avez-vous déjà participé à une cellule de maison ?
- Oui
- Non

Quel mot vous vient à l'esprit après ce message ?
Réponse libre
```

### 12.3. Création d'un sondage

L'utilisateur devra pouvoir créer un sondage avec les informations suivantes :

- **REQ-POLL-012** — titre du sondage ;
- **REQ-POLL-013** — question principale ;
- **REQ-POLL-014** — description optionnelle ;
- **REQ-POLL-015** — type de question ;
- **REQ-POLL-016** — options de réponse ;
- **REQ-POLL-017** — choix obligatoire ou facultatif ;
- **REQ-POLL-018** — possibilité de réponse anonyme ;
- **REQ-POLL-019** — possibilité de limiter à une seule réponse par participant ;
- **REQ-POLL-020** — date et événement associés ;
- **REQ-POLL-021** — statut : brouillon, prêt, ouvert, clôturé, archivé.

### 12.4. Participation des fidèles

**REQ-POLL-022** — Le module devra permettre aux participants de répondre depuis leur téléphone, tablette ou ordinateur.

**REQ-POLL-023** — Modes de participation possibles :

```text
QR code affiché à l'écran
Lien court
Code de participation
Interface locale accessible sur le réseau Wi-Fi de l'église
Interface web en ligne optionnelle
```

Pour la première version, le mode recommandé est :

```text
QR code + page de vote locale ou en ligne
```

**REQ-POLL-024** — L'application devra afficher clairement les instructions :

```text
Scannez le QR code pour répondre au sondage.
```

ou :

```text
Allez sur le lien affiché et entrez le code : 4821
```

### 12.5. Gestion en direct par l'opérateur

L'opérateur devra pouvoir :

- **REQ-POLL-025** — ouvrir un sondage ;
- **REQ-POLL-026** — fermer un sondage ;
- **REQ-POLL-027** — mettre un sondage en pause ;
- **REQ-POLL-028** — masquer les résultats pendant la collecte ;
- **REQ-POLL-029** — afficher les résultats à tout moment ;
- **REQ-POLL-030** — réinitialiser les réponses si nécessaire ;
- **REQ-POLL-031** — modérer les réponses ouvertes avant projection ;
- **REQ-POLL-032** — sélectionner les réponses à afficher ;
- **REQ-POLL-033** — ajouter le sondage au déroulé du culte.

### 12.6. Affichage sur l'écran de projection

L'application devra permettre de projeter :

- **REQ-POLL-034** — la question seule ;
- **REQ-POLL-035** — la question avec les choix possibles ;
- **REQ-POLL-036** — le QR code de participation ;
- **REQ-POLL-037** — le nombre de réponses reçues ;
- **REQ-POLL-038** — les résultats en direct ;
- **REQ-POLL-039** — les résultats finaux après clôture ;
- **REQ-POLL-040** — un message de remerciement après le vote.

Exemples d'affichage :

```text
Question : Quel thème souhaitez-vous approfondir ?
Réponses reçues : 124

1. La prière — 42%
2. La foi — 31%
3. La famille — 18%
4. La jeunesse — 9%
```

**REQ-POLL-041** — Pour les questions ouvertes, l'application pourra afficher :

```text
- une liste de réponses sélectionnées ;
- un nuage de mots ;
- les réponses les plus fréquentes ;
- aucune réponse sans validation de l'opérateur.
```

### 12.7. Résultats et statistiques

Le module devra produire des résultats exploitables :

- **REQ-POLL-042** — nombre total de réponses ;
- **REQ-POLL-043** — pourcentage par choix ;
- **REQ-POLL-044** — classement des options ;
- **REQ-POLL-045** — réponses ouvertes ;
- **REQ-POLL-046** — horodatage des réponses ;
- **REQ-POLL-047** — export CSV ou JSON ;
- **REQ-POLL-048** — résumé du sondage après l'événement.

### 12.8. Personnalisation visuelle

L'affichage des sondages devra être personnalisable :

- **REQ-POLL-049** — thème graphique ;
- **REQ-POLL-050** — couleurs ;
- **REQ-POLL-051** — police ;
- **REQ-POLL-052** — taille du texte ;
- **REQ-POLL-053** — fond image ou vidéo ;
- **REQ-POLL-054** — logo de l'église ;
- **REQ-POLL-055** — style des barres de résultats ;
- **REQ-POLL-056** — animation d'apparition des résultats ;
- **REQ-POLL-057** — format adapté à la projection 16:9.

**REQ-POLL-058** — Le module devra pouvoir utiliser les visuels générés par IA comme fonds de sondage.

### 12.9. Confidentialité et modération

L'application devra prévoir des règles de confidentialité (voir aussi §29 — RGPD).

Fonctions attendues :

- **REQ-POLL-059** — sondage anonyme par défaut ;
- **REQ-POLL-060** — option de sondage nominatif si nécessaire ;
- **REQ-POLL-061** — consentement explicite si des informations personnelles sont collectées ;
- **REQ-POLL-062** — possibilité de supprimer les résultats ;
- **REQ-POLL-063** — modération obligatoire des réponses libres avant projection ;
- **REQ-POLL-064** — masquage des réponses inappropriées ;
- **REQ-POLL-065** — export réservé aux utilisateurs autorisés.

### 12.10. Modes techniques possibles

**REQ-POLL-066** — Deux modes techniques pourront être prévus (local et en ligne).

#### Mode local

L'application lance un mini-serveur local intégré. Les participants se connectent avec leur téléphone sur le même réseau Wi-Fi que l'ordinateur de projection.

Avantages :

- peut fonctionner sans internet ;
- les données restent dans l'église ;
- bonne maîtrise de la confidentialité.

Inconvénients :

- nécessite un réseau Wi-Fi local stable ;
- la configuration réseau peut être plus technique.

#### Mode en ligne optionnel

L'application utilise un service en ligne ou un backend cloud pour recevoir les votes.

Avantages :

- plus simple pour les participants ;
- fonctionne même si les participants ne sont pas sur le Wi-Fi de l'église ;
- utile pour les directs en ligne.

Inconvénients :

- dépend d'internet ;
- nécessite une gestion de compte, sécurité et confidentialité ;
- peut avoir un coût d'hébergement.

### 12.11. Choix technique recommandé pour le module sondage

Pour le MVP, je recommande :

```text
Création des sondages : interface React
Stockage : SQLite
Affichage projection : fenêtre Electron
Participation : QR code
Réception des votes : mini-serveur Node.js intégré
Mise à jour en direct : WebSocket
Export : CSV et JSON
Mode cloud : optionnel en version future
```

Le QR code pourra pointer vers une page de vote locale ou vers une URL en ligne selon le mode choisi.

### 12.12. Intégration avec les autres modules

**REQ-POLL-067** — Les sondages devront pouvoir être intégrés avec :

- le déroulé du culte ;
- les annonces ;
- les écrans d'accueil ;
- les conférences ;
- les images et fonds générés par IA ;
- la projection principale ;
- l'écran de retour pasteur ;
- les exports de fin d'événement.

Exemple de déroulé :

```text
1. Image d'accueil
2. Compte à rebours
3. Chant
4. Sondage d'ouverture
5. Prédication
6. Sondage de compréhension
7. Prière finale
```

### 12.13. Critères d'acceptation du module

Le module sera considéré comme fonctionnel si :

```text
1. L'utilisateur peut créer un sondage.
2. L'utilisateur peut ajouter des choix de réponse.
3. L'utilisateur peut lancer et clôturer un sondage.
4. Les participants peuvent répondre via QR code ou lien.
5. L'application reçoit et compte les réponses.
6. L'opérateur peut afficher ou masquer les résultats.
7. Les résultats peuvent être projetés.
8. Les réponses libres peuvent être modérées avant affichage.
9. Les résultats peuvent être exportés.
10. Un sondage peut être ajouté au déroulé du culte.
```

---

## 13. Choix de la langue d'exploitation

**REQ-I18N-001** — L'application devra permettre à l'utilisateur de choisir la langue de l'interface.

### 13.1. Langues prioritaires

**REQ-I18N-002** — Les langues prioritaires sont :

```text
Français
Anglais
```

Langues futures possibles :

```text
Lingala
Portugais
Espagnol
Swahili
```

### 13.2. Éléments traduits

**REQ-I18N-003** — La langue d'exploitation devra s'appliquer à :

- menus ;
- boutons ;
- titres ;
- paramètres ;
- messages d'erreur ;
- messages de confirmation ;
- notifications ;
- libellés des résultats ;
- aide utilisateur ;
- interface opérateur.

> ✅ **Infrastructure i18n FR/EN livrée V1** : [i18n.ts](../src/renderer/src/lib/i18n.ts) (dictionnaire bilingue `DICT`, `LangContext`, hook `useT`, `toLang`) ; **bascule réactive sans redémarrage** depuis Paramètres (`onSaved` → `setUiLang`). **Traduits** : navigation, barre supérieure, moniteurs Aperçu/En direct, écran **Paramètres** (vérifié : FR Chants/Médias/Déroulé… → EN Songs/Media/Service plan/Settings). Les libellés profonds des écrans (Bible/Chants/Médias…) se migrent **incrémentalement** via les mêmes clés `t('…')` — chantier de complétion progressif.

### 13.3. Indépendance des langues

**REQ-I18N-004** — La langue de l'application devra être indépendante de la langue biblique.

Exemples :

```text
Interface : Français
Bible projetée : King James Version
Audio détecté : Anglais
```

```text
Interface : Anglais
Bible projetée : Louis Segond 1910
Audio détecté : Français
```

### 13.4. Paramètres linguistiques

**REQ-I18N-005** — L'application devra gérer :

```text
Langue de l'application
Langue biblique par défaut
Version biblique par défaut
Langue de détection audio
Langues des chants
```

---

## 14. Déroulé du culte

**REQ-SVC-001** — L'application devra permettre de préparer un programme de culte.

Exemple :

```text
1. Image d'accueil
2. Compte à rebours 10 minutes
3. Chant d'ouverture
4. Verset d'ouverture
5. Annonces
6. Sondage d'interaction
7. Vidéo
8. Prédication
9. Décompteur prédication 45 minutes
10. Chant final
11. Bénédiction
```

L'utilisateur devra pouvoir :

- **REQ-SVC-002** — créer un déroulé ;
- **REQ-SVC-003** — ajouter des éléments ;
- **REQ-SVC-004** — réorganiser les éléments ;
- **REQ-SVC-005** — supprimer des éléments ;
- **REQ-SVC-006** — dupliquer un déroulé ;
- **REQ-SVC-007** — sauvegarder un modèle ;
- **REQ-SVC-008** — lancer la projection depuis le déroulé.

**Améliorations implémentées au 2026-10-19 :** la sélection, l'aperçu et l'élément
en direct sont distingués ; choisir ou prévisualiser un autre élément ne déplace
pas l'indicateur du contenu déjà projeté et ne change pas son fond. La navigation
au clavier (Haut/Bas, Début/Fin), le réordonnancement par Alt + Haut/Bas et le menu
par Maj + F10 sont disponibles. Les modifications de liste attendent une sauvegarde
réussie ; en cas d'échec, la liste et la sélection précédentes restent disponibles.
Les mutations sont bloquées avant le chargement initial et pendant une écriture.

**Lot modèles et copies complètes du 2026-10-19 — livré et vérifié :**
le programme courant peut être dupliqué intégralement sous un nouveau nom.
Les modèles nommés conservent dans SQLite une copie des éléments au moment de
l'enregistrement ; créer depuis un modèle produit un nouveau programme sans
écraser ni l'original ni le modèle. Chaque copie est indépendante, avec ordre,
libellés, contenus projetables, fonds/voiles et durées conservés. La bibliothèque
affiche noms et nombre d'éléments ; le choix du programme courant persiste après
relance. Les fichiers médias restent référencés. BL-042 est clôturé pour
`REQ-SVC-006/007` : tests composants, SQLite/mock, parcours Electron avec relance
et contrôles visuels sont consignés dans le rapport. Les autres critères de
programme et la recette terrain restent à vérifier.

**REQ-SVC-009** — Types d'éléments supportés :

```text
Verset
Passage biblique
Chant
Image
Image générée par IA
Vidéo
Texte libre
Annonce
Sondage
Horloge
Compte à rebours
Chronomètre
Décompteur
Écran noir
Écran vide
```

---

## 15. Personnalisation de l'affichage

L'application devra permettre de créer des thèmes d'affichage.

> ✅ **Thèmes appliqués V1** : 4 thèmes (**Studio / Aurora / Daylight / Sanctuary**) restylent réellement l'interface **et** la fenêtre de projection via des **variables CSS** ([theme.ts](../src/renderer/src/lib/theme.ts), `applyTheme`/`resolveTheme`). Bascule **en direct** depuis Paramètres et **persistance** (`app_settings.active_theme`). Les options fines de thème (police/marges/ombre/position par type de contenu) restent un enrichissement progressif.

Options :

- police ;
- taille du texte ;
- couleur du texte ;
- couleur du fond ;
- image de fond ;
- vidéo de fond ;
- alignement ;
- marges ;
- ombre du texte ;
- position du texte ;
- format de référence biblique ;
- style spécifique pour les chants ;
- style spécifique pour les versets ;
- style spécifique pour les minuteurs ;
- style spécifique pour les sondages et résultats.

Exemples de thèmes :

```text
Thème culte classique
Thème jeunes
Thème conférence
Thème projection LED
Thème fond sombre
Thème texte blanc
```

### 15.1. Fond d'image et mise en valeur de mots

Ces fonctionnalités s'appliquent à tout contenu textuel projeté (versets, chants, annonces, minuteurs).

- **REQ-DISP-001** — l'application devra permettre d'utiliser une **image (ou vidéo) de fond** derrière le texte projeté, définissable au niveau du thème **et** surchargeable par élément du déroulé. ✅ implémenté V1 — sélecteur de **fond de projection** (images de la médiathèque) dans l'écran Projection, **diffusé en direct** à la fenêtre de projection (IPC `projection:background` / `ProjectionBackground`) ; rendu derrière tout texte (verset/chant/texte/accueil). *(Surcharge par élément de déroulé = enrichissement.)*
- **REQ-DISP-002** — un **voile de lisibilité** (calque sombre semi-opaque, opacité réglable) devra pouvoir être appliqué au-dessus du fond pour garantir le contraste du texte sur image (conforme WCAG AA, §21.8). Un léger contour/ombre de texte complète la lisibilité. ✅ implémenté V1 — **curseur de voile 0–100 %** appliqué en direct (opacité du `.pscrim` côté projection).
- **REQ-DISP-003** — l'opérateur devra pouvoir **mettre des mots en valeur** dans le texte projeté : sélection **dans l'aperçu** (clic sur un mot, **Maj+clic pour une phrase** contiguë) après activation de « Mettre en valeur ». La sélection est **positionnelle** — elle vise le mot **précis** cliqué et **ne surligne pas les autres occurrences identiques**. La **couleur** du surlignage est **choisie** par l'opérateur (palette). ✅ implémenté V1 — l'emphase est portée par le payload (`emphasis[]` = clés de position `verset:index`, + `emphasisColor`) et **compatible versets et chants** (passages multi-versets, badges, pagination) ; visible à l'identique sur le moniteur « en direct ».
- **REQ-DISP-004** — le fond et l'emphase sont une **couche d'affichage** : ils ne modifient jamais le texte biblique source (cohérent avec §7.6). Ils sont rattachés à l'élément projeté (`service_items`) ou au thème, **pas** à la table `bible_verses`.
- **REQ-DISP-005** — la projection devra **ajuster automatiquement la taille du texte** pour qu'un passage (versets **ou chant**) tienne entièrement à l'écran sans être tronqué (réduction de la police jusqu'à une taille minimale lisible, recalcul au redimensionnement). ✅ implémenté V1.
- **REQ-DISP-006** — un passage trop long pour un seul écran (même réduit) devra être **paginé** (découpe en pages de versets entiers), l'opérateur naviguant **page par page** ; chaque page affiche sa propre plage de versets et un indicateur « page i/n ». La navigation devra être possible via les **boutons de transport ◀ ▶**, des **boutons ◀ i/n ▶ sur le moniteur « en direct »**, et au **clavier (Page précédente / Page suivante)**. L'opérateur devra pouvoir **choisir le nombre de versets par page** (sélecteur : `Auto` — selon la place — ou `1`…`6` versets/page), avec **re-pagination immédiate** du passage en cours. ✅ implémenté V1.

> **Modèle de données :** stocker les surcharges d'affichage (image de fond, opacité du voile, mots emphasés) dans une colonne d'options de présentation au niveau `service_items` (ex. `display_options` JSON), sans toucher au texte stocké. Le thème (`themes`) porte les valeurs par défaut.

---

## 16. Sauvegarde, restauration et import/export

L'application devra permettre :

- la sauvegarde complète des données ;
- la restauration depuis une sauvegarde ;
- l'export des chants ;
- l'export des déroulés ;
- l'import de Bibles ;
- l'import de chants ;
- l'import de médias ;
- l'import de logos et images de référence ;
- l'export des visuels générés ;
- la migration de base de données lors des mises à jour.

Formats d'import biblique à prévoir :

```text
OSIS
Zefania
CSV
JSON
SWORD si possible
```

Formats d'import chants à prévoir :

```text
OpenLyrics
CSV
JSON
TXT
```

---

## 17. Choix techniques recommandés

### 17.1. Choix principal recommandé

| Besoin | Choix recommandé |
|---|---|
| Application desktop | Electron |
| Interface utilisateur | React + TypeScript |
| Build frontend | Vite |
| Base de données locale | SQLite via **`node:sqlite`** (module intégré à Node/Electron — **aucune compilation native**) |
| Recherche plein texte | SQLite FTS5 (inclus dans `node:sqlite`) |
| Internationalisation | i18next / react-i18next |
| Transcription audio cloud | API de transcription temps réel, par exemple OpenAI Realtime Transcription |
| Transcription offline future | Whisper local ou Vosk |
| Recherche sémantique future | Embeddings + index vectoriel |
| Génération et édition d'images IA | API de génération/édition d'images + bibliothèque locale + éditeur simple |
| Médias | Lecteur HTML5 + FFmpeg optionnel |
| Import chants | OpenLyrics, CSV, JSON |
| Packaging | electron-builder |
| OS cible MVP | Windows en priorité, puis macOS et Linux |
| Backend cloud futur (optionnel) | **Spring Boot (Java)** — voir §23.3 |

> **Décision actée (v1.7, 2026-06-15 — suivi ACT-019).** La stack de développement de l'application desktop est **figée** : **Electron + React + TypeScript**. Le **langage de développement de l'application est donc le TypeScript** (interface React et processus principal Node.js), justifié par les besoins en clients mobiles web (sondages §12, caméras §36 via WebRTC/`getUserMedia`), multi-fenêtres/multi-écrans, lecture média et intégrations IA web (détail §17.2).
>
> Pour le **backend cloud optionnel futur** (synchronisation, sondages en ligne — §23.3), l'option retenue est **Spring Boot (Java)** : il exposera des API REST de synchronisation/votes sans impacter l'application desktop, et valorise l'expertise Java de l'équipe. Ce composant n'est pas dans le périmètre MVP.

### 17.2. Pourquoi Electron

Electron est recommandé car l'application doit :

- fonctionner comme logiciel desktop ;
- accéder aux fichiers locaux ;
- gérer plusieurs fenêtres ;
- gérer plusieurs écrans ;
- lire des médias locaux ;
- fonctionner sur Windows, macOS et Linux ;
- être développée rapidement avec des technologies web.

### 17.3. Pourquoi SQLite

SQLite est recommandé car l'application doit fonctionner localement, sans serveur obligatoire.

SQLite servira à stocker :

- les versions bibliques ;
- les livres ;
- les versets ;
- les chants ;
- les médias ;
- les images importées, logos, prompts, visuels générés, tags et collections ;
- les déroulés ;
- les thèmes ;
- les minuteurs ;
- les paramètres ;
- l'historique de projection.

### 17.4. Pourquoi SQLite FTS5

SQLite FTS5 est recommandé pour la recherche rapide dans :

- les versets bibliques ;
- les paroles de chants ;
- les titres de chants ;
- les textes libres ;
- les titres, tags, prompts et descriptions de visuels ;
- les fragments détectés par l'audio.

### 17.5. Module IA audio

Pour la version MVP avancée, le module IA pourra utiliser une transcription cloud en temps réel.

Architecture recommandée :

```text
Micro ou sortie console audio
→ capture audio dans l'application
→ transcription IA en temps réel
→ texte transcrit
→ détection de référence ou fragment biblique
→ recherche dans SQLite
→ suggestions
→ validation opérateur
→ projection
```

Le mode offline pourra être ajouté plus tard avec Whisper local ou Vosk.

---

## 18. Architecture proposée

```text
Application Desktop Electron
│
├── Fenêtre opérateur React
│   ├── Recherche Bible
│   ├── Recherche chants
│   ├── Médiathèque
│   ├── Génération IA d'images
│   ├── Sondages et votes en direct
│   ├── Déroulé du culte
│   ├── Suggestions IA audio
│   ├── Horloge et minuteurs
│   └── Paramètres
│
├── Fenêtre projection
│   ├── Versets
│   ├── Chants
│   ├── Images
│   ├── Vidéos
│   ├── Sondages, QR codes et résultats
│   ├── Horloge
│   └── Compte à rebours
│
├── Fenêtre retour optionnelle
│   ├── Temps restant
│   ├── Chronomètre
│   └── Informations pasteur
│
├── Processus principal Electron / Node.js
│   ├── Gestion multi-écrans
│   ├── Gestion fichiers locaux
│   ├── Communication entre fenêtres
│   ├── Sécurité des clés API
│   └── Packaging desktop
│
├── Base locale SQLite
│   ├── Bibles
│   ├── Chants
│   ├── Médias
│   ├── Images, logos et visuels générés
│   ├── Sondages, questions et réponses
│   ├── Enregistrements, pistes et clients caméra
│   ├── Déroulés
│   ├── Thèmes
│   └── Paramètres
│
├── Module génération IA d'images
│   ├── Description textuelle
│   ├── Texte à intégrer
│   ├── Images de référence
│   ├── Logos et charte graphique
│   ├── Génération de variantes
│   ├── Édition et validation humaine
│   └── Bibliothèque des visuels générés
│
├── Module sondages
│   ├── Création des questions
│   ├── QR code ou lien de participation
│   ├── Collecte des réponses
│   ├── Résultats en temps réel
│   ├── Modération des réponses libres
│   └── Projection des résultats
│
├── Module IA audio
│   ├── Capture audio
│   ├── Transcription
│   ├── Détection référence
│   ├── Recherche par fragment
│   ├── Recherche sémantique optionnelle
│   └── Suggestions
│
└── Module captation et enregistrement
    ├── Enregistrement audio table de mixage (WASAPI)
    ├── Caméras mobiles (web app + WebRTC, appairage QR)
    ├── Aperçu multi-caméra et sélection en direct
    ├── Synchronisation audio/vidéo
    ├── Enregistrement multipiste (FFmpeg)
    └── Export médiathèque / diffusion live optionnelle
```

---

## 19. Modèle de données proposé

### 19.1. Versions bibliques

```sql
bible_versions
- id
- name
- code
- language
- copyright
- license_type
- source
- is_active
- is_default
- created_at
- updated_at
```

### 19.2. Livres bibliques

```sql
bible_books
- id
- version_id           -- FK -> bible_versions(id)
- canonical_book_id    -- FK -> canonical_books(id) : identifiant de livre indépendant de la version
- book_number          -- ordre du livre dans CETTE version (peut varier selon le canon)
- name
- short_name
- aliases              -- JSON : abréviations et variantes FR/EN pour le parsing de référence
- testament
```

> **Gestion des canons :** l'ordre et la présence des livres diffèrent selon les versions (livres deutérocanoniques présents dans la TOB ou les éditions catholiques type Sacy, absents des versions protestantes). Pour permettre la comparaison inter-versions d'un même passage, on introduit une table de référence `canonical_books` (identifiant stable + numéro USFM/OSIS normalisé, ex. `JHN`, `PSA`), à laquelle chaque `bible_books.canonical_book_id` se rattache. La comparaison de versions (§5.4) et le groupement des résultats (§20.3) s'appuient sur cet identifiant canonique, pas sur le nom localisé.

```sql
canonical_books
- id
- osis_code            -- code OSIS/USFM stable, ex. GEN, PSA, JHN, 1CO
- default_name_fr
- default_name_en
- testament
- canonical_order      -- ordre canonique de référence
```

### 19.3. Versets bibliques

```sql
bible_verses
- id
- version_id
- book_id
- chapter
- verse
- text
- normalized_text
- embedding_vector_id
```

### 19.4. Index plein texte

Table virtuelle FTS5 en **contenu externe** (`content='bible_verses'`) pour éviter la duplication du texte, synchronisée par triggers `INSERT/UPDATE/DELETE`.

```sql
-- Création (exemple) :
CREATE VIRTUAL TABLE bible_verses_fts USING fts5(
  text,
  normalized_text,
  content='bible_verses',
  content_rowid='id',
  tokenize = "unicode61 remove_diacritics 2"   -- insensible aux accents (é = e)
  -- prefix='2 3'                                -- index de préfixe pour la recherche au fil de la frappe
);
```

> **Tokenizer :** `unicode61 remove_diacritics 2` rend la recherche insensible aux accents (essentiel en français : « Éternel » ↔ « eternel »). La colonne `normalized_text` (minuscules, sans ponctuation — voir §20.1) sert de second champ pondéré. Le classement utilise `bm25()` avec des poids favorisant la version et la langue actives (§20.2). Pour la recherche au fil de la frappe, activer un index de préfixe.

### 19.5. Chants

```sql
songs
- id
- title
- language
- author
- copyright
- ccli_number
- theme
- created_at
- updated_at
```

### 19.6. Sections de chants

```sql
song_sections
- id
- song_id
- section_type
- section_order
- lyrics
```

### 19.7. Médias

```sql
media_files
- id
- type
- title
- file_path
- thumbnail_path
- duration
- width
- height
- created_at
```

### 19.8. Images, logos et visuels générés par IA

```sql
image_assets
- id
- media_file_id
- title
- description
- category
- theme
- orientation
- dominant_colors
- license_status
- source
- author
- asset_origin
- is_favorite
- is_active
- embedding_vector_id
- created_at
- updated_at
```

`asset_origin` pourra contenir :

```text
imported
ai_generated
ai_edited
logo
reference_image
```

```sql
logos
- id
- name
- file_path
- width
- height
- default_position
- default_opacity
- is_active
- created_at
- updated_at
```

```sql
generated_images
- id
- title
- description
- prompt_text
- negative_prompt_text
- output_media_file_id
- selected_logo_id
- format_ratio
- width
- height
- style
- category
- status
- created_by
- generation_provider
- generation_model
- created_at
- updated_at
```

```sql
generated_image_assets
- id
- generated_image_id
- asset_type
- asset_path
- role
- created_at
```

`asset_type` pourra contenir :

```text
reference_image
logo
background
edit_target
text_overlay_source
```

`role` pourra contenir :

```text
style_reference
color_reference
identity_reference
branding_asset
direct_edit_target
```

```sql
image_generation_presets
- id
- name
- category
- prompt_template
- default_ratio
- default_style
- default_colors
- include_logo
- logo_position
- text_safe_zone
- created_at
- updated_at
```

```sql
image_tags
- id
- image_asset_id
- tag
- language
```

```sql
image_collections
- id
- name
- description
- created_at
- updated_at
```

```sql
image_collection_items
- id
- collection_id
- image_asset_id
- display_order
```

```sql
image_generation_history
- id
- prompt_text
- generated_image_id
- status
- provider_response_id
- created_at
```


### 19.9. Déroulés

```sql
services
- id
- title
- service_date
- created_at
- updated_at
```

```sql
service_items
- id
- service_id
- local_id              -- identifiant de l'élément dans son déroulé
- item_type
- item_ref_id
- display_order
- notes
- duration              -- durée affichée
- payload               -- contenu projetable exact, JSON
- background            -- fond/voile propre à l'élément, JSON
```

Compléments SQLite du lot BL-042 (migration des bases existantes dans
`src/main/derouleRepository.ts`) :

```sql
deroule_templates
- id
- name
- items_json            -- copie des éléments au moment de l'enregistrement
- created_at

deroule_state
- id                    -- ligne unique, id = 1
- current_service_id    -- déroulé à reprendre après relance
```

Créer depuis un modèle ou dupliquer le programme insère un nouveau `services`
avec ses propres `service_items` ; les programmes d'origine et les modèles ne
sont pas remplacés. La sauvegarde conserve contenus, fonds/voiles et durées.

### 19.10. Thèmes

```sql
themes
- id
- name
- font_family
- font_size
- text_color
- background_color
- background_media_id
- alignment
- position
```

### 19.11. Horloges et minuteurs

```sql
timers
- id
- name
- type
- duration_seconds
- target_time
- display_mode
- warning_threshold_seconds
- end_message
- theme_id
- created_at
- updated_at
```

Types possibles :

```text
clock
countdown_duration
countdown_until_time
stopwatch
speaker_timer
```


### 19.12. Sondages

```sql
polls
- id
- title
- question
- description
- poll_type
- status
- is_anonymous
- allow_multiple_answers
- show_results_live
- require_moderation
- event_id
- theme_id
- created_by
- created_at
- updated_at
- opened_at
- closed_at
```

Types possibles pour `poll_type` :

```text
single_choice
multiple_choice
yes_no
true_false
short_text
rating
quiz
word_cloud
```

```sql
poll_options
- id
- poll_id
- label
- value
- display_order
- is_correct
- created_at
```

```sql
poll_sessions
- id
- poll_id
- access_code
- qr_code_path
- public_url
- mode
- status
- started_at
- ended_at
```

`mode` pourra contenir :

```text
local
online
manual
```

```sql
poll_responses
- id
- poll_id
- session_id
- option_id
- response_text
- participant_id
- participant_label
- is_validated
- is_hidden
- created_at
```

```sql
poll_results_snapshots
- id
- poll_id
- session_id
- result_json
- total_responses
- created_at
```

```sql
poll_exports
- id
- poll_id
- export_format
- file_path
- created_at
```

### 19.13. Paramètres application

```sql
app_settings
- id
- app_language
- default_bible_language
- default_bible_version_id
- audio_detection_language
- media_folder_path
- backup_folder_path
- poll_local_server_enabled
- poll_local_server_port
- poll_default_mode
- created_at
- updated_at
```

### 19.14. Détections audio

```sql
audio_detections
- id
- transcript_text
- detected_type
- suggested_reference
- suggested_version_id
- confidence_score
- search_method
- status
- created_at
```

### 19.15. Utilisateurs et rôles

Plusieurs tables référencent `created_by` et le document décrit trois profils (administrateur, opérateur, pasteur) : un modèle d'utilisateurs et de rôles est donc nécessaire. Voir la matrice de permissions en **§28**.

```sql
users
- id
- display_name
- username
- password_hash        -- jamais en clair ; haché (ex. argon2/bcrypt). Authentification locale.
- role                 -- admin | operator | pastor | viewer
- is_active
- last_login_at
- created_at
- updated_at
```

> Pour le MVP mono-poste, l'authentification peut rester légère (profil par défaut sans mot de passe) mais le schéma doit exister pour tracer l'auteur des actions et préparer le multi-utilisateur. `created_by` dans les autres tables est une FK vers `users(id)`.

### 19.16. Annonces

Les annonces sont un type de contenu projetable (§4.2, §14) mais n'avaient pas de table dédiée.

```sql
announcements
- id
- title
- body_text
- background_media_id  -- FK -> media_files(id) ou visuel généré
- theme_id             -- FK -> themes(id)
- start_date
- end_date
- is_active
- created_by
- created_at
- updated_at
```

### 19.17. Historique de projection

La fonctionnalité « historique des versets projetés » (§5.3) et « historique de projection » (§17.3) nécessite une table de journalisation.

```sql
projection_history
- id
- item_type            -- verse | song_section | image | video | poll | timer | announcement
- item_ref_id          -- id de l'élément projeté
- bible_version_id     -- si applicable
- reference_label      -- libellé lisible (ex. "Jean 3:16 — LSG")
- service_id           -- FK -> services(id), si dans un déroulé
- projected_by         -- FK -> users(id)
- projected_at
- ended_at
```

### 19.18. Recherche sémantique (embeddings)

Plusieurs tables référencent `embedding_vector_id` (versets, images) et la V3 prévoit une recherche sémantique : il faut un store de vecteurs. Recommandation : extension **`sqlite-vec`** (ou `sqlite-vss`) pour rester dans SQLite, sinon un index vectoriel externe.

```sql
embeddings
- id
- owner_type           -- bible_verse | image_asset | song
- owner_id
- model                -- modèle d'embedding utilisé (traçabilité)
- dimension
- vector               -- BLOB (float32) ; interrogé via sqlite-vec
- created_at
```

> La recherche sémantique est une fonctionnalité **V3** (§23.3) et **optionnelle** : elle ne doit jamais bloquer la recherche FTS5 (V1). Les embeddings sont calculés hors ligne par lot ou à l'import.

### 19.19. Conventions transverses du modèle de données

Pour rendre le schéma exploitable et intègre :

- **Clés étrangères** activées (`PRAGMA foreign_keys = ON`) ; toutes les colonnes `*_id` référençant une autre table sont des FK avec stratégie `ON DELETE` explicite (`CASCADE` pour les enfants, `RESTRICT`/`SET NULL` pour les références partagées).
- **Index** : créer un index sur chaque FK et sur les colonnes de recherche/tri fréquentes — `bible_verses(version_id, book_id, chapter, verse)`, `songs(title)`, `poll_responses(poll_id, session_id)`, `projection_history(service_id, projected_at)`.
- **Horodatages** : `created_at`/`updated_at` en UTC (ISO 8601) ; conversion en heure locale à l'affichage.
- **Versionnement de schéma** : table `schema_migrations` et outil de migration (scripts numérotés exécutés via `node:sqlite`) pour gérer les évolutions (§16).
- **Intégrité applicative** : contraintes `CHECK` sur les énumérations (`role`, `status`, `poll_type`, `item_type`, etc.) lorsque c'est pertinent.

```sql
schema_migrations
- version              -- numéro de migration appliqué
- applied_at
```

### 19.20. Sessions de captation

Support du module de captation/enregistrement (§36). Le schéma reprend la logique d'appairage du module sondage (`poll_sessions`, §19.12).

```sql
capture_sessions
- id
- service_id           -- FK -> services(id), si lié à un déroulé
- access_code          -- code d'appairage saisi sur le mobile
- qr_code_path         -- QR code d'appairage affiché
- mode                 -- local | online
- status               -- open | closed
- started_at
- ended_at
```

### 19.21. Clients caméra (appareils mobiles)

```sql
camera_clients
- id
- capture_session_id   -- FK -> capture_sessions(id)
- device_name          -- ex. "iPhone de Jean"
- role_label           -- "scène" | "salle" | "chœur" | libre
- connection_mode      -- webrtc_stream | local_record_upload
- status               -- connected | recording | disconnected
- battery_level        -- % batterie remontée par le mobile
- network_quality      -- indicateur de qualité réseau
- joined_at
- last_seen_at
```

### 19.22. Enregistrements

```sql
recordings
- id
- service_id           -- FK -> services(id), nullable
- title
- kind                 -- audio | video | multitrack_project
- status               -- recording | paused | completed | failed | archived
- started_at
- ended_at
- duration_seconds
- created_by           -- FK -> users(id)
- created_at
- updated_at
```

### 19.23. Pistes d'enregistrement

Une piste par source (audio console, chaque caméra mobile, ou programme réalisé). Permet l'enregistrement multipiste et l'alignement.

```sql
recording_tracks
- id
- recording_id         -- FK -> recordings(id)
- source_type          -- console_audio | mobile_camera | program_mix
- source_label         -- ex. "Console — Main L/R", "Caméra scène"
- camera_client_id     -- FK -> camera_clients(id), nullable (si vidéo mobile)
- media_file_id        -- FK -> media_files(id) : fichier final
- format               -- wav | flac | mp3 | aac | mp4 ...
- codec                -- pcm | aac | h264 | h265
- sample_rate          -- audio
- channels             -- audio (1=mono, 2=stéréo)
- resolution           -- vidéo, ex. 1920x1080
- frame_rate           -- vidéo
- sync_offset_ms       -- décalage d'alignement temporel vs piste de référence
- created_at
```

---

## 20. Règles de recherche biblique

### 20.1. Normalisation du texte

Pour améliorer la recherche, l'application devra normaliser les textes :

- passage en minuscules ;
- suppression des accents ;
- suppression de la ponctuation ;
- suppression des espaces multiples ;
- gestion des variantes ;
- gestion des abréviations ;
- correction simple des erreurs fréquentes.

Exemples :

```text
L'Éternel est mon berger
→ l eternel est mon berger

Jean chapitre trois verset seize
→ jean 3 16
```

### 20.2. Classement des résultats

Les résultats devront être classés selon :

- correspondance exacte ;
- correspondance par expression ;
- nombre de mots trouvés ;
- proximité entre les mots ;
- version biblique active ;
- langue active ;
- historique d'utilisation ;
- score sémantique si disponible.

### 20.3. Groupement des résultats

Lorsque plusieurs versions contiennent le même verset, l'application devra pouvoir regrouper les résultats par référence.

Exemple :

```text
Jean 3:16
- LSG
- S21
- BDS

John 3:16
- KJV
- NLT
- NIV
```

---

## 21. Exigences non fonctionnelles

### 21.1. Performance

Les exigences de performance sont **chiffrées et mesurables** (cibles sur la configuration recommandée du §21.10, percentile p95 sauf mention contraire) :

| Réf. | Exigence | Cible |
|---|---|---|
| REQ-NFR-PERF-001 | Recherche par référence (ex. `Jean 3:16`) — du clavier au résultat affiché | < 50 ms |
| REQ-NFR-PERF-002 | Recherche plein texte (FTS5) sur l'ensemble des versions actives | < 300 ms |
| REQ-NFR-PERF-003 | Envoi d'un contenu vers la fenêtre de projection (aperçu → écran) | < 100 ms |
| REQ-NFR-PERF-004 | Bascule écran noir / écran vide | < 80 ms (perçu instantané) |
| REQ-NFR-PERF-005 | Lecture vidéo 1080p à 30 fps sans saccade ni perte d'image | 0 image perdue |
| REQ-NFR-PERF-006 | Latence audio « fin de phrase prononcée → suggestion affichée » (IA cloud) | < 2 s |
| REQ-NFR-PERF-007 | Mise à jour des résultats de sondage à l'écran après réception d'un vote | < 500 ms |
| REQ-NFR-PERF-008 | Démarrage à froid de l'application jusqu'à interface utilisable | < 5 s |
| REQ-NFR-PERF-009 | Empreinte mémoire au repos (hors lecture vidéo/IA) | < 600 Mo |

Intentions qualitatives associées : la projection doit rester fluide en continu sur une session de plusieurs heures, sans dégradation progressive (pas de fuite mémoire), et les actions principales de l'opérateur doivent rester réactives même pendant une transcription audio ou une génération d'image en arrière-plan.

### 21.2. Fiabilité

- Les fonctions principales doivent fonctionner sans internet.
- Une panne de l'IA audio ne doit pas bloquer la projection manuelle.
- Une erreur de média ne doit pas bloquer toute l'application.
- Les données doivent être sauvegardables.
- L'application doit redémarrer proprement après une fermeture inattendue.

### 21.3. Ergonomie

- L'interface doit être simple pour une équipe non spécialisée.
- Les actions principales doivent être accessibles rapidement.
- Les boutons importants doivent être visibles.
- Les raccourcis clavier doivent être prévus.
- L'opérateur doit toujours voir un aperçu avant projection.

### 21.4. Sécurité

- Les clés API ne doivent pas être exposées dans l'interface.
- Les fichiers médias doivent être stockés dans un emplacement contrôlé.
- Les sauvegardes doivent être protégées si elles contiennent des données sensibles.
- L'application doit limiter les accès inutiles au système.

### 21.5. Confidentialité audio

Si un service cloud est utilisé pour la transcription :

- l'administrateur doit en être informé ;
- l'utilisation doit être activée volontairement ;
- les paramètres de confidentialité doivent être documentés ;
- un mode sans IA cloud doit rester possible.

### 21.6. Confidentialité et validation des images IA

Si un service cloud est utilisé pour la génération d’images :

- l’administrateur doit pouvoir activer ou désactiver cette fonction ;
- les images de référence et logos envoyés au service IA doivent être validés par l’utilisateur ;
- les clés API doivent être protégées ;
- les images générées doivent être enregistrées localement uniquement après validation ;
- aucune image générée ne doit être projetée automatiquement sans contrôle humain.


### 21.7. Confidentialité des sondages

Pour les sondages :

- le mode anonyme doit être proposé par défaut ;
- les réponses nominatives doivent être activées uniquement si nécessaire ;
- les réponses libres doivent être modérées avant projection ;
- les exports doivent être réservés aux utilisateurs autorisés ;
- les données de sondage doivent pouvoir être supprimées après l'événement ;
- le mode local doit être privilégié lorsque la confidentialité est prioritaire.

> **Implémentation alpha.3 :** aucun nom, e-mail, téléphone ni adresse IP n’est
> écrit dans les résultats. Un identifiant aléatoire est placé dans un cookie
> `HttpOnly` et conservé uniquement en mémoire pendant la session pour limiter
> le double vote. L’archive JSON ne contient que la question, les totaux, les
> dates et le marqueur `anonymous`; elle est supprimable depuis la régie.

### 21.8. Accessibilité et lisibilité de projection

- contraste du texte projeté conforme au ratio **WCAG AA** (≥ 4,5:1 pour le texte courant, ≥ 3:1 pour le grand texte) ;
- taille de police projetée réglable et lisible depuis le fond d'une salle ;
- option de contour/ombre ou bandeau semi-opaque derrière le texte pour garantir la lisibilité sur fond image ou vidéo ;
- palette de résultats de sondage compatible daltonisme (ne pas coder l'information uniquement par la couleur — ajouter libellés/pourcentages) ;
- interface opérateur navigable au clavier ; les actions critiques (projeter, écran noir) doivent rester accessibles sans souris.

### 21.9. Robustesse et dégradation gracieuse

- chaque dépendance externe a un mode dégradé documenté (voir matrice ci-dessous) ;
- aucune panne d'un service optionnel (IA audio, IA images, votes en ligne) ne doit empêcher la projection manuelle.

| Service indisponible | Comportement attendu |
|---|---|
| IA audio / transcription cloud | Désactivation des suggestions ; projection manuelle pleinement fonctionnelle. |
| API de génération d'images | Module image en lecture seule (médiathèque locale) ; bouton de génération désactivé avec message. |
| Internet (mode sondage en ligne) | Bascule proposée vers le mode local Wi-Fi ; sinon affichage manuel des résultats. |
| API biblique sous licence | Versions protégées marquées indisponibles ; versions embarquées (domaine public) toujours accessibles. |
| Écran de projection déconnecté | Voir §31.1 (gestion multi-écran) — l'opérateur est alerté, l'application ne se fige pas. |

### 21.10. Configuration matérielle minimale et recommandée

| Élément | Minimum | Recommandé |
|---|---|---|
| OS | Windows 10 64 bits | Windows 11 64 bits |
| CPU | Quad-core récent | 6 cœurs ou plus |
| RAM | 8 Go | 16 Go |
| GPU | Décodage matériel H.264 | GPU dédié pour 1080p/4K et plusieurs sorties |
| Stockage | 2 Go libres + médias | SSD, espace selon médiathèque |
| Affichage | 2 sorties (opérateur + projection) | 3 sorties (+ écran de retour pasteur) |
| Audio | Entrée micro/console pour l'IA audio | Prise console de sonorisation (voir §25.3) |
| Réseau | — | Wi-Fi local stable pour les sondages (voir §30/§25.4) |

### 21.11. Environnements et compatibilité supportés

- **OS cible MVP :** Windows 10/11 64 bits ; macOS et Linux en cibles ultérieures (§23.3) ;
- résolutions de sortie supportées : 1280×720, 1920×1080 (cible), 3840×2160 ; ratios 16:9 prioritaires, 4:3 supporté ;
- gestion des configurations multi-écrans avec facteurs d'échelle (DPI) différents par écran ;
- l'application doit fonctionner **sans privilèges administrateur** après installation.

---

## 22. Raccourcis clavier recommandés

| Action | Raccourci proposé |
|---|---|
| Élément suivant | Flèche droite |
| Élément précédent | Flèche gauche |
| Projeter l'aperçu | Entrée |
| Ouvrir Bible | B |
| Ouvrir Minuteurs | M |
| Accueil assemblée sans texte, avec son fond dédié | H |
| Rechercher Bible | Ctrl+B |
| Rechercher chant | Ctrl+S |
| Ouvrir module sondage | Ctrl+Alt+S |
| Lancer/mettre en pause minuteur | Espace |
| Arrêter média | Échap |

**État de l'implémentation au 2026-10-20 :** cette table conserve les propositions
de raccourcis du cahier des charges ; elle ne vaut pas livraison de chaque ligne.
Les raccourcis B/M ouvrent Bible/Minuteurs sans modifier les sorties ni démarrer
de minuteur ; Écran noir reste disponible dans Projection.
Les actions globales B/M/H/Entrée ignorent les saisies dans `input`, `textarea`,
`select` ou un éditeur `contenteditable`, la composition de texte, les combinaisons
Ctrl/Alt/Meta et les événements déjà consommés par un contrôle. Entrée sur un bouton
ou un lien conserve son action native sans projeter également l'aperçu.
Le bouton rapide et H partagent l'action d'accueil décrite en §9.3.

---

## 23. MVP recommandé

### 23.1. Version 1 — Base solide

> **Périmètre V1 figé le 2026-06-15 (suivi ACT-017).** Principe directeur : un outil de projection **complet, fiable, 100 % hors-ligne, sans dépendance à une API payante ni à de l'infra réseau temps réel**. La **génération d'images par IA** et les **sondages** sont **reportés en V2** (décision ACT-017) ; l'**IA audio** et la **captation/enregistrement** restent en V2/V3.

Fonctionnalités prioritaires :

1. application desktop avec fenêtre opérateur et fenêtre projection ;
2. gestion multi-écrans ;
3. base biblique locale (7 versions du domaine public — §6.5) ;
4. recherche par référence ;
5. recherche par mots-clés (FTS5) ;
6. projection des versets et comparaison de versions ;
7. gestion simple des chants (création, sections, recherche, import OpenLyrics) ;
8. projection des chants ;
9. import d'images et de vidéos ;
10. médiathèque : images, logos, catégories, tags et droits d'utilisation (**sans** génération IA) ;
11. lecture de vidéos ;
12. écran noir et écran vide ;
13. création et lancement d'un déroulé de culte ;
14. choix de la langue d'exploitation français/anglais ;
15. thèmes d'affichage (polices, couleurs, fonds) ;
16. horloge ;
17. compte à rebours (par durée et jusqu'à une heure cible) ;
18. chronomètre ;
19. décompteur de temps de parole ;
20. sauvegarde et restauration des données.

> **Bilan historique du 2026-06-16 (ACT-051→055).** Le socle V1 avait été déclaré
> « fonctionnellement complet » sur les 20 thèmes ci-dessus. Ce bilan recensait
> notamment les tags/droits des médias (`REQ-MED-021`), la comparaison de versions
> (`REQ-BIB-023/024`), l'import/export OpenLyrics (`REQ-SONG-018`), le chrome et les
> paramètres FR/EN (`REQ-I18N-003`), les thèmes et le fond/voile (`REQ-DISP-001/002`).
> Il constitue un état historique, pas une preuve de conformité à toutes les
> exigences détaillées du présent cahier des charges.

**Revue du plan au 2026-10-19 :** le socle de projection V1 est fonctionnel, mais
la **complétude contractuelle n'est pas acquise**. Le lot courant livre et vérifie les
modèles et copies de déroulé complet (`REQ-SVC-006/007`, BL-042), ainsi que les
recherches Bible courtes (`REQ-BIB-009`, BL-045). Ces deux écarts sont clôturés avec
leurs preuves locales. Posters persistants et libellés FR/EN étendus sont aussi vérifiés (ACT-114/115). Restent
la relecture linguistique, les réglages fins d’affichage, le démarrage et
la recette terrain (§32). Ces exigences V1 restent obligatoires ; le bilan
historique ne constitue pas une dérogation. La version `2.0.0-alpha.5` est conservée.

### 23.2. Version 2 — IA audio et interaction

Ajouter :

1. capture audio du pasteur ;
2. transcription en direct ;
3. détection des références bibliques ;
4. recherche par fragment de texte biblique ;
5. suggestions automatiques ;
6. validation manuelle avant projection ;
7. historique des détections ;
8. vote en direct via QR code ;
9. résultats de sondages en temps réel ;
10. export CSV/JSON des réponses ;
11. enregistrement audio du culte depuis la table de mixage (module §36, volet audio) ;
12. **création et gestion des sondages** (déplacé depuis la V1, regroupé avec les votes en direct ci-dessus) ;
13. **module IA de génération, édition et gestion d'images** à partir d'un texte, d'images de référence et d'un logo (module §10, déplacé depuis la V1) ;
14. **Text to Speech** : synthèse locale à partir d'un audio de référence ou cloud via un compte fournisseur, écoute, historique et export (§7.8).

### 23.3. Version 3 — IA avancée et recherche intelligente

Cibles V3 historiques, avec état d'avancement précisé au 2026-10-19 :

1. recherche approximative améliorée ;
2. recherche sémantique par embeddings ;
3. édition avancée d'images par IA ;
4. génération de variantes visuelles à partir de modèles sauvegardés ;
5. recherche bilingue avancée ;
6. mode offline de transcription ;
7. écran de retour pasteur — **livré par anticipation dans le socle actuel**
   (fenêtre dédiée, affectation de sortie et accueil pasteur distinct) ; la recette
   sur les écrans physiques du lieu reste à planifier et à consigner ;
8. télécommande mobile ;
9. synchronisation cloud optionnelle (backend **Spring Boot / Java**, voir §17.1) ;
10. import/export avancé ;
11. intégration OBS optionnelle ;
12. captation vidéo multi-caméra via clients mobiles, réalisation/sélection de caméra en direct et enregistrement multipiste (module §36, volet vidéo) ;
13. diffusion live sortante optionnelle (RTMP vers YouTube/Facebook).

---

## 24. Critères d'acceptation

### 24.1. Bible

La fonctionnalité Bible sera validée si :

- l'utilisateur peut choisir une version biblique ;
- l'utilisateur peut rechercher Jean 3:16 ;
- l'utilisateur peut rechercher un mot-clé ;
- l'utilisateur peut projeter un verset ;
- l'utilisateur peut changer de version ;
- l'utilisateur peut rechercher dans plusieurs versions.

### 24.2. IA audio et synthèse vocale

La fonctionnalité IA audio sera validée si :

- l'application capte l'audio ;
- l'audio est transcrit ;
- une référence comme Jean 3:16 est détectée ;
- une phrase comme Dieu a tant aimé propose Jean 3:16 ;
- une phrase comme L'Éternel est mon berger propose Psaume 23:1 ;
- une phrase ambiguë comme ne crains point propose plusieurs résultats ;
- l'opérateur doit valider avant projection ;
- le fournisseur local fonctionne sans clé API et ElevenLabs reste optionnel ;
- un texte peut être synthétisé, écouté, retrouvé dans l'historique et exporté ;
- un modèle vocal importé reste local et son utilisation exige la confirmation explicite des droits.

### 24.3. Chants

La fonctionnalité chants sera validée si :

- l'utilisateur peut créer un chant ;
- l'utilisateur peut découper un chant en sections ;
- l'utilisateur peut rechercher un chant ;
- l'utilisateur peut projeter une section ;
- l'utilisateur peut passer au couplet ou refrain suivant.

Cas de non-régression précisés au 2026-10-19 : l'exemple de §8.2 donne deux sections,
avant et après enregistrement/réédition ; la liste à puces reste entière en aperçu
et en projection. Un ancien chant stocké en une section à deux paragraphes affiche
deux sections dès son ouverture, sans écriture en base à cette étape. Un échec de
sauvegarde conserve les modifications saisies.

### 24.4. Médias et images intelligentes

La fonctionnalité médias et images intelligentes sera validée si :

- l'utilisateur peut importer une image ;
- l'utilisateur peut projeter une image ;
- l'utilisateur peut importer une vidéo ;
- l'utilisateur peut lire une vidéo ;
- l'utilisateur peut mettre une vidéo en pause ;
- l'utilisateur peut afficher un écran noir ;
- l'utilisateur peut importer un logo ;
- l'utilisateur peut saisir une description de visuel à créer ;
- l'utilisateur peut ajouter une image de référence ;
- l'utilisateur peut demander la génération d'une image par IA ;
- l'application propose une ou plusieurs variantes générées ;
- l'utilisateur peut ajuster le texte, le logo ou le recadrage avant sauvegarde ;
- l'utilisateur peut sauvegarder le visuel généré dans la médiathèque ;
- l'utilisateur peut utiliser le visuel généré comme fond de verset, de chant, d'annonce ou de compte à rebours ;
- l'historique du prompt, des sources et des droits peut être conservé.


### 24.5. Sondages

La fonctionnalité sondage sera validée si :

- l'utilisateur peut créer un sondage ;
- l'utilisateur peut choisir le type de question ;
- l'utilisateur peut ajouter des options de réponse ;
- l'utilisateur peut lancer et clôturer le sondage ;
- les participants peuvent répondre via QR code ou lien ;
- l'application affiche le nombre de réponses ;
- l'opérateur peut afficher ou masquer les résultats ;
- les résultats peuvent être projetés ;
- les réponses libres peuvent être modérées ;
- les résultats peuvent être exportés.

### 24.6. Langues

La fonctionnalité langue sera validée si :

- l'utilisateur peut choisir français ou anglais au premier lancement ;
- l'utilisateur peut changer la langue dans les paramètres ;
- les menus et boutons changent selon la langue ;
- la langue choisie reste après redémarrage ;
- l'utilisateur peut utiliser une Bible anglaise avec une interface française ;
- l'utilisateur peut utiliser une Bible française avec une interface anglaise.

### 24.7. Horloge et décompteurs

La fonctionnalité temps sera validée si :

- l'utilisateur peut afficher une horloge ;
- l'utilisateur peut lancer un compte à rebours ;
- l'utilisateur peut lancer un compte à rebours jusqu'à une heure précise ;
- l'utilisateur peut utiliser un chronomètre ;
- l'utilisateur peut créer un décompteur de temps de parole ;
- l'utilisateur peut projeter ou masquer ces éléments.

### 24.8. Déroulé du culte

La fonctionnalité déroulé sera validée si (couvre `REQ-SVC-001` à `REQ-SVC-009`) :

- l'utilisateur peut créer un déroulé de culte ;
- l'utilisateur peut y ajouter des éléments de types variés (verset, chant, image, vidéo, annonce, sondage, minuteur, écran noir…) ;
- l'utilisateur peut réorganiser les éléments par glisser-déposer ;
- l'utilisateur peut supprimer un élément ;
- l'utilisateur peut dupliquer un déroulé et l'enregistrer comme modèle réutilisable ;
- l'utilisateur peut lancer la projection directement depuis le déroulé et passer d'un élément au suivant ;
- l'élément en cours de projection est clairement indiqué dans l'interface opérateur.

Vérifier également qu'une sélection ou un aperçu différent n'altère pas le direct,
que le clavier permet de naviguer/réordonner sans projection implicite et qu'une
sauvegarde échouée conserve la liste précédente. Ces contrôles ne valident pas à
eux seuls l'ensemble des critères de programme et de modèles réutilisables ci-dessus.
Vérifier également qu'un modèle produit un nouveau programme sans écrasement,
que deux créations et la copie complète restent indépendantes après modification,
et que leurs contenus, fonds/voiles, durées et noms/compteurs sont retrouvés après
relance, avec le dernier programme choisi toujours courant. Créer ou choisir un
programme ne doit pas déclencher une projection implicite.

---

## 25. Risques et points d'attention

### 25.1. Droits d'auteur

Les versions bibliques modernes et les paroles de chants peuvent être protégées.

L'application devra prévoir un mécanisme clair pour :

- enregistrer les informations de licence ;
- empêcher l'intégration non autorisée ;
- permettre l'import par l'utilisateur lorsque celui-ci dispose des droits ;
- afficher les mentions de copyright si nécessaire ;
- contrôler les droits d'utilisation des images, logos, prompts et références visuelles avant projection ou diffusion publique ;
- conserver les informations liées aux contenus générés par IA.

### 25.2. Génération d'images par IA

La génération d'images par IA devra être encadrée.

Points d'attention :

- vérifier les droits sur les logos et images de référence ;
- éviter d'utiliser des visuels non autorisés ;
- valider humainement les résultats avant diffusion ;
- contrôler la lisibilité du texte généré ;
- vérifier que le logo n'est pas déformé ;
- conserver les prompts et les sources ;
- surveiller les coûts liés aux générations IA ;
- prévoir un mode manuel si le service IA est indisponible.

### 25.3. Qualité audio

La détection IA dépendra de :

- la qualité du micro ;
- le bruit de salle ;
- la musique de fond ;
- les accents ;
- la distance avec la source audio ;
- la connexion internet si une IA cloud est utilisée.

Il est recommandé de capter l'audio depuis la console de sonorisation plutôt que depuis un micro d'ambiance.


### 25.4. Sondages et données des participants

Le module sondage devra être encadré pour éviter les problèmes de confidentialité et de diffusion involontaire.

Points d'attention :

- éviter d'afficher automatiquement des réponses libres non modérées ;
- ne pas collecter de données personnelles sans besoin réel ;
- informer les participants si les réponses ne sont pas anonymes ;
- prévoir un mode local lorsque l'église souhaite garder les données en interne ;
- tester le réseau Wi-Fi avant un événement avec beaucoup de participants ;
- prévoir une solution de secours si les téléphones ne peuvent pas se connecter.

### 25.5. Projection en direct

Comme l'application sera utilisée en direct, la stabilité doit être prioritaire.

Règles recommandées :

- toujours garder un mode manuel ;
- éviter la projection automatique par IA ;
- permettre l'écran noir immédiatement ;
- sauvegarder régulièrement ;
- tester les médias avant le culte.

---

## 26. Résumé des choix techniques finaux

```text
Application : Desktop
Framework desktop : Electron
Frontend : React + TypeScript
Build : Vite
Base locale : SQLite via node:sqlite (intégré, aucune compilation native)
Recherche texte : SQLite FTS5 (inclus dans node:sqlite)
Langues interface : i18next / react-i18next
Bible : architecture multi-version français + anglais
Audio IA : transcription temps réel cloud pour V2
Audio offline futur : Whisper local ou Vosk
Recherche biblique intelligente : FTS5 + fuzzy search + embeddings en V3
Images IA : génération/édition d'images + logos + prompts + bibliothèque locale
Sondages : QR code + mini-serveur Node.js intégré + HTTP/SSE (cloud optionnel futur)
Médias : HTML5 + FFmpeg optionnel
Chants : OpenLyrics + CSV + JSON
Packaging : electron-builder
OS MVP : Windows
OS futurs : macOS, Linux
Langage de développement : TypeScript (desktop figé — décision §17.1)
Backend cloud futur (optionnel) : Spring Boot / Java (§23.3)
```

---

## 27. Références techniques utiles

Ces références sont à consulter au moment du développement pour vérifier les détails techniques et les conditions d'utilisation :

- OpenAI Realtime Transcription : https://developers.openai.com/api/docs/guides/realtime-transcription
- OpenAI Realtime API : https://developers.openai.com/api/docs/guides/realtime
- SQLite FTS5 : https://sqlite.org/fts5.html
- Electron : https://electronjs.org/docs/latest
- React : https://react.dev/
- Vite : https://vite.dev/
- i18next : https://www.i18next.com/
- react-i18next : https://react.i18next.com/
- FFmpeg : https://ffmpeg.org/
- OpenLyrics : https://docs.openlyrics.org/
- OpenLP Bible import : https://manual.openlp.org/bibles.html
- electron-builder : https://www.electron.build/
- scripture.api.bible (agrégateur d'API bibliques) : https://scripture.api.bible/
- sqlite-vec (recherche vectorielle dans SQLite) : https://github.com/asg017/sqlite-vec
- RGPD / CNIL : https://www.cnil.fr/
- WCAG 2.1 (accessibilité) : https://www.w3.org/TR/WCAG21/
- WASAPI loopback (capture audio Windows) : https://learn.microsoft.com/windows/win32/coreaudio/loopback-recording
- WebRTC (captation/transport vidéo navigateur) : https://webrtc.org/
- MediaDevices.getUserMedia (capture caméra web) : https://developer.mozilla.org/docs/Web/API/MediaDevices/getUserMedia
- MediaRecorder API (enregistrement local navigateur) : https://developer.mozilla.org/docs/Web/API/MediaRecorder
- RTMP / diffusion live (évolution) : https://obsproject.com/

---

## 28. Matrice des rôles et permissions

Le document décrit trois profils (administrateur, opérateur, pasteur). Cette matrice formalise les droits par fonctionnalité. Un quatrième rôle `viewer` (lecture seule, ex. écran de retour) est ajouté. Implémentation : voir table `users` (§19.15).

| Domaine / Action | Administrateur | Opérateur | Pasteur | Viewer |
|---|:--:|:--:|:--:|:--:|
| Configurer l'application, paramètres, clés API | ✅ | ❌ | ❌ | ❌ |
| Gérer versions bibliques et langues | ✅ | ❌ | ❌ | ❌ |
| Importer/éditer chants et médias | ✅ | ✅ (édition) | ❌ | ❌ |
| Rechercher et projeter (Bible, chants, médias) | ✅ | ✅ | ❌ | ❌ |
| Générer/éditer des images par IA | ✅ | ✅ | ❌ | ❌ |
| Valider un visuel IA avant diffusion | ✅ | ✅ | ❌ | ❌ |
| Créer/lancer/clôturer un sondage | ✅ | ✅ | ❌ | ❌ |
| Modérer les réponses libres | ✅ | ✅ | ❌ | ❌ |
| Exporter les résultats de sondage | ✅ | ✅ (si autorisé) | ❌ | ❌ |
| Recevoir les suggestions IA audio | ✅ | ✅ | 👁️ (info) | ❌ |
| Gérer/lancer le déroulé du culte | ✅ | ✅ | ❌ | ❌ |
| Lancer/arrêter une captation et un enregistrement (§36) | ✅ | ✅ | ❌ | ❌ |
| Accéder aux enregistrements et les exporter | ✅ | ✅ (si autorisé) | ❌ | ❌ |
| Voir l'écran de retour (temps, verset en cours) | ✅ | ✅ | ✅ | ✅ |
| Sauvegarder / restaurer les données | ✅ | ❌ | ❌ | ❌ |
| Gérer les utilisateurs et rôles | ✅ | ❌ | ❌ | ❌ |
| Supprimer définitivement des données (RGPD) | ✅ | ❌ | ❌ | ❌ |

> Pour le **MVP mono-poste**, un profil unique « opérateur/admin » peut suffire ; la matrice prépare le multi-utilisateur et borne les actions sensibles (clés API, suppression, exports).

---

## 29. Conformité RGPD et protection des données

Les modules **sondages** (réponses des participants) et **IA audio** (captation de la voix du pasteur) traitent des données potentiellement personnelles. Le projet doit être conforme au RGPD et aux recommandations CNIL.

### 29.1. Inventaire des données personnelles traitées

| Donnée | Source | Sensibilité | Base légale recommandée |
|---|---|---|---|
| Réponses de sondage anonymes | Participants | Faible | Intérêt légitime |
| Réponses nominatives / réponses libres | Participants | Moyenne à élevée | Consentement explicite |
| Identifiant technique du participant (cookie/empreinte) | Appareil du participant | Faible | Intérêt légitime (anti-double-vote) |
| Voix du pasteur captée | Micro/console | Moyenne | Consentement de la personne enregistrée |
| Transcriptions audio | Module IA | Moyenne | Consentement ; minimisation |
| Enregistrement audio/vidéo du culte (voix et image de l'assemblée) | Module captation (§36) | Élevée | Information + signalétique « événement enregistré » ; consentement / droit à l'image |
| Comptes utilisateurs (opérateurs) | Équipe technique | Faible | Exécution / intérêt légitime |

### 29.2. Principes à respecter

- **Minimisation** : ne collecter que le strict nécessaire ; sondage **anonyme par défaut** (§12.9).
- **Consentement** : information claire et consentement explicite avant toute collecte nominative ou tout envoi de voix/transcription à un service cloud.
- **Transparence** : afficher une mention « réponses anonymes / non anonymes » sur la page de vote ; documenter les sous-traitants (OpenAI ou autre) dans une politique de confidentialité.
- **Durée de conservation** : définir une rétention par défaut (ex. suppression des réponses brutes après l'événement, conservation des seuls résultats agrégés) ; purge automatique configurable.
- **Droits des personnes** : possibilité de supprimer les données d'un sondage (§12.9) ; pas de profilage individuel.
- **Sous-traitance hors UE** : si transcription/génération via un fournisseur hors UE, vérifier le cadre de transfert (clauses contractuelles types) et le rendre **désactivable** (mode 100 % local prioritaire — §21.9).
- **Sécurité** : voir §21.4 (clés API, stockage contrôlé, sauvegardes protégées).

### 29.3. Exigences

- REQ-NFR-RGPD-001 : le mode anonyme est activé par défaut pour tout nouveau sondage.
- REQ-NFR-RGPD-002 : aucune voix ni transcription n'est envoyée à un service cloud sans activation explicite par l'administrateur.
- REQ-NFR-RGPD-003 : l'administrateur peut purger les données d'un événement (réponses, transcriptions) après coup.
- REQ-NFR-RGPD-004 : une politique de confidentialité et la liste des sous-traitants sont accessibles depuis l'application.

---

## 30. Architecture de capture et de transcription audio temps réel

Cette section détaille le point technique le plus risqué du projet (module §7), insuffisamment spécifié jusqu'ici.

### 30.1. Capture audio

- **Source recommandée :** sortie auxiliaire de la **console de sonorisation** (voix isolée, peu de bruit de salle) plutôt qu'un micro d'ambiance (§25.3).
- **Capture système sous Windows :** utiliser **WASAPI** (capture du périphérique d'entrée sélectionné, ou *loopback* d'une sortie). Sélecteur de périphérique audio dans les paramètres.
- **Pré-traitement :** ré-échantillonnage à 16 kHz mono ; détection d'activité vocale (**VAD**) pour ne transcrire que la parole et réduire les coûts ; segmentation en fenêtres glissantes (ex. 2–5 s avec recouvrement) pour la suggestion au fil de l'eau.

### 30.2. Chaîne de traitement et budget de latence

```text
Console/micro
→ capture WASAPI (16 kHz mono)
→ VAD (segments de parole)
→ transcription temps réel (streaming WebSocket vers l'API, ex. OpenAI Realtime)
→ texte partiel + texte final
→ normalisation (§20.1) + détection référence/fragment
→ recherche SQLite (FTS5 + fuzzy)
→ suggestions classées affichées à l'opérateur
→ validation humaine → projection
```

Budget de latence cible (REQ-NFR-PERF-006) : **< 2 s** entre la fin d'une phrase et l'affichage de la suggestion. Répartition indicative : capture/VAD < 200 ms, transcription < 1 s, détection + recherche < 300 ms, rendu UI < 200 ms.

### 30.3. Robustesse et coûts

- **Reconnexion automatique** du flux en cas de coupure réseau, sans figer l'interface.
- **Bornage des coûts** : compteur de minutes transcrites, plafond configurable, alerte ; la VAD évite de transcrire les silences et la musique.
- **Mode dégradé** : si l'API est indisponible, désactiver les suggestions et conserver la projection manuelle (§21.9).
- **Mode offline futur (V3)** : Whisper local ou Vosk, sélectionnable, sans envoi cloud.
- **Confidentialité** : conforme §21.5 et §29 (activation explicite, possibilité de tout traiter en local).

---

## 31. Exploitation : multi-écran, mises à jour, signature de code et observabilité

### 31.1. Gestion multi-écran robuste

- détection dynamique des écrans connectés ; assignation explicite « fenêtre de projection → écran X », « écran de retour → écran Y » mémorisée dans les paramètres ;
- comportement défini en cas de **déconnexion d'un écran en plein direct** : l'application ne se fige pas, alerte l'opérateur, et permet de réassigner la sortie ou de basculer la projection sur un autre écran ;
- gestion des écrans à facteurs d'échelle (DPI) différents (§21.11) ;
- mode « plein écran sans bordure » sur l'écran de projection, jamais d'élément d'interface opérateur visible côté assemblée.

### 31.2. Mises à jour et signature de code

- **Mise à jour automatique** via `electron-updater` (canaux stable/bêta) ;
- **Signature de code obligatoire** : certificat Authenticode (Windows) et notarisation (macOS) pour éviter les alertes SmartScreen/Gatekeeper — à prévoir dans le budget et le processus de release ;
- migrations de base de données exécutées et vérifiées au démarrage après mise à jour (§16, §19.19), avec sauvegarde préalable automatique.

### 31.3. Journalisation et remontée d'incidents

- **logs applicatifs** horodatés (niveau configurable) stockés localement et consultables, essentiels pour l'analyse post-incident après un direct ;
- **rapport de plantage** optionnel (anonymisé, désactivable) ;
- journal d'événements de projection (qui a projeté quoi, quand) via `projection_history` (§19.17).

### 31.4. Sauvegarde et reprise

- sauvegarde complète manuelle et automatique planifiable (§16) ; emplacement configurable ;
- reprise propre après fermeture inattendue (§21.2) : restauration du dernier déroulé en cours et de l'état de projection.

---

## 32. Stratégie de tests et de recette

Les critères d'acceptation (§24) définissent le « quoi » ; cette section définit le « comment » vérifier.

### 32.1. Niveaux de tests

| Niveau | Portée | Outils suggérés |
|---|---|---|
| Unitaires | Parsing de référence biblique, normalisation (§20.1), logique minuteurs, scoring | Vitest / Jest |
| Intégration | Recherche FTS5, accès SQLite, import Bible/chants, serveur de votes | Vitest + `node:sqlite` |
| E2E | Parcours opérateur (rechercher → projeter), multi-fenêtres, sondage de bout en bout | Playwright (Electron) |
| Performance | Cibles §21.1 (latence recherche, projection, audio) | Bancs de mesure dédiés |
| Charge réseau | Sondages avec N participants simultanés (Wi-Fi) | k6 / script de charge WebSocket |
| Accessibilité | Contraste, navigation clavier (§21.8) | axe-core + revue manuelle |
| UAT / recette | Validation par une équipe d'église en conditions réelles | Cahier de recette |

### 32.2. Jeux de tests spécifiques au métier

- **Parsing de référence** : batterie de cas FR/EN incluant abréviations, livres numérotés (`1 Jean`), formes orales (« Jean chapitre trois verset seize »), plages (`Matthieu 5:1-12`).
- **IA audio** : corpus audio de référence (versets explicites, fragments, cas ambigus comme « ne crains point ») pour mesurer le taux de bonne suggestion.
- **Robustesse live** : tests de coupure (réseau, écran, API) validant la dégradation gracieuse (§21.9).

**Couverture des corrections de régie documentée au 2026-10-19 :** les suites
`test/songText.test.ts`, `test/ChantsScreen.test.tsx`, `test/MediasScreen.test.tsx`,
`test/DerouleScreen.test.tsx`, `test/keyboard.test.ts` et
`test/ProjectionScreenBackground.test.tsx` couvrent les règles et interactions
décrites en §8, §9, §14 et §22. Le parcours Electron et les scénarios visuels
complètent ces contrôles pour l'affichage des deux strophes et l'accueil.
Consulter [SUIVI_ACTIONS.md](../SUIVI_ACTIONS.md) pour les résultats datés des campagnes ; la présente
mise à jour documentaire ne lance pas de nouveaux tests et ne constitue pas une
recette terrain. Le poste cible, le projecteur, le retour pasteur et les médias
réels doivent encore être qualifiés avant un événement.

### 32.3. Checklist avant événement (pré-vol)

```text
□ Médias du déroulé testés (lecture vidéo, images)
□ Écrans détectés et assignés ; plein écran vérifié
□ Recherche biblique et projection testées
□ Chant à deux blocs vérifié : deux strophes, liste à puces entière, réédition correcte
□ Fond d'accueil distinct vérifié par bouton, H et commande de l'écran Projection
□ Saisie dans les champs et navigation au clavier sans projection involontaire
□ Sondage de test : QR code scanné, vote reçu, résultat projeté
□ (si IA audio) niveau d'entrée console OK, suggestion de test obtenue
□ Sauvegarde récente effectuée
□ Mode écran noir immédiat vérifié
```

---

## 33. Analyse concurrentielle et positionnement

Plusieurs logiciels de projection d'église existent. Les connaître permet de se positionner et, le cas échéant, de réutiliser des briques open source.

| Logiciel | Modèle | Forces | Limites pertinentes pour nous |
|---|---|---|---|
| **OpenLP** | Open source (gratuit) | Mature, Bibles, chants, import OpenLyrics, multi-écran | Pas d'IA audio ni de génération d'images ; UI vieillissante |
| **FreeShow** | Open source (gratuit) | Moderne (Svelte/Electron), stage display, télécommande | Pas d'IA audio ni de sondages intégrés |
| **ProPresenter** | Propriétaire (payant) | Référence du marché, rendu, stage display avancé | Coûteux, pas d'IA audio biblique, anglophone |
| **EasyWorship** | Propriétaire (payant) | Simple, populaire | Windows, payant, pas d'IA |
| **Quelea** | Open source (Java) | Bibles, chants, multi-écran | Communauté réduite |
| **VideoPsalm** | Gratuit | Léger, multi-versions bibliques FR | Fonctionnalités médias/IA limitées |

### 33.1. Différenciation d'ImpactParoleLive

Les éléments différenciants — **aucun** concurrent ne les combine — sont :

1. **IA audio en direct** : suggestion de versets à partir de la parole du pasteur (référence explicite **et** fragment paraphrasé), avec validation opérateur.
2. **Génération d'images par IA** intégrée au flux de projection (fonds de versets/chants/annonces, charte d'église, logos).
3. **Sondages interactifs** projetables, mode local sans internet.
4. **Bilingue FR/EN** natif (interface ↔ Bible ↔ audio découplés).

### 33.2. Réutilisation possible

- Format **OpenLyrics** (déjà prévu, §8.4) : assure l'interopérabilité avec OpenLP/FreeShow.
- Étudier FreeShow (licence open source) comme **référence d'ergonomie** (stage display, télécommande) pour le module §3.3/§4.3.
- Ne pas réinventer l'import biblique : s'appuyer sur les formats OSIS/Zefania (§16) et les pratiques OpenLP.

---

## 34. Identification et traçabilité des exigences

### 34.1. Convention d'identification

À partir de la v1.4, chaque exigence vérifiable reçoit un identifiant stable :

```text
REQ-<MODULE>-<NNN>
```

| Préfixe module | Domaine |
|---|---|
| REQ-BIB | Projection biblique (§5, §6, §20) |
| REQ-AUD | IA audio (§7, §30) |
| REQ-TTS | Synthèse vocale Text to Speech (§7.8) |
| REQ-SONG | Chants (§8) |
| REQ-MED | Médias images/vidéos (§9) |
| REQ-IMG | Génération d'images IA (§10) |
| REQ-TIME | Horloge et minuteurs (§11) |
| REQ-POLL | Sondages (§12) |
| REQ-I18N | Langues (§13) |
| REQ-SVC | Déroulé du culte (§14) |
| REQ-DISP | Personnalisation de l'affichage — fond d'image, emphase (§15) |
| REQ-SCR | Sorties de projection — sélection et multi-écran (§4.4) |
| REQ-REC | Captation et enregistrement audio/vidéo (§36) |
| REQ-NFR | Exigences non fonctionnelles (§21, §29, §31) |

> Les sections fonctionnelles §5 à §14 sont **entièrement annotées** avec ces identifiants depuis la v1.4. Les exigences non fonctionnelles chiffrées (§21.1) et RGPD (§29.3) sont également identifiées.

### 34.2. Matrice de traçabilité (niveau module)

Relie chaque module à sa plage d'identifiants, sa version MVP cible et son critère d'acceptation.

| Module | Préfixe | Plage d'identifiants | Version MVP (§23) | Critère d'acceptation (§24) |
|---|---|---|---|---|
| Projection biblique | REQ-BIB | REQ-BIB-001 → 042 (§5, §6) | V1 | §24.1 |
| IA audio | REQ-AUD | REQ-AUD-001 → 022 (§7) | V2 (offline V3) | §24.2 |
| Synthèse vocale | REQ-TTS | REQ-TTS-001 → 010 (§7.8) | V2 | §24.2 |
| Chants | REQ-SONG | REQ-SONG-001 → 022 (§8) | V1 | §24.3 |
| Médias | REQ-MED | REQ-MED-001 → 022 (§9) | V1 | §24.4 |
| Images IA | REQ-IMG | REQ-IMG-001 → 047 (§10) | **V2** (édition avancée V3) | §24.4 |
| Horloge & minuteurs | REQ-TIME | REQ-TIME-001 → 031 (§11) | V1 | §24.7 |
| Sondages | REQ-POLL | REQ-POLL-001 → 067 (§12) | **V2** (création + vote live) | §24.5 |
| Langues | REQ-I18N | REQ-I18N-001 → 005 (§13) | V1 | §24.6 |
| Déroulé du culte | REQ-SVC | REQ-SVC-001 → 009 (§14) | V1 | §24.8 |
| Affichage (fond image, emphase, auto-ajustement, pagination) | REQ-DISP | REQ-DISP-001 → 006 (§15.1) | V1 | §15.1 |
| Sorties de projection (multi-écran) | REQ-SCR | REQ-SCR-001 → 005 (§4.4) | V1 (miroir) → V2 (contenu indépendant) | §4.4 |
| Captation & enregistrement | REQ-REC | REQ-REC-001 → 043 (§36) | V2 (audio) → V3 (vidéo multi-caméra) | §36.9 |
| Performance / NFR | REQ-NFR-PERF | REQ-NFR-PERF-001 → 009 (§21.1) | V1 | §21.1 (cibles chiffrées) |
| RGPD / confidentialité | REQ-NFR-RGPD | REQ-NFR-RGPD-001 → 004 (§29.3) | V1 | §29.3 |

> **Inventaire vérifié au 2026-10-19 (ACT-112) : 344 identifiants uniques**, dont
> **331 fonctionnels et 13 NFR** ; zéro doublon de définition et aucune lacune
> dans les plages de cette matrice. Les écrans rapides §9.3 deviennent
> `REQ-MED-022` ; `REQ-MED-019` reste l'import/aperçu §9.2. La méthode, les comptes
> par module et la correspondance sont dans [l'inventaire](livrables/10-inventaire-exigences.md).
> Ce total décrit le référentiel, pas le nombre de fonctions livrées. Granularité
> cible : un identifiant par exigence atomique vérifiable ; les exemples, formats
> et types restent rattachés à l'énoncé directeur qui les introduit.

---

## 35. Glossaire

| Terme | Définition |
|---|---|
| **Opérateur** | Membre de l'équipe technique qui prépare et contrôle la projection. |
| **Fenêtre de projection** | Sortie vidéo destinée à l'assemblée (vidéoprojecteur, écran LED, HDMI). |
| **Écran de retour** | Sortie optionnelle destinée au pasteur/intervenant (temps, verset en cours). Équivalent du *stage display*. |
| **Déroulé du culte** | Programme ordonné d'éléments à projeter (chants, versets, annonces, sondages…). |
| **MVP** | *Minimum Viable Product* — première version livrable couvrant le périmètre essentiel (§23.1). |
| **FTS5** | Module de recherche plein texte de SQLite (§19.4). |
| **VAD** | *Voice Activity Detection* — détection de la présence de parole dans un flux audio (§30.1). |
| **WASAPI** | API audio Windows utilisée pour capter l'entrée/sortie son (§30.1). |
| **Embedding** | Représentation vectorielle d'un texte permettant la recherche sémantique (§19.18). |
| **OpenLyrics / OSIS / Zefania** | Formats standard d'échange de chants (OpenLyrics) et de Bibles (OSIS, Zefania) (§16). |
| **Domaine public** | Œuvre non protégée par le droit d'auteur, librement distribuable (§6.4). |
| **RGPD** | Règlement général sur la protection des données (§29). |
| **Stage display** | Affichage de retour scène pour l'intervenant (terme du marché, voir Écran de retour). |
| **Charte graphique** | Ensemble des règles visuelles de l'église (couleurs, polices, logo) (§10.2). |
| **Table de mixage** | Console de sonorisation ; sa sortie (main/aux/record out) fournit l'audio enregistré (§36.2). |
| **WebRTC** | Technologie de capture et de transport audio/vidéo temps réel dans le navigateur (§36.3). |
| **Multipiste** | Enregistrement conservant chaque source (audio console, chaque caméra) sur une piste distincte pour le montage (§36.4). |
| **Réalisation / switch** | Sélection en direct de la caméra active envoyée au programme enregistré (§36.3). |

---

## 36. Module de captation et d'enregistrement audio/vidéo

L'application devra intégrer un module permettant d'**enregistrer le déroulement du culte** à partir de plusieurs sources : l'**audio** issu de la **table de mixage** et la **vidéo** captée par un ou plusieurs **clients mobiles** (smartphones, tablettes) servant de caméras déportées. L'objectif est de produire un enregistrement exploitable pour l'archivage, la rediffusion (replay), la production d'extraits (réseaux sociaux, podcast) et, en évolution, la diffusion en direct.

Ce module réutilise les briques existantes : la chaîne de capture audio du module IA audio (§30), l'infrastructure d'appairage mobile par QR code et le mini-serveur local + WebSocket du module sondage (§12.11), la médiathèque (§9) et le déroulé du culte (§14).

### 36.1. Objectifs du module

Le module devra permettre de :

- **REQ-REC-001** — enregistrer l'audio du culte depuis la sortie de la table de mixage ;
- **REQ-REC-002** — utiliser un ou plusieurs smartphones/tablettes comme caméras vidéo déportées ;
- **REQ-REC-003** — agréger et enregistrer les flux audio et vidéo sur le poste opérateur ;
- **REQ-REC-004** — synchroniser l'audio de la console et les vidéos des caméras mobiles ;
- **REQ-REC-005** — produire un enregistrement exploitable (archive, rediffusion, extraits) ;
- **REQ-REC-006** — enregistrer plusieurs caméras simultanément (multi-caméra / multipiste) ;
- **REQ-REC-007** — sélectionner en direct la caméra active (réalisation) ;
- **REQ-REC-008** — ajouter automatiquement l'enregistrement produit à la médiathèque ;
- **REQ-REC-009** — démarrer et arrêter l'enregistrement depuis le déroulé du culte.

### 36.2. Enregistrement audio via la table de mixage

Ce volet réutilise la chaîne de capture WASAPI définie au §30 (même source console), mais **enregistre le flux complet** au lieu de seulement le transcrire.

- **REQ-REC-010** — choisir le périphérique d'entrée audio (interface audio USB reliée à une sortie de la console : main, aux ou *record out*) ;
- **REQ-REC-011** — choisir le format et la qualité : WAV/PCM (44,1 ou 48 kHz, 16 ou 24 bits) pour la qualité, ou compressé (MP3, AAC, FLAC) pour l'archivage ;
- **REQ-REC-012** — choisir l'enregistrement mono ou stéréo ;
- **REQ-REC-013** — démarrer, mettre en pause, reprendre et arrêter l'enregistrement ;
- **REQ-REC-014** — poser des marqueurs/chapitres pendant l'enregistrement (ex. début de prédication) ;
- **REQ-REC-015** — découper automatiquement l'enregistrement par durée ou par élément du déroulé ;
- **REQ-REC-016** — afficher un VU-mètre et détecter la saturation (écrêtage) et le silence prolongé ;
- **REQ-REC-017** — assurer un enregistrement continu fiable de plusieurs heures ;
- **REQ-REC-018** — nommer automatiquement le fichier (date, titre du culte).

### 36.3. Captation vidéo via clients mobiles

L'équipe utilise des smartphones/tablettes comme caméras. Pour éviter toute installation, l'approche recommandée est une **application web** (navigateur) plutôt qu'une application à installer.

- **REQ-REC-019** — permettre à un appareil mobile de rejoindre la session de captation via QR code ou code d'appairage, sans installation lourde (web app navigateur recommandée) ;
- **REQ-REC-020** — capter la vidéo via le navigateur du mobile (`getUserMedia` / WebRTC) ;
- **REQ-REC-021** — supporter deux modes de transport : **streaming temps réel** vers le poste opérateur (WebRTC) et **enregistrement local** sur l'appareil (`MediaRecorder`) puis téléversement (meilleure qualité, robuste au Wi-Fi faible) ;
- **REQ-REC-022** — connecter plusieurs caméras mobiles simultanément, chacune identifiée par un nom et un rôle/position (scène, salle, chœur…) ;
- **REQ-REC-023** — afficher à l'opérateur les vignettes/aperçus de chaque caméra connectée ;
- **REQ-REC-024** — régler la résolution et le débit selon la qualité du réseau (adaptation automatique) ;
- **REQ-REC-025** — afficher l'état de chaque mobile (batterie, qualité réseau, connecté/en enregistrement) ;
- **REQ-REC-026** — commander à distance le démarrage et l'arrêt de la caméra mobile depuis le poste opérateur ;
- **REQ-REC-027** — choisir d'enregistrer toutes les caméras (multipiste) ou seulement le programme réalisé (caméra active).

### 36.4. Synchronisation et fichiers produits

- **REQ-REC-028** — horodater les flux sur une horloge commune pour permettre l'alignement audio/vidéo ;
- **REQ-REC-029** — gérer la latence réseau et la dérive (*drift*) entre les sources ;
- **REQ-REC-030** — utiliser l'audio de la console comme **piste de référence** pour le montage (qualité), et non le micro du téléphone ;
- **REQ-REC-031** — produire soit des **pistes séparées** (projet multipiste pour montage ultérieur), soit un **fichier « programme »** mixé (caméra active + audio console) ;
- **REQ-REC-032** — exporter la vidéo en MP4 (H.264 ou H.265), en 720p ou 1080p, via FFmpeg (mux/transcodage) ;
- **REQ-REC-033** — conserver un fichier projet décrivant les pistes et leurs décalages de synchronisation (voir `recording_tracks.sync_offset_ms`, §19.23).

### 36.5. Intégration avec les autres modules

- **REQ-REC-034** — réutiliser l'enregistrement produit dans la médiathèque (projection d'extraits, rediffusion) ;
- **REQ-REC-035** — ajouter un élément « Enregistrement » au déroulé du culte, avec démarrage et arrêt automatiques (complète `REQ-SVC-009`) ;
- **REQ-REC-036** — préparer l'export d'extraits (clips réseaux sociaux, piste audio pour podcast).

> **Évolution (V3) :** diffusion live sortante (RTMP vers YouTube/Facebook) ou passerelle vers OBS, cohérente avec l'« intégration OBS optionnelle » du §23.3.

### 36.6. Fiabilité, performance et stockage

- **REQ-REC-037** — la coupure réseau d'une caméra mobile ne doit interrompre ni l'enregistrement audio console ni les autres caméras ;
- **REQ-REC-038** — l'enregistrement ne doit pas dégrader la fluidité de la projection (la projection reste prioritaire — voir §21.1) ;
- **REQ-REC-039** — surveiller l'espace disque, estimer la durée enregistrable restante et alerter avant saturation ;
- **REQ-REC-040** — écrire l'enregistrement de manière incrémentale afin de reprendre proprement après incident sans perdre le segment déjà capté (voir §31.4).

### 36.7. Confidentialité, droit à l'image et RGPD

- **REQ-REC-041** — l'enregistrement de l'assemblée (voix et image) constitue une donnée personnelle : prévoir une information claire, une signalétique « événement enregistré/filmé » et le recueil du consentement requis (voir §29) ;
- **REQ-REC-042** — définir une durée de conservation des enregistrements et permettre leur suppression ;
- **REQ-REC-043** — réserver l'accès aux enregistrements et leur export aux utilisateurs autorisés (voir §28).

### 36.8. Choix techniques recommandés

```text
Capture audio        : WASAPI (interface USB sur sortie console) — réutilise §30
Caméras mobiles      : web app navigateur (getUserMedia + WebRTC),
                       appairage QR + mini-serveur Node.js + WebSocket (réutilise §12.11)
Transport vidéo      : WebRTC (temps réel) ou téléversement de fichier (MediaRecorder)
Traitement / mux     : FFmpeg (mux, transcodage, remux multipiste)
Stockage             : dossier média local + métadonnées SQLite (§19.20–19.23)
Évolution            : passerelle RTMP / OBS pour la diffusion live
```

### 36.9. Critères d'acceptation du module

Le module sera considéré comme fonctionnel si :

```text
1.  L'opérateur peut sélectionner la sortie de la console et lancer un enregistrement audio.
2.  L'audio est enregistré sans coupure pendant toute la durée du culte.
3.  Un smartphone peut rejoindre la session via QR code et apparaître comme caméra.
4.  Plusieurs caméras mobiles peuvent être connectées simultanément.
5.  L'opérateur voit l'aperçu de chaque caméra et peut sélectionner la caméra active.
6.  Les flux vidéo sont enregistrés et synchronisés avec l'audio de la console.
7.  La coupure d'une caméra n'interrompt pas l'enregistrement audio ni les autres caméras.
8.  L'enregistrement final est disponible dans la médiathèque.
9.  L'espace disque est surveillé avec une alerte avant saturation.
10. Une signalétique et un consentement d'enregistrement sont prévus (RGPD / droit à l'image).
```

---

## 37. Formulation courte du projet

L'application sera un logiciel desktop de projection pour église permettant de gérer les versets bibliques, les chants, les images, la génération de visuels par IA, les vidéos, les annonces, les sondages interactifs et les outils de temps. Elle devra fonctionner avec plusieurs versions bibliques françaises et anglaises, proposer une interface multilingue, et intégrer un module IA capable d'écouter le pasteur en direct pour suggérer automatiquement les références bibliques correspondant aux paroles prononcées. Elle pourra également enregistrer le culte en captant l'audio depuis la table de mixage et la vidéo depuis des caméras mobiles (smartphones), pour l'archivage et la rediffusion. L'opérateur gardera toujours le contrôle final avant toute projection publique.
