# Tests visuels (goldens)

Les tests golden comparent des captures de référence avec le rendu courant du
renderer React. Ils empêchent qu'une modification de structure ou de CSS ne
dégrade silencieusement les vues essentielles de l'application.

## Périmètre actuel

Les goldens couvrent toutes les familles d'écrans de l'application :

- console opérateur sur les vues Bible, Chants, Médias et Déroulé, avec états
  sélectionné et « En direct / À suivre » ;
- console opérateur Bible et IA Audio V2 en largeur compacte (1024 × 768), avec les commandes essentielles visibles ;
- Text to Speech en largeur compacte (960 × 780), avec débit `0,80×`, modèles
  vocaux non écrasés, bibliothèque et action de génération visibles ;
- Text to Speech avec assistant OpenAI, aperçu réversible et balises expressives
  visibles lorsque le modèle Eleven v3 est sélectionné ;
- console opérateur avec une projection biblique réellement active et dock de retour Pasteur ;
- IA Audio à vide et avec une suggestion V2 scorée, expliquée et le contrôle Realtime disponible, IA Visuels après génération locale et Captation ;
- Sondages avec QR de participation et résultats live, Minuteurs, Projection et Paramètres (zones haute et avancée) ;
- sélecteur des sorties de projection et de retour pasteur ;
- sortie assemblée et écran de retour pasteur avec un verset ;
- sortie Sondages avec QR code réellement scannable puis résultat final en barres.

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

## Exécution locale

```powershell
npm install
npx playwright install chromium
npm run test:golden
```

La taille de fenêtre par défaut et le format compact 1024 × 768, le fuseau, la date, les animations, le chargement des
images, les frames vidéo et les polices intégrées au bundle sont stabilisés dans `playwright.config.ts` et
`golden/visual.spec.ts`. Les captures opérateur ciblent directement `.op` et
vérifient que le logo, la navigation et l'entête sont visibles. Cela rend la
comparaison reproductible sur Windows et en intégration continue.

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
