# Packaging et distribution

Ce livrable couvre BL-003 : produire, installer et valider un paquet distribuable.

## Commandes

| Etape | Commande | Attendu |
|---|---|---|
| Installation dependances | `npm install` | Dependances installees sans compilation native externe. |
| Verification | `npm run preflight` | Aucun FAIL avant build. |
| TypeScript | `npm run typecheck` | Aucun diagnostic. |
| Tests | `npm test` | Suite verte. |
| Build renderer/main | `npm run build` | Dossier `out/` genere. |
| Packaging pilote non signe | `npm run dist:unsigned` | Artefacts dans `dist/`, sans privilege de lien symbolique Windows. |
| Paquet portable non signé | `npm run dist:portable` | Exécutable dans `dist/win-unpacked` puis ZIP vérifié et empreinte SHA-256. Aucun installateur exécuté. |
| Contrôle du paquet | `npm run test:packaged` | Exécutable packagé, ressources, SQLite, projection et persistance dans un profil temporaire. |
| Packaging production | `npm run dist` | Artefacts dans `dist/`, avec environnement de signature/edition executable pret. |

## Contenu attendu du paquet

| Element | Origine | Critere |
|---|---|---|
| Application Electron | `out/**` | Main, preload et renderer presents. |
| Schema/seed SQLite | `db/*.sql` via `extraResources` | Premiere ouverture cree la base. |
| Bibles embarquées | `bibles/*.json.gz` via `extraResources` | 14 fichiers présents actuellement, dont 7 versions domaine public historiques. Validation des droits des 7 autres : BL-044. |
| Package metadata | `package.json` | Nom/version coherents. |
| Installateur Windows | `dist/*.exe` ou cible NSIS | Installation interactive possible. |

## Résultat local du 22 octobre 2026

Branche `develop_v2` (ACT-127, commit `1418f27`), version **2.0.0-alpha.5**, `npm run preflight`
à 0 FAIL (1 WARN : clé ElevenLabs absente).

- **Installateur NSIS construit** par `npm run dist:unsigned` (electron-builder 25.1.8,
  Electron 41.10.7) : `dist/ImpactParoleLive Setup 2.0.0-alpha.5.exe`, **153 435 835 octets**,
  avec son `.blockmap` et `latest.yml`. Le désinstalleur, en échec le 19 octobre
  (`spawn UNKNOWN`), est cette fois généré. Paquet **non signé**.
- SHA-256 : `0a9d2ee530f8abfa316f86556cac9ec94744f0f56f783eb07f5dfa2578c7d189`.
- Contenu contrôlé dans `dist/win-unpacked` : 14 Bibles, 4 scripts SQL, 20 fonds et leurs
  20 vignettes WebP, icône, worker TTS ; `app.asar` de 52 fichiers (main, preload, renderer) ;
  aucun `.env`, aucune base, aucun certificat.
- **`npm run test:packaged` : PASS, 46 contrôles sur 46** (exécutable packagé, profil
  temporaire) : 14 corpus complets, recherches FR/EN, index FTS cohérent, projection dans une
  fenêtre distincte, persistance après redémarrage. Device Guard n'a pas bloqué l'exécution.
- **Non validé** : installation et désinstallation de l'installateur (non exécuté sur ce
  poste), machine vierge, signature. BL-003 reste ouvert pour ces points.
- Les installateurs plus anciens de `dist/` (`0.1.0`, `2.1.0`) ne correspondent pas à ce lot.

## Résultat local du 19 octobre 2026

Version **2.0.0-alpha.5**, modifications locales non commitées. Le build de
production et le dossier `win-unpacked` sont construits. Le ZIP portable
`dist/ImpactParoleLive-2.0.0-alpha.5-win-x64-portable.zip` contient **113 fichiers**,
fait **245 139 263 octets** et passe le contrôle d'intégrité 7-Zip (**PASS**).

SHA-256 : `3ba93932b5d06b4483f1f13c56d3c7da06fc38d108f490a1ab58e3d1f5e79880`.

Il s'agit d'un paquet non signé pour validation locale. L'exécutable
`win-unpacked/ImpactParoleLive.exe` doit rester accompagné de ses fichiers voisins.
Preuves de construction et d'intégrité : `artifacts/startup-portable.log` et
`artifacts/packaging/portable.json`.

**Smoke du paquet final : BLOQUÉ par Device Guard.** Windows refuse son exécution
avant le démarrage de l'application, avec le message « a été bloqué par la
stratégie Device Guard de votre organisation » et le code de sortie **4551**.
Le rapport technique `artifacts/packaging/smoke-packaged.json` porte donc
`status: FAIL` / `Process failed to launch`; le diagnostic explicite figure dans
`artifacts/startup-packaged-debug.log`. Aucune nouvelle tentative ni contournement
de la politique Windows n'a été effectué après ce diagnostic.

Les contrôles statiques du paquet final passent : version cohérente, schéma,
14 ressources bibliques et worker TTS présents ; absence de `.env`, base utilisateur,
certificat privé et valeur de la clé OpenAI du poste dans l'archive. **Cela ne
valide pas son exécution, sa projection ni sa persistance.** La validation du
paquet final reste ouverte malgré les parcours Electron de développement réussis.

Une passe antérieure de ce lot, sur un ZIP dont l'empreinte commençait par
`888314`, avait réussi : **434 437 versets dans 14 versions**, correspondance avec
les ressources complètes, recherches françaises/anglaises via IPC, intégrité FTS
avec `rank=1`, projection et persistance après redémarrage. Cette observation de
session concernait la construction précédant le dernier correctif d'effacement
du retour pasteur (`null`). Ses rapports ont été écrasés par les relances : elle
est conservée ici comme historique, **sans valeur de validation du ZIP final**.

**NSIS non finalisé :** `dist:unsigned` échoue avec `spawn UNKNOWN` à la création
du désinstalleur. Le fichier intermédiaire de 189 148 octets n'est pas un
installateur distribuable ; il est conservé comme diagnostic dans
`artifacts/packaging/nsis-helper-incomplete.exe`. L'exécution diagnostique de cet
auxiliaire non signé a été refusée par la validation automatique, qui signalait
le risque de modification des fichiers et du registre. Elle n'a pas été exécutée
ni contournée. Le ZIP est construit directement depuis le dossier applicatif.
Les anciens installateurs présents dans `dist` ne constituent pas une livraison
de ce lot. **BL-003 reste ouvert** pour NSIS, installation/désinstallation sur
machine vierge et signature.

## Recette machine vierge

| ID | Action | Attendu | Resultat |
|---|---|---|---|
| PKG-001 | Installer sur un poste sans depot source. | Installation terminee sans outil dev. | A remplir |
| PKG-002 | Lancer l'application depuis le raccourci. | Fenetre operateur ouverte. | A remplir |
| PKG-003 | Rechercher `Jean 3:16`. | Bible auto-importee, resultat present. | A remplir |
| PKG-004 | Projeter un verset sur second ecran. | Fenetre projection plein ecran. | A remplir |
| PKG-005 | Importer une image locale. | Image visible et projetable. | A remplir |
| PKG-006 | Fermer puis relancer. | Deroule/parametres sauvegardes. | A remplir |
| PKG-007 | Desinstaller. | Application retiree proprement. | A remplir |

## Signature et securite

- Windows : prevoir signature Authenticode avant diffusion hors cercle de test.
- Sur Windows sans mode developpeur/admin, `npm run dist` peut echouer lors de l'extraction de `winCodeSign` (`Cannot create symbolic link`). Pour une recette pilote non signee, utiliser `npm run dist:unsigned`.
- macOS : prevoir signature + notarisation si cible active.
- Ne jamais embarquer `OPENAI_API_KEY` dans le paquet ; la cle reste une variable d'environnement ou un secret local.
- Les rapports, backups et medias utilisateur ne doivent pas etre places dans le dossier d'installation.

## Versionnement de livraison

| Champ | Exemple |
|---|---|
| Version app | `0.1.0-pilote.1` |
| Date build | `2026-06-16` |
| Commit/source | A remplir |
| Poste de build | A remplir |
| Resultat preflight | PASS/WARN/FAIL |
| Resultat tests | PASS/FAIL |

## Criteres de fin BL-003

- `npm run dist` produit un installateur Windows.
- Installation et lancement OK sur machine vierge.
- Les 14 Bibles embarquées sont disponibles au premier lancement.
- Aucune cle OpenAI n'est embarquee dans l'artefact.
- La procedure de desinstallation et de relance est testee.
