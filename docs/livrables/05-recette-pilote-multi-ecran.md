# Recette pilote multi-ecran

Ce document formalise BL-001. Il doit etre rempli sur le poste cible, avec les moniteurs reels et le materiel audio reel.

**Revue documentaire :** 2026-10-19. Les seuils sont alignés sur le cahier des charges §21.1 ; cette revue ne vaut pas exécution de la recette.

## Identification

| Champ | Valeur |
|---|---|
| Date | A remplir |
| Lieu | A remplir |
| Version application | A remplir |
| Poste / OS | A remplir |
| Operateur | A remplir |
| Responsable validation | A remplir |
| Moniteur projection | A remplir |
| Moniteur retour pasteur | A remplir |
| Source audio testee | A remplir |

## Prerequis

| ID | Verification | Attendu | Resultat |
|---|---|---|---|
| PRE-001 | `npm run preflight` | Aucun FAIL. | A remplir |
| PRE-002 | `npm run bench:core` | Rapport joint avec corpus, poste et comparaison à la baseline ; ces mesures SQL/JSON ne remplacent pas les mesures réelles ci-dessous. | A remplir |
| PRE-003 | Sauvegarde | Backup cree et fichier accessible. | A remplir |
| PRE-004 | Reseau coupe | Bible/Chants/Medias/Minuteurs restent utilisables. | A remplir |
| PRE-005 | Reseau actif | IA OpenAI fonctionne si la cle est configuree. | A remplir |

## Scenarios bloquants

| Scenario | Source | Procedure courte | Attendu | Resultat | Anomalie |
|---|---|---|---|---|---|
| PIL-001 | REC-001 | Rechercher `Jean 3:16`, Apercu, Projeter. | Reference, version et texte visibles en projection. | A remplir | A remplir |
| PIL-002 | REC-003 | Rechercher `amour`, `foi`, `car dieu`. | Resultats scores + Apercu + Projeter. | A remplir | A remplir |
| PIL-003 | REC-004 | IA Audio : `Jean chapitre trois verset seize`. | Suggestion Jean 3:16 sans projection automatique. | A remplir | A remplir |
| PIL-004 | REC-005 | IA Audio : `car dieu`, `l'eternel est mon berger`. | Suggestions pertinentes, texte Bible embarquee. | A remplir | A remplir |
| PIL-005 | REC-006 | Depuis suggestion IA, Apercu puis Projeter. | Validation humaine obligatoire. | A remplir | A remplir |
| PIL-006 | REC-007 | Projeter une section de chant puis rejouer via deroule. | Paroles lisibles, deroule fiable. | A remplir | A remplir |
| PIL-007 | REC-008 | Projeter image puis video, pause/seek/volume. | Image plein ecran, video pilotee sans doublon. | A remplir | A remplir |
| PIL-008 | REC-013 | Deroule : verset, chant, image, minuteur, reordonner. | Ordre persiste et chaque item se rejoue. | A remplir | A remplir |
| PIL-009 | REC-016 | Horloge, countdown, chrono, parole. | Affichage correct, retour pasteur coherent. | A remplir | A remplir |
| PIL-010 | REC-017 | Ecran noir, vide, masquer, retour contenu. | Reaction immediate, aucun blocage UI. | A remplir | A remplir |
| PIL-011 | REC-018 | Couper Internet puis utiliser fonctions hors IA. | Le direct continue hors-ligne. | A remplir | A remplir |
| PIL-012 | REC-020 | Lire une video 1080p à 30 fps pendant 10 min puis changer contenu ; relever les images perdues. | Aucune image perdue, aucune saccade, controle stable. | A remplir | A remplir |

## Scenarios importants

| Scenario | Source | Procedure courte | Attendu | Resultat | Anomalie |
|---|---|---|---|---|---|
| PIL-013 | REC-009 | Generer une image IA avec OpenAI. | PNG sauvegarde, projetable apres validation. | A remplir | A remplir |
| PIL-014 | REC-011 | Creer sondage et saisir votes operateur. | Total et barres a jour. | A remplir | A remplir |
| PIL-015 | REC-012 | Projeter resultats ouverts puis fermes. | Affichage coherent selon statut. | A remplir | A remplir |
| PIL-016 | REC-014 | Comparer `Jean 3:16`. | Versions FR/EN affichees. | A remplir | A remplir |
| PIL-017 | REC-015 | Passer FR -> EN -> FR. | Navigation et libelles principaux changent. | A remplir | A remplir |
| PIL-018 | REC-019 | Restaurer une sauvegarde sur copie de test. | Redemarrage propre avec donnees attendues. | A remplir | A remplir |
| PIL-019 | REC-021 | IA Audio : saisir une référence puis un fragment exact. | Confiance et preuve explicable visibles, classement cohérent. | A remplir | A remplir |
| PIL-020 | REC-022 | Changer les statuts de suggestions puis redémarrer. | Historique SQLite restauré avec date et statut. | A remplir | A remplir |

## Mesures live

Mesurer sur la configuration recommandée du §21.10, ou consigner les écarts du poste cible. Les cibles du §21.1 s'appliquent au p95 sauf mention contraire. Pour chaque mesure, joindre l'outil utilisé, les points de départ et d'arrivée, le nombre d'échantillons, le corpus et les conditions du poste/réseau. Une observation visuelle « immédiate » ne démontre pas un seuil en millisecondes.

| Exigence | Mesure réelle | Cible | Resultat |
|---|---|---|---|
| REQ-NFR-PERF-001 | Recherche par référence, du clavier au résultat affiché | p95 < 50 ms | A remplir |
| REQ-NFR-PERF-002 | Recherche FTS, mot simple, sur l'ensemble des versions actives jusqu'au résultat affiché | p95 < 300 ms | A remplir |
| REQ-NFR-PERF-002 | Recherche FTS, fragment multi-mots, sur l'ensemble des versions actives jusqu'au résultat affiché | p95 < 300 ms | A remplir |
| REQ-NFR-PERF-003 | Action Projeter dans l'aperçu jusqu'au contenu visible sur la sortie | p95 < 100 ms | A remplir |
| REQ-NFR-PERF-004 | Action écran noir / écran vide jusqu'à la bascule visible sur la sortie | p95 < 80 ms | A remplir |
| REQ-NFR-PERF-005 | Vidéo locale 1080p à 30 fps, sans saccade, pendant le scénario PIL-012 | 0 image perdue | A remplir |
| REQ-NFR-PERF-006 | IA cloud continue : fin de phrase prononcée jusqu'à la suggestion affichée | p95 < 2 s | A remplir |
| REQ-NFR-PERF-007 | Réception d'un vote jusqu'à la mise à jour des résultats à l'écran, sur le Wi-Fi du site | p95 < 500 ms | A remplir |
| REQ-NFR-PERF-008 | Démarrage à froid jusqu'à l'interface utilisable | p95 < 5 s | A remplir |
| REQ-NFR-PERF-009 | Empreinte mémoire de l'application au repos, hors vidéo/IA | < 600 Mo | A remplir |

Les résultats de `bench:core` restent dans le rapport technique [07-performance-preflight.md](07-performance-preflight.md) : ils ne doivent pas remplir ces cases de mesures de bout en bout. Le temps de transcription d'un extrait peut être relevé séparément comme mesure de repli ; il ne remplace pas la cible Realtime de 2 s. Les mesures non réalisées restent « A remplir » et les écarts aux cibles sont consignés comme anomalies, sans assouplir implicitement les seuils.

## Decision

| Decision | Conditions |
|---|---|
| Go pilote | Aucun bloquant ouvert, repli teste, responsable valide. |
| Go avec reserve | Bloquants fermes, importants documentes avec contournement. |
| No-go | Au moins un bloquant non contourne ou poste instable. |

## Anomalies

| ID | Gravite | Description | Contournement | Responsable | Statut |
|---|---|---|---|---|---|
| ANO-001 | A remplir | A remplir | A remplir | A remplir | A remplir |
