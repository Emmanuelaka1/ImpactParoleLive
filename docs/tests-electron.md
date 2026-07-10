# Tests réels Electron

Le parcours E2E démarre l'application Electron construite et exerce les trois
couches réelles : processus principal, preload/IPC et renderer React. Il crée
une base SQLite temporaire pour ne jamais modifier les données de l'utilisateur.
Le chemin est imposé au processus principal par la variable de test
`IMPACTPAROLELIVE_USER_DATA_DIR`, puis vérifié par le scénario avant toute action.
Le test limite également l'import initial à la Bible LSG avec
`IMPACTPAROLELIVE_BUNDLED_BIBLES=LSG`. En utilisation normale, cette variable
est absente et toutes les Bibles embarquées restent importées.

Le scénario couvre actuellement :

- création et migration de la base au premier démarrage ;
- recherche de `Jean 3:16` dans la Bible embarquée ;
- envoi du verset puis de l'écran noir vers la fenêtre de projection ;
- chargement d'un chant SQLite et projection d'une section ;
- chargement et projection d'un fond intégré via le protocole `media://` ;
- repli propre des médias dont le fichier a été déplacé ou supprimé ;
- réutilisation de la même fenêtre de retour pasteur après plusieurs sauvegardes des paramètres ;
- affichage, mise à jour puis masquage du minuteur sur la vraie fenêtre pasteur ;
- saisie des votes d'un sondage et projection des pourcentages calculés ;
- génération IA Visuels locale, projection et ajout persistant au déroulé SQLite ;
- duplication, suppression et rechargement d'un élément du déroulé ;
- diffusion de l'accueil assemblée sans texte ;
- restauration des sorties configurées et du déroulé après un redémarrage complet d'Electron ;
- détection IA Audio d'une référence saisie, validation par la Bible SQLite et projection ;
- initialisation de Captation sans demande implicite de permission micro ;
- création structurée, sauvegarde, projection et rechargement d'un chant ;
- absence d'erreurs JavaScript dans les fenêtres observées.

Exécution :

```powershell
npm run test:e2e
```

La commande reconstruit d'abord l'application, puis lance le test avec
`playwright.electron.config.ts`. En cas d'échec, les captures, traces et détails
sont écrits sous `test-results/electron/`, avec un rapport HTML dans
`playwright-report/electron/`.
