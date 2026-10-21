# Revue du code et du design — branche `develop_v2`

Lots **ACT-123** (vague 1), **ACT-124** (vague 2) et **ACT-125** (vague 3 : thèmes, référence et
horloge personnalisables), 20-21 octobre 2026. Version applicative inchangée : `2.0.0-alpha.5`.
Branche `develop_v2`, créée depuis `main` (`e7d5deb`), non poussée.

## Démarche

1. **Audit** de 9 zones en parallèle : processus principal, services, coquille du renderer,
   écrans de contenu, écrans IA, écrans de direct, CSS, rendu réel dans le navigateur et
   outillage. Chaque constat a été soumis à un vérificateur chargé de le réfuter :
   **129 constats retenus**, 1 réfuté.
2. **Implémentation** en 9 lots isolés (un worktree git par lot), chacun relu et corrigé par
   un second agent, puis fusionnés dans `develop_v2`, avec raccords entre lots.
3. **Revue finale** du résultat fusionné : 7 relecteurs, dont un consacré aux contrats entre
   lots. **14 constats confirmés** (11 distincts), tous corrigés. Une relecture indépendante de ces
   correctifs a ajouté trois ajustements, couverts par **31 tests de régression** : chacun échoue si
   l'on neutralise son correctif.

## Principaux correctifs

### Fiabilité du direct

- **Restauration de sauvegarde sûre** : le fichier choisi est validé (`quick_check`, tables
  attendues), une copie de sécurité est faite, la base est fermée puis remplacée et
  l'application redémarre. Avant, la copie sur la base ouverte en WAL pouvait annuler la
  restauration ou corrompre la base. La sauvegarde utilise `VACUUM INTO`.
- **Projecteur débranché** : la sortie plein écran ne recouvre plus la console. Elle est
  masquée, puis réaffichée sur son écran quand il revient. Les fenêtres de sortie se
  rechargent après un plantage du renderer, avec rejeu de l'état.
- **Instance unique** et gestion d'erreur au démarrage. Un fichier glissé hors des zones
  prévues ne remplace plus la console.
- **Moniteurs fidèles** : l'aperçu « En direct » suit l'écran noir/vide/accueil et les fonds
  propres du déroulé. Le badge pasteur signale « Non assigné » quand aucun écran de retour
  n'existe. L'écran de retour choisi dans Paramètres est partagé immédiatement avec la régie, et
  le sélecteur de sorties relit écrans et projection à chaque ouverture.
- **Déroulé** : le panneau de l'écran Bible ne peut plus effacer un élément ajouté ailleurs.
  Une suppression est annulable pendant 6 s, avec son état EN DIRECT. Un fond propre ne
  change le direct que pour l'élément réellement projeté.
- **Sondages** : rouvrir un vote ne permet plus de revoter. Brouillons, sélection, mode et
  lien de projection survivent au changement d'onglet. La page mobile ne reste plus figée
  après l'arrêt.
- **Minuteurs** : durée saisissable et bornée. Confirmation avant d'interrompre un décompte
  affiché au pasteur. Heure cible signée : un dépassement n'est montré que dans les 3 h qui
  suivent l'heure cible.

### IA et captation

- IA Audio : l'historique n'est plus dupliqué à chaque modification du texte transcrit.
  Les 8 références **citées en dernier** sont recherchées. Les livres à majuscule accentuée
  (Ésaïe, Éphésiens, Ézéchiel) sont reconnus. La session Realtime (micro, AudioContext,
  WebRTC) est libérée si le canal se ferme.
- TTS local : statut mis en cache, exclusion mutuelle et annulation, processus Python
  arrêté à la fermeture, clés API retirées de son environnement.
- Captation : changer d'onglet pendant un enregistrement demande confirmation.
- Erreurs signalées en rouge et annoncées aux lecteurs d'écran, au lieu d'apparaître
  comme des succès.

### Sécurité et robustesse du processus principal

- Fenêtres durcies : `sandbox`, `will-navigate`, `setWindowOpenHandler`. **CSP injectée au
  build**, qui tient compte de `OPENAI_BASE_URL`.
- Serveurs de sondage et de diffusion : taille de corps bornée, exceptions gérées, arrêt
  sans blocage, bonne adresse IP du réseau local sous Windows.
- Appels OpenAI/ElevenLabs avec délai maximal. Plage HTTP suffixe (`bytes=-N`) correcte.
  Entités OpenLyrics décodées.
- Recherche de chants **insensible aux accents** (fonction SQL `ipl_norm`) : **BL-047 livré**.
- **Electron 41.10.7** : correctifs de sécurité de la même majeure. `npm audit --omit=dev` :
  0 vulnérabilité.

### Design

- **La police de marque Archivo est enfin appliquée.** Le CSS demandait `'Archivo'` alors
  que les paquets embarqués déclarent `'Archivo Variable'` et `'JetBrains Mono Variable'` :
  toute l'interface, projection comprise, s'affichait en police système.
- Contrastes **WCAG AA** dans les 7 thèmes. Nouveaux jetons `--danger-ink`, `--focus-ring`,
  `--pastor`, `--highlight`, `--p-accent/--p-warn/--p-danger` et `color-scheme` par thème.
  Les thèmes clairs ne reçoivent plus de couleurs prévues pour un fond sombre.
- **Focus visible** partout : anneau intérieur dans les listes qui rognent leur contenu.
- Cascade nettoyée : environ 35 règles mortes ou écrasées supprimées, indicateurs d'état
  rétablis, `@container` sur la zone de travail au lieu de `@media` sur la fenêtre.
- **Dock des sorties repliable** (préférence mémorisée), plafonné sur les écrans bas.
- Troncatures corrigées (sélecteur de thème, date du culte, durée du minuteur), rangée de
  versions avec fondu et version active toujours visible, menu latéral sans défilement
  inutile.
- Libellés traduits : sorties assemblée/pasteur et moteur de minuteur en anglais, « Synthèse
  vocale », « Poste opérateur ».
- Icône d'application (`build/icon.png`) pour l'installateur, l'exécutable et la fenêtre.

### Accessibilité

Sélecteur de sorties utilisable au clavier (vrais boutons, Échap). Menus contextuels de la
Bible au clavier (touche Menu, Maj+F10). Listes de versets navigables. Champs, curseurs et
boutons ±1 nommés. Onglets ARIA complets. Icônes décoratives masquées aux lecteurs d'écran.

### Code et outillage

- Coquille découpée : `monitors.tsx`, `useNavLayout`, `useFlash`, `RootBoundary`,
  `OutputLayers`, bus des fonds de sortie. Frontières d'erreur racine sur les 3 fenêtres.
- `tests/`, `e2e/` et `golden/` sont désormais typés : `tsconfig.test.json`, inclus dans
  `npm run typecheck` et donc dans le hook. 97 erreurs latentes ont été corrigées.
- Options strictes `noUnused*`, `noImplicitOverride`, `noImplicitReturns` et
  `noFallthroughCasesInSwitch`.
- `app.asar` allégé (dépendances du renderer en `devDependencies`, fonds par défaut non
  dupliqués). Configuration Vitest en ESM. `localStorage` jsdom réel sous Node 25.
  Couverture élargie à 16 nouveaux modules.
- Contrat Node : **24 recommandé, sinon 22.16+**, à cause de `isOpen`/`isTransaction` de
  `node:sqlite`.

## Vague 2 (ACT-124) — 21 octobre 2026

Même méthode : un passage visuel (captures Chromium des 13 menus) a orienté trois lots
parallèles, chacun relu, puis une revue finale du résultat fusionné (6 constats confirmés,
corrigés et couverts par des tests).

- **Premier lancement non bloquant** : les Bibles embarquées s'importent dans un
  `worker_threads` (`src/main/bibleImport*.ts`), une transaction par version, reprise si
  interrompue. La console s'ouvre en **3,5 s au lieu de 34 s** sur un profil neuf. L'écran Bible
  affiche la progression puis relit recherche et navigateur, sans perdre la position. Mesures
  au [livrable 07](07-performance-preflight.md). BL-002 reste ouvert : console prête vers 10 s.
- **Processus principal découpé** : `src/main/index.ts` passe de 949 à 80 lignes
  (`windows.ts`, `mediaProtocol.ts`, `ipc/<domaine>.ts`). Les 94 canaux sont conservés
  à l'identique (comparés par script) et leurs **arguments sont validés**
  (`ipc/validate.ts`, messages en français). Le contrat `window.api` vit dans
  `src/shared/api.ts` : le renderer n'a plus accès aux types Node. Les fenêtres projection et
  retour reçoivent un **preload restreint**.
- **Écrans IA découpés** : IA Audio 840 → 107 lignes, Synthèse vocale 884 → 216 lignes, en
  hooks et panneaux (`screens/audio`, `screens/tts`, `screens/images`). Le DOM rendu est
  identique, vérifié sur 58 états, et 91 tests ont été ajoutés.
- **Finitions visibles** :
  - entête sans titre tronqué (culte et date sur deux lignes nettes) ;
  - accueil de la recherche Bible : exemples dans la langue de la Bible active, dernières
    références trouvées, rappel des raccourcis ;
  - thème appliqué avant le premier rendu (plus de flash Studio) ;
  - vague de Captation pilotée par le niveau réel du micro ;
  - états vides harmonisés ;
  - libellés sans jargon (« Transcription cloud non configurée », « Analyse biblique »,
    « Synthèse vocale ») ;
  - badges de direct à 11 px.
- **Revue finale** :
  - identifiants d'écran Linux au-delà de 2^53 acceptés ;
  - navigateur Bible et recherche conservés à la fin de l'import ;
  - container query sans trou pour les échelles Windows ;
  - `bench:electron` qui attend l'import.
- **Intégration** : `qrcode` est importé par son point d'entrée navigateur (un alias
  `paths` cassait un golden sous Playwright) et pré-optimisé par Vite. Les goldens attendent
  toutes les images à chargement différé.

## Vague 3 (ACT-125) — thèmes, référence et horloge personnalisables

Demande de l'opérateur : des thèmes qui s'accordent au fond le plus utilisé, davantage de
modèles et des réglages ; puis plusieurs styles, réglables, pour la référence biblique, l'horloge
et le minuteur pasteur. Trois chantiers, chacun en lots isolés relus, puis une revue
transversale du résultat fusionné.

- **Thèmes** (Paramètres › Thèmes) :
  - **thème généré depuis un fond** : palette extraite d'une image ou du poster d'une vidéo
    (OKLCH), contrastes réparés jusqu'au niveau AA, proposé d'emblée pour le **fond le plus
    utilisé** ;
  - **13 modèles** au lieu de 7 : Bordeaux, Océan, Ambre, Émeraude, Nuit Royale et Lumière
    rejoignent les précédents ;
  - **éditeur** : galerie, création depuis un fond, réglage des couleurs avec audit des
    contrastes, thèmes personnels enregistrés (`custom:<id>`) et proposés dans l'entête
    (« Mes thèmes ») ;
  - les sorties (projection, retour) reçoivent les variables résolues du thème actif.
- **Référence biblique** (Paramètres › Référence biblique) :
  - **7 styles** : pastille, capsule, minimal, bandeau, souligné, encadré, classique ;
  - réglages : position (six coins ou sous le texte, imposée par certains styles), taille,
    version (pastille, texte ou masquée), casse, couleur (thème ou personnalisée) et opacité
    du fond ;
  - enregistrement en direct, relais aux sorties, restitution à la réouverture d'un écran.
- **Horloge et minuteurs** (Paramètres › Horloge et minuteurs) :
  - **7 styles** pour l'horloge et le minuteur pasteur : panneau, capsule, minimal, contour,
    segments, néon, classique ;
  - horloge : format `hh:mm:ss` ou `hh:mm`, 12 ou 24 h ; minuteur : libellé à côté, au-dessus
    ou masqué, barre de progression ;
  - taille, couleurs du thème ou personnalisées par état (normal, seuil, dépassé), éclaircies
    au besoin pour rester lisibles sur le fond des sorties ;
  - l'état ne repose pas sur la seule couleur : icône et mention écrite (WCAG 1.4.1) ;
  - le compte à rebours projeté a 4 styles (grand, panneau, minimal, néon), enregistrés et
    relayés ; son onglet de réglage reste masqué tant qu'aucun contenu ne l'émet.
- **Revue transversale** : 9 constats confirmés, tous corrigés et couverts par des tests :
  - le schéma clair/sombre d'un thème personnel suit son fond, même au changement de base ;
  - les habillages Contraste et Studio Vert ne s'appliquent plus à un thème personnel qui
    redéfinit le fond ou le texte ;
  - un thème généré depuis une image lit le fichier par le processus principal
    (`media:imageData`, formats et taille bornés) ;
  - couleurs personnalisées lisibles aussi sur le fond du thème actif ;
  - pastille d'état du minuteur hors du flux, au coin du cadre : le passage au seuil ne
    décale plus le verset du pasteur ;
  - curseurs d'opacité au pas de 1 %, état « enregistré » qui efface l'erreur précédente.

## Vérifications

| Contrôle | Vague 1 | Vague 2 | Vague 3 (état final) |
|---|---|---|---|
| `npm run typecheck` (node, web, tests) | 0 erreur | 0 erreur | 0 erreur |
| Vitest avec couverture | 839 tests / 88 fichiers, 98,03 % lignes | 1 036 tests / 105 fichiers, 97,7 % lignes, 91,6 % branches | **1 320 tests / 123 fichiers** (1 ignoré : onglet du compte à rebours masqué), seuils de couverture respectés |
| Goldens Playwright | 50 scénarios régénérés | 50 scénarios, stables sur deux exécutions | **61 scénarios** (thèmes, styles de référence et d'horloge), inspectés, stables sur deux exécutions |
| E2E Electron (41.10.7) | 5/5 | 6/6, dont premier lancement et sauvegarde/restauration | **6/6** |
| `npm audit --omit=dev` | 0 vulnérabilité | 0 vulnérabilité | non relancé (aucune dépendance ajoutée) |

Les références visuelles de `main` étaient en partie périmées avant ce lot : l'entête sur
deux lignes et le raccourci « V » ne correspondaient plus au code. Les 50 captures ont été
régénérées et inspectées, notamment Bible en direct, Chants en Daylight et Contraste,
Minuteurs, Sondages compact, Paramètres et la sortie pasteur.

## Reportés (décision ou chantier dédié)

- **Licences** : 7 des 14 Bibles embarquées et importées automatiquement sont marquées
  `licensed` (S21, BDS, CLB, FRC97, NBS, PDV, TOB). Le §6.4 du cahier des charges l'interdit
  sans autorisation. L'ajout est délibéré (commit 9a48666) : il faut documenter
  l'autorisation ou retirer ces versions du paquet. La décision revient au commanditaire
  (ACT-001/003).
- **Démarrage** : la console est prête vers 10 s au premier lancement comme aux suivants
  (chargement du renderer). La cible de 5 s (BL-002) reste à atteindre. Pendant l'import,
  une écriture de la console peut attendre jusqu'à environ 1,5 s, le temps de finir la
  version en cours.
- Migrations SQLite éparpillées dans 4 modules. Écrans miroir non recréés au retour d'un
  écran. Pas de contrôle de l'expéditeur IPC côté main (défense en profondeur ; le preload
  restreint couvre déjà les sorties).
- Reste de l'échelle typographique sous 11 px (titres de section du menu, métadonnées des
  chants, miniatures du dock). Migration générale des styles en ligne. Refonte éventuelle
  des thèmes Contraste/Studio Vert. Libellé « Résultats live » des sondages.
- Compte à rebours projeté : ses styles sont enregistrés et relayés, mais aucun écran ne
  l'émet encore ; l'onglet de réglage réapparaîtra avec l'émetteur (test laissé en attente).
  Thème généré depuis une image : PNG, JPEG, WebP et GIF jusqu'à 20 Mio (pas de BMP ni TIFF).
- Outillage de développement : electron-builder 26, puis electron-vite 3, vite 6+ et
  vitest 3+ (alertes `npm audit` limitées au poste de développement).
