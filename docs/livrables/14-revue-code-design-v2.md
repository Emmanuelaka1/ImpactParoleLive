# Revue du code et du design — branche `develop_v2`

Lots **ACT-123** (vague 1), **ACT-124** (vague 2), **ACT-125** (vague 3 : thèmes, référence et
horloge personnalisables), **ACT-126** (identité de l'église et thème du mois) et **ACT-127**
(passe d'optimisation), 20-22 octobre 2026. Version applicative inchangée : `2.0.0-alpha.5`.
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

## Identité de l'église et thème du mois (ACT-126) — 21-22 octobre 2026

Le libellé fixe « Église » de la projection est retiré et remplacé par un réglage :
Paramètres › Identité de l'église.

- **Nom et logo** : nom sur une ligne (80 caractères), logo choisi dans la médiathèque ou
  importé, affichage logo et nom / nom / logo / masqué, coin, taille, option pour l'accueil.
- **Thème du mois** : seconde image (par exemple « Oint et consacré au Seigneur »), dans son
  coin ou grande au centre de l'accueil, appliquée d'un clic.
- **Placement commun** (`churchBrandMarks`) : chaque image change de bord quand la référence
  biblique occupe le même ; au même coin, le thème s'empile côté centre. Le texte ajusté, les
  sondages, les moniteurs et l'aperçu de l'écran Projection leur réservent la place.
- **Données** : colonne JSON `app_settings.church_brand`, relais `projection:churchBrand`, sources
  limitées à `media://m/<id>` ; un média supprimé est oublié en base et retiré des écrans.
- Deux revues vérifiées : 12 constats confirmés, tous corrigés avec un test qui échoue sans eux.

## Passe d'optimisation (ACT-127) — 22 octobre 2026

**Audit vérifié** : 8 auditeurs (démarrage, rendu, code main, code renderer, CSS, design sur
captures réelles, accessibilité, tests), chaque proposition soumise à deux contrôles
(exactitude, puis valeur et risque) : **42 constats retenus sur 89**. Réalisation en 6 lots
parallèles (worktrees), chacun relu et contre-vérifié, puis un lot de nettoyages après fusion.

| Mesure | Avant | Après |
|---|---|---|
| Import des 14 Bibles (poste peu chargé) | 24 à 28 s | 9,5 à 10,5 s |
| Taille de la base après import | 209 Mo | 171 Mo |
| Premier lancement (E2E, console + import) | 26 à 35 s | 23 s |
| Glisser le bord du menu, 40 pas, moniteurs pleins | 1 810 rendus, 0,93 à 1,16 s de style | 62 rendus, 0,19 à 0,27 s |
| Ajustement du texte des moniteurs (redimensionnement) | 14 lectures de mise en page | 2 |
| Grille des médias (fonds intégrés) | 27,9 Mo transférés | 0,06 Mo (vignettes WebP) |
| Suite Vitest | 190 s (forks) | 70 à 82 s (threads) |
| Fonctions de `db.ts` exécutées par les tests | 59/106 | 106/106 |

- **Régie** (lot A) : glisser du menu sans rendu React par image, écrans mémoïsés, moniteurs
  EN DIRECT fidèles à la mise en page réellement projetée, touche Entrée sans effet sur les
  contrôles natifs, onglets du dock au clavier, Captation qui avertit des prises non téléchargées.
- **Base et médias** (lot B) : index plein texte sur le texte normalisé seul (migration des
  profils existants dans le worker, version par version, bascule atomique, ancien index conservé
  en cas d'échec), index en double supprimé, import utilisateur validé, identifiants de médias
  jamais réattribués, vignettes des fonds intégrés.
- **Erreurs** (lot C) : un seul `invoke` dans le preload, messages d'erreur en français sans
  enveloppe IPC, échecs d'import OpenLyrics visibles, fermeture de sondage robuste, un seul
  client OpenAI, bascule automatique vers la transcription OpenAI fiabilisée.
- **Design** (lot D) : états sélectionnés et survols rétablis (sondages, voix, versions), durée
  d'enregistrement lisible en thème clair (1,7 → 5,7:1 au minimum), miniature pasteur au fond
  du thème, page qui ne défile plus derrière Paramètres, deux icônes manquantes, champs des
  minuteurs alignés, accent d'Aurora à 5,8:1, goldens fiables dans les worktrees.
- **Accessibilité** (lot E et nettoyages) : suppression dans le Déroulé (focus, Ctrl+Z, délai
  suspendu au focus), versions de la Bible en groupe radio (21 tabulations de moins), titres
  H1/H2/H3 dans Paramètres, régions d'annonce toujours montées (`LiveStatus`), comptes de médias
  et de chants annoncés une fois stables.
- **Tests** (lot F et nettoyages) : Vitest en threads, couverture mesurée sur tout `src/`
  (glob), profil SQLite temporaire partagé, mock `node:sqlite` mis en commun.
- **Défaut corrigé** : cocher un recueil dans l'éditeur de chant faisait perdre au chant sa place
  dans ses autres recueils.

## Vérifications

| Contrôle | Vague 1 | Vague 2 | Vague 3 | ACT-126 et 127 (état final) |
|---|---|---|---|---|
| `npm run typecheck` (node, web, tests) | 0 erreur | 0 erreur | 0 erreur | 0 erreur |
| Vitest avec couverture | 839 tests / 88 fichiers, 98,03 % lignes | 1 036 tests / 105 fichiers, 97,7 % lignes, 91,6 % branches | 1 320 tests / 123 fichiers | **1 540 tests / 138 fichiers** (1 ignoré), couverture sur tout `src/` : 95,8 % lignes, 90,2 % branches |
| Goldens Playwright | 50 scénarios régénérés | 50 scénarios, stables sur deux exécutions | 61 scénarios | **78 scénarios**, références modifiées inspectées, stables sur deux exécutions |
| E2E Electron (41.10.7) | 5/5 | 6/6, dont premier lancement et sauvegarde/restauration | 6/6 | **6/6** |
| `npm audit --omit=dev` | 0 vulnérabilité | 0 vulnérabilité | non relancé | non relancé (aucune dépendance ajoutée) |

Les références visuelles de `main` étaient en partie périmées avant ce lot : l'entête sur
deux lignes et le raccourci « V » ne correspondaient plus au code. Les 50 captures ont été
régénérées et inspectées, notamment Bible en direct, Chants en Daylight et Contraste,
Minuteurs, Sondages compact, Paramètres et la sortie pasteur.

## Reportés (décision ou chantier dédié)

- **Décisions ouvertes après ACT-127** :
  - **Base de l'utilisateur endommagée** : `%APPDATA%\impactparolelive\impactparolelive.db`
    échoue à `quick_check` ; seule la table `song_collection_items` (rangement des chants dans
    les recueils) est illisible, les 33 autres se lisent entièrement. Une copie à chaud a été
    faite le 22/10 à côté du fichier. Réparation à faire application fermée, avec accord.
  - **BL-002 (5 s)** : sur le poste de développement, un Electron vide met déjà 6,5 à 7,6 s à
    afficher sa page et l'application n'ajoute qu'environ 0,75 s. La cible se jugera sur le
    poste de l'église (antivirus, exécutable signé).
  - **Paramètres** : deux modes d'enregistrement coexistent (bouton pour la langue biblique et
    quelques champs, enregistrement immédiat ailleurs) ; les modifications en attente se perdent
    au changement d'onglet. Choix produit à faire.
  - Renvoi du passage en direct quand « un verset par ligne » change ; seuil minimal de
    versets à l'import d'une Bible ; `VACUUM` des profils existants après la migration de l'index.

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
