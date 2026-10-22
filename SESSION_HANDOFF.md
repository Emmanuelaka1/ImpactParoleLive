# SESSION_HANDOFF — ImpactParoleLive

> Document de passation. Il résume l'état du projet pour reprendre le travail dans une prochaine session (humain ou Claude) sans perte de contexte.

**Projet :** ImpactParoleLive — application desktop de projection pour église (versets, chants, médias, génération d'images IA, IA audio, sondages, minuteurs, captation/enregistrement).
**Dernière mise à jour :** 2026-10-21 — branche `develop_v2` (ACT-123 à ACT-127, non poussée)
**Artefact principal :** [docs/cahier_des_charges_ImpactParoleLive.md](docs/cahier_des_charges_ImpactParoleLive.md)
**Stade :** **V2 `2.0.0-alpha.5` en cours**, construite sur le socle V1 fonctionnel. L’IA Audio propose le classement explicable, l’historique SQLite et un prototype OpenAI Realtime/WebRTC avec VAD local et mesure p50/p95 (ACT-093/094). Les sondages participants P1 fonctionnent sur Wi-Fi local (ACT-095). Le Text to Speech utilise par défaut Chatterbox Multilingual V3 en local : les MP3/WAV importés deviennent des modèles vocaux privés, sans clé ElevenLabs ni téléversement, avec confirmation obligatoire des droits ; ElevenLabs reste optionnel. Un assistant OpenAI améliore désormais le texte dans un aperçu réversible et adapte la mise en forme au moteur choisi (ACT-096/097). Restent notamment : qualification de la qualité et des temps de génération sur le poste cible, validations audio/réseau sur site réel, qualité cloud et extensions avancées de l’atelier visuels, démarrage, recette pilote et packaging signé. Le noyau de l’atelier visuels, les posters vidéo et le ZIP portable sont livrés et vérifiés dans le lot ACT-113 à 117 ci-dessous.

---

## 1. Contexte

Le cahier des charges est passé en **2.0-alpha.5**. Le socle V1 est livré et le développement V2 procède par tranches fonctionnelles vérifiables. Voir [README.md](README.md) pour lancer l'app.

Pile effectivement utilisée : Electron + React/TypeScript + Vite, `node:sqlite` + FTS5, dictionnaire i18n interne, WebRTC et MediaRecorder. Chatterbox utilise un environnement Python isolé optionnel. Les posters utilisent Chromium isolé, sans FFmpeg. La captation mobile complète reste un chantier. OS cible MVP : Windows.

---

## 2. État actuel — cahier des charges 2.0-alpha.5

Le document compte **37 sections** + front matter (historique des versions, table des matières), un **modèle de données** complet, des **exigences identifiées** (`REQ-<MODULE>-<NNN>`) et une **matrice de traçabilité** (§34).

- **Inventaire des exigences au 2026-10-19** : **344 identifiants uniques**, dont 331 fonctionnels et 13 NFR ; aucun doublon de définition après correction ACT-112. `REQ-MED-019` reste l'import/aperçu (§9.2), les écrans rapides (§9.3) deviennent `REQ-MED-022`. Méthode et preuves dans [l'inventaire](docs/livrables/10-inventaire-exigences.md) ; ce total ne mesure pas les fonctions livrées.
- Sections fonctionnelles §5–§14 et §36 **entièrement annotées** avec des identifiants `REQ-*`.

| Module | Préfixe | Plage | Version MVP |
|---|---|---|---|
| Projection biblique | `REQ-BIB` | 001→042 | V1 |
| IA audio | `REQ-AUD` | 001→022 | V2 |
| Synthèse vocale | `REQ-TTS` | 001→010 | V2 |
| Chants | `REQ-SONG` | 001→022 | V1 |
| Médias | `REQ-MED` | 001→022 | V1 |
| Images IA | `REQ-IMG` | 001→047 | V2 |
| Horloge/minuteurs | `REQ-TIME` | 001→031 | V1 |
| Sondages | `REQ-POLL` | 001→067 | V2 |
| Langues | `REQ-I18N` | 001→005 | V1 |
| Déroulé du culte | `REQ-SVC` | 001→009 | V1 |
| Affichage | `REQ-DISP` | 001→006 | V1 |
| Sorties de projection | `REQ-SCR` | 001→005 | V1/V2 |
| Captation/enregistrement | `REQ-REC` | 001→043 | V2/V3 |
| NFR (perf + RGPD) | `REQ-NFR-*` | 13 ex. | V1 |

---

## 3. Ce qui a été fait (par session)

### Lot du 2026-10-22 — passe d'optimisation (ACT-127) et identité de l'église (ACT-126)

- **ACT-126** : Paramètres › Identité de l'église (nom, logo, thème du mois) ; `shared/churchBrand.ts`, `ChurchBrandMark`, `BrandImagePicker`, colonne `church_brand`, relais `projection:churchBrand`.
- **ACT-127** : audit vérifié puis 6 lots en worktrees (régie, base/médias, erreurs, design, accessibilité, tests) et nettoyages après fusion. Points d'attention pour la suite : l'index plein texte des profils existants migre dans le worker au premier lancement (version par version, ancien index conservé en cas d'échec) ; Vitest tourne en threads avec une couverture par glob sur `src/` ; le mock `node:sqlite` est dans `test/setup.ts` ; `LiveStatus` porte les régions d'annonce.
- **Décisions ouvertes** : base de l'utilisateur endommagée (table `song_collection_items`), BL-002 à juger sur le poste cible, mode d'enregistrement de Paramètres. Détail au [livrable 14](docs/livrables/14-revue-code-design-v2.md).
- **Validation** : 1 540 tests / 138 fichiers, 78 goldens (stables sur deux exécutions), 6 E2E Electron.

### Lot du 2026-10-21 — thèmes, référence et horloge personnalisables (ACT-125)

- **Thèmes** : thème généré depuis un fond (palette OKLCH d'une image ou d'un poster vidéo, lue par le main via `media:imageData`, contrastes réparés en AA), fond le plus utilisé proposé d'emblée, 13 modèles, thèmes personnels `custom:<id>` et éditeur (Paramètres › Thèmes) ; variables résolues relayées aux sorties (`projection:theme`). Habillages Contraste/Studio Vert portés par `data-theme-skin`.
- **Styles des sorties** : référence biblique (7 styles, `projection:referenceStyle`), horloge et minuteur pasteur (7 styles, `projection:timerStyle`), compte à rebours (4 styles, onglet masqué tant qu'aucun émetteur) ; enregistrement en direct (`useLiveStyle`) et restitution à la réouverture des écrans.
- **Validation** : revue transversale (9 constats corrigés), 1 320 tests / 123 fichiers, 61 goldens stables sur deux exécutions, 6 E2E Electron. Détail au [livrable 14](docs/livrables/14-revue-code-design-v2.md).

### Lot du 2026-10-21 — vague 2 de `develop_v2` (ACT-124)

- **Premier lancement** : import des 14 Bibles dans un `worker_threads` (une transaction par version, reprise si interrompue, ignore une version importée entre-temps par l'utilisateur) ; console visible en 3,5 s au lieu de 34 s ; bandeau de progression dans l'écran Bible, recherche et navigateur relus sans perdre la position. Worker chargé depuis `app.asar` (vérifié en paquet).
- **Main** : `index.ts` 949 → 80 lignes (`windows.ts`, `mediaProtocol.ts`, `ipc/<domaine>.ts`), 94 canaux comparés par script, arguments validés (`ipc/validate.ts`), contrat `window.api` dans `src/shared/api.ts` (plus de types Node dans le renderer, `qrcode/lib/browser` typé à part), preload restreint pour projection/retour.
- **Renderer** : écrans IA découpés en hooks/panneaux (DOM identique sur 58 états) ; entête, accueil de recherche Bible (exemples dans la langue de la Bible active, historique local), thème mémorisé appliqué avant rendu, vague de Captation pilotée par le micro, libellés sans jargon.
- **Validation** : 1 036 tests / 105 fichiers, 50 goldens (stables sur deux exécutions), 6 E2E Electron. Reports dans le [livrable 14](docs/livrables/14-revue-code-design-v2.md).

### Lot du 2026-10-21 — revue du code et du design, branche `develop_v2` (ACT-123)

- **Démarche** : audit parallèle de 9 zones, chaque constat vérifié par un relecteur chargé de le réfuter (129 retenus) ; 9 lots implémentés en worktrees isolés, relus, puis fusionnés dans `develop_v2` avec raccords inter-lots ; revue finale du résultat fusionné (14 constats confirmés, corrigés).
- **Direct** : restauration de sauvegarde validée puis appliquée base fermée avec redémarrage ; écran de projection débranché masqué puis restauré ; reprise après plantage des sorties ; instance unique ; moniteurs fidèles (noir/vide/accueil, fonds du déroulé) ; badge pasteur « Non assigné » ; déroulé Bible sans écrasement, suppression annulable ; sondages conservés entre onglets et non revotables à la réouverture ; minuteurs (saisie, confirmation, heure cible).
- **Sécurité/robustesse** : sandbox, garde de navigation, CSP de build, serveurs LAN bornés, délais réseau IA, TTS local arrêté à la fermeture, Electron 41.10.7 (0 vulnérabilité en production). BL-047 (chants accentués) livré.
- **Design** : la police Archivo n'était jamais chargée (nom de famille erroné) — corrigé ; jetons AA dans les 7 thèmes, focus visible, cascade nettoyée, dock des sorties repliable, troncatures corrigées, icône d'application.
- **Outillage** : tests/e2e/goldens typés (`tsconfig.test.json` dans `npm run typecheck`), options TS strictes, Vitest ESM, couverture élargie, asar allégé, contrat Node 22.16+ / 24.
- **Validation** : typage 3 configs ; **839 tests / 88 fichiers** (98 % lignes) ; **50 goldens** régénérés après inspection (références de `main` en partie périmées) ; **5 E2E Electron**. Reports (licences des 7 Bibles `licensed` embarquées, premier lancement ~41 s, découpage de `index.ts`, outillage majeur) : [livrable 14](docs/livrables/14-revue-code-design-v2.md).

### Lot du 2026-10-20 — design des treize menus (ACT-122)

- **Présentation des livres revue après retour utilisateur** : liserés verticaux remplacés par de petits pictogrammes colorés et des lignes au fond/bord discret. Noms plus contrastés, livre choisi avec coche remplaçant l'icône au même emplacement. Largeurs des colonnes et handlers inchangés, noms accessibles conservés. Typage web/build, deux comparaisons visuelles et recettes trois tailles/quatre thèmes réussis (`artifacts/bible-books-*`).
- **Largeurs et design Parcourir** : colonnes de navigation bornées à 180/80/80 px (160/72/72 px en compact), laissant 808/440 px à la lecture dans les recettes 1440/1024 px. Sous 680 px utiles, les trois sélecteurs restent regroupés au-dessus de la lecture pleine largeur. Livres avec liserés de famille, sélection sobre, numéros alignés, texte 15 px ; curseur clavier distinct même dans Studio Vert. Build et deux scénarios visuels validés, recettes 1440/1024/850 px et quatre thèmes sans débordement, flèches et Maj+flèches contrôlées (`artifacts/bible-columns-*`). Application reconstruite ouverte à **15 h 24 min 14 s** (PID **35024**), ancienne instance déjà fermée.
- **Correction du bandeau Bible dans Parcourir** : la première correction ne concernait que les résultats de recherche. `BibleSelectionHeader` est maintenant partagé entre Recherche et Parcourir ; hauteur du bandeau préservée, trois boutons sur la même ligne, versets défilant sous le bandeau. États chargement/erreur/sans sélection et raccourcis de sélection préservés. 29 tests Bible, typage web et build réussis ; deux scénarios visuels couvrent « 1 Samuel 1 », verset 2, et les trois actions à 1440/1024 px (`artifacts/bible-browser-fix-*`). Application reconstruite relancée à **15 h 15 min 10 s** (PID **21844**) après fermeture de la régie au repos ; nouveau bandeau vérifié dans la fenêtre native sur Nombres 9, pendant les essais utilisateur.
- **Recherche Bible compacte** : titre visible remplacé par un titre lecteur d'écran, champ de 38 px et aide détaillée repliée derrière « ? ». Indications utiles de saisie vide/livre reconnu et états erreur/chargement préservés. Environ 75 px de hauteur de lecture récupérés en petite fenêtre ; aide testée ouverte/refermée sans changer la requête. 32 tests Bible/i18n, typage web, build, recette isolée 1440/1024 px et cinq scénarios visuels réussis (`artifacts/bible-space-*`). Application reconstruite relancée ensuite sur demande utilisateur à 15 h 05 min 04 s (PID 32052) ; recherche compacte et bouton d'aide vérifiés dans la fenêtre native, 14 éléments du déroulé retrouvés.
- **Bandeau de sélection Bible** : titre du chapitre, compteur/plage et trois boutons regroupés sur une seule ligne dans les résultats par référence (`refpick-head`). Texte long avec ellipse/infobulle, actions sans retour à la ligne, davantage de hauteur de lecture en disposition compacte. 25 tests Bible, typage web/build et vérification isolée à 1440/1024 px réussis (`artifacts/bible-header-*`). Application reconstruite relancée sur demande explicite à 14 h 50 min 38 s (PID 2784), fenêtre Bible ouverte ; utilisateur revenu à la recherche pendant le contrôle.
- **Ajustement du dock demandé ensuite** : toutes ses commandes sont sur la ligne « Aperçu et direct » (pagination, emphase/couleurs, déroulé, vidéo et envois). Dock actif agrandi à 230–300 px, texte ajustable jusqu'à 16 px, icônes d'envoi en petite fenêtre et défilement horizontal des commandes si nécessaire. 48 scénarios visuels réussis avec quatre captures actualisées, puis six comparaisons sans actualisation ; 11 tests de projection de chants, typage/build et parcours Electron Chants réussis. Preuves `artifacts/monitor-*`. Après accord de l'utilisateur, application reconstruite relancée à **14 h 40 min 57 s**, PID **25972** ; 13 éléments retrouvés et commandes vérifiées dans la fenêtre native. Laissée sur Déroulé avec Proverbes 20:20 en aperçu et palette ouverte, sans nouvelle projection ni modification enregistrée du contenu.
- **Présentation** : `operatorDesign.css` harmonise navigation, entête sur deux lignes, panneaux, champs, actions et focus. `contentMenus.css`, `creationMenus.css` et `liveMenus.css` organisent les treize écrans. Imports réservés à `main.tsx` ; les sorties assemblée et pasteur gardent leurs références.
- **Petites fenêtres** : recherche Bible plus compacte, modèles Déroulé défilant ensemble, IA Audio en deux colonnes jusqu'à 680 px utiles, console Captation raccourcie, trois tuiles Projection accessibles et sauvegarde Paramètres dans un pied séparé des sections défilantes. Thèmes Daylight/Contraste et navigation réduite contrôlés.
- **Correction révélée par Electron** : le menu d'actions Déroulé pouvait se fermer après duplication sur un événement de défilement différé. Focus avec `preventScroll` et comparaison des positions mémorisées à l'ouverture ; un nouveau défilement ferme toujours le menu. Nouvelle régression dans `DerouleScreen.test.tsx`.
- **Validation** : suite initiale de **517 tests / 61 fichiers**, puis **62 tests ciblés** après ajustements et **22 tests Déroulé** après le correctif. Typages et build réussis. **48 scénarios visuels sans actualisation**, **4 parcours Electron validés**, dont la régie rejouée après correction (56,5 s). Journaux `artifacts/design-*` ; détail dans [le document de design](docs/design-regie.md) et [la recette Electron](docs/tests-electron.md).
- **Application** : ancienne instance inactive fermée proprement ; version de développement reconstruite relancée le 20 octobre à **14 h 24 min 09 s**, PID **2608**. Nouveau design contrôlé dans les fenêtres natives, **13 éléments du Déroulé et 4 chants retrouvés** ; application laissée sur Chants. Version inchangée `2.0.0-alpha.5`, aucun nouveau paquet ni commit.

### Lot du 2026-10-20 — brouillons Chants et longues strophes (ACT-121)

- **Brouillons** : `songDraftSession.ts` maintient source, brouillon, texte brut, mode et état de sauvegarde hors du montage de l'onglet. Réussite/échec tardifs sont retrouvés au retour. Comparaison de la source relue avant sauvegarde ; copie proposée en cas de modification/suppression externe. Aucun nouveau schéma/API.
- **Pagination** : `songPagination.ts` découpe les pages sans changer la source (six lignes estimées × 44 graphèmes). Lignes puis mots prioritaires, graphèmes indivisibles. App sépare `previewSongNav` du navigateur live ; sélection d'une page d'aperçu, envoi pasteur, emphase remappée, strophe entière au Déroulé et rejeu paginé. « Projeter ce texte » conserve le navigateur existant.
- **Sorties** : `useOutputTextFit.ts` ajuste largeur et hauteur avec titre et espace horloge/minuteur réservés ; resize/polices/thème observés, mots sans espaces repliés. Minimum de secours 18 px.
- **Validation** : typages/build et **517 tests dans 61 fichiers** réussis. Couverture des **32 modules inclus : 98,02 % lignes/instructions, 91,77 % branches, 98,11 % fonctions**. **38 comparaisons visuelles et 4 parcours Electron** réussis. Preuves des parcours et captures au [livrable 13](docs/livrables/13-chants-brouillons-pagination.md).
- **Revue finale** : l'édition de l'emphase d'un chant du Déroulé garde son ID pendant projection/navigation de la même source ; une autre source, même identique, le retire. Trois tests unitaires ajoutés et vérification de mise à jour sans doublon dans le parcours Electron.
- **Application** : version construite relancée en développement à 13 h 35 min 58 s, PID 892 ; ancienne instance inactive fermée et 13 éléments du Déroulé retrouvés. La fenêtre est laissée sur Chants, sans contenu de test ajouté. Les trois vues golden Chants repassent après le correctif final (17,0 s) ; scénario Electron Chants relancé seul et réussi (14,7 s) après ajustement des dimensions réelles Windows dans le test.
- **Limites** : brouillon en mémoire uniquement, perdu après fermeture/rechargement sans enregistrement. BL-047 documente l'asymétrie d'accents de `listSongs` préexistante (requête normalisée, colonnes seulement `lower`) ; tests de persistance utilisent la liste complète pour ne pas confondre recherche et enregistrement. Recette terrain et longs textes libres ouverts. Version inchangée, aucun commit ni paquet.

### Lot du 2026-10-20 — revue des 13 écrans et améliorations (ACT-120)

- **Contenus** : navigation/comparaison Bible ignore les réponses obsolètes et propose Réessayer. Les helpers Déroulé sérialisent les écritures, conservent le service choisi au clic et récupèrent après erreur.
- **Direct** : `useOutputSettings` protège les fonds/thèmes reçus contre l'initialisation tardive. Projection attend ses réglages, préserve le payload exact et respecte la cible texte/noir. Noir pasteur masque fond/horloge sans arrêter le minuteur. `livePayload` dans App restaure le bouton d'arrêt Direct après navigation.
- **Sondages** : `useLivePollProjection` persiste au niveau App, suit live/compteur de la même session et abandonne les réponses si contenu changé ; les votes locaux gardent une identité stricte. L'option IPC `preserveReturn` conserve le contenu dédié pasteur pendant une actualisation automatique. E2E vérifie votes hors onglet, noir assemblée non remplacé, noir pasteur conservé même après recharge.
- **Audio/paramètres** : protections contre ouverture micro/diffusion tardive, doubles départs et fuites ; TTS invalide les propositions après changement du texte ou du moteur. Chargement des paramètres réessayable, sauvegarde sans écraser les nouvelles modifications.
- **Visuels** : trois modèles de description FR/EN (accueil, prédication, annonce), aperçu, application explicite et restauration ; aucune génération automatique.
- **Application** : build de ce lot ouvert en développement (PID 37596), projection/retour ouverts, 13 éléments du déroulé utilisateur retrouvés. Atelier contrôlé visuellement et laissé sur « Modèles de description » ; aucun modèle appliqué ni appel IA lancé.
- **Validation** : typages/build, **473 tests / 58 fichiers**, couverture des **29 modules inclus 97,76 % lignes, 91,03 % branches, 97,87 % fonctions**. **35 goldens** passent après revue de 2 nouvelles références et 2 changements atelier. **3 E2E** réussis : atelier 19,9 s, posters 26,3 s, régie 1,7 min (sélecteur Accueil précisé puis parcours relancé). Preflight 0 FAIL/1 WARN (ElevenLabs optionnel absent). Journaux `artifacts/review-*-complete.log`, `review-golden-final.log`, `review-electron{,-final}.log`, `review-preflight.log`.
- **Documentation** : [livrable 12](docs/livrables/12-revue-fonctionnelle.md) avec résultat par module ; guides/index/cahier/backlog alignés. La mention de smoke portable final réussi est corrigée : Device Guard bloque toujours l'archive du 19 octobre. Aucun nouveau paquet ni contournement, version inchangée, aucun commit.
- **Suite** : BL-046 ajouté pour les brouillons Chants perdus en changeant d'onglet ; longs blocs, modèles personnels de prompts/calques avancés et recette terrain restent ouverts. Pas de nouvelle mesure démarrage ni génération IA réelle.

### Lot du 2026-10-20 — décompteur qui se fige (ACT-119)

- **Causes identifiées** : décompte par nombre de callbacks (perte des secondes si la boucle JS ralentit), limitation Electron en arrière-plan, second intervalle pouvant republier l'ancienne valeur. Navigation entre onglets ne démontait pas le moteur. Reclique sur le type courant mettait aussi en pause ; la tuile Projection envoyait un texte fixe `09:58`.
- **Correction** : temps monotone réellement écoulé, fractions conservées lors de pause/reprise et ajout de temps, rattrapage au focus/visibilité, publication unique au changement. `backgroundThrottling: false` limité aux fenêtres opérateur et retour. Reclique du type courant sans effet ; bouton « Régler le compte à rebours » ouvre Minuteurs sans démarrer ni projeter.
- **Validation** : typages et build réussis ; **389 tests / 54 fichiers**, dont 12 nouvelles régressions du moteur. Couverture des **27 modules inclus** : 97,60 % lignes/déclarations, 90,29 % branches, 97,77 % fonctions. Parcours Electron principal réussi en **55,2 s** avec console masquée, avancement du retour et rattrapage d'un blocage JS de 2,3 s ; **2 goldens ciblés** passent sans actualisation. Journaux `artifacts/timer-{typecheck,build,unit,electron,golden}.log`.
- **Application** : mode de développement relancé (PID 16000), 13 éléments existants retrouvés ; nouveau raccourci contrôlé visuellement après défilement, puis application laissée sur Minuteurs, prête à démarrer. Aucun minuteur de test ni contenu créé dans le profil utilisateur.
- **Limites** : le scénario intermittent exact de l'utilisateur reste à confirmer ; les causes ci-dessus sont vérifiées par le code et les tests. Pas de mesure d'endurance, de veille matérielle ni de nouveau benchmark démarrage ; les mesures ACT-118 restent historiques. Aucun nouveau paquet ni tentative sur l'exécutable bloqué Device Guard. Version inchangée, aucun commit.

### Lot du 2026-10-19 — optimisation du démarrage (ACT-118)

- **SQLite** : `listBooks` borne l'index par version et livre ; le contrôle du corpus s'arrête au seuil existant de 1 000 versets ; catalogue, fonds et tags inchangés ne sont plus réécrits. Au premier profil neuf uniquement, import en transaction globale avec savepoint par Bible et reconstruction FTS unique. Les tests simulent des erreurs de restauration/reconstruction, pas une coupure physique.
- **Renderer** : 12 écrans secondaires à la demande ; JS d'entrée opérateur 598 145 → 220 300 octets. Chargement/erreur/nouvelle tentative locaux, commandes et minuteurs restent montés.
- **Réception initiale** : le preload conserve les derniers états avant abonnement React ; une nouvelle projection invalide l'ancien contenu pasteur. Les sorties rejouent le contenu après rechargement. Les commandes vidéo ne sont pas rejouées. Le parcours Electron vérifie le PNG exact, un abonnement tardif et une recharge sans second envoi. La dernière revue distingue `undefined` (miroir) de `null` (effacement explicite) côté main : le parcours principal renforcé repasse en 44,3 s, avec effacement/recharge puis nouvelle projection/recharge. Le paquet reconstruit après ce dernier correctif n'a pas été remesuré au démarrage ; les hash et résultats du banc restent ceux du build mesuré.
- **Validation** : typages main/web et build, **373 tests dans 53 fichiers**, couverture des 26 modules inclus **97,67 % lignes/déclarations, 90,80 % branches, 97,70 % fonctions** ; **3 E2E et 33 goldens passent**. Le test clavier attend maintenant la disponibilité réelle du chunk, avec délai maximal borné pour l'instrumentation.
- **Mesure** : comparaison AB/BA de 10 processus par build, profils synthétiques et fenêtres visibles, sans débogueur : p50 8,91 → 7,91 s, p95 9,60 → 8,09 s (−15,68 %). Premier import 65,30 → 41,62 s, un profil neuf distinct par build. Les premiers diagnostics qui masquaient l'opérateur via `windowsHide` sont exclus de la comparaison finale. [Rapport et limites](docs/livrables/07-performance-preflight.md). Le seuil de 5 s reste ouvert ; aucun réglage de focus/throttling de production n'a été modifié.
- **Suite technique** : réduire le délai de chargement/rendu, qualifier mémoire/endurance/sorties physiques. La course distincte entre les valeurs initiales de paramètres et un fond/thème reçu ensuite n'est pas modifiée par ce lot ; à couvrir avant de généraliser la garantie de synchronisation à tous les paramètres. NSIS/signature, qualité IA et recette pilote restent ouverts. Version inchangée, aucun commit.
- **Paquet final** : ZIP reconstruit et intégrité vérifiée, mais le lancement de l'exécutable est bloqué par Device Guard (code 4551), avant Electron. Ne pas assimiler le smoke réussi du build précédent à une validation du paquet final. [État et empreinte](docs/livrables/06-packaging-distribution.md) ; aucun contournement de la politique Windows.
- **App utilisateur** : mode de développement habituel relancé à **16 h 14 min 56 s (Europe/Paris)**, PID **9940** ; Bible visible, 14 versions, déroulé de **13 éléments** retrouvé, projection et retour ouverts. Aucun contenu de test créé dans ce profil.

### Lot du 2026-10-19 — atelier visuels, médias et qualification locale

- **ACT-113** : références style/couleur/base, retouches, 1–4 variantes, composition texte/logo/cadrage, PNG persistant et historique SQLite. Original conservé, copie aplatie, archivage sans suppression des médias utilisés. Guide opérateur : [11-atelier-visuels.md](docs/livrables/11-atelier-visuels.md). Cloud vérifié avec un serveur simulé uniquement ; aucun appel facturable dans ce lot.
- **ACT-114/115** : vignettes vidéo PNG persistantes générées par Chromium isolé (pas de dépendance FFmpeg), cache et reprise sur erreur ; traduction FR/EN étendue aux écrans de régie et modules secondaires.
- **ACT-116** : délais Bible 0/120 ms, banc Electron avec 14 versions. Recherche et projection sous les seuils mesurés, mais démarrage p95 13,68 s sous instrumentation ; mémoire et endurance vidéo non qualifiées. BL-002 reste ouvert ; [rapport](docs/livrables/07-performance-preflight.md).
- **Validation** : typage/build, **352 tests dans 50 fichiers**, couverture des 24 modules inclus 97,56 % lignes/déclarations, 90,48 % branches, 97,47 % fonctions ; **3 parcours Electron et 33 comparaisons visuelles réussis**. Le profil utilisateur n'est pas utilisé par les tests.
- **ACT-117 / BL-003 en cours** : ZIP portable construit et vérifié, smoke test du vrai paquet réussi avec les 14 Bibles, projection et persistance après relance. NSIS échoue à la création du désinstalleur ; son exécution diagnostique a été refusée par la validation automatique (risque fichiers/registre), sans contournement. L'auxiliaire incomplet est isolé dans les artefacts et ne doit pas être distribué. Installation machine vierge et signature ouvertes ; [détails/empreinte](docs/livrables/06-packaging-distribution.md).
- **Suite utile** : profiler le démarrage hors débogueur, qualifier l'endurance vidéo et les sorties réelles, compléter les modèles de prompts et outils avancés du cahier. Les décisions juridiques, matérielles et de recette figurent toujours dans le suivi. Version inchangée, aucune modification commitée.
- **App relancée** à 14 h 30 min 49 s (Europe/Paris), PID 28392 : 13 éléments du déroulé conservés, atelier IA Visuels ouvert avec les nouvelles commandes ; aucun appel IA ni contenu de test créé dans ce profil.

### Lot du 2026-10-19 — recherches Bible courtes et modèles de déroulé

- **BL-045 / ACT-111** : le mode Mots-clés accepte un mot d'au moins deux caractères (`amour`, `foi`), deux mots (`car dieu`) et les expressions. Le filtre de score ≥ 20 % reste appliqué ; le mode Référence conserve son parcours.
- **BL-042 / ACT-109** : copies complètes indépendantes et modèles nommés conservés dans SQLite. Créer depuis un modèle produit un nouveau programme sans écraser l'original ; noms/compteurs, ordre, libellés, contenus projetables, fonds/voiles et durées sont repris. Le programme courant choisi est conservé après relance.
- **Validation du lot réussie** : typage backend/frontend, build, 299 tests dans 47 fichiers ; couverture de 20 modules explicitement inclus : 97,11 % lignes/déclarations, 90,64 % branches, 97,77 % fonctions, seuil agrégé de 80 %. E2E Electron réussi en 55,8 s, avec recherches courtes réelles et persistance/indépendance des programmes. 31 scénarios visuels validés : 26 comparaisons initiales, 3 références Déroulé actualisées et 2 vues Modèles ajoutées après revue, puis les 5 comparaisons ciblées réussies sans actualisation. [Preuves et limites](docs/livrables/01-rapport-couverture-objectifs.md#validation-du-lot-bible-et-modèles-de-déroulé). ACT-109/111 et BL-042/045 sont clôturés ; objectifs 3 et 12 livrés dans ce périmètre, soit 13 livrés et 3 partiels (5/9/16).
- **ACT-112** : doublon médias corrigé et inventaire documentaire vérifié ; aucune modification de portée fonctionnelle. Les autres objectifs partiels, les recettes P0 et les décisions commanditaire restent ouverts.

### Session du 2026-10-19 — régie et revue du plan, version inchangée

- **Chants** : une strophe par bloc séparé par une ligne vide ; les retours simples et listes sont conservés. L'exemple « Oikodomeo / Qui signifie » produit deux strophes. Les anciens chants sont normalisés à la lecture sans migration ; un enregistrement explicite persiste le découpage. L'application a été relancée à 11 h 56 et « Predication » contrôlé avec deux strophes.
- **Accueil** : bouton maison, `H` et vignette utilisent le fond/voile de la cible Accueil, sans texte, avec mise à jour immédiate.
- **Fiabilité** : erreurs, chargement et concurrence traités dans Chants/Médias/Déroulé ; sélection/aperçu distincts du direct ; filtrage média sans perte du pilotage ; raccourcis protégés pendant la saisie. Comptes à rebours enregistrables en SQLite, distincts du décompte actif.
- **Contrôles** : 266 tests dans 46 fichiers ; couverture des 17 modules inclus : 97,15 % lignes/déclarations, 89,18 % branches, 97,95 % fonctions. La suite visuelle a identifié deux références obsolètes, revues puis actualisées. Typage, build et E2E Electron validés le même jour avant cette passe documentaire. Bilan détaillé dans le [rapport de couverture](docs/livrables/01-rapport-couverture-objectifs.md).
- **Écarts rétablis dans le plan** : modèles/duplication d'un déroulé complet (BL-042), recherches Bible d'un/deux mots bloquées par le seuil de trois mots (BL-045), recettes P0 non exécutées. Les seuils des procédures de performance sont alignés sur le cahier ; les mesures SQL/JSON ne prouvent pas la latence jusqu'à l'écran.
- **État de travail** : modifications locales non commitées ; version `2.0.0-alpha.5` conservée ; aucun nouvel installateur signé ni validation terrain déclarés. Les bilans ci-dessous sont historiques, y compris leurs anciens « reste à faire ».

### Session du 2026-07-25 au 2026-07-26 — V2 `2.0.0-alpha.1` → `alpha.5`
- **IA Audio alpha.1** : suggestions explicables, confiance, preuve et historique SQLite avec statut opérateur ; corpus FR/EN initial.
- **IA Audio alpha.2** : transcription continue OpenAI Realtime/WebRTC, VAD local et métriques p50/p95 ; `whisper.cpp` retenu comme candidat offline après qualification.
- **Sondages alpha.3** : serveur HTTP/SSE local, QR et page mobile, anti double-vote anonyme, cinq modes projetés, export CSV/JSON et archive supprimable.
- **Text to Speech alpha.4** : voix du compte ElevenLabs, trois modèles, réglages avancés, génération/lecture/export MP3 et historique SQLite. Les trois exports fournis sont importables comme aperçus locaux privés ; aucun téléversement ou clonage implicite.
- **Text to Speech alpha.5** : Chatterbox Multilingual V3 local devient le mode par défaut. Un audio MP3/WAV importé sert de référence de timbre après confirmation des droits, puis génère un WAV français ou anglais sans clé API et sans téléversement. Installation Python 3.11 isolée automatisée ; le mode ElevenLabs est conservé en option. Le bouton **Améliorer avec l’IA** prépare la ponctuation, les respirations et les paragraphes dans un aperçu avant application ; avec Eleven v3 uniquement, il peut proposer des balises expressives comme `[excited]`, `[whispers]` ou `[thoughtful]`. L’original reste annulable et l’absence de clé OpenAI ne bloque pas la synthèse locale.
- **Finition débit et lisibilité TTS** : le réglage de vitesse, auparavant transmis mais ignoré par le worker local, est désormais appliqué au WAV par changement de tempo avec hauteur préservée. Le mode local démarre sur **Posé `0,80×`**, propose quatre préréglages et un curseur `0,70×`–`1,20×`. La grille responsive garde les modèles vocaux, la bibliothèque et l’action de génération lisibles à 960 × 780.
- **Validation alpha.5** : génération réelle d’un WAV mono 24 kHz de 4,68 s avec Koraly sur CPU ; le test Audrey fourni passe de 23,64 s à 29,55 s à `0,80×`. 207 tests Vitest, couverture 96,15 % lignes/déclarations et 89,02 % branches, 26 scénarios golden, build/typecheck, E2E Electron et preflight verts. Le seul WARN préflight est attendu : ElevenLabs optionnel non configuré. Les mesures comparatives de qualité et de durée sur les trois voix ainsi que les validations audio/réseau du site restent des gates terrain.

### Session du 2026-06-15 — v1.3 → v1.4
Refonte sur 4 axes :
- **Légal & Bibles** : classification des versions par statut de licence (§6.4 — domaine public embarquable vs API vs import) ; section **RGPD** (§29).
- **Rigueur technique** : NFR **chiffrées** (§21.1) ; modèle de données complété (canons, tokenizer FTS5, `users`, `announcements`, `projection_history`, `embeddings`, conventions FK/index — §19.15–19.19) ; architecture **capture audio temps réel** (§30) ; **exploitation** (multi-écran, MAJ, signature de code, logs — §31).
- **Traçabilité** : table des matières, glossaire (§35), **convention REQ-ID + annotation complète §5–§14**, §24.8, matrice (§34).
- **Complétude** : matrice des rôles (§28), analyse concurrentielle (§33), stratégie de tests (§32).

### Session du 2026-06-15 — v1.4 → v1.5
- **Nouveau module §36 — Captation et enregistrement audio/vidéo** : enregistrement audio depuis la **table de mixage** + captation vidéo multi-caméra via **clients mobiles** (smartphones). 43 exigences `REQ-REC`.
- Répercussions : tables `capture_sessions` / `camera_clients` / `recordings` / `recording_tracks` (§19.20–19.23) ; schéma d'architecture (§18) ; phasage MVP (§23) ; matrice des rôles (§28) ; inventaire RGPD (§29) ; traçabilité (§34) ; références (§27) ; glossaire (§35).

### Session du 2026-06-15 — v1.5 → v1.6
- **§6.5 — Catalogue biblique du MVP** (décision ACT-002) : socle embarqué 100 % domaine public — **FR** : LSG (défaut), Darby, Ostervald 1877, Martin ; **EN** : KJV (défaut), WEB, ASV. Crampon 1923 et versions protégées renvoyées vers API/import. Stratégie §6.4 alignée.

### Session du 2026-06-15 — v1.6 → v1.7
- **Stack de développement actée** (§17.1, ACT-019) : desktop figé sur **Electron + React + TypeScript** (langage = **TypeScript**) ; **backend cloud futur optionnel = Spring Boot/Java** (§23.3, §26).

### Session du 2026-06-15 — v1.7 → v1.8
- **Périmètre V1 (MVP) figé** (§23.1, ACT-017) : V1 = outil de projection **100 % hors-ligne** ; **génération d'images IA et sondages reportés en V2**. Matrice §34 mise à jour (REQ-IMG, REQ-POLL → V2). Reste à faire valider par le commanditaire (ACT-020).

### Session du 2026-06-15 — v1.8 → v1.9
- **Conception V1** : schéma SQL exécutable (`db/`), maquettes 4 thèmes → **Studio retenu**, Studio décliné sur les 7 écrans V1 (`mockups/`).
- **§15.1 — Fond d'image + emphase de mots** (`REQ-DISP-001 → 004`, V1) : image/vidéo de fond par élément + voile de lisibilité ; mise en valeur de mots à la projection (couche d'affichage, texte source intact). Démontré dans la maquette projection.

### Session du 2026-06-15 — v1.9 → v1.10
- **§4.4 — Sorties de projection** (`REQ-SCR-001 → 005`, V1) : choix du moniteur de projection, réassignation à chaud, **projection miroir multi-écran** ; contenu indépendant par écran en V2+. `app_settings` complété (affectation des écrans, revalidé). Sélecteur de sorties ajouté à la maquette.

### Session du 2026-06-15 — Scaffold du projet (ACT-023)
- **Projet Electron + React + TypeScript** initialisé (electron-vite) : `src/main` (fenêtres opérateur + projection, multi-écran, IPC, SQLite), `src/preload` (API typée), `src/renderer` (React, thème Studio).
- **Tranche verticale fonctionnelle** : recherche biblique (référence + FTS5 préfixe, insensible aux accents) → **projection** (verset, écran noir/vide, masquer). Couche base **validée** via `node:sqlite`.
- **Vérifié dans l'environnement courant** : `npm install --ignore-scripts` (471 paquets), **`npm run typecheck` OK**, **`npm run build` OK** (main + preload + 2 pages renderer bundlés). Le code compile et se bundle de bout en bout.
- **Lancement GUI (`npm run dev`) non possible ici** : cet environnement n'a ni Python/MSVC (pour compiler better-sqlite3) ni le binaire Electron. À lancer sur une machine de dev outillée (Python + VS Build Tools). Pour les utilisateurs finaux, l'installeur electron-builder embarque le binaire natif compilé → aucun build tool requis côté église. Voir ACT-028.

### Session du 2026-06-15 — Visualisation navigateur + module Chants
- **Mock navigateur de `window.api`** (`src/renderer/src/lib/api.ts`, `isElectron` détecte le contexte) : permet de développer l'UI et de la **visualiser au navigateur** (HMR) sans Electron ni SQLite natif. Les composants utilisent `api` (de ce module), plus `window.api` directement.
- **App visualisée** : build servi via `mockups/_serve.mjs` (port 4178) → fenêtres opérateur + projection rendues et vérifiées.
- **Module Chants implémenté** (ACT-030) : `songs`/`getSong` dans `db.ts` (réel) + IPC + mock + écran Chants (`App.tsx`) avec sections projetables ; seed `db/seed_dev_songs.sql`. Typecheck + build OK.
- Reste à implémenter : **Médias, Déroulé, Minuteurs, Paramètres** (mêmes patterns).

### Session du 2026-06-15 — Tous les écrans V1 (ACT-031)
- **Médias, Déroulé, Minuteurs, Paramètres implémentés** d'après `v1-screens-studio`. **Refactor** : un composant par écran sous `src/renderer/src/operator/screens/`, contrat `Stage` (`operator/stage.ts`) pour piloter aperçu/projection. API étendue (`media`, `deroule`, `settings`) côté preload + DB réelle (`db.ts`) + mock.
- **Minuteurs** = compte à rebours **fonctionnel** (démarrer/pause/réinit/+1/+5, projetable). **Projection** gère désormais verset (fond/voile/emphase), chant, **image**, **timer**, texte, écran noir/vide.
- **7 écrans vérifiés au rendu** (typecheck + build OK). V1 fonctionnellement complète côté UI (données réelles en Electron, mock au navigateur).
- **Correctif (manques maquette)** : ajout de l'**écran Projection** opérateur (`screens/ProjectionScreen.tsx` — barre Fond d'image/Voile/Mettre en valeur/Style, aperçu WYSIWYG, emphase de mots cliquable, vignettes d'états) et du **sélecteur de sorties** (`OutputSelector.tsx` — moniteurs, miroir, écran de retour) dans le bandeau. Nav passée à 7 onglets. Vérifié au rendu.

### Session du 2026-06-15 — Fin du statique : fonctions V1 opérationnelles (ACT-033)
- **Couche d'écriture** ajoutée partout : SQLite réel (`db.ts` : createSong/saveSong/removeSong, saveDeroule, saveSettings, insertMedia) + IPC + **mock mutable** (les actions changent réellement les données en session).
- **Chants** : CRUD complet (créer / éditer titre·auteur·CCLI·sections / supprimer). **Déroulé** : ajout/suppression/réordonnancement/duplication **persistés**. **Paramètres** : `<select>` éditables + bouton Enregistrer. **Médias** : import (dialogue fichier en Electron ; ajout en mock). **Minuteurs** : durée/seuil/heure-cible éditables + types horloge/chrono/décompteur/heure-cible fonctionnels.
- Vérifié au rendu (Chants création+édition, Paramètres, Médias import) ; typecheck + build OK.
- **Reste mineur (cosmétique/Electron)** : libellés d'en-tête (« Culte du dimanche », date, FR), boutons Sauvegarder/Restaurer (backup), bascule « écran de retour » non persistée, réassignation réelle des fenêtres multi-écran (Electron). Import réel des versets (ACT-022) toujours à faire.

### Session du 2026-06-15 — Migration node:sqlite + app lancée (ACT-036/028)
- **Erreur « Electron uninstall » résolue** : venait de l'install `--ignore-scripts` (binaire Electron absent).
- **Migration `better-sqlite3` → `node:sqlite`** (module intégré, FTS5 inclus) : `db.ts` adapté (DatabaseSync, `txn()` au lieu de `.transaction()`, checkpoint+copie pour la sauvegarde), `better-sqlite3`/`@electron/rebuild` retirés, Electron bumpé à **41** (Node 24), `@types/node` → 24. **Plus aucune compilation native** : ni dev, ni utilisateurs finaux.
- **Vérifié** : `npm install` (sans build tools) OK, `node:sqlite`+FTS5 (accents) OK dans Electron 41, typecheck + build OK, **`npm run dev` démarre l'app sans erreur**.
- Doc mise à jour : cahier → **v1.11** (§17.1/§26), README et guide (suppression de la contrainte build tools).

### Session du 2026-06-15 — Finitions V1 (ACT-034)
- **En-tête dynamique** : titre de service + **date réelle** + langue (vérifié : « Culte du dimanche · lundi 15 juin », chip FR).
- **Sauvegarde/Restauration** : backup SQLite en ligne (`db.backup`) via dialogue Electron ; restauration par copie de fichier (redémarrage requis) ; mock = message. Bouton **Importer une Bible** (Paramètres) → handler `bible:import` + parser `importBible` (format `db/sample-bible-import.json`).
- **Multi-écran réel (Electron)** : `screens:setProjection` déplace la fenêtre de projection sur le moniteur choisi (plein écran) ; `screens:setMirror` ouvre/ferme des fenêtres **miroir** par écran ; `projection:show` diffuse à **toutes** les sorties. Non vérifiable au navigateur (Electron requis).
- **Import des versets (ACT-022)** : mécanique prête ; reste à **obtenir** les fichiers PD (eBible.org/Zefania) puis importer — pas de données à charger dans cet environnement.
- Typecheck + build OK.

### Session du 2026-06-15 — 7 Bibles PD chargées et livrées (ACT-022, v1.12)
- **Données obtenues, converties, chargées** : ≈ **218 000 versets** sur les 7 versions.
  - Sources à **licence redistribuable explicite** : **eBible.org** USFX (`fraLSG`→LSG, `fra_fob`→OST, `eng-kjv`→KJV — *Redistributable=True / public domain*) + **getbible.net** JSON (`darby`→DRB, `martin`→FMAR, `web`→WEB, `asv`→ASV — *Public Domain*). Modules **CrossWire/SWORD écartés** (KJV en GPL, Segond « permission to CrossWire ») bien que le texte soit PD — conformité §6.4.
- **Chaîne reproductible** : [scripts/download-bibles.sh](scripts/download-bibles.sh) → [scripts/build-bibles.mjs](scripts/build-bibles.mjs) (gère USFX via `bcv="LIVRE.CH.V"` et getbible `nr` 1–66 ; retire notes/réf./titres, nettoie le texte) → [scripts/gzip-bibles.mjs](scripts/gzip-bibles.mjs) → [scripts/verify-import.mjs](scripts/verify-import.mjs).
- **Embarquées** dans `bibles/*.json.gz` (~9,6 Mo) + `extraResources` (electron-builder), **auto-importées au 1er lancement** par `seedBundledBibles()` ([src/main/db.ts](src/main/db.ts)) — idempotent (ignore les versions déjà chargées), tolérant aux erreurs.
- **Vérifié** : import dans le **vrai schéma** SQLite (FTS sync **217 784 = 217 784**), recherche par référence + **FTS5 insensible aux accents** (`eternel`→« L'Éternel »), contrôles qualité (0 entité/balise/collage/espace résiduel, 66 livres, PSA=150 ch.), et **dans l'app réelle** (`npm run dev` → logs `[bibles] … versets importés` pour les 7, démarrage propre).
- Typecheck OK. Cahier → **v1.12**.

### Session du 2026-06-15 — Références multi-versets + navigateur de livres (ACT-037, v1.13)
- **Références multi-versets** (§5.1, `REQ-BIB-007`) : plages `Jean 3:17-19`, listes `Jean 3:16;18;20`, combos `3:16-18;20`. `parseVerseSpec` + requête `verse IN (...)` dans [src/main/db.ts](src/main/db.ts) (et mock). Dans l'UI, les versets d'un même chapitre offrent une **projection groupée** (« Projeter les N versets ») en plus de la projection individuelle — rendu **un verset par ligne avec le numéro dans un badge coloré** (payload `verse.verses[]` + `Slide.verses[]`, classes `.vlines/.vrow/.vbadge`, dans le moniteur opérateur ET la fenêtre de projection).
- **Navigateur de livres** (§5.5, `REQ-BIB-039/040/041`) : nouveau composant [BibleBrowser.tsx](src/renderer/src/operator/screens/BibleBrowser.tsx) — grille des **livres colorée par section** (Pentateuque/historiques/poétiques/prophètes/évangiles/Actes/épîtres/Apocalypse) → **chapitres** → **versets** → volet de **lecture**. **Sélection multiple de versets** : souris (clic / Maj+clic plage / Ctrl-Cmd+clic ajout) **et clavier** (flèches, Maj+flèches, Ctrl/Cmd+A, Échap, Entrée=projeter) ; surlignage dans la grille + la lecture ; util partagé [lib/verses.ts](src/renderer/src/lib/verses.ts) (`refRange`). Onglets **Recherche / Parcourir** dans [BibleScreen.tsx](src/renderer/src/operator/screens/BibleScreen.tsx).
- Backend : `listBooks` (livres + nb de chapitres + section) et `listChapterVerses` ; IPC `bible:books` / `bible:chapterVerses` (preload + mock 66 livres pour la visualisation navigateur).
- **Ajout au déroulé** (`REQ-BIB-042`) : bouton « + Déroulé » sur la recherche (groupe + chaque résultat) et la sélection du navigateur → ajoute le passage au déroulé du culte avec libellé auto (`Genèse 1:2-5 (LSG)`) + confirmation. Helper [lib/deroule.ts](src/renderer/src/lib/deroule.ts) (`addToDeroule`). L'élément **mémorise le contenu projetable** (nouvelle colonne `service_items.payload` JSON, **migration** idempotente dans `initDb`/`migrate()` ; `DerouleItem.payload?`) → `projectItem` **reprojette le passage exact** (badges) au lieu du seul libellé. **Vérifié** : migration headless (idempotente, round-trip JSON), et bout-en-bout au navigateur (ajout → Déroulé → clic → moniteur affiche les versets badgés).
- **Auto-ajustement de la projection** (`REQ-DISP-005`, [Projection.tsx](src/renderer/src/projection/Projection.tsx)) : `useLayoutEffect` qui réduit la police du verset par **dichotomie** (max 64px, min 22px) jusqu'à ce que `.pc` tienne dans ~94 % de la hauteur d'écran, recalcul au `resize`. Corrige le **débordement/troncature** d'un passage multi-versets. Vérifié sur la page projection : 3 versets → 32px, 6 versets longs → 22px, tout tient sans coupure.
- **Pagination des passages longs** (`REQ-DISP-006`, [App.tsx](src/renderer/src/operator/App.tsx)) : `stage.go` d'un passage multi-versets le découpe en **pages de versets entiers** (`paginate`, budget ~340 car.) ; l'opérateur défile **page par page** par **3 moyens synchronisés** : boutons transport **◀ ▶** (auparavant inactifs), boutons **◀ i/n ▶ sur le moniteur « en direct »** (`.monpage`), et **clavier PageUp/PageDown** (hors saisie de texte). Indicateur « i/n » + désactivation aux bornes ; chaque page affiche **sa propre plage** (`pageReference`) et bénéficie de l'auto-ajustement. Le moniteur live reflète la page courante. **Sélecteur « versets/page »** dans la barre transport (`perPage` : `'auto'` budget caractères, ou `1`…`6` versets/page) → `changePerPage` re-pagine le passage en direct (position conservée). **Vérifié** au navigateur : 19 versets → Auto 7 pages, 2/page → 10, 3/page → 7, 5/page → 4, 1/page → 19 ; navigation (transport + moniteur + clavier) toutes synchronisées ; bornes OK. → un passage de **n'importe quelle longueur** est projetable confortablement, densité réglable.
- **Mise en valeur de mots** (`REQ-DISP-003`, [App.tsx](src/renderer/src/operator/App.tsx)) : bouton « Mettre en valeur » sur le moniteur **Aperçu** → mots cliquables (composant `Words`). **Sélection positionnelle** : clés `` `${vid}:${i}` `` (vid = numéro de verset, ou 0 pour un texte simple ; i = index du token) → surligne le mot **précis**, pas les occurrences identiques ; **Maj+clic = phrase** (remplit les index pairs entre l'ancre et le clic). **Couleur au choix** : `emphColor` + palette `EMPH_COLORS`, propagée via `emphasisColor` (payload/Slide) et la **variable CSS `--emph`** posée sur les `.slidebox`/`.pc` (`.hl { color: var(--emph,#f1c875) }`). `Projection.renderVerse` + `ProjectionScreen` alignés sur le modèle positionnel. `projectPreview` fusionne emphase + couleur et traverse la pagination. **Compatible multi-versets / badges / pagination.** Bouton **« + Déroulé » sur l'aperçu** (`addPreviewToDeroule`) qui **capture l'emphase** → l'élément de déroulé la mémorise (`service_items.payload.emphasis`) et `projectItem` la **rejoue** (slide live inclut `emphasis`). Vérifié au navigateur : clic Dieu/aimé/vie → aperçu + en direct surlignés ; round-trip déroulé (« monde/Fils » ajouté → rejoué à l'identique).
- **Édition de l'emphase depuis le déroulé** : bouton « Éditer » par élément verset ([DerouleScreen.tsx](src/renderer/src/operator/screens/DerouleScreen.tsx)) → `stage.loadForEdit(payload, id)` rouvre l'élément dans l'aperçu (emphase + mode emphase, `editingDerouleId`). Le bouton « + Déroulé » devient **« Mettre à jour »** → `updatePreviewInDeroule` → `updateDerouleItem(id, {payload})` ([lib/deroule.ts](src/renderer/src/lib/deroule.ts)). Vérifié : monde+Fils → édité monde+vie → Mettre à jour → rejeu = monde+vie. **Rafraîchissement immédiat** : App expose un compteur `derouleRev` (incrémenté après ajout/mise à jour depuis l'aperçu) passé en `refreshKey` à `DerouleScreen`, qui recharge alors ses éléments — le rejeu depuis la liste **sans changer d'onglet** reflète aussitôt la modification (vérifié au navigateur).
- **« Traitement Bible » appliqué aux chants** (`REQ-SONG-019`) : le payload `kind:'song'` porte désormais `emphasis`/`emphasisColor` ; `Projection` auto-ajuste et rend l'emphase pour `song`/`text` (`renderVerse`, var `--emph`) ; `App` (projectPreview/addPreviewToDeroule/updatePreviewInDeroule/loadForEdit) et `DerouleScreen` traitent `song` comme `verse`. [ChantsScreen.tsx](src/renderer/src/operator/screens/ChantsScreen.tsx) : Aperçu transmet le payload, **« + Déroulé »** par section. → un chant a auto-ajustement, mise en valeur de mots + couleur, ajout au déroulé (rejouable/éditable). Vérifié au navigateur (emphase turquoise aperçu+direct, +Déroulé chant rejoué/éditable, auto-fit 64→22px). **Reste à faire (proposé)** : pagination **section par section** (◀▶) d'un chant — l'infra `paged` est verset-centrée (`VerseLine[]`), à généraliser pour des « pages » de sections.
- **Recueils de chants + onglet Parcourir** (`REQ-SONG-020/021`) : tables `song_collections` / `song_collection_items` (schéma + migration `CREATE IF NOT EXISTS` dans `migrate()`), fonctions `listCollections`/`createCollection`/`renameCollection`/`removeCollection`/`songsInCollection`/`getSongCollections`/`setSongCollections` (db.ts) + IPC (`collections:*`, `songs:collections`/`setCollections`) + preload (`api.collections.*`, `api.songs.collections/setCollections`) + mock. UI : bascule **Bibliothèque/Parcourir** dans [ChantsScreen.tsx](src/renderer/src/operator/screens/ChantsScreen.tsx) ; Parcourir = arbre recueil→chants (compteur, dépliage `.crow`/`.row.sub`, créer/supprimer) ; affectation par **puces** (`.recueil-chips .cp`) dans la fiche du chant (`setSongCollections`). Un chant peut être dans **plusieurs** recueils (M-N). Vérifié headless (migration/cascade) + au navigateur.
- **Glisser-déposer des recueils** (`REQ-SONG-022`) : `addSongToCollection` (ajout en fin, `display_order` max+1) et `reorderCollectionSongs` (UPDATE `display_order`) ; `songsInCollection` trie par `display_order`. IPC `collections:add`/`reorder`, preload `api.collections.add/reorder`, mock (ordre). UI HTML5 DnD : en-têtes `.crow` = cibles d'ajout (surbrillance `.crow.dz`), lignes `.row.sub` draggables (réordonnancement même recueil, sinon ajout), poignée draggable sur la fiche du chant (source « depuis la bibliothèque »). Données de drag = `{songId, fromColl}` (JSON). Vérifié au navigateur (DataTransfer simulé : ajout 1→2, réordonnancement) + SQL headless.
- **Listes du déroulé cliquables partout** : helper partagé `projectDerouleItem(item, stage)` ([operator/stage.ts](src/renderer/src/operator/stage.ts)) — `DerouleScreen.projectItem` et la carte « Déroulé du culte » de [BibleScreen.tsx](src/renderer/src/operator/screens/BibleScreen.tsx) l'utilisent (clic → projette, rejoue le payload exact). CSS `.row.clk`. Vérifié.
- **Médias : import + aperçu visuel (images ET vidéos)** (`REQ-MED-019`) : protocole **`media://`** (`registerSchemesAsPrivileged` avant ready + `protocol.handle` → `net.fetch(pathToFileURL(file))`, streaming + Range vidéo) ; `getMediaPath`, `insertMedia` détecte le type par extension (`VIDEO_EXT`) et n'insère `image_assets` que pour les images ; `listMedia` renvoie `src='media://m/<id>'`. Dialogue d'import images+vidéos. [MediasScreen.tsx](src/renderer/src/operator/screens/MediasScreen.tsx) : grille `<img>`/`<video poster muted>` (badge ▶), panneau d'aperçu (image ou `<video controls>`), clic=aperçu / double-clic=projeter. [Projection.tsx](src/renderer/src/projection/Projection.tsx) : `payload.image.src`/`mediaType`/`poster` → `<img/video class="pmedia" object-fit:cover>` plein écran (sinon couleur). Mock = vignettes SVG data-URL (vérifiable au navigateur). Les moniteurs **Aperçu/En direct** affichent le **visuel** du média (`Slide.media` + `SlideBox` → `<img>`/`<video poster>`, `.mslide`) — MediasScreen transmet `media` au slide (aperçu + projection). Vérifié (UI + projection + moniteurs au navigateur, boot Electron sans erreur protocole). **Contrôles vidéo en projection** (`REQ-MED-010→014`) : `VideoControl` + `api.projection.control` → IPC `projection:control` (diffusé) → `Projection` agit sur `<video ref>` (`onControl`) ; barre dans l'en-tête du moniteur « en direct » (`.vidctl` : lecture/pause, stop, muet, volume, boucle) ; fenêtre projection `autoplayPolicy: no-user-gesture-required` ; mock = `BroadcastChannel('ipl-control')`. Vérifié (opérateur émet, projection répond : volume/muet/boucle/pause/stop). **Reste** : génération d'un vrai poster vidéo (FFmpeg, `REQ-MED-016`).
- **Réordonnancement du déroulé par glisser-déposer** ([DerouleScreen.tsx](src/renderer/src/operator/screens/DerouleScreen.tsx)) : poignée `.grip` draggable (`onDragStart` + `setDragImage(row)`), lignes `.drow` cibles (`onDragOver`/`onDrop`), états `dragIdx`/`overIdx`, classes `.drow.over`/`.dragging`. `onDrop` → splice + `commit` (renumérote + persiste). Flèches Monter/Descendre conservées. Vérifié (« Annonces » 5→2).
- **Vérifié** : logique dans le vrai schéma (plages/listes/combos exacts, 66 livres, Jean 3 = 36 v.) ; typecheck + build OK ; rendu **navigateur** (livres colorés, chapitres/versets, lecture) et **bloc groupé** vérifiés au navigateur. Cahier → **v1.13**.

---

## 4. Décisions clés (déjà actées)

- **Catalogue biblique réaliste** : ne livrer en standard que le **domaine public**. Catalogue MVP **figé** (§6.5, ACT-002) — FR : **LSG (défaut)**, Darby, Ostervald 1877, Martin ; EN : **KJV (défaut)**, WEB, ASV. Crampon 1923 et toutes les versions protégées passent par **API sous licence** ou **import utilisateur**. Ne pas promettre les 19 versions FR « clé en main ».
- **Convention d'exigences** : `REQ-<MODULE>-<NNN>`, un identifiant par exigence atomique vérifiable.
- **Caméras mobiles** : application **web (navigateur)** recommandée plutôt qu'une app à installer ; appairage par **QR code** (réutilise l'infra des sondages).
- **Audio = source console** : l'audio de la table de mixage est la référence (qualité), pas les micros de téléphone.
- **Contrôle humain** : l'IA propose, l'opérateur valide ; aucune projection/diffusion automatique.
- **Stack figée** : desktop en **Electron + React + TypeScript** (langage TypeScript) ; backend cloud futur optionnel en **Spring Boot/Java** (§17.1, §23.3).
- **Périmètre V1 figé** (§23.1) : projection **hors-ligne** uniquement ; **IA images et sondages en V2**, IA audio en V2, captation en V2/V3. Reste la validation commanditaire (ACT-020).
- **Direction de design = « Studio »** (console AV sombre, accent bleu électrique, police Archivo) — `mockups/v1-operator-pro.html`. À décliner sur tous les écrans V1.

---

## 5. Points ouverts

Le détail et les statuts sont dans **[SUIVI_ACTIONS.md](SUIVI_ACTIONS.md)**. En résumé, les décisions en attente les plus structurantes :

1. **Validation juridique** des versions protégées avant API/import (§6.4, ACT-001/003) ; le socle domaine public est déjà embarqué.
2. **Phasage captation** : audio console en V2 seul, ou regroupé avec la vidéo ?
3. **Mode par défaut des caméras mobiles** : streaming WebRTC temps réel vs enregistrement local + téléversement.
4. Validation d'exploitation des **fournisseurs intégrés**, des coûts, plafonds et politiques d'usage (ACT-006).
5. **Modèle de licence de l'application** elle-même (non encore couvert par le document).
6. **Critères V1 restants** : modèles/copies du déroulé complet et recherches courtes sont validés (ACT-109/111 clôturées) ; poursuivre les critères non couverts et la validation commanditaire.
7. **Pilote** : matériel cible, recette multi-écran, performances de bout en bout, installation machine vierge et répétition du repli (BL-001 à BL-004).

---

## 6. Fichiers du projet

| Fichier | Rôle |
|---|---|
| [docs/cahier_des_charges_ImpactParoleLive.md](docs/cahier_des_charges_ImpactParoleLive.md) | Cahier des charges (livrable principal). |
| [SESSION_HANDOFF.md](SESSION_HANDOFF.md) | Ce document de passation. |
| [SUIVI_ACTIONS.md](SUIVI_ACTIONS.md) | Suivi des actions avec statuts. |
| [db/schema_v1.sql](db/schema_v1.sql) | Schéma SQL V1 exécutable (22 tables + FTS5 + triggers). Validé via `node:sqlite`. |
| [db/seed_v1.sql](db/seed_v1.sql) | Données de référence V1 : 7 versions PD, 66 livres canoniques, paramètres. |
| [mockups/v1-ui-mockups.html](mockups/v1-ui-mockups.html) | Maquettes UI V1 (version simple) : opérateur + projection. |
| [mockups/v1-operator-pro.html](mockups/v1-operator-pro.html) | Console opérateur — 4 thèmes pro (Studio retenu) avec sélecteur. |
| [mockups/v1-screens-studio.html](mockups/v1-screens-studio.html) | **Jeu d'écrans V1 complet en thème Studio** (navigable) : Bible, Chants, Médias, Déroulé, Minuteurs, Projection, Paramètres. |
| [README.md](README.md) | Démarrage du projet (prérequis, install, scripts, structure). |
| `package.json`, `electron.vite.config.ts`, `tsconfig*.json`, `electron-builder.yml` | Configuration du projet Electron + Vite + TypeScript. |
| `src/main/` | Processus principal : fenêtres opérateur + projection, multi-écran, IPC, SQLite (`db.ts`). |
| `src/preload/` | Pont `contextBridge` typé (`window.api`). |
| `src/renderer/` | React : console opérateur, projection assemblée et retour pasteur (`return/ReturnView.tsx`). |
| `bibles/*.json.gz` | **Les 7 Bibles PD complètes** (≈218 000 versets, ~9,6 Mo gzippés), embarquées et **auto-importées au 1er lancement** (`seedBundledBibles`, ACT-022). |
| [scripts/download-bibles.sh](scripts/download-bibles.sh) | Télécharge les sources PD (eBible USFX + getbible JSON) → `data/sources/`. |
| [scripts/build-bibles.mjs](scripts/build-bibles.mjs) | Convertit les sources (USFX + getbible) → `data/import/<CODE>.json` (+ contrôles qualité). |
| [scripts/gzip-bibles.mjs](scripts/gzip-bibles.mjs) | Compresse `data/import/*.json` → `bibles/*.json.gz` (embarqué). |
| [scripts/verify-import.mjs](scripts/verify-import.mjs) | Vérifie l'import des 7 Bibles dans le vrai schéma SQLite + recherches (FTS, référence). |
| [db/seed_dev_verses.sql](db/seed_dev_verses.sql) | Versets de démo (LSG), désormais **fallback** si `bibles/` absent (l'import réel ACT-022 prime). |
| [docs/guide-mise-en-route.md](docs/guide-mise-en-route.md) | Guide : lancer/packager + **Bibles livrées** (§2) + ajouter/régénérer des versions (§3). |
| [docs/livrables/](docs/livrables/) | Livrables de pilotage des 16 objectifs principaux : couverture, recette fonctionnelle, backlog V2/V3, runbook P0, recette pilote, packaging, performance/preflight et repli (ACT-091/092). |
| [scripts/preflight.mjs](scripts/preflight.mjs) | Controle statique PASS/WARN/FAIL avant repetition, packaging ou recette. |
| [scripts/bench-core.mjs](scripts/bench-core.mjs) | Banc de performance CLI : import Bible, recherche reference, FTS, payload projection. |
| [scripts/zefania-to-import.mjs](scripts/zefania-to-import.mjs) | Convertisseur Zefania XML → JSON d'import (testé, sans dépendance). |
| [db/sample-bible-import.json](db/sample-bible-import.json) | Exemple de format d'import de Bible. |

> **Convention de nommage (depuis v1.7) :** le cahier des charges porte un **nom de fichier stable** (`cahier_des_charges_ImpactParoleLive.md`) ; la **version est suivie dans l'en-tête et l'historique des versions** du document, plus dans ce handoff. On ne renomme plus le fichier à chaque incrément (évite de recâbler les liens). Version courante : **2.0-alpha.5**.

---

## 7. Prochaines étapes suggérées

1. **Planifier la recette pilote et ses responsables** (ACT-010/012), et valider le périmètre V1 (ACT-020). Le lot Bible/modèles est vérifié et BL-042/045 clôturés ; les autres critères V1 et les versions protégées (ACT-001/003) restent à traiter.
2. Qualifier le TTS local sur les trois références vocales fournies (qualité, durée CPU, mémoire), qualifier séparément le fournisseur ElevenLabs si retenu, puis qualifier les générations/retouches cloud réelles et IA Audio/Sondages sur le poste/réseau pilotes. Le noyau de l’atelier visuels est livré ; modèles de prompts et outils avancés restent à compléter.
3. **Socle V1 fonctionnel, clôture contractuelle non acquise.** Les 7 Bibles sont embarquées (ACT-022). Le lot P0 est outillé et documenté mais reste à exécuter sur le poste pilote : performance, installation, multi-écran et repli ; packaging signé à préparer (ACT-009).
4. **IA OpenAI branchée et testée (ACT-087/090)** — transcription audio et génération image validées avec vraie clé ; IA Audio inclut la sélection/test micro. Reste à cadrer les coûts/plafonds (`ACT-006`) avant usage réel prolongé.
5. Maintenir l'inventaire de 344 identifiants uniques après toute évolution du cahier ; ACT-112 est vérifiée. La matrice détaillée exigence-par-exigence reste optionnelle (ACT-016).

---

## 8. Comment reprendre (prochaine session Claude)

1. Lire ce fichier puis **[SUIVI_ACTIONS.md](SUIVI_ACTIONS.md)**.
2. Ouvrir le cahier des charges **2.0-alpha.5**, revue documentaire du 19 octobre 2026 ; se repérer via la table des matières et les identifiants `REQ-*`.
3. Toute évolution fonctionnelle majeure → **incrémenter la version** (entrée dans l'historique en tête de document) et **mettre à jour la matrice §34** + le suivi d'actions.
4. Maintenir la cohérence : TOC, numérotation, séquences `REQ-*` et unicité des définitions. Utiliser la méthode de [l'inventaire](docs/livrables/10-inventaire-exigences.md) ; compter toutes les mentions inclurait les renvois et l'historique.
