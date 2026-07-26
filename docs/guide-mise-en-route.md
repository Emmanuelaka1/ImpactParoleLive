# Guide de mise en route — ImpactParoleLive V1

Ce guide couvre :
1. lancer / packager l'application ;
2. **les 7 Bibles du domaine public, désormais livrées avec l'application et chargées automatiquement** (§2) ;
3. activer les modules IA OpenAI avec `OPENAI_API_KEY` (§1.4) ;
4. comment ajouter d'autres versions ou régénérer les données (§3).

Tout le reste (UI, modules, CRUD, projection, schéma SQL, **les 7 Bibles**, branchement IA OpenAI) est déjà en place et vérifié.

---

## 1. Lancer l'application sur une machine de développement

L'app utilise **`node:sqlite`**, le module SQLite **intégré à Node/Electron** : **aucune compilation native**, donc **aucun outil de build** — ni sur la machine de dev, ni chez les utilisateurs finaux.

### 1.1 Prérequis

| Outil | Version | Notes |
|---|---|---|
| **Node.js** | ≥ 20 | Uniquement pour `npm` et les outils de build du renderer. |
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

- `npm run dev` : essayer `Jean 3:16` ou `amour` → **Projeter**. La projection s'ouvre sur le 2ᵉ écran s'il existe.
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

- **IA Visuels** : génère une image OpenAI, la sauvegarde dans le dossier *userData/generated-images*,
  puis l'inscrit dans la médiathèque (`media://`) pour projection et ajout au déroulé.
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

- Onglet **Bible** : rechercher une référence (`Jean 3:16`, `Romains 8:28`) et des mots-clés
  (`amour`, `grâce paix`) dans chaque version.
- La recherche plein texte (FTS5) est **insensible aux accents** (`eternel` trouve « L'Éternel »).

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

## Récapitulatif

| Étape | Qui | Quand |
|---|---|---|
| `npm install` + `npm run dev` | N'importe quelle machine avec Node ≥ 20 (**aucun build tool**) | Pour développer/lancer |
| **7 Bibles PD** | **Livrées + auto-importées au 1er lancement** | ✅ Fait |
| Versions supplémentaires | Optionnel, via l'import (§3) | À la demande |

Grâce à `node:sqlite`, il n'y a **plus de dépendance native** et **plus d'étape « données »
manuelle** : `npm run dist` produit un installeur qui, dès la première ouverture, dispose des
7 versions complètes — le tout sans aucun outil sur les postes de l'église.
# Partager une fenêtre en direct

Le menu **Direct** propose deux modes : **Navigateur complet** pour partager toute la fenêtre Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc ou Chromium avec sa barre et ses onglets visibles ; **Fenêtre précise** pour choisir une seule fenêtre ouverte du back-office ou d'une autre application. Certains navigateurs fournissent seulement le titre de la page active, sans leur propre nom : ces fenêtres restent donc affichées dans la liste du mode navigateur. Vérifiez la vignette, puis utilisez **Partager sur l'écran de projection**. Le bouton **Arrêter le direct** libère la capture et vide la sortie. Si une fenêtre n'apparaît pas, ouvrez-la au premier plan puis utilisez le bouton d'actualisation.
