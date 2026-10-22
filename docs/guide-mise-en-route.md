# Guide de mise en route — ImpactParoleLive V2 (2.0-alpha.5)

Mise à jour documentaire : **2026-10-20**. La version de l'application reste **2.0-alpha.5**.

Ce guide couvre :
1. lancer / packager l'application ;
2. **les 7 Bibles du domaine public, désormais livrées avec l'application et chargées automatiquement** (§2) ;
3. activer les modules IA OpenAI avec `OPENAI_API_KEY` (§1.4) ;
4. comment ajouter d'autres versions ou régénérer les données (§3) ;
5. préparer les chants, l'accueil et les contenus de régie, puis effectuer la recette avant événement (§4).

Les comportements décrits correspondent aux fonctions présentes dans l'application.
Les vérifications automatisées ne remplacent pas la recette sur les écrans, les médias
et le réseau du lieu de culte (§4.4).

---

## 1. Lancer l'application sur une machine de développement

L'app utilise **`node:sqlite`**, le module SQLite **intégré à Node/Electron** : **aucune compilation native**, donc **aucun outil de build** — ni sur la machine de dev, ni chez les utilisateurs finaux.

### 1.1 Prérequis

| Outil | Version | Notes |
|---|---|---|
| **Node.js** | 24 recommandé (`.nvmrc`), sinon 22.16+ | Pour `npm`, les outils de build et les tests, qui importent `node:sqlite` (absent de Node 20). |
| Git | (optionnel) | — |

> Electron 41 embarque **Node 24**, qui fournit `node:sqlite` (avec FTS5). **Aucun Python, aucun Visual Studio Build Tools, aucun Xcode requis.**

### 1.2 Installation

```bash
cd ImpactParoleLive
npm install        # télécharge Electron + dépendances JS (aucune compilation native)
```

Pour seulement vérifier le code sans lancer le GUI :

```bash
npm run typecheck   # types main + renderer
npm run build       # bundle main + preload + renderer
```

### 1.3 Lancer et packager

```bash
npm run dev        # ouvre la fenêtre opérateur + la fenêtre projection
npm run dist       # produit un installeur dans dist/ (electron-builder)
```

- `npm run dev` : dans **Bible**, le mode **Référence** démarre avec un champ vide ;
  saisir `Jean 3:16`, puis **Projeter**. Pour chercher un mot ou une expression,
  basculer en **Mots-clés** et saisir `amour`, `foi`, `car dieu` ou
  `chemin vérité vie` : un mot d'au moins deux caractères suffit.
  La projection s'ouvre sur le 2ᵉ écran s'il existe.
- `npm run dist` : l'installeur fonctionne **sans aucun outil** côté église (rien à compiler).

### 1.4 Activer les modules IA OpenAI

Les modules **IA Visuels** et **IA Audio** utilisent OpenAI uniquement si la variable d'environnement
`OPENAI_API_KEY` est présente au démarrage de l'application. La clé reste côté processus principal Electron :
elle n'est pas exposée au renderer.

PowerShell :

```powershell
$env:OPENAI_API_KEY="sk-..."
npm run dev
```

Variables optionnelles :

```powershell
$env:OPENAI_IMAGE_MODEL="gpt-image-1-mini"     # génération d'images
$env:OPENAI_TEXT_MODEL="gpt-5.6-terra"         # amélioration des textes TTS
$env:OPENAI_TRANSCRIBE_MODEL="gpt-4o-transcribe" # transcription audio
$env:OPENAI_REALTIME_TRANSCRIBE_MODEL="gpt-realtime-whisper" # flux audio continu
```

Comportement :

- **IA Visuels** : génère une à quatre variantes OpenAI, avec références et retouche possibles,
  puis conserve les PNG dans *userData/generated-images*, la médiathèque (`media://`)
  et un historique SQLite. L'éditeur local ajoute texte/logo et recadrage en copie,
  avec confirmation des droits du logo. Le mode local sans clé conserve aussi ses
  créations après relance. [Parcours détaillé et limites](livrables/11-atelier-visuels.md).
- **IA Audio** : enregistre un extrait micro/console, force la transcription OpenAI en français (`language=fr`), puis cherche références
  et fragments dans la Bible embarquée. Le texte projeté vient toujours de SQLite, jamais du modèle.
  En V2, chaque suggestion affiche sa preuve et son niveau de confiance ; son statut est conservé
  dans l'onglet **Historique**. Le bouton **Direct Realtime** ouvre une session WebRTC
  avec un secret éphémère, affiche les fragments transcrits en continu et mesure le p95
  fin de phrase → suggestion. La transcription d'extrait reste disponible comme repli.

### 1.5 Activer le Text to Speech local

Le fournisseur par défaut **IA locale · sans clé** utilise Chatterbox Multilingual V3
et un audio importé comme modèle de voix. Préparer une fois l'environnement :

```powershell
npm run tts:local:setup
npm run dev
```

La commande installe `uv`, Python 3.11 et Chatterbox dans
`%APPDATA%\impactparolelive\local-tts`. Les poids sont téléchargés dans les données
de l'application lors de la première génération. Aucun composant Python n'est requis
pour les autres modules d'ImpactParoleLive.

Utiliser **Importer des MP3**, sélectionner Sébastien, Audrey ou Koraly, choisir la
langue, confirmer les droits et le consentement, puis **Générer localement**. Le fichier
de référence est copié dans `userData/voice-samples`, n'est jamais téléversé et sert
directement au modèle local. Les WAV générés sont enregistrés dans
`userData/generated-speech` et comportent le filigrane IA de Chatterbox.

Avant de générer, régler le bloc **Débit de parole**. Le préréglage conseillé
**Posé · 0,80×** allonge l'audio d'environ 25 % par rapport à la vitesse normale.
Les boutons Lent, Posé, Normal et Rapide donnent des points de départ, puis le
curseur permet un réglage fin de `0,70×` à `1,20×`. Ce traitement conserve la
hauteur de la voix ; le débit choisi est enregistré dans l'historique.

Pour préparer l’annonce, cliquer **Améliorer avec l’IA**. La proposition apparaît
sous le texte original et ne le remplace qu’après **Appliquer le texte** ;
**Annuler** ferme la proposition et **Annuler l’amélioration** restaure ensuite
le texte original. Le mode local améliore la ponctuation et les respirations,
car Chatterbox Multilingual V3 ne prend pas en charge les balises entre crochets.
Le modèle Eleven v3 peut en revanche recevoir des balises telles que `[excited]`,
`[whispers]` et `[thoughtful]`. Cette assistance nécessite `OPENAI_API_KEY` et
envoie uniquement le texte à OpenAI, jamais l’audio de référence.

Le fournisseur **ElevenLabs** reste disponible en option :

```powershell
$env:ELEVENLABS_API_KEY="sk_..."
npm run dev
```

Les variables `ELEVENLABS_TTS_MODEL` et `ELEVENLABS_OUTPUT_FORMAT` modifient alors
le modèle et le format cloud par défaut.

### Sondages participants sur le réseau local

Dans **Sondages**, préparer la question et au moins deux options, puis cliquer
**Ouvrir**. L’application choisit un port libre, affiche un lien local et génère
le QR code. Le poste opérateur et les téléphones doivent être sur le même Wi-Fi ;
autoriser ImpactParoleLive dans le pare-feu Windows pour le **réseau privé**
uniquement. Un Wi-Fi invité avec isolation entre appareils peut bloquer l’accès :
utiliser alors un réseau dédié ou la saisie manuelle des votes en régie.

La page participante n’envoie rien sur Internet. Elle dépose un identifiant
aléatoire `HttpOnly`, valable 24 heures au maximum dans le navigateur et conservé
en mémoire côté application seulement pendant le sondage. Il sert uniquement à
refuser un second vote. La clôture écrit les résultats agrégés dans
`userData/poll-archives`; les boutons CSV/JSON exportent une copie et
**Supprimer l’archive** efface le fichier courant. **Arrêter le partage** invalide
immédiatement le lien et le QR code.

Après projection en **Résultats live** ou **Compteur**, le suivi du sondage ouvert
continue même si l'opérateur change d'onglet. Projeter un verset, un média ou un
écran noir met fin à cette actualisation de sortie : un nouveau vote ne peut pas
remettre le sondage à l'écran. Revenir dans Sondages puis projeter réactive le suivi.

### Diffusion navigateur sur le réseau local

Dans **Captation**, le bloc **Diffusion navigateur** permet de choisir un écran complet ou une fenêtre précise. Sélectionner la source, cliquer **Démarrer la diffusion**, puis communiquer le lien affiché aux spectateurs connectés au même réseau Wi-Fi. Le flux est transporté directement par WebRTC ; le lien contient un jeton aléatoire et cesse de fonctionner dès que l'opérateur clique **Arrêter la diffusion** ou ferme l'application. Le pare-feu Windows doit autoriser ImpactParoleLive sur le réseau privé.
- Sans clé ou sans réseau, la projection manuelle reste disponible ; IA Visuels conserve un repli local SVG.

### 1.5 Dépannage

| Symptôme | Solution |
|---|---|
| `Error: Electron uninstall` au `npm run dev` | Le binaire Electron n'a pas été téléchargé (ex. installé avec `--ignore-scripts`). Refaire un `npm install` **normal**. |
| Échec de téléchargement d'Electron | Réseau/proxy : réessayer `npm install`, ou définir la variable `ELECTRON_MIRROR`. |
| Fonctions IA indisponibles | Vérifier que `OPENAI_API_KEY` est défini dans le même terminal que `npm run dev`, puis redémarrer l'app. |
| La voix TTS locale parle trop vite | Choisir **Posé · 0,80×** ou déplacer le curseur vers `0,70×`, puis relancer la génération. Le débit ne modifie pas la hauteur de voix. |
| QR de sondage inaccessible | Vérifier même Wi-Fi, profil réseau Windows « Privé », autorisation pare-feu et absence d’isolation des clients sur le Wi-Fi invité. |
| « Accès local uniquement » dans Sondages | Aucune adresse LAN privée n’a été détectée ; reconnecter le poste au réseau local avant d’ouvrir le sondage. |
| Base de données corrompue | Supprimer le fichier `*.db` dans le dossier *userData* de l'app (recréé au prochain lancement). |

---

## 2. Les 7 Bibles du domaine public (livrées avec l'application)

**Plus rien à faire : les 7 versions complètes sont embarquées et chargées automatiquement
au premier lancement.** Les fichiers sont dans [bibles/](../bibles/) (JSON gzippés, ~9,6 Mo
au total) et `initDb()` (`src/main/db.ts` → `seedBundledBibles()`) les importe une seule fois
dans la base à la première ouverture (≈ 218 000 versets). Aux lancements suivants, l'étape
est ignorée (versions déjà chargées).

### 2.1 Versions embarquées · sources · licences

Toutes sont du **domaine public** (sources à licence redistribuable explicite) :

| Code | Version | Langue | Source | Licence (édition numérique) | Versets |
|---|---|---|---|---|---|
| LSG | Louis Segond 1910 | FR | eBible.org `fraLSG` | Public Domain · Redistributable | 31 170 |
| DRB | Darby (français) | FR | getbible.net `darby` | Public Domain | 31 167 |
| OST | Ostervald (français) | FR | eBible.org `fra_fob` | Public Domain · Redistributable | 31 107 |
| FMAR | Martin 1744 | FR | getbible.net `martin` | Public Domain | 31 057 |
| KJV | King James Version | EN | eBible.org `eng-kjv` | Public Domain · Redistributable | 31 102 |
| WEB | World English Bible | EN | getbible.net `web` | Public Domain | 31 095 |
| ASV | American Standard Version 1901 | EN | getbible.net `asv` | Public Domain | 31 086 |

> ⚠️ **Note juridique (cf. §6.3/6.4 du cahier des charges).** Les *textes* de Segond 1910 et de
> la KJV sont dans le domaine public, mais certaines *éditions numériques* portent une licence
> propre. C'est pourquoi LSG/KJV/Ostervald proviennent d'**eBible.org**, qui déclare
> explicitement `Redistributable = True / Copyright = public domain`, et non des modules
> CrossWire/SWORD (licence GPL ou « permission to CrossWire »). À faire valider par le
> commanditaire avant diffusion.

### 2.2 Vérification dans l'app

- Onglet **Bible**, mode **Référence** : rechercher `Jean 3:16` ou `Romains 8:28`
  dans chaque version.
- Basculer ensuite en **Mots-clés** et saisir `amour`, `foi`, `car dieu` ou
  `chemin vérité vie`. La recherche accepte un ou plusieurs mots dès qu'un mot
  contient **au moins deux caractères** ; une saisie vide, limitée à la ponctuation
  ou à des mots d'un caractère ne la déclenche pas. Les résultats dont le score
  est inférieur à **20 %** sont masqués.
- La recherche plein texte (FTS5) est **insensible aux accents** : une requête telle
  que `chemin verite vie` peut être saisie sans accents.
- Vérifier l'aperçu puis la projection depuis un résultat, ainsi que le changement
  de version. Le texte affiché reste celui de la Bible embarquée.

---

## 3. Ajouter d'autres versions ou régénérer les données

### 3.1 Format d'import attendu

L'import (`Paramètres → Importer une Bible`) attend un JSON :

```json
{
  "code": "LSG",
  "verses": [
    { "osis": "JHN", "chapter": 3, "verse": 16, "text": "Car Dieu a tant aimé…" }
  ]
}
```

- `code` = code d'une version existante (colonne `bible_versions.code`).
- `osis` = code de livre Paratext/USFM 3 lettres (colonne `canonical_books.osis_code` ; ex. `GEN`, `PSA`, `JHN`, `1CO`).
- Exemple minimal : [db/sample-bible-import.json](../db/sample-bible-import.json).

### 3.2 Régénérer les 7 Bibles embarquées (chaîne reproductible)

```bash
bash scripts/download-bibles.sh      # télécharge les sources (eBible USFX + getbible JSON) -> data/sources/
node scripts/build-bibles.mjs        # convertit -> data/import/<CODE>.json (+ contrôles qualité)
node scripts/gzip-bibles.mjs         # compresse -> bibles/<CODE>.json.gz (embarqué)
node scripts/verify-import.mjs       # vérifie l'import complet dans le vrai schéma SQLite + recherches
```

- [scripts/build-bibles.mjs](../scripts/build-bibles.mjs) gère les deux formats : **USFX** (eBible,
  ancré sur `bcv="LIVRE.CH.V"`) et **getbible JSON** (livre `nr` 1–66 → code du canon). Il retire
  notes/références/titres et nettoie le texte.
- Pour un autre format (Zefania XML), [scripts/zefania-to-import.mjs](../scripts/zefania-to-import.mjs)
  reste disponible (numéro de livre Zefania 1–66 → code OSIS).

### 3.3 Importer une version supplémentaire

1. Produire le JSON d'import (cf. 3.1).
2. Déclarer la version dans `db/seed_v1.sql` (`bible_versions`) si elle n'existe pas encore.
3. **Paramètres → Importer une Bible** → choisir le fichier (l'import **remplace** les versets de cette version).

---

## 4. Préparer et vérifier les contenus de régie

### 4.1 Chants : une strophe par bloc séparé par une ligne vide

Dans **Chants → Nouveau chant → Texte complet**, saisir ou coller les paroles.
Un **retour simple** reste à l'intérieur de la même strophe. Une **ligne vide**
sépare deux blocs de paroles et crée la strophe suivante ; plusieurs lignes vides
successives n'ajoutent pas de strophes vides. Le renvoi visuel d'une ligne longue
ne change pas le découpage.

Exemple :

```text
Strophe 1
Le mot édifier est le mot grecque "Oikodomeo"

Qui signifie :
▪ Bâtir, construire (depuis les fondations)
▪ Remettre en état, rebâtir, réparer
▪ Fortifier
```

Le panneau **Sections détectées** doit afficher exactement **deux strophes** :
la première contient la phrase sur « Oikodomeo » ; la seconde contient
« Qui signifie : » et les trois puces, avec leurs retours internes conservés.
Les titres explicites tels que **Strophe 1**, **Refrain** ou **Pont** sont reconnus.
Une ligne vide entre un titre et ses paroles ne crée pas de section vide.

Vérifier le découpage dans **Sections détectées** ou l'onglet **Sections**, puis
enregistrer. Chaque section dispose des actions **Aperçu**, **Ajouter au déroulé**
et **Projeter**. Les anciens chants contenant plusieurs paragraphes dans une seule
section sont également séparés à leur ouverture dans Chants, sans migration ni
réécriture automatique de la base. Un enregistrement explicite conserve le découpage.
Un ancien chant déjà fragmenté sans lignes vides ne peut pas être regroupé
automatiquement : corriger ses blocs dans l'éditeur.

La bibliothèque affiche le chargement, les recherches sans résultat et les erreurs
avec possibilité de réessayer. Un échec d'enregistrement conserve le brouillon.
Les changements de chant, la création ou l'import d'un autre chant et l'annulation
demandent confirmation avant d'abandonner des modifications.
Le titre doit être renseigné et les suppressions de chants ou de recueils demandent
confirmation. Supprimer un recueil conserve ses chants dans la bibliothèque.

**Reprendre un brouillon après un changement d'onglet.** Pendant une création ou
une modification, passer dans Bible, Déroulé ou un autre module puis revenir dans
Chants retrouve le titre, l'auteur, le CCLI, les paroles exactes et le mode
**Texte complet / Sections**. Une sauvegarde déjà lancée continue pendant ce
changement : son résultat est retrouvé au retour, et son échec garde les
modifications pour réessayer. Le brouillon reste en mémoire **tant que la fenêtre
opérateur reste ouverte, sans rechargement**. Il faut cliquer **Enregistrer**
pour mettre à jour la bibliothèque et conserver le chant après une fermeture ou
un redémarrage.

Avant d'enregistrer, l'application relit le chant. S'il a été modifié ou supprimé
depuis le début de l'édition, elle garde le brouillon et propose
**Enregistrer une copie**. La version existante reste intacte ; la copie reçoit
un nouvel identifiant. **Annuler** reste une demande d'abandon du brouillon,
avec confirmation lorsqu'il contient des modifications.

**Projeter une longue strophe.** Une strophe longue reste une seule section dans
la bibliothèque. La mention **« N pages en projection »** indique qu'elle sera
affichée en plusieurs pages. Le découpage vise six lignes visuelles estimées par
page ; une longue ligne de paroles compte selon sa largeur. Une ligne qui tient
sur une page est conservée entière, tandis qu'une ligne très longue peut être
répartie entre plusieurs pages, sans perte de paroles.

Les boutons **Page précédente / Page suivante** et les touches **PageUp /
PageDown** parcourent ces pages, puis les strophes suivantes du chant. Les
raccourcis sont ignorés pendant la saisie dans un champ. Le repère de page dans
le titre permet de suivre la progression. **Ajouter au déroulé** conserve la
strophe entière : les pages sont calculées pour l'affichage et ne remplacent pas
les paroles enregistrées. Vérifier la lisibilité sur les écrans du lieu, car le
nombre de lignes visibles dépend aussi du format et de la police.

### 4.2 Accueil sans texte : même résultat avec le bouton et H

Dans **Projection → Accueil**, choisir le fond et le voile destinés à l'accueil
de l'assemblée. Le bouton rapide **Accueil assemblée · sans texte** et la touche
**H** utilisent ce même réglage, y compris après une modification du fond ou du voile.
La commande d'accueil de l'écran **Projection** utilise elle aussi le fond d'accueil
de la destination, même lorsque l'onglet actif règle le fond des contenus projetés.

Les réglages **Projection** et **Accueil** sont indépendants. Choisir **Aucun fond**
pour l'accueil laisse celui-ci sans média ; le fond des versets ou chants n'est pas
repris comme remplacement. Pour le retour pasteur, utiliser **Accueil pasteur** :
son fond et sa destination restent distincts de ceux de l'assemblée.

Les raccourcis du bandeau **B** et **M** ouvrent respectivement **Bible** et
**Minuteurs**, sans modifier la projection ni démarrer de minuteur. La commande
**Écran noir** reste accessible dans **Projection**.

Les actions globales **B**, **M**, **H** et **Entrée** respectent la saisie dans les
champs, les listes de choix et les éditeurs de texte. Elles ignorent également les
combinaisons avec Ctrl/Alt/Meta, la composition de texte et les événements déjà
traités par un contrôle. **Entrée** sur un contrôle qui a sa propre action (bouton,
lien, onglet, case à cocher, bouton d'option, interrupteur, entrée de menu, volet
repliable ou lecteur audio/vidéo) conserve son activation normale et ne projette pas
l'aperçu en plus.

### 4.3 Médias et déroulé

Dans **Médias**, la recherche combine le titre, la catégorie et les tags, sans
distinguer les accents. Changer le filtre conserve le média sélectionné et le
pilotage de sa vidéo en direct. Après un import réussi, les filtres sont réinitialisés
pour rendre le média importé visible. Les erreurs de chargement, de suppression ou
d'enregistrement des métadonnées sont affichées ; les écritures simultanées sont
bloquées pendant l'opération.

Dans **Déroulé**, sélectionner un autre élément ou demander son **Aperçu** conserve
le contenu déjà projeté et son indicateur de direct. Utiliser l'action de projection
pour changer la sortie. Les flèches Haut/Bas et les touches Début/Fin parcourent
les lignes ; **Alt + Haut/Bas** réordonne un élément ; **Maj + F10** ouvre son menu.
Les modifications de liste sont affichées après leur sauvegarde. En cas d'échec,
le déroulé précédent et sa sélection sont conservés, avec un message d'erreur.

**Déroulé courant** permet de retrouver les programmes enregistrés, avec leur nom
et leur nombre d'éléments. Ce choix est conservé après redémarrage ; les ajouts
depuis Bible, Chants ou Médias alimentent ce programme.

- **Dupliquer le déroulé** : donner un nom à la copie puis **Créer la copie**.
  Le nouveau programme reprend tous les éléments dans leur ordre, avec leurs
  libellés, contenus projetables, fonds/voiles et durées. Modifier la copie ne
  modifie pas le programme d'origine.
- **Modèles → Enregistrer comme modèle** : saisir un nom pour conserver un état
  du programme courant. Les modèles sont enregistrés dans SQLite ; les changements
  ultérieurs du programme ne réécrivent pas le modèle.
- **Créer un déroulé** depuis un modèle : choisir le nom du nouveau programme puis
  confirmer sa création. L'original et le modèle sont conservés. Chaque création
  peut ensuite être préparée indépendamment ; les médias sont référencés, leurs
  fichiers ne sont pas dupliqués.

Une copie ou une création depuis un modèle ne projette pas automatiquement de
contenu. Pour reprendre un programme précédent, le choisir dans **Déroulé courant**.

### 4.4 Vérifications automatisées et recette sur place

Les suites existantes couvrent le découpage et la réédition des chants, les erreurs
et interactions des bibliothèques, le déroulé, les raccourcis et les fonds d'accueil.
Voir les procédures [tests Electron](tests-electron.md) et
[tests visuels](tests-visuels.md), ainsi que le [suivi du projet](../SUIVI_ACTIONS.md)
pour les résultats datés. Le lot mots-clés courts et modèles de déroulé est validé
localement le 19 octobre 2026 : 299 tests, typage/build, parcours Electron et
contrôles visuels. Le rapport de couverture détaille les preuves et leur portée ;
elles ne remplacent pas une validation terrain.

Avant le prochain événement, effectuer au minimum cette recette sur le poste et
les écrans utilisés :

1. Coller l'exemple de §4.1, vérifier **deux strophes**, enregistrer, rouvrir et
   projeter chacune ; les trois puces doivent rester ensemble.
2. Ouvrir un ancien chant à plusieurs paragraphes et vérifier ses sections avant
   de remplacer les éléments éventuellement déjà préparés dans le déroulé.
3. Régler des fonds différents pour Projection et Accueil ; vérifier le bouton
   rapide, **H**, l'accueil depuis Projection, puis le choix **Aucun fond**.
4. Saisir du texte dans un champ sans déclencher l'accueil ou la projection ;
   parcourir le déroulé au clavier sans changer le contenu en direct.
5. Lire une vidéo réelle, changer les filtres de Médias et vérifier que son
   pilotage, son son et sa sortie restent cohérents.
6. En Mots-clés, rechercher `amour`, `foi`, `car dieu`, puis une phrase ; vérifier
   aperçu/projection et le maintien du mode Référence pour `Jean 3:16`.
7. Enregistrer un modèle, créer deux programmes depuis celui-ci et dupliquer un
   programme complet. Modifier une copie, revenir à l'original puis redémarrer :
   noms, nombre d'éléments, contenus, fonds et durées doivent être conservés sans
   altérer les autres programmes ; le dernier programme choisi reste courant.

### 4.5 Décompteur et écran pasteur

Ouvrir **Minuteurs**, choisir le type et la durée, puis **Démarrer**.
**Afficher (pasteur)** rend le décompteur visible sur le retour ; la bascule
d'affichage ne démarre pas à elle seule le compte à rebours. **Pause** conserve
le temps restant, **Démarrer** reprend, **+1 min / +5 min** ajoutent du temps et
**Réinit.** revient à la durée réglée. Recliquer le type déjà sélectionné ne
met plus le décompteur en pause ; changer de type ou de durée l'arrête.

Le décompteur continue en quittant l'onglet ou en masquant la fenêtre opérateur.
Après un retard de l'interface, il se recale sur le temps écoulé. Dans
**Projection**, **Régler le compte à rebours** ouvre cette console ; l'ancien
texte fixe `09:58` n'est plus envoyé sur l'écran de l'assemblée. Les minuteurs
de cette console sont destinés au retour pasteur.

Pour la recette sur place, vérifier le retour en changeant d'onglet puis
d'application, mettre en pause, ajouter une minute, reprendre et observer
le passage sous zéro.

## Récapitulatif

| Étape | Qui | Quand |
|---|---|---|
| `npm install` + `npm run dev` | N'importe quelle machine avec Node 24 (recommandé) ou 22.16+ (**aucun build tool**) | Pour développer/lancer |
| **7 Bibles PD** | **Livrées + auto-importées au 1er lancement** | ✅ Fait |
| Versions supplémentaires | Optionnel, via l'import (§3) | À la demande |

Grâce à `node:sqlite`, il n'y a **plus de dépendance native** et **plus d'étape « données »
manuelle** : `npm run dist` produit un installeur qui, dès la première ouverture, dispose des
7 versions complètes — le tout sans aucun outil sur les postes de l'église.
# Partager une fenêtre en direct

Le menu **Direct** propose deux modes : **Navigateur complet** pour partager toute la fenêtre Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc ou Chromium avec sa barre et ses onglets visibles ; **Fenêtre précise** pour choisir une seule fenêtre ouverte du back-office ou d'une autre application. Certains navigateurs fournissent seulement le titre de la page active, sans leur propre nom : ces fenêtres restent donc affichées dans la liste du mode navigateur. Vérifiez la vignette, puis utilisez **Partager sur l'écran de projection**. Le bouton **Arrêter le direct** libère la capture et vide la sortie. Si une fenêtre n'apparaît pas, ouvrez-la au premier plan puis utilisez le bouton d'actualisation.
