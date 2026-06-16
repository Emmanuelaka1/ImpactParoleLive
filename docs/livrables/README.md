# Livrables - Objectifs principaux

Ce dossier consolide les livrables de pilotage pour les 16 objectifs principaux du cahier des charges ImpactParoleLive.

## Documents

| Fichier | Usage |
|---|---|
| [01-rapport-couverture-objectifs.md](01-rapport-couverture-objectifs.md) | Etat objectif par objectif : statut, preuves dans le code, niveau de couverture, ecarts restants. |
| [02-recette-objectifs-principaux.md](02-recette-objectifs-principaux.md) | Cahier de recette fonctionnelle : scenarios, resultats attendus, preuves a collecter. |
| [03-backlog-cloture-v2-v3.md](03-backlog-cloture-v2-v3.md) | Backlog priorise pour transformer les fonctions partielles en livraison complete V2/V3. |
| [04-runbook-live-p0.md](04-runbook-live-p0.md) | Runbook operateur pour repetition, direct, go/no-go et incidents. |
| [05-recette-pilote-multi-ecran.md](05-recette-pilote-multi-ecran.md) | Rapport de recette a remplir sur poste cible avec projection + retour pasteur. |
| [06-packaging-distribution.md](06-packaging-distribution.md) | Procedure de build, packaging, installation et validation machine vierge. |
| [07-performance-preflight.md](07-performance-preflight.md) | Cibles de performance, interpretation `preflight` et `bench:core`. |
| [08-procedure-incident-repli.md](08-procedure-incident-repli.md) | Fiche courte de repli pour l'operateur pendant le direct. |

## Lecture rapide

- Les objectifs 1, 2, 3, 4, 6, 7, 8, 12, 13, 14 et 15 sont livrables dans l'application actuelle.
- Les objectifs 5, 9, 10, 11 et 16 sont partiellement livres : une base fonctionne, mais il reste des briques de production ou de V2/V3.
- Les ecarts les plus structurants sont : edition IA d'image avec logos/images de reference, votes participants par QR/backend temps reel, export/moderation des sondages, packaging signe et recette pilote sur poste cible.
- Le lot P0 dispose maintenant de livrables d'exploitation et de deux scripts : `npm run preflight` et `npm run bench:core`.
