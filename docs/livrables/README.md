# Livrables - Objectifs principaux

Ce dossier consolide les livrables de pilotage pour les 16 objectifs principaux du cahier des charges ImpactParoleLive. La version applicative courante est `2.0.0-alpha.5`.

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
| [09-decision-transcription-offline.md](09-decision-transcription-offline.md) | Décision BL-014 : moteur local candidat, contraintes de distribution et gate avant intégration. |

## Lecture rapide

- Les objectifs 1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14 et 15 sont livrables dans l'application actuelle.
- L'objectif 5 dispose d'un scoring explicable, d'un historique SQLite, d'un corpus initial et d'un prototype Realtime/WebRTC ; la cible p95 terrain et la recherche sémantique restent à traiter.
- Les objectifs 9 et 16 restent partiellement livrés ; l'objectif 5 reste avancé mais doit encore être qualifié sur corpus audio réel.
- Le Text to Speech alpha.5 est livré hors du périmètre initial des 16 objectifs : le mode local utilise les MP3/WAV comme modèles vocaux sans clé API ; il reste à qualifier sur le poste cible avec les voix autorisées. ElevenLabs demeure optionnel.
- Les écarts les plus structurants sont : édition IA d'image avec logos/images de référence, charge/latence des sondages sur site réel, réponses libres/modération, packaging signé et recette pilote sur poste cible.
- Le lot P0 dispose maintenant de livrables d'exploitation et de deux scripts : `npm run preflight` et `npm run bench:core`.
