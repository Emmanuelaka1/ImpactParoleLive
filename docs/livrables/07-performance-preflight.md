# Performance et preflight

Ce livrable couvre BL-002 et la partie verification systeme de BL-004.

**Mise à jour :** 2026-10-19. Les cibles suivent le cahier des charges §21.1. Un banc Electron réel complète désormais le proxy SQL/JSON ; ses résultats locaux et ses limites sont consignés ci-dessous. BL-002 reste partiel jusqu'à la qualification du poste cible.

## Scripts

| Script | Usage | Sortie |
|---|---|---|
| `npm run preflight` | Controle statique avant repetition ou packaging. | PASS/WARN/FAIL avec code sortie non nul si FAIL. |
| `npm run bench:core` | Mesure des requêtes SQL et la composition d'un payload JSON sur un échantillon d'une Bible (LSG par défaut). | p50/p95/min/max par operation. |
| `$env:IPL_BENCH_FULL='1'; npm run bench:core; Remove-Item Env:IPL_BENCH_FULL` | Mesure les mêmes opérations sur toute la Bible choisie ; ne couvre pas toutes les versions actives ni le rendu Electron. | p50/p95/min/max par operation. |
| `npm run build` puis `node --no-warnings scripts/bench-electron.mjs` | Lance l'application Electron construite avec un profil SQLite temporaire ; recherche, projection, démarrage et première image vidéo réels. | Rapports JSON/Markdown et fixture vidéo dans `artifacts/performance/<date-UTC>/`. |
| `npm run bench:startup` | Mesure uniquement le démarrage réel, sans Playwright, CDP ni débogueur ; profil temporaire avec toutes les Bibles et 13 éléments de déroulé. | Rapports JSON/Markdown et traces par lancement dans `artifacts/startup/<date-UTC>/`. |
| `npm run dist:unsigned` | Produit l'installateur pilote Windows sans signature. | Installateur dans `dist/`, version issue de `package.json`. |

## Cibles P0 de bout en bout

Les cibles ci-dessous viennent du cahier des charges §21.1, sur la configuration recommandée du §21.10. Les latences sont mesurées au p95. Elles doivent être relevées dans la [recette pilote multi-écran](05-recette-pilote-multi-ecran.md) ; les résultats du banc CLI ne prouvent pas leur respect.

| Exigence | Operation mesurée dans l'application réelle | Cible |
|---|---|---|
| REQ-NFR-PERF-001 | Recherche par référence, du clavier au résultat affiché | p95 < 50 ms |
| REQ-NFR-PERF-002 | Recherche FTS, mots simples et fragments, sur l'ensemble des versions actives jusqu'au résultat affiché | p95 < 300 ms |
| REQ-NFR-PERF-003 | Action Projeter dans l'aperçu jusqu'au contenu visible sur la sortie | p95 < 100 ms |
| REQ-NFR-PERF-004 | Action écran noir / écran vide jusqu'à la bascule visible sur la sortie | p95 < 80 ms |
| REQ-NFR-PERF-005 | Lecture vidéo 1080p à 30 fps sans saccade | 0 image perdue |
| REQ-NFR-PERF-006 | IA cloud continue : fin de phrase prononcée jusqu'à la suggestion affichée | p95 < 2 s |
| REQ-NFR-PERF-007 | Réception d'un vote jusqu'à la mise à jour des résultats à l'écran | p95 < 500 ms |
| REQ-NFR-PERF-008 | Démarrage à froid jusqu'à l'interface utilisable | p95 < 5 s |
| REQ-NFR-PERF-009 | Empreinte mémoire de l'application au repos, hors vidéo/IA | < 600 Mo |

Le scénario vidéo de 10 minutes vérifie les images perdues et les saccades ; sa réussite ne suffit pas à attester la stabilité d'un événement de plusieurs heures. Un relevé du mode transcription d'extrait reste une mesure de repli distincte de la cible Realtime.

## Portée du banc core

`bench:core` fournit des indicateurs techniques partiels pour détecter une régression et comparer des builds. Le script affiche les mesures sans appliquer de seuil PASS/FAIL. Le `preflight` est également un contrôle distinct : son résultat ne valide pas les performances.

| Mesure CLI | Ce qui est chronométré | Ce qui reste à mesurer dans l'application |
|---|---|---|
| `reference_john_3_16` | Requête SQL préparée sur une référence fixe | Saisie, résolution de référence, IPC et résultat affiché |
| `keyword_fts_simple` | Requêtes SQL FTS sur la Bible choisie | Recherche sur l'ensemble des versions actives, IPC et rendu |
| `keyword_fragment_phrase` | Recherche SQL de fragments sur la Bible choisie | Parcours complet de recherche et rendu |
| `projection_payload` | Lecture des versets puis `JSON.stringify` du payload | Commande opérateur, transport IPC, rendu et sortie physique |
| Initialisation/import | Création d'une base en mémoire et import du corpus choisi | Démarrage à froid d'Electron avec les données et ressources du poste cible |

## Banc Electron reproductible

Le script `scripts/bench-electron.mjs` utilise les vrais processus Electron, le preload, les IPC, SQLite sur disque et les composants React. Il impose un dossier temporaire à `userData`, vérifie ce chemin avant tout accès direct à SQLite et supprime uniquement ce profil à la fin. Les clés cloud sont vidées, le moteur vocal local est désactivé et aucun scénario IA n'est exécuté. Les requêtes HTTP(S) externes des renderers sont bloquées ; les ressources et la vidéo restent locales.

```powershell
npm run build
node --no-warnings scripts/bench-electron.mjs
```

Fermer les autres campagnes Electron, E2E et tests visuels pendant cette mesure. Le rapport garde l'environnement matériel, les versions Electron/Chromium/SQLite, les hash des bundles réellement exécutés, le corpus exact, les dimensions des fenêtres, les échantillons bruts et les conditions d'exécution. Aucun chemin du profil utilisateur ni secret n'est nécessaire au rapport.

| Réglage facultatif | Défaut | Portée |
|---|---:|---|
| `IPL_BENCH_ELECTRON_SAMPLES` | 20 | Échantillons conservés par version/requête et par action ; moins de 20 = exploration. |
| `IPL_BENCH_ELECTRON_WARMUP` | 3 | Échauffements exclus par condition. |
| `IPL_BENCH_ELECTRON_STARTS` | 10 | Nouveaux processus sur la même base temporaire déjà initialisée. |
| `IPL_BENCH_ELECTRON_BIBLES` | vide | Toutes les ressources embarquées présentes ; une liste telle que `LSG` réduit explicitement le périmètre. |

Les percentiles utilisent le rang supérieur (`ceil(p × n)`), sans suppression des échantillons lents. Les seuils stricts du cahier sont appliqués aux p95 instrumentés : `PASS_LOCAL`, `FAIL_LOCAL` ou `INFO` quand aucune cible ne correspond au diagnostic. Le code de sortie signale une erreur d'exécution du banc ; les dépassements de cible sont lisibles dans les rapports et ne deviennent pas silencieusement une conformité terrain.

| Mesure Electron | Début → fin | Limite de qualification |
|---|---|---|
| Référence | Événement `input` du dernier caractère saisi par une vraie touche → résultat correspondant, après la transition de chargement et deux `requestAnimationFrame` | Inclut debounce, résolution, SQLite, IPC et React ; exclut la latence physique du clavier. |
| Mots-clés/fragments | Même parcours, `amour`, `foi`, `car dieu` pour chaque version française chargée ; `love`, `faith`, `for god` pour les anglaises | L'interface recherche une version sélectionnée à la fois. Parcourir toutes les versions séparément ne prouve pas la recherche agrégée demandée par PERF-002. |
| Aperçu → projection, noir, vide | Clic réel sur le bouton opérateur → DOM attendu dans la fenêtre de sortie puis deux `requestAnimationFrame` | Occasion de rendu après mise en page, sans mesure des pixels physiques, du câble ou du projecteur. |
| Démarrage | Création du processus Electron → versions chargées, champ utilisable, polices prêtes et deux `requestAnimationFrame`, horodatés par un observateur injecté avant le renderer | Jalons DOM/polices/rendu séparés, lecture Playwright hors chronométrage. Un éventuel observateur installé tardivement est signalé comme borne supérieure. Le processus sous débogueur et les caches OS non vidés restent distincts du démarrage à froid terrain ; import d'un profil neuf séparé. |
| Première image vidéo | Clic Projeter → `requestVideoFrameCallback` de la fenêtre de projection | Fixture locale silencieuse VP8/WebM, 1920×1080, 60 images datées à 30 fps. Le clip de 2 s et son diagnostic d'images perdues ne valident pas la recette vidéo de 10 minutes. |
| Mémoire au repos | Somme ponctuelle des working sets des processus Electron, avant vidéo/IA | Diagnostic seulement : les pages partagées peuvent être comptées plusieurs fois ; pas de validation d'endurance ni de fuite mémoire. |

Le banc désactive l'économie de rendu des fenêtres masquées par le bureau via ses arguments Chromium. Cela représente des fenêtres opérateur/sortie actives pendant l'automatisation ; les paramètres de production restent inchangés. Les états `PASS_LOCAL` concernent cette configuration instrumentée. La vidéo archivée et son hash permettent de reproduire exactement le média du relevé.

## Utilisation

### Comparer deux builds au démarrage

Conserver le dossier `out` de la version de référence **avant** de reconstruire,
puis lancer après le build candidat :

```powershell
node --no-warnings scripts/bench-startup.mjs --baseline-bundle-dir=artifacts/startup-baseline/out --bundle-dir=out --starts=10 --fresh-profiles
```

Le lanceur crée un profil temporaire, importe les 14 Bibles et y prépare un
déroulé synthétique de 13 éléments. Il alterne ensuite les deux builds (AB puis
BA) sur ce même profil. Il vérifie à chaque lancement le contenu réel des 14
versions et le déroulé, puis ferme normalement son propre processus. Le profil
utilisateur n'est ni lu ni copié. Ne pas compiler ni lancer d'autres suites
pendant cette mesure.

Le chronomètre va de la création du processus à la version Bible sélectionnée,
au champ utilisable, au déroulé rendu, aux polices prêtes et à deux occasions de
rendu. Un wrapper temporaire observe les événements Electron et les durées IPC,
sans changer le code applicatif ni ouvrir de port de débogage. Les sorties sont
également contrôlées. Le premier import est relevé séparément ; `--fresh-profiles`
permet en plus une première initialisation du candidat sur un autre profil neuf.
Depuis l'import en tâche de fond, la console peut être prête avant les Bibles : le
banc attend alors `bible.importStatus` (état `done`) avant le contrôle du corpus et
relève à part l'instant où les Bibles sont prêtes (`biblesReadyMs`). Un build plus
ancien, sans cette API, reste comparable.
Le rang supérieur donne les p50/p95 sans élimination des valeurs lentes.

Cette comparaison mesure des **processus neufs sur une base déjà initialisée**,
avec caches Windows non vidés. Elle n'est pas une preuve du démarrage après
redémarrage à froid du poste, ni du temps de la première installation. Les
options neutralisant la mise en veille des fenêtres masquées sont identiques
entre les deux versions ; les sorties physiques restent à qualifier.

Les fenêtres Electron doivent être réellement visibles : ne pas utiliser
`windowsHide` pour lancer ce processus graphique. Sur Windows, cette option
masquait sa première fenêtre et faussait les premiers diagnostics. La campagne
finale vérifie la visibilité native des deux fenêtres. `--seed-db` accepte
uniquement une fixture synthétique produite par ce banc et ne mesure pas un
premier import. Les options de focus/throttling servent au diagnostic seulement.
Voir aussi [le protocole court](../../scripts/bench-startup.md).

### Contrôle courant

1. Fermer les applications lourdes non necessaires.
2. Lancer `npm run preflight`.
3. Corriger tout FAIL avant de continuer.
4. Lancer `npm run bench:core` pour le controle courant ; lancer le mode complet PowerShell ci-dessus pour une campagne longue.
5. Archiver les p95 CLI avec leur périmètre et les comparer à une baseline réalisée dans les mêmes conditions.
6. Exécuter le banc Electron ci-dessus, examiner les `FAIL_LOCAL`, puis mesurer les cibles sur le poste et les sorties réels ; remplir la recette pilote avec ces mesures de bout en bout.
7. Consigner les outils, points de départ/d'arrivée, nombres d'échantillons, corpus et conditions réseau. Garder les résultats non mesurés à remplir et signaler les écarts aux cibles.

## Interpretation

Ce tableau décrit les états du `preflight`, pas une décision de conformité aux exigences de performance ni un go pilote.

| Statut | Sens | Action |
|---|---|---|
| PASS | Condition satisfaite. | Continuer. |
| WARN | Condition non bloquante mais risquee. | Documenter et corriger si possible. |
| FAIL | Condition bloquante. | Corriger avant repetition ou packaging. |

## Rapport type du banc core

| Date | Poste | Node | Build | Corpus | Ref SQL p95 | FTS SQL p95 | Payload JSON p95 | Observation |
|---|---|---|---|---|---|---|---|---|
| A remplir | A remplir | A remplir | A remplir | A remplir | A remplir | A remplir | A remplir | A remplir |

La décision Go/Réserve/No-go appartient à la recette pilote après examen des mesures réelles et des anomalies.

## Baseline locale historique

Relevé conservé du 2026-06-16 sur le poste de développement de cette session, `npm run bench:core`, corpus échantillonné LSG 3000 versets, Node v25.4.0. Ces valeurs n'ont pas été remesurées lors de la revue documentaire du 2026-10-19 et ne constituent pas une validation du build courant :

| Operation | p50 | p95 |
|---|---:|---:|
| `reference_john_3_16` | 0.034 ms | 0.035 ms |
| `keyword_fts_simple` | 94.226 ms | 128.193 ms |
| `keyword_fragment_phrase` | 1.622 ms | 2.711 ms |
| `projection_payload` | 0.138 ms | 0.410 ms |

## Limites connues

### Premier lancement non bloquant — 21 octobre 2026

L'import des Bibles embarquées ne retarde plus l'ouverture. `initDb()` ne fait plus
que le schéma, le seed, les migrations, le catalogue et les fonds, puis la console et
les sorties s'ouvrent. Les versions manquantes (au premier lancement : les 14) sont
importées par un `worker_threads` (`src/main/bibleImportWorker.ts`) qui ouvre sa propre
connexion `node:sqlite` (WAL, `busy_timeout` 30 s). Chaque version est une transaction
`BEGIN IMMEDIATE` : déclencheurs FTS suspendus, insertion, puis index de la version
construit d'un bloc à partir des lignes finales. Une version est importée en entière ou
pas du tout ; une version déjà chargée est ignorée, une version interrompue est reprise au
lancement suivant. L'écran Bible affiche « Préparation des Bibles… » avec la progression,
et la recherche se relance d'elle-même à la fin. Une version en échec (ressource illisible,
base occupée) laisse le bandeau en erreur au lieu de le faire disparaître ; elle est reprise
au lancement suivant. Le worker revérifie chaque version sous le verrou d'écriture : un
import de l'utilisateur fait pendant la lecture du fichier n'est pas écrasé.

Rapports : `artifacts/startup/2026-10-21T05-32-14-904Z/` (référence) et
`artifacts/startup/2026-10-21T05-20-20-348Z/`. Commande :
`--baseline-bundle-dir=artifacts/startup-baseline/out --starts=5 --fresh-profiles`.
La référence est le build de `865a488`. Poste Windows 11, i7-1165G7, 32 Go, Electron 41.10.7.
D'autres compilations et suites de tests tournaient en parallèle sur le poste : les valeurs
absolues sont bruitées, d'une campagne à l'autre, et ne valent que comme comparaison
locale.

| Mesure | Avant (import synchrone) | Après (worker) | Portée |
|---|---:|---:|---|
| Première ouverture : fenêtre opérateur créée | 34,27 s | 3,53 s | Profil neuf distinct par build, n=1 chacun. |
| Première ouverture : console prête (UI-ready) | 38,01 s | 9,88 s | Même repère que les redémarrages. |
| Première ouverture : 14 Bibles prêtes | avant la fenêtre | 26,49 s | `biblesReadyMs`, recherche de chaque version ensuite vérifiée. |
| Processus neuf, base initialisée : p50 / p95 | 7,41 / 8,97 s | 7,67 / 8,16 s | n=5 par build, alternance AB/BA ; écart dans le bruit. |

Seconde campagne, poste plus chargé : fenêtre à 53,03 s, console prête à 57,75 s avant ;
fenêtre à 3,99 s, console prête à 11,83 s et Bibles prêtes à 33,73 s après. Import seul,
hors interface (`ELECTRON_RUN_AS_NODE`, 14 versions, 434 437 versets) : l'ancienne
transaction unique avec reconstruction de l'index prenait 20,2 s, dont 17,7 s de verrou
d'écriture continu. L'import par version prend 17,5 s, avec au plus 1,46 s de verrou par
version.

Pendant l'import, les lectures du processus principal ne sont jamais bloquées (WAL). Une
écriture attend au plus la fin de la version en cours. Les transactions d'écriture du
processus principal (`txn()`, déroulé) commencent donc par `BEGIN IMMEDIATE` : une
transaction différée qui lit puis écrit échouait aussitôt en `database is locked`, malgré
`busy_timeout`. Le banc l'a révélé sur `deroule:document` avant la correction. Le culte
courant est créé par `initDb()`, avant l'import. Une restauration de sauvegarde arrête
d'abord le worker après la version en cours (15 s au plus, puis interruption), puis fait
la copie de sécurité et le remplacement de la base.

Le nouvel index par version corrige aussi l'ancien chemin incrémental, utilisé pour
l'import d'une Bible par l'utilisateur et pour la reprise d'une version. Quand un
fichier répétait une référence, `INSERT OR REPLACE` laissait dans l'index FTS une entrée
sans ligne, et l'`integrity-check` signalait « malformed ».

`npm run test:packaged` a été exécuté sur `dist/win-unpacked` (electron-builder `--dir`).
Le worker se charge depuis `app.asar`, sans `asarUnpack`. Le corpus des 14 versions est
complet et l'index FTS est cohérent.

La console prête à environ 10 s au premier lancement comprend le chargement du renderer,
comme les redémarrages, qui restent autour de 7 à 8 s. La cible stricte de 5 s n'est
toujours pas atteinte : **BL-002 reste ouvert**.

### Correctif décompteur du 20 octobre 2026 — ACT-119

Les fenêtres opérateur et retour utilisent désormais `backgroundThrottling: false`
pour maintenir le décompteur lorsque la console est masquée. Ce réglage agit sur
les timers et le rendu en arrière-plan ([documentation Electron](https://github.com/electron/electron/blob/main/docs/api/structures/web-preferences.md)).
Le moteur utilise le temps écoulé via `performance.now`, indépendant des réglages
de l'horloge système ([documentation de l'API](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now)).
Les mesures de démarrage et mémoire du 19 octobre ci-dessous précèdent ce correctif
et n'ont pas été répétées ; aucune nouvelle conformité de performance n'en est déduite.

### Optimisation du démarrage — ACT-118, 19 octobre 2026

Rapport de comparaison du lot :
`artifacts/startup/2026-10-19T14-02-47-001Z/report.json` et `report.md`.
Même poste Windows 11 / i7-1165G7 / 32 Go, Electron 41.7.2 ; aucun débogueur,
builds gelés et aucun test/build concurrent. Les deux fenêtres sont visibles,
non minimisées. Les 14 Bibles répondent réellement ; chaque redémarrage retrouve
les 13 éléments synthétiques du déroulé. Les données utilisateur sont exclues.

| Mesure | Avant | Après | Portée |
|---|---:|---:|---|
| Première ouverture avec import complet | 65,30 s | 41,62 s | Un profil neuf distinct par build, n=1 chacun ; −36,27 %, pas un percentile. |
| Processus neuf, base déjà initialisée : p50 | 8,91 s | 7,91 s | 10 lancements par build, alternance AB/BA sur le même profil. |
| Processus neuf, base déjà initialisée : p95 | 9,60 s | 8,09 s | −15,68 % observés ; cible stricte < 5 s **non atteinte**. |
| IPC `bible:books` : p50 | 2 666,45 ms | 1,03 ms | Durée réelle du gestionnaire ; ne pas l'assimiler au gain total de démarrage. |
| JS d'entrée opérateur | 598 145 octets | 220 300 octets | 12 écrans secondaires chargés à la demande ; chunks partagés supplémentaires. |

Le paquet a été reconstruit après cette campagne pour conserver un effacement
explicite du retour pasteur après rechargement (`undefined` = miroir, `null` =
effacement). Seul le processus principal change ; renderer, preload et base
restent identiques au build mesuré. Cette révision finale n'a pas fait l'objet
d'une nouvelle mesure de démarrage. Les valeurs et empreintes ci-dessus restent
celles du rapport ; l'empreinte du paquet livré figure au livrable 06.

La requête des livres utilise désormais l'index `(version_id, book_id, chapter,
verse)`. Les métadonnées/fonds déjà à jour ne sont plus réécrits à chaque
ouverture. Le premier import regroupe l'indexation FTS dans une transaction,
avec savepoint par Bible, restauration des triggers et reconstruction unique ;
les profils existants et imports utilisateur gardent l'indexation incrémentale.
Les tests injectent des erreurs de restauration/reconstruction : ils ne
simulent pas une coupure physique du poste.

Les écrans secondaires ont un état de chargement et une nouvelle tentative
locale, sans démonter le pilotage ni le moteur des minuteurs. Le diagnostic
de focus n'a pas établi de gain : aucun changement du focus ou du throttling
de production n'a été ajouté.

Le délai de chargement/rendu des fenêtres reste à réduire. Les dix répétitions
constituent une comparaison locale avec caches OS non vidés, pas une garantie
sur machine cible. Le relevé initial 13,68 s sous débogueur et les diagnostics
8–9 s avec fenêtre masquée ont des protocoles différents et ne servent pas à
calculer le gain ci-dessus. **BL-002 reste ouvert** pour démarrage, mémoire,
endurance et qualification sur les sorties physiques.

### Campagne Electron du 19 octobre 2026

Rapport brut : `artifacts/performance/2026-10-19T12-00-42-769Z/report.json`
et `report.md`, avec échantillons, corpus, SHA-256 des bundles et vidéo synthétique.
Poste Windows 11, i7-1165G7, 32 Go, Electron 41.7.2 ; 14 Bibles complètes,
20 échantillons et 3 échauffements par recherche/commande, 10 démarrages de processus.

| Mesure | p95 constaté | Lecture |
|---|---:|---|
| Référence, par version | 44,3–49,2 ms | Sous la cible locale de 50 ms sur les 14 versions. |
| Mot(s)-clé(s), par version | 162,1–193,7 ms | Sous 300 ms ; pas de recherche agrégée interversions. |
| Aperçu → projection | 17,8 ms | Sous 100 ms dans les fenêtres instrumentées. |
| Écran noir / vide | 15,5 / 19,1 ms | Sous 80 ms dans les fenêtres instrumentées. |
| Clic → première frame VP8 1080p | 55,9 ms | Diagnostic, pas une validation de fluidité longue durée. |
| Démarrage avec profil existant | 13 681,1 ms | Cible < 5 s non atteinte dans ce banc ; à profiler et comparer au paquet sans débogueur. |
| Mémoire au repos | 652 Mio, mesure unique | Somme des working sets, pages partagées potentiellement comptées plusieurs fois ; cible 600 Mo non démontrée. |

La baseline exploratoire LSG avant correction du debounce donnait 210,5 ms
pour une référence et 402,4 ms pour `amour` (n=3). Les délais fixes de 180/360 ms
sont remplacés par 0/120 ms ; le contrôle des réponses périmées reste actif.
La première initialisation a affiché 196,5 s dans ce relevé, avec un incident
de navigation des fenêtres après l'import initial de ~65 s sous instrumentation.
Elle n'est pas une mesure propre de lancement froid. Ne pas assimiler un
`PASS_LOCAL` sur les recherches à une clôture de BL-002 ou de tous les NFR.

Le diagnostic vidéo s'est arrêté après 0,52 s, lecteur en pause : 20 images
présentées, 0 perdue sur ce fragment. Il ne valide ni deux secondes complètes
ni les dix minutes de la recette terrain. Le démarrage, l'endurance, le réseau
réel et la recherche simultanée sur les versions actives restent ouverts.

- Le banc CLI ne remplace pas le test multi-ecran : il ne verifie ni la carte graphique, ni les cables, ni le comportement d'une video longue.
- Le banc par defaut est echantillonne pour rester rapide ; le mode complet est reserve aux campagnes de performance.
- Les mesures IA dependent du reseau, du quota et du modele OpenAI ; elles doivent etre notees dans la recette pilote.
- Les resultats doivent etre compares sur le meme poste ou avec la configuration materielle documentee.
