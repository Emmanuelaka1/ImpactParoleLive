# Mesurer le démarrage réel

Le banc lance Electron directement, sans Playwright, CDP ni débogueur.
Il utilise uniquement des profils temporaires créés pour la mesure ; aucun profil utilisateur.

Avant modification, préserver le build complet dans `artifacts/startup-baseline/out`.
Construire ensuite le candidat dans `out`, puis arrêter les compilations et tests concurrents.

```powershell
node --no-warnings scripts/bench-startup.mjs --baseline-bundle-dir=artifacts/startup-baseline/out --bundle-dir=out --starts=10 --fresh-profiles
```

Le premier démarrage de chaque build utilise un profil vide distinct, vérifié avant lancement.
Chaque profil doit importer les 14 Bibles et répondre à Jean/John 3:16 pour chacune.
L'import se fait en tâche de fond : le banc attend `bible.importStatus` à `done` et note `biblesReadyMs` à part.
Ces deux premiers lancements sont séparés des statistiques de redémarrage.
Les redémarrages réutilisent la même base synthétique et son déroulé de 13 éléments.
Les paires alternent avant/après puis après/avant ; aucun échantillon lent n'est retiré.
Le p95 utilise le rang supérieur ; dix répétitions restent une mesure locale exploratoire.

Le chronomètre va de la création du processus à Bible et déroulé chargés, polices et deux rAF.
Les contrôles de recherche réels ont lieu après ce repère et sont exclus de sa latence.
Le rapport conserve DOM, IPC, sorties, visibilité native, focus et navigation pour expliquer les délais.
Les fenêtres sont visibles : `windowsHide` faussait les anciens relevés en cachant l'opérateur.
Deux rAF indiquent une possibilité de rendu, pas l'arrivée de pixels sur un projecteur physique.

Les JSON/JSONL, empreintes, logs et bases synthétiques sauvegardées sont dans `artifacts/startup/<date>`.
`--seed-db=<fixture.db>` accélère les diagnostics ; il ne mesure jamais un premier import neuf.
Les options focus et throttling du wrapper servent au diagnostic, pas à la comparaison finale.
