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
| Packaging production | `npm run dist` | Artefacts dans `dist/`, avec environnement de signature/edition executable pret. |

## Contenu attendu du paquet

| Element | Origine | Critere |
|---|---|---|
| Application Electron | `out/**` | Main, preload et renderer presents. |
| Schema/seed SQLite | `db/*.sql` via `extraResources` | Premiere ouverture cree la base. |
| Bibles embarquees | `bibles/*.json.gz` via `extraResources` | 7 versions presentes et non vides. |
| Package metadata | `package.json` | Nom/version coherents. |
| Installateur Windows | `dist/*.exe` ou cible NSIS | Installation interactive possible. |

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
- Les 7 Bibles embarquees sont disponibles au premier lancement.
- Aucune cle OpenAI n'est embarquee dans l'artefact.
- La procedure de desinstallation et de relance est testee.
