# Tests réels Electron

Périmètre relu le 20 octobre 2026 à partir des quatre scénarios `e2e/*.spec.ts`.
Cette page décrit les assertions du scénario et distingue les résultats des
passes datées ci-dessous.

## Dernière passe — design des menus, ACT-122

Les quatre parcours sont validés après la refonte : atelier visuels **19,7 s**,
posters vidéo **26,8 s**, chants **20,3 s**, puis régie **56,5 s**. Journaux :
`artifacts/design-electron-final.log` et
`artifacts/design-electron-regie-fixed.log`.

La première passe a révélé la fermeture du menu Déroulé après duplication :
un événement de défilement déjà terminé pouvait arriver après l'ouverture.
Le focus seul sans défilement ne suffisait pas. Le correctif compare la position
actuelle à celle mémorisée à l'ouverture et ferme toujours le menu sur un nouveau
mouvement. Le parcours de régie a ensuite été rejoué avec succès, sans modifier
ses étapes de duplication/suppression. Les **22 tests du module Déroulé** passent,
dont une nouvelle régression pour le défilement différé
(`artifacts/design-unit-deroule.log`).

## Passe précédente — chants, ACT-121

Les **4 parcours Electron passent** : régie (54,9 s), atelier visuels
(19,9 s), posters vidéo (27,1 s), puis chants (14,7 s). La dernière passe
complète valide les trois premiers ; le scénario Chants a ensuite été relancé
seul après correction du redimensionnement Windows dans le test.
Journaux : `artifacts/songs-electron-final.log` et
`artifacts/songs-electron-workflow.log`.

Le test attend la sortie du plein écran, puis corrige les écarts entre le cadre
Windows et la zone de contenu réellement mesurée. Il vérifie les deux tailles
à deux pixels près pour tenir compte de l'arrondi DPI. Les premières tentatives
de cette vérification ont échoué sur le cadre de fenêtre, pas sur les paroles ;
la relance finale contrôle les dimensions et la lisibilité ensemble.

Le nouveau scénario `e2e/song-workflow.spec.ts` vérifie :

- la conservation exacte du titre, de l'auteur et des paroles non enregistrées
  après passage dans Bible, Médias et Minuteurs ;
- l'absence du brouillon dans la bibliothèque avant enregistrement, puis la
  persistance de deux strophes complètes en SQLite ;
- quatre pages de la première strophe, sans perte de paroles, puis le refrain
  et la navigation en sens inverse ;
- le texte dans les limites des deux sorties, avec une police d'au moins
  32 px sur l'exemple testé, aux dimensions demandées de 1024 × 768 et
  1280 × 720 ; le retour conserve l'espace du décompteur ;
- l'ajout de la strophe entière au Déroulé, son rejeu paginé et l'absence
  d'erreurs JavaScript ;
- la modification du surlignage sur une deuxième page, sa projection puis
  la mise à jour du même élément en SQLite, sans doublon ni perte de paroles.

Les captures sont conservées dans
`artifacts/song-{projection,return}-{1024,1280}.png`. Les quatre scénarios
utilisent des profils temporaires ; le profil utilisateur reste intact.
La recette sur les écrans physiques et la lisibilité depuis la salle restent
à réaliser. Détails : [brouillons et longues strophes](livrables/13-chants-brouillons-pagination.md).

## Parcours principal

Le parcours E2E démarre l'application Electron construite et exerce les trois
couches réelles : processus principal, preload/IPC et renderer React. Il crée
une base SQLite temporaire pour ne jamais modifier les données de l'utilisateur.
Le chemin est imposé au processus principal par la variable de test
`IMPACTPAROLELIVE_USER_DATA_DIR`, puis vérifié par le scénario avant toute action.
Le test limite également l'import initial à la Bible LSG avec
`IMPACTPAROLELIVE_BUNDLED_BIBLES=LSG`. En utilisation normale, cette variable
est absente et toutes les Bibles embarquées restent importées.

Les clés OpenAI et ElevenLabs sont vidées pour ce parcours et le moteur TTS
local est désactivé avec `IMPACTPAROLELIVE_DISABLE_LOCAL_TTS=1`. Le scénario
vérifie donc les modes locaux et les états sans fournisseur configuré ; il
n'effectue pas de génération vocale ni d'appel IA cloud.

Le scénario principal couvre actuellement :

- création de la base et application du schéma au premier démarrage ;
- recherche de `Jean 3:16` dans la Bible embarquée ;
- recherches Mots-clés `amour`, `foi` et `car dieu` via le vrai IPC et FTS5,
  avec résultats visibles et limite de 40 résultats ;
- envoi du verset puis de l'écran noir vers la fenêtre de projection ;
- chargement d'un chant SQLite et projection d'une section ;
- chargement et projection d'un fond intégré via le protocole `media://` ;
- repli propre des médias dont le fichier a été déplacé ou supprimé ;
- réutilisation de la même fenêtre de retour pasteur après plusieurs sauvegardes des paramètres ;
- affichage, mise à jour puis masquage du minuteur sur la vraie fenêtre pasteur ;
- poursuite du décompteur après changement d'onglet et masquage de la console :
  le retour pasteur avance d'au moins trois secondes, avec limitation
  d'activité en arrière-plan désactivée sur les deux fenêtres ;
- rattrapage du temps réellement écoulé après un blocage JavaScript volontaire
  de 2,3 secondes dans le renderer opérateur de test, puis égalité du temps
  affiché entre console et retour pasteur après réouverture et pause ;
- création d'un compte à rebours de 15 minutes avec alerte à 2 minutes,
  chargement dans la console et vérification directe des valeurs en SQLite ;
- saisie de votes d'un sondage, ouverture du lien participant sur le serveur
  local, enregistrement d'un vote et refus d'un second vote après rechargement ;
- projection des modes QR, résultats live et résultat final après fermeture
  du sondage, avec vérification des totaux et pourcentages ;
- génération IA Visuels locale, projection et ajout persistant au déroulé SQLite ;
- duplication, suppression et rechargement d'un élément du déroulé ;
- création d'un modèle nommé dans l'UI, puis duplication du déroulé complet :
  identifiant de programme distinct et égalité des éléments dans leur ordre ;
- modification de la copie et retour à l'original intact, sans changement
  implicite de la projection ;
- création d'un troisième programme depuis le modèle, avec contenu identique
  au programme enregistré et sans remplacement des programmes existants ;
- configuration d'un fond d'accueil distinct du fond de contenu, avec un voile
  à 25 %, puis affichage sans texte depuis le module Projection ;
- même accueil sans texte, même image et même voile à 25 % via le bouton du
  bandeau et le raccourci `H`, chacun essayé après passage à l'écran noir ;
- restauration des sorties configurées et du déroulé après un redémarrage complet d'Electron ;
- reprise du programme courant choisi avant fermeture, comparaison de son
  document complet, présence du modèle nommé et conservation des différences
  entre l'original et la copie modifiée ;
- suppression confirmée du modèle après relance, en conservant les trois
  programmes créés ;
- détection IA Audio d'une référence saisie, validation par la Bible SQLite,
  projection et vérification de l'historique SQLite (confiance 100,
  référence explicite, état projeté) ;
- états TTS sans moteur local ni clés cloud : débit initial `0,80×`, modèle
  « Posé » sélectionné, amélioration IA et générations désactivées ;
- sélection d'une source d'écran dans Captation, démarrage de la diffusion
  navigateur, ouverture d'un lecteur local affichant « EN DIRECT », puis arrêt ;
- état initial de l'enregistrement Captation à `00:00`, sans enregistrement ;
- nouveau chant initialement vide, puis détection de deux strophes séparées
  par une ligne vide, en conservant les retours simples et les puces à
  l'intérieur de la seconde strophe ;
- sauvegarde du chant en SQLite, projection de la seconde strophe sans texte
  de la première, puis rechargement des deux sections après changement d'onglet ;
- absence d'erreurs JavaScript, console ou HTTP inattendues dans les fenêtres
  observées. Les deux signalements HTTP/console `409` associés à la tentative
  de double vote sont attendus et vérifiés séparément.

Le lien participant est testé via `127.0.0.1` et le lecteur de diffusion dans
une fenêtre Electron locale. Ce parcours ne remplace pas une recette réseau
avec un téléphone ni un contrôle de la qualité du flux audiovisuel. Il ne
teste pas non plus la mise à niveau d'une installation complète issue d'une
ancienne version. La migration du stockage des déroulés est couverte séparément
dans `test/derouleRepository.test.ts`, avec une ancienne table sans payload,
la conservation des identifiants et une seconde application de la migration.

Le résultat du lot du 19 octobre 2026 (build puis parcours réussi en 55,8 s) est
consigné dans le [rapport de validation](livrables/01-rapport-couverture-objectifs.md#validation-du-lot-bible-et-modèles-de-déroulé).

## Passe du 20 octobre — décompteur

Le parcours principal a réussi en **55,2 s** (**1 test réussi**), journal
`artifacts/timer-electron.log`. Il couvre les nouvelles assertions de console
masquée, de blocage JavaScript de 2,3 secondes et de rattrapage décrites
ci-dessus, dans son profil temporaire.

En complément, les **12 tests** de `test/TimerProvider.test.tsx` contrôlent le
moteur avec une horloge monotone indépendante des callbacks : retard de
30 secondes rattrapé au prochain réveil, fractions conservées à la pause/reprise
et aux ajouts de 1 ou 5 minutes, reset, changement de durée, chronomètre,
dépassement négatif, démontage/remontage de l'écran enfant, reprise au focus ou
au changement de visibilité et absence d'une ancienne valeur publiée sur les
retours. Ils ne remplacent pas le contrôle des vraies fenêtres Electron.

## Exécution locale

### Passe fonctionnelle ACT-120 — 20 octobre

Les trois parcours réussissent sur le build du lot : atelier **19,9 s**,
posters **26,3 s** (`artifacts/review-electron.log`) et régie principale
**1,7 min** (`artifacts/review-electron-final.log`). Ce dernier a été relancé
après avoir distingué dans le test la vignette Accueil du bouton du bandeau ;
l'échec initial portait sur un sélecteur ambigu.

Le scénario principal vérifie désormais que les résultats de sondage changent
après navigation vers Bible, qu'un écran noir assemblée n'est jamais remplacé
par un vote tardif, et qu'un noir dédié au pasteur reste actif pendant les mises
à jour de votes et après rechargement. Le retour dans Sondages retrouve sept votes,
puis la clôture projette le résultat final correspondant. Les fournisseurs restent
simulés et les données sont créées dans les profils temporaires des tests.

Exécution :

```powershell
npm run test:e2e
```

La commande reconstruit d'abord l'application, puis lance le test avec
`playwright.electron.config.ts`. En cas d'échec, les captures, traces et détails
sont écrits sous `test-results/electron/`, avec un rapport HTML dans
`playwright-report/electron/`.

## Parcours complémentaires du 19 octobre

Dernière passe après optimisation du démarrage : **3 parcours réussis**
(régie 50,7 s, atelier visuels 18,9 s, posters 25,8 s), journal
`artifacts/startup-electron.log`. Ces résultats complètent les lots antérieurs.

Après la dernière revue, le parcours principal repasse seul en **44,3 s**
(`artifacts/startup-electron-final.log`) : il vérifie aussi l'effacement explicite
du retour pasteur après recharge, puis la reprise du miroir par une nouvelle
projection, conservée après une seconde recharge.

- `e2e/media-posters.spec.ts` : vidéo WebM synthétique locale, import, contrôle
  des pixels du PNG, cache après relance, rattrapage des anciennes vidéos,
  fichier invalide et source distante refusée. Aucune caméra ni microphone.
- `e2e/image-studio.spec.ts` : serveur Image API simulé sur `127.0.0.1`, demandes
  JSON puis multipart, deux variantes, retouche indépendante, dimensions PNG,
  pixels d'une composition, archivage sans casse du média et historique après relance.
  La clé est factice et l'adresse OpenAI est remplacée uniquement dans ce profil.
  La projection envoyée avant montage de la sortie, un abonnement tardif et le
  rechargement de la sortie doivent retrouver le même PNG sans second envoi.
  Le preload conserve les derniers états dès son initialisation ; les commandes
  vidéo restent des événements sans rejeu.
- `npm run test:packaged` : exécutable de `dist/win-unpacked`, lancé depuis un dossier
  temporaire sans dépôt source comme répertoire courant ; inspection des ressources,
  recherche de toutes les Bibles embarquées, projection, modèles/copies et relance.
  Rapport dans `artifacts/packaging/smoke-packaged.json`. Ce contrôle ne remplace pas
  l'installation/désinstallation NSIS sur une machine vierge.
  Le contrôle du premier profil neuf compare aussi le nombre de références
  importées à chaque ressource gzip, vérifie l'intégrité FTS complète (`rank=1`)
  et recherche un/deux mots en français ou anglais dans chacune des 14 versions.
  La passe précédant le dernier correctif pasteur a réussi. Le paquet final
  reconstruit est toutefois **bloqué au lancement par Device Guard (code 4551)** ;
  son smoke test reste non validé. Rapport courant : `smoke-packaged.json`,
  diagnostic `artifacts/startup-packaged-debug.log`. Aucun contournement effectué.
