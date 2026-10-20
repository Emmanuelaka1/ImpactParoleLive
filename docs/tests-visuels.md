# Tests visuels (goldens)

Dernière passe ACT-122 du **20 octobre : 48 scénarios visuels réussis sans
actualisation** en 1,3 min (`artifacts/design-golden-final.log`). Les références
des menus ont été actualisées après revue des dispositions normales et compactes,
de la navigation réduite et des thèmes clair/contrasté. La première comparaison
a signalé les changements attendus et un sélecteur de test Paramètres devenu
inadapté ; ce sélecteur a été corrigé avant la passe finale.
Les sorties assemblée/pasteur conservent leurs références.

Passe précédente ACT-121 du **20 octobre : 38 comparaisons réussies sans
actualisation** en 1,0 min (`artifacts/songs-golden-final.log`). Trois nouvelles
références contrôlent les longues strophes en régie compacte, sur projection
et sur retour pasteur. La référence de l'éditeur Chants a été actualisée après
revue du message de conservation du brouillon.
Après la correction finale du lien d'édition au Déroulé, les trois vues Chants
ont été rejouées : **3 comparaisons réussies sans actualisation en 17,0 s**
(`artifacts/songs-golden-workflow.log`).

Passe précédente ACT-120 du **20 octobre : 35 comparaisons réussies sans
actualisation** en 1,3 min (`artifacts/review-golden-final.log`). Deux nouvelles
vues Modèles de description (normale/compacte) et deux références atelier
actualisées ont été contrôlées visuellement avant cette comparaison finale.

Historique : périmètre relu le 20 octobre 2026 à partir de `golden/visual.spec.ts` et des
configurations Playwright/Vitest. Dernière passe complète, le 19 octobre après
optimisation du démarrage :
**33 comparaisons réussies sans actualisation** en 1,5 min ; journal local
`artifacts/startup-golden.log`. Le chargement différé des écrans conserve les
références visuelles existantes.

Le lot décompteur du **20 octobre** a relancé seulement les vues **Projection
et Minuteurs : 2 comparaisons réussies sans actualisation en 17,8 s**, journal
`artifacts/timer-golden.log`. Les 33 scénarios n'ont pas été réexécutés pour ce
lot. La tuile Décompteur de Projection se trouve hors de la capture initiale :
elle a été contrôlée visuellement dans l'application après défilement, ainsi
que son bouton ouvrant Minuteurs. Les deux comparaisons ciblées ne constituent
donc pas une comparaison des pixels de cette tuile.

Les tests golden comparent des captures de référence avec le rendu courant du
renderer React. Ils empêchent qu'une modification de structure ou de CSS ne
dégrade silencieusement les vues essentielles de l'application.

## Périmètre actuel — 48 scénarios

Les goldens couvrent les vues et états suivants :

- console opérateur sur les vues Bible, Chants, Médias et Déroulé, avec états
  sélectionné et « En direct / À suivre » ;
- éditeur d'un nouveau chant initialement vide, puis deux strophes séparées
  par une ligne vide ; la seconde conserve ses retours simples et ses puces
  (`operator-chants-lines.png`) ;
- chant long en régie compacte après restauration du brouillon et pagination,
  puis pages sur projection/retour en 1024 × 768 avec surlignage et décompteur
  (`operator-song-pages-compact.png`, `projection-song-pages.png`,
  `return-song-pages.png`) ;
- console opérateur Bible et IA Audio V2 en largeur compacte (1024 × 768), avec les commandes essentielles visibles ;
- médiathèque compacte (1024 × 768) après recherche « bordeaux » : deux
  résultats, média sélectionné, aperçu affiché, recherche et bouton Projeter
  dans la zone visible (`operator-medias-compact.png`) ;
- déroulé compact (1024 × 768) : la flèche bas déplace le focus sur le deuxième
  élément, puis son bouton Aperçu alimente le moniteur sans afficher de badge
  « En direct » (`operator-deroule-compact.png`) ;
- deux vues Modèles de déroulé, en largeur normale et compacte (1024 × 768) :
  modèle nommé enregistré, formulaire de création depuis ce modèle ouvert,
  champ de nom visible et bouton Créer un déroulé dans la zone affichée
  (`operator-deroule-modeles.png`, `operator-deroule-modeles-compact.png`) ;
- Text to Speech en largeur compacte (960 × 780), avec débit `0,80×`, modèles
  vocaux présents (première option d'au moins 50 pixels de haut), bibliothèque
  et bouton d'amélioration IA visibles ;
- Text to Speech avec proposition IA de démonstration, bouton d'application
  et balises expressives visibles lorsque le modèle Eleven v3 est sélectionné ;
- console opérateur avec un verset envoyé au moniteur de direct et dock de retour Pasteur ;
- IA Audio à vide et avec une suggestion V2 scorée, expliquée et le contrôle Realtime disponible, IA Visuels après génération locale et Captation ;
- atelier visuels en composition, en largeur normale et compacte : texte,
  logo, droits et cadrage ; la fidélité du PNG enregistré est vérifiée en
  complément par le parcours Electron, pas par ces seules captures ;
- modèles de description des visuels, en largeur normale et compacte :
  application explicite du modèle Annonce, style et format repris, restauration
  disponible et absence de génération automatique ;
- Sondages avec QR de participation et résultats live, Minuteurs avec sa
  bibliothèque de comptes à rebours, Projection et Paramètres (zones haute et avancée) ;
- Direct en largeur normale ; Captation, Direct, Minuteurs, Projection,
  Paramètres et Sondages en 1024 × 768. Les commandes Démarrer de la
  captation, les trois tuiles de projection et Enregistrer les paramètres
  doivent rester dans la zone visible ;
- Chants dans les thèmes Daylight et Contraste, et navigation réduite en
  1024 × 768 ;
- sélecteur des sorties de projection et de retour pasteur ;
- sortie assemblée et écran de retour pasteur avec un verset ;
- sortie Sondages avec image QR générée par `qrcode`, puis résultat final en
  barres. Le scénario ne décode pas le QR et ne simule pas son scan.

Les références vérifient aussi les états vides guidés, les titres persistants de
la médiathèque, la console de captation et la composition commune des références
bibliques sur les sorties assemblée/pasteur.

Les scénarios interactifs ne prennent leur capture qu'après avoir vérifié
l'état fonctionnel attendu (visuel généré, vote comptabilisé, panneau
ouvert). Une régression de comportement échoue donc avant même la comparaison
des pixels.

Les scénarios tournent dans Chromium sur le serveur Vite navigateur
(`vite.browser.config.mjs`). L'API de démonstration de
`src/renderer/src/lib/api.ts` est donc utilisée : les captures testent le rendu
réel du renderer, sans dépendre d'Electron, de SQLite, d'un écran secondaire ou
de données locales. Les tests unitaires et les vérifications Electron restent
complémentaires.

La parité de l'accueil assemblée entre le module Projection, le bouton du
bandeau et `H` est vérifiée dans le [parcours Electron](tests-electron.md) :
même fond d'accueil, même voile à 25 % et absence de texte. Il n'existe pas de
golden dédié à cet état dans le fichier actuel.

Le lot du 19 octobre 2026 a ajouté les deux vues Modèles et actualisé après revue
les trois références Déroulé concernées par la nouvelle barre d'outils. Les
résultats distinguent 26 comparaisons initiales réussies et 5 comparaisons ciblées
réussies sans actualisation après revue des références ; voir le
[rapport de validation](livrables/01-rapport-couverture-objectifs.md#validation-du-lot-bible-et-modèles-de-déroulé).

## Exécution locale

```powershell
npm install
npx playwright install chromium
npm run test:golden
```

La fenêtre par défaut mesure 1440 × 1000 ; les formats compacts sont 1024 × 768
et 960 × 780 pour TTS, et les sorties assemblée/pasteur mesurent 1600 × 900.
Le fuseau `Europe/Paris`, la locale `fr-FR`, la date figée au 10 juillet 2026,
les animations, le chargement des images, les frames vidéo et les polices
intégrées au bundle sont stabilisés dans `playwright.config.ts` et
`golden/visual.spec.ts`. Le stockage local est vidé à chaque ouverture de
scénario. Les captures opérateur ciblent directement `.op` et
vérifient que le logo, la navigation et l'entête sont visibles. Cela rend la
comparaison stable dans un environnement de rendu donné. Le seuil autorisé
est de 0,3 % de pixels différents ; les références portent le suffixe de la
plateforme, par exemple `-win32.png` pour Windows.

Les icônes Tabler sont embarquées par le bundle Vite via `@tabler/icons-webfont` :
elles restent donc visibles hors ligne et font partie des captures de référence.

## Mettre à jour une référence

Une différence produit un rapport HTML dans `playwright-report/` et une image
attendue/réelle/différente dans `test-results/`. Vérifier visuellement que le
changement est volontaire, puis régénérer seulement si c'est le cas :

```powershell
npm run test:golden:update
git diff -- golden
```

Les PNG de `golden/visual.spec.ts-snapshots/` sont versionnés : ils font partie
de la revue de code. Ne pas les mettre à jour pour masquer une régression.

Pour ajouter un écran, créer un scénario autonome dans
`golden/visual.spec.ts`, attendre un élément métier stable, puis appeler
`toHaveScreenshot` avec un nom explicite. Garder les données de démonstration
et les dimensions déterministes.

## Validation complète

La commande suivante enchaîne typage, couverture unitaire, goldens et parcours
Electron réel :

```powershell
npm run test:all
```

Elle est volontairement plus longue que `npm test` et constitue le dernier
contrôle avant livraison.

Le seuil Vitest est de **80 %** pour les lignes, fonctions, branches et
instructions, agrégés sur les **32 modules explicitement inclus** dans
`vitest.config.ts` : `verses`, `pagination`, `deroule`, `derouleMock`,
`shared/deroule`, `main/derouleRepository`, `tags`, `polls`,
`refdetect`, `audioFragments`, `audioSuggestions`, `realtimeLatency`, `visuals`,
`returncontent`, `lib/timer`, `shared/tts`, `operator/stage`, `main/media`, `main/elevenlabs`,
`main/refs`, `main/openlyrics`, `main/imageStudio`, `shared/imageStudio`,
`main/mediaPosters`, `lib/imageComposition` (canvas simulé dans ses tests unitaires)
`operator/DeferredScreen` (chargement et nouvelle tentative sans réinitialiser la régie)
et `preload/subscribeLatest` (réception des états avant montage des écrans),
`lib/useOutputSettings` (priorité du direct sur le chargement initial) et
`lib/useLivePollProjection` (suivi des résultats indépendant de l'onglet),
`songPagination`, `songDraftSession` et `useOutputTextFit`.

Tous les fichiers `test/**/*.test.{ts,tsx}` sont exécutés, y compris les tests
de composants. En revanche, les écrans React et `App.tsx` ne participent pas
au calcul de ce seuil. D'autres modules, dont `songText.ts`,
`defaultBackgrounds.ts`, `db.ts`, `localTts.ts`, `openai.ts`, `pollServer.ts`,
`liveBroadcast.ts` et `realtimeTranscription.ts` sont également hors de cette
liste. Il n'y a pas de seuil par fichier ni de mesure spécifique au nouveau
code : réussir le gate ne signifie donc pas que toute l'application atteint
80 % de couverture.

La passe ACT-122 du **20 octobre** réussit **517 tests dans 61 fichiers**
(`artifacts/design-unit.log`), puis **62 tests ciblés** après les derniers
ajustements de disposition (`artifacts/design-unit-refinements.log`).
La couverture des 32 modules inclus reste de **98,02 % lignes/instructions,
91,77 % branches et 98,11 % fonctions**.

La passe ACT-121 du **20 octobre** réussit **517 tests dans 61 fichiers**.
Sur les **32 modules inclus** : **98,02 % lignes/instructions, 91,77 % branches,
98,11 % fonctions** (`artifacts/songs-unit-final.log`). Les modules ajoutés sont
`songPagination.ts`, `songDraftSession.ts` et `useOutputTextFit.ts`.

La passe ACT-120 du **20 octobre** réussit **473 tests dans 58 fichiers**.
Sur les 29 modules inclus : **97,76 % lignes/instructions, 91,03 % branches,
97,87 % fonctions** (`artifacts/review-unit-complete.log`). Les résultats de
couverture restent distincts des 35 contrôles visuels.

La passe antérieure ACT-119 du **20 octobre** avait réussi : **389 tests dans
54 fichiers**, dont les **12 nouveaux tests de TimerProvider**. Sur les
27 modules inclus, la couverture atteint **97,60 % des lignes et instructions,
90,29 % des branches et 97,77 % des fonctions**. Le moteur `timer.tsx`,
désormais inclus dans ce périmètre, atteint **96,87 % des lignes,
84,61 % des branches et 100 % des fonctions**. Ces chiffres décrivent cette
passe unitaire ; les validations visuelles du même lot restent les deux vues
ciblées indiquées en tête de page.
