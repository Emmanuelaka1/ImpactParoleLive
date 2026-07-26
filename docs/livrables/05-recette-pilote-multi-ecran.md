# Recette pilote multi-ecran

Ce document formalise BL-001. Il doit etre rempli sur le poste cible, avec les moniteurs reels et le materiel audio reel.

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
| PRE-002 | `npm run bench:core` | p95 dans les cibles du document performance. | A remplir |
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
| PIL-012 | REC-020 | Lire une video 10 min puis changer contenu. | Pas de blocage, controle stable. | A remplir | A remplir |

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

| Mesure | Cible | Resultat |
|---|---|---|
| Demarrage application | < 10 s poste cible | A remplir |
| Recherche reference p95 | < 50 ms | A remplir |
| Recherche mot simple FTS p95 | < 300 ms | A remplir |
| Recherche fragment multi-mots p95 | < 300 ms | A remplir |
| Projection apres clic | < 500 ms ressenti | A remplir |
| Suggestion IA audio apres extrait | < 5 s en mode enregistrement | A remplir |
| Video locale 1080p | 10 min sans blocage visible | A remplir |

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
