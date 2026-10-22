# ImpactParoleLive

Application desktop de projection biblique, chants et médias pour église.
**Version actuelle :** `2.0.0-alpha.5` — régie, modèles de déroulé, atelier visuels persistant et Text to Speech local.
**Revue fonctionnelle :** 20 octobre 2026 — voir la [passe par module et ses limites](docs/livrables/12-revue-fonctionnelle.md), le [bilan vérifié](docs/livrables/01-rapport-couverture-objectifs.md) et le [suivi des actions](SUIVI_ACTIONS.md).
**Revue code et design v2 :** 21 octobre 2026, branche `develop_v2` — fiabilité du direct, sécurité Electron, police Archivo appliquée, contrastes AA, tests typés ; vague 2 : console ouverte en 3,5 s au premier lancement, IPC validé, écrans IA découpés. Voir le [livrable 14](docs/livrables/14-revue-code-design-v2.md).
**Design des 13 menus :** navigation, formulaires et actions harmonisés, avec dispositions compactes et thèmes clair/contrasté contrôlés. Voir les [changements et validations](docs/design-regie.md).
**Stack V2 :** Electron + React + TypeScript (electron-vite) · SQLite via **`node:sqlite`** (module intégré à Node/Electron — **aucune compilation native**) · thème « Studio ».
Les icônes de l'interface sont embarquées dans l'application et restent disponibles hors ligne.
Cadrage complet : [docs/cahier_des_charges_ImpactParoleLive.md](docs/cahier_des_charges_ImpactParoleLive.md).

> 📘 Guide détaillé (installation, packaging, import des Bibles) : [docs/guide-mise-en-route.md](docs/guide-mise-en-route.md).

## Prérequis

- **Node.js 24** recommandé (`.nvmrc`), sinon **Node 22.16+** (champ `engines`) : les tests et le hook
  pre-commit importent `node:sqlite`, absent de Node 20. **C'est tout** — Electron 41 embarque Node 24.
  Aucun outil de build natif (pas de Python, pas de Visual Studio Build Tools).
- Le **TTS local** est optionnel : sa commande de préparation installe un Python 3.11 isolé
  et Chatterbox dans les données utilisateur, sans modifier le Python système.

## Démarrer

```bash
npm install          # télécharge Electron + deps JS (aucune compilation)
npm run dev          # lance l'app (fenêtre opérateur + fenêtre projection)
```

Au premier lancement, la base est créée dans le dossier *userData* de l'app à partir de
`db/schema_v1.sql` + `db/seed_v1.sql` (+ `db/seed_dev_verses.sql` pour quelques versets de démo).
Les Bibles embarquées s'importent ensuite en tâche de fond (worker) : la console s'ouvre
aussitôt et l'écran Bible affiche « Préparation des Bibles… » jusqu'à la fin de l'import.

Essai rapide : taper `Jean 3:16` en mode Référence, puis **Projeter**.
Pour un mot ou une expression, basculer en **Mots-clés** puis saisir `amour`, `foi`,
`car dieu` ou `Dieu a tant aimé`. Un mot d'au moins **deux caractères** suffit ;
les résultats conservent leur score de pertinence. `Écran noir` / `Écran vide` /
`Masquer` testent le transport.

Dans **Déroulé**, **Dupliquer le déroulé** crée une copie complète indépendante.
Le panneau **Modèles** enregistre une copie nommée du programme ; **Créer un déroulé**
depuis un modèle prépare un nouveau culte sans écraser l'original. Le choix du
déroulé courant et les modèles sont conservés dans SQLite. Voir les
[parcours de régie](docs/guide-mise-en-route.md#43-médias-et-déroulé).

### Chants et accueil assemblée

Dans **Chants**, une **ligne vide sépare les strophes** ; un simple retour à la
ligne reste dans la même strophe. Un paragraphe suivi d'une ligne vide puis d'une
liste produit donc deux strophes. Les anciennes sections sont séparées à la lecture,
sans migration automatique ; **Enregistrer** persiste le découpage.

Les brouillons de chants sont retrouvés après un changement d'onglet, tant que
la fenêtre opérateur reste ouverte **sans rechargement**. Enregistrer reste requis
avant de fermer ; une version modifiée ou supprimée entre-temps est protégée et
peut être conservée via **Enregistrer une copie**.

Les longues strophes s'affichent sur plusieurs pages, avec six lignes visuelles
estimées par page et un ajustement de taille en sortie. Les boutons de transport
et **PageUp/PageDown** les parcourent ; la strophe entière reste enregistrée et
ajoutée au déroulé. Voir le [lot Chants ACT-121 et ses limites](docs/livrables/13-chants-brouillons-pagination.md).

Le bouton maison, le raccourci **H** et la vignette d'accueil utilisent tous le fond
et le voile définis pour la cible **Accueil**, sans texte. Voir le
[guide de régie](docs/guide-mise-en-route.md).

Après une modification, une instance ouverte depuis le build `out/` doit être
fermée puis relancée pour charger le nouveau build. Enregistrer le brouillon avant
de fermer. `npm run dev` fournit le rechargement de développement.

### Atelier visuels et vignettes vidéo

**IA Visuels** propose une à quatre variantes, jusqu'à quatre images de référence
avec rôle, retouche d'une image existante et historique conservé après relance.
Trois **Modèles de description** préparent un accueil, un fond de prédication ou
une annonce ; leur application est explicite et réversible, sans génération automatique.
L'éditeur local ajoute texte et logo, règle leur position, la taille, l'opacité
et le cadrage, puis enregistre une copie PNG sans remplacer l'original.
Sans OpenAI, les créations graphiques locales et la composition restent disponibles.
Voir le [guide de l'atelier](docs/livrables/11-atelier-visuels.md).

Les vidéos importées reçoivent une vignette persistante produite par Chromium,
sans installation de FFmpeg. Une vidéo ancienne est rattrapée lors de l'ouverture
de la médiathèque ; les fichiers absents et codecs non décodables gardent un repli.

`npm run bench:electron` mesure les parcours dans le vrai Electron avec un profil
temporaire. `npm run test:packaged` contrôle l'exécutable Windows construit par
`npm run dist:portable` (ZIP) ou `npm run dist:unsigned` (NSIS), ses ressources et la persistance après redémarrage.
Le paquet n'embarque que le code construit dans `out/` : polices, icônes Tabler et `qrcode` sont des
`devDependencies` déjà intégrées au bundle du renderer, et les fonds par défaut sont livrés une seule
fois, hors archive (`resources/default-backgrounds`). L'icône de l'application vient de
`build/icon.svg`, rendue en `build/icon.ico` (16 à 256 px) et `build/icon.png` (512 px).
`dist:portable` et `dist:unsigned` ne retouchent pas l'exécutable (`signAndEditExecutable=false`),
qui garde l'icône Electron : la fenêtre opérateur prend donc son icône dans `resources/icon.png`.

Le ZIP du 19 octobre a une **intégrité vérifiée**, mais son exécutable final
est bloqué par Device Guard avant Electron. Les améliorations du 20 octobre
sont disponibles dans le build de développement, sans nouveau paquet.
NSIS et la signature restent à finaliser. Résultats, empreinte et limites dans le
[guide de packaging](docs/livrables/06-packaging-distribution.md).

`npm run bench:startup` mesure le démarrage sans débogueur dans un profil de test.
La comparaison de deux builds, les résultats et les limites sont décrits dans le
[guide de performance](docs/livrables/07-performance-preflight.md).
L'optimisation du 19 octobre réduit le premier import des 14 Bibles de 65,30 à
41,62 s sur ce poste (un profil neuf par build). Sur dix ouvertures par build avec une base déjà initialisée,
le p95 passe de 9,60 à 8,09 s ; la cible de 5 s reste à atteindre. Les écrans
secondaires se chargent à leur ouverture, avec nouvelle tentative en cas d'erreur.

### Activer les fonctions IA OpenAI

Les modules **IA Visuels**, **IA Audio** et l’assistant de texte TTS lisent la clé uniquement côté processus principal Electron :

```powershell
$env:OPENAI_API_KEY="sk-..."
npm run dev
```

Variables optionnelles :

```powershell
$env:OPENAI_IMAGE_MODEL="gpt-image-1-mini"
$env:OPENAI_TEXT_MODEL="gpt-5.6-terra"
$env:OPENAI_TRANSCRIBE_MODEL="gpt-4o-transcribe"
$env:OPENAI_REALTIME_TRANSCRIBE_MODEL="gpt-realtime-whisper"
```

Sans clé, la projection manuelle reste disponible et l'écran IA Visuels repasse en générateur local de démonstration.

### Activer le Text to Speech local

Le mode **IA locale · sans clé** utilise un MP3/WAV importé comme modèle vocal de
référence avec Chatterbox Multilingual V3 :

```powershell
npm run tts:local:setup
npm run dev
```

La préparation télécharge un Python isolé, les dépendances PyTorch/Chatterbox et
une révision officielle V3 verrouillée pour rendre l’installation reproductible. Puis,
à la première génération, les poids du modèle. Le téléchargement est volumineux et
la génération sur CPU peut prendre plusieurs minutes. Les références et les sorties
restent sur le poste. Chatterbox ajoute un filigrane neuronal aux audios générés.

Dans **Text to Speech**, importer Sébastien, Audrey ou Koraly, choisir
**IA locale · sans clé**, sélectionner la référence, confirmer les droits et le
consentement, puis générer. La sortie locale est un WAV conservé dans
`userData/generated-speech`.

Le **Débit de parole** est réglé par défaut sur **Posé · 0,80×**. Les préréglages
Lent, Posé, Normal et Rapide, complétés par un curseur de `0,70×` à `1,20×`,
permettent d'adapter précisément la durée. En mode local, le débit est réellement
appliqué au WAV après synthèse avec conservation de la hauteur de la voix.

Le bouton **Améliorer avec l’IA** propose une version plus naturelle sans
écraser immédiatement le texte : vérifier l’aperçu, puis choisir **Appliquer le
texte** ou **Annuler**. Avec Chatterbox Multilingual V3, l’IA travaille la
ponctuation, les paragraphes et les respirations. Avec **Eleven v3**, elle peut
également ajouter des balises expressives telles que `[excited]`, `[whispers]`
ou `[thoughtful]`. Seul le texte est envoyé à OpenAI ; l’audio et le modèle vocal
restent sur le poste. L’action nécessite `OPENAI_API_KEY`, mais la génération TTS
locale reste utilisable sans cette clé.

### ElevenLabs reste optionnel

Pour utiliser aussi les voix du compte ElevenLabs, la clé est lue uniquement dans
le processus principal Electron :

```powershell
$env:ELEVENLABS_API_KEY="sk_..."
npm run dev
```

Variables optionnelles :

```powershell
$env:ELEVENLABS_TTS_MODEL="eleven_multilingual_v2"
$env:ELEVENLABS_OUTPUT_FORMAT="mp3_44100_128"
```

L’écran charge alors les voix du compte et génère des MP3. Une clé ElevenLabs n’est
plus nécessaire pour le mode local.

### Première tranche V2

L'écran **IA Audio** classe maintenant chaque proposition selon sa preuve
(référence explicite, fragment exact ou mots-clés), affiche un niveau de confiance,
et conserve dans SQLite un historique avec le statut opérateur : détecté,
prévisualisé, ajouté au déroulé, projeté ou ignoré. Le corpus
`test/fixtures/audio-corpus-v2.json` rassemble les premiers cas FR/EN de validation.

La tranche `alpha.2` ajoute un mode **Direct Realtime** : le processus principal crée
un secret OpenAI éphémère, puis le renderer transmet le micro directement par WebRTC.
La fin de phrase est détectée localement, les transcriptions partielles sont affichées,
et l’écran mesure la latence jusqu’à la suggestion avec p50/p95 et une cible de 2 secondes.
La clé OpenAI standard ne quitte jamais le processus principal. La cible p95 doit encore
être validée avec des enregistrements et le poste Windows réels.

La tranche `alpha.3` livre le parcours **Sondages participants** sans service cloud :
ImpactParoleLive ouvre un mini-serveur sur le réseau privé, génère un QR code et sert une
page mobile de vote. Un cookie aléatoire `HttpOnly` limite le double vote sans collecter
de nom, d’adresse e-mail ou de numéro de téléphone. La régie choisit séparément les modes
question, QR code, compteur, résultats live et résultat final, puis exporte en CSV/JSON.
À la fermeture, une archive agrégée est créée dans `userData/poll-archives` ; elle peut
être supprimée depuis l’écran Sondages.

La tranche `alpha.4` ajoute **Text to Speech** avec les voix du compte ElevenLabs :
recherche de voix, profils qualité/rapide/expressif, réglages de stabilité, similarité,
style, vitesse et speaker boost, génération MP3, lecture, historique, export et suppression.
Les fichiers de référence Sébastien, Audrey et Koraly restent locaux et servent uniquement
à comparer les voix ; aucun clonage implicite n’est réalisé.

La tranche `alpha.5` transforme ces références en **modèles vocaux locaux** grâce à
Chatterbox Multilingual V3. Sébastien, Audrey et Koraly peuvent être utilisés sans
clé ElevenLabs et sans téléversement. Le choix du fournisseur est explicite, la
confirmation des droits est obligatoire par session, et les sorties locales sont
filigranées par le moteur. Le correctif de finition ajoute un débit local effectif
réglé par défaut sur `0,80×`, quatre préréglages et une interface TTS responsive où
les modèles de voix, la bibliothèque et l'action de génération restent lisibles.
L’assistant de texte OpenAI propose désormais une réécriture réversible et adaptée
aux capacités du modèle vocal choisi.

## Scripts

| Commande | Effet |
|---|---|
| `npm run dev` | Développement (HMR renderer + reload main) |
| `npm run typecheck` | Vérifie les types (main + renderer) |
| `npm test` | Exécute les tests unitaires et composants |
| `npm run test:coverage` | Exécute les tests avec le seuil de couverture métier |
| `npm run test:golden` | Compare les vues essentielles aux captures de référence |
| `npm run test:e2e` | Construit puis teste le vrai processus Electron et son IPC |
| `npm run tts:local:setup` | Installe l’environnement Chatterbox local isolé |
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
  renderer/      React + Vite (opérateur, projection, retour pasteur)
    src/operator/App.tsx       Console opérateur (recherche → projection)
    src/projection/Projection.tsx  Sortie assemblée (verset, écran noir/vide…)
    src/styles/studio.css      Design system « Studio »
  shared/types.ts  Types partagés main ↔ renderer
db/              Schéma SQL V1 + données de référence (versions PD, 66 livres)
mockups/         Maquettes UI de référence
docs/            Cahier des charges
```

## État

**Socle V1 fonctionnel ; V2 en cours**, sans clôture de toutes les exigences (un composant par écran, `src/renderer/src/operator/screens/`) :
Bible (recherche référence + FTS5 → projection), Chants (sections projetables), Médias (médiathèque),
Déroulé (éditeur réordonnançable), Minuteurs (compte à rebours fonctionnel), Paramètres, et la
fenêtre de projection (verset avec fond/voile/emphase, image, minuteur, chant, écran noir/vide).
Lot Bible/modèles de déroulé validé le **19 octobre 2026** : typage, build,
**299 tests / 47 fichiers**, parcours Electron et **31 scénarios visuels** avec
références revues. Portée et résultats détaillés dans le
[rapport](docs/livrables/01-rapport-couverture-objectifs.md#validation-du-lot-bible-et-modèles-de-déroulé). En Electron les
données viennent de SQLite (`node:sqlite`, **sans build natif**) ; au navigateur, un **mock**
(`src/renderer/src/lib/api.ts`) fournit des données de démo. Périmètre : §23.1 du cahier des charges.
Les **7 Bibles du domaine public sont embarquées et auto-importées** au premier lancement. Les parties IA
branchées sur `OPENAI_API_KEY` couvrent maintenant la génération d'images et la transcription d'extraits audio,
avec validation humaine avant toute projection.

Le lot du 19 octobre clôture BL-042 et BL-045 : recherches Bible courtes et
modèles/copies de déroulé complet. La recette multi-écran sur site, les performances de bout en bout et
l'installation sur machine vierge restent à consigner. Le
[backlog](docs/livrables/03-backlog-cloture-v2-v3.md) précise les suites.
