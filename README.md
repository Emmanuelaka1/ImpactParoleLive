# ImpactParoleLive

Application desktop de projection biblique, chants et médias pour église.
**Stack V1 :** Electron + React + TypeScript (electron-vite) · SQLite via **`node:sqlite`** (module intégré à Node/Electron — **aucune compilation native**) · thème « Studio ».
Les icônes de l'interface sont embarquées dans l'application et restent disponibles hors ligne.
Cadrage complet : [docs/cahier_des_charges_ImpactParoleLive.md](docs/cahier_des_charges_ImpactParoleLive.md).

> 📘 Guide détaillé (installation, packaging, import des Bibles) : [docs/guide-mise-en-route.md](docs/guide-mise-en-route.md).

## Prérequis

- **Node.js ≥ 20** (npm). **C'est tout** — Electron 41 embarque Node 24, qui fournit `node:sqlite`.
  Aucun outil de build natif (pas de Python, pas de Visual Studio Build Tools).

## Démarrer

```bash
npm install          # télécharge Electron + deps JS (aucune compilation)
npm run dev          # lance l'app (fenêtre opérateur + fenêtre projection)
```

Au premier lancement, la base est créée dans le dossier *userData* de l'app à partir de
`db/schema_v1.sql` + `db/seed_v1.sql` (+ `db/seed_dev_verses.sql` pour quelques versets de démo).

Essai rapide : taper `Jean 3:16` ou un mot-clé (`amour`, `paix`, `berger`) → **Projeter** →
le verset s'affiche sur la fenêtre de projection. `Écran noir` / `Écran vide` / `Masquer` testent le transport.

### Activer les fonctions IA OpenAI

Les modules **IA Visuels** et **IA Audio** lisent la clé uniquement côté processus principal Electron :

```powershell
$env:OPENAI_API_KEY="sk-..."
npm run dev
```

Variables optionnelles :

```powershell
$env:OPENAI_IMAGE_MODEL="gpt-image-1-mini"
$env:OPENAI_TRANSCRIBE_MODEL="gpt-4o-transcribe"
```

Sans clé, la projection manuelle reste disponible et l'écran IA Visuels repasse en générateur local de démonstration.

## Scripts

| Commande | Effet |
|---|---|
| `npm run dev` | Développement (HMR renderer + reload main) |
| `npm run typecheck` | Vérifie les types (main + renderer) |
| `npm test` | Exécute les tests unitaires et composants |
| `npm run test:coverage` | Exécute les tests avec le seuil de couverture métier |
| `npm run test:golden` | Compare les vues essentielles aux captures de référence |
| `npm run test:e2e` | Construit puis teste le vrai processus Electron et son IPC |
| `npm run test:all` | Enchaîne typage, couverture, goldens et E2E Electron |
| `npm run build` | Build de production (`out/`) |
| `npm run dist` | Build + packaging electron-builder (`dist/`) |

## Structure

```
src/
  main/          Processus principal Electron
    index.ts     Fenêtres opérateur + projection, multi-écran, IPC
    db.ts        SQLite : init schéma, recherche référence + FTS5
  preload/       Pont contextBridge (window.api), typé
  renderer/      React + Vite (2 pages : opérateur, projection)
    src/operator/App.tsx       Console opérateur (recherche → projection)
    src/projection/Projection.tsx  Sortie assemblée (verset, écran noir/vide…)
    src/styles/studio.css      Design system « Studio »
  shared/types.ts  Types partagés main ↔ renderer
db/              Schéma SQL V1 + données de référence (versions PD, 66 livres)
mockups/         Maquettes UI de référence
docs/            Cahier des charges
```

## État

**Tous les écrans V1 sont implémentés** (un composant par écran, `src/renderer/src/operator/screens/`) :
Bible (recherche référence + FTS5 → projection), Chants (sections projetables), Médias (médiathèque),
Déroulé (éditeur réordonnançable), Minuteurs (compte à rebours fonctionnel), Paramètres, et la
fenêtre de projection (verset avec fond/voile/emphase, image, minuteur, chant, écran noir/vide).
Typecheck + build OK ; **app lancée avec succès** (`npm run dev`, Electron 41 / Node 24). En Electron les
données viennent de SQLite (`node:sqlite`, **sans build natif**) ; au navigateur, un **mock**
(`src/renderer/src/lib/api.ts`) fournit des données de démo. Périmètre : §23.1 du cahier des charges.
Les **7 Bibles du domaine public sont embarquées et auto-importées** au premier lancement. Les parties IA
branchées sur `OPENAI_API_KEY` couvrent maintenant la génération d'images et la transcription d'extraits audio,
avec validation humaine avant toute projection.
