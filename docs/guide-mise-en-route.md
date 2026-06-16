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
$env:OPENAI_TRANSCRIBE_MODEL="gpt-4o-transcribe" # transcription audio
```

Comportement :

- **IA Visuels** : génère une image OpenAI, la sauvegarde dans le dossier *userData/generated-images*,
  puis l'inscrit dans la médiathèque (`media://`) pour projection et ajout au déroulé.
- **IA Audio** : enregistre un extrait micro/console, le transcrit avec OpenAI, puis cherche références
  et fragments dans la Bible embarquée. Le texte projeté vient toujours de SQLite, jamais du modèle.
- Sans clé ou sans réseau, la projection manuelle reste disponible ; IA Visuels conserve un repli local SVG.

### 1.5 Dépannage

| Symptôme | Solution |
|---|---|
| `Error: Electron uninstall` au `npm run dev` | Le binaire Electron n'a pas été téléchargé (ex. installé avec `--ignore-scripts`). Refaire un `npm install` **normal**. |
| Échec de téléchargement d'Electron | Réseau/proxy : réessayer `npm install`, ou définir la variable `ELECTRON_MIRROR`. |
| Fonctions IA indisponibles | Vérifier que `OPENAI_API_KEY` est défini dans le même terminal que `npm run dev`, puis redémarrer l'app. |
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
