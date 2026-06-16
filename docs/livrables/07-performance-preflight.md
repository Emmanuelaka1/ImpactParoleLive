# Performance et preflight

Ce livrable couvre BL-002 et la partie verification systeme de BL-004.

## Scripts

| Script | Usage | Sortie |
|---|---|---|
| `npm run preflight` | Controle statique avant repetition ou packaging. | PASS/WARN/FAIL avec code sortie non nul si FAIL. |
| `npm run bench:core` | Mesure le noyau Bible/recherche/payload sur un corpus echantillonne representatif. | p50/p95/min/max par operation. |
| `$env:IPL_BENCH_FULL='1'; npm run bench:core; Remove-Item Env:IPL_BENCH_FULL` | Mesure complete sur toute la Bible choisie, plus lente. | p50/p95/min/max par operation. |
| `npm run dist:unsigned` | Produit l'installateur pilote Windows sans signature. | `dist/ImpactParoleLive Setup 0.1.0.exe`. |

## Cibles P0

| Operation | Cible P0 | Source |
|---|---|---|
| Recherche reference | p95 < 100 ms | `bench:core` |
| Recherche mot simple FTS | p95 < 300 ms | `bench:core` (`keyword_fts_simple`) |
| Recherche fragment multi-mots | p95 < 300 ms | `bench:core` (`keyword_fragment_phrase`) |
| Composition payload projection | p95 < 100 ms | `bench:core` |
| Initialisation base/import LSG | Mesuree et comparee entre builds | `bench:core` |
| Projection apres clic | < 500 ms ressenti | Recette pilote multi-ecran |
| Video locale | 10 min sans blocage visible | Recette pilote multi-ecran |
| Demarrage application | < 10 s poste cible | Recette pilote multi-ecran |

## Utilisation

1. Fermer les applications lourdes non necessaires.
2. Lancer `npm run preflight`.
3. Corriger tout FAIL avant de continuer.
4. Lancer `npm run bench:core` pour le controle courant ; lancer le mode complet PowerShell ci-dessus pour une campagne longue.
5. Reporter les p95 dans la recette pilote.
6. Completer les mesures qui exigent Electron et les ecrans reels : demarrage, projection, video.

## Interpretation

| Statut | Sens | Action |
|---|---|---|
| PASS | Condition satisfaite. | Continuer. |
| WARN | Condition non bloquante mais risquee. | Documenter et corriger si possible. |
| FAIL | Condition bloquante. | Corriger avant repetition ou packaging. |

## Rapport type

| Date | Poste | Node | Build | Ref p95 | FTS p95 | Payload p95 | Decision |
|---|---|---|---|---|---|---|---|
| A remplir | A remplir | A remplir | A remplir | A remplir | A remplir | A remplir | Go/Reserve/No-go |

## Baseline locale

Mesure du 2026-06-16 sur le poste de developpement courant, `npm run bench:core`, corpus echantillonne LSG 3000 versets, Node v25.4.0 :

| Operation | p50 | p95 | Statut |
|---|---:|---:|---|
| `reference_john_3_16` | 0.034 ms | 0.035 ms | OK |
| `keyword_fts_simple` | 94.226 ms | 128.193 ms | OK |
| `keyword_fragment_phrase` | 1.622 ms | 2.711 ms | OK |
| `projection_payload` | 0.138 ms | 0.410 ms | OK |

## Limites connues

- Le banc CLI ne remplace pas le test multi-ecran : il ne verifie ni la carte graphique, ni les cables, ni le comportement d'une video longue.
- Le banc par defaut est echantillonne pour rester rapide ; le mode complet est reserve aux campagnes de performance.
- Les mesures IA dependent du reseau, du quota et du modele OpenAI ; elles doivent etre notees dans la recette pilote.
- Les resultats doivent etre compares sur le meme poste ou avec la configuration materielle documentee.
