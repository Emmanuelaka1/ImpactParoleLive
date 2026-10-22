# Goldens navigateur

Captures de référence du renderer dans Chromium, via la maquette navigateur (mock de `@/lib/api`).
Mode d'emploi complet, périmètre et historique : [`docs/tests-visuels.md`](../docs/tests-visuels.md).

```sh
npm run test:golden          # compare au rendu courant
npm run test:golden:update   # régénère les références (à relire image par image avant de les valider)
```

## Serveur réutilisé sans prévenir

`playwright.config.ts` démarre `vite --config vite.browser.config.mjs` sur le port **5180**, avec
`reuseExistingServer: !process.env.CI`. Hors CI, **un serveur déjà ouvert sur 5180 est réutilisé tel quel**,
même s'il sert un autre checkout ou un autre worktree : les goldens comparent alors le code de ce
serveur, pas celui du dossier courant. Avant de lancer les goldens, arrêter tout serveur Vite resté
ouvert sur 5180, ou utiliser une configuration Playwright propre au worktree (autre port,
`reuseExistingServer: false`).

## Worktrees et polices

Dans un worktree, `node_modules` est souvent une jonction vers celui du checkout principal. Vite
refuse par défaut les fichiers situés hors de sa racine (« outside of Vite serving allow list ») : les
polices Archivo, JetBrains Mono et Tabler répondaient 403, et les captures montraient des icônes en
carrés et la police de repli. `vite.browser.config.mjs` autorise donc le chemin réel de `node_modules`
(`server.fs.allow`).

`document.fonts.ready` se résout même quand une police a échoué. Chaque scénario vérifie donc qu'aucune
face n'est en erreur, à l'ouverture de la page puis juste avant la capture. Un échec indique alors
« polices non servies : … » au lieu d'une différence de pixels : vérifier `server.fs.allow`, la jonction
`node_modules` et le serveur réellement utilisé (voir plus haut).
