# Runbook live P0

Ce runbook sert de fiche operateur pour une repetition generale et pour un culte reel. Il couvre le perimetre P0 du backlog : projection fiable, IA en repli controle, micro, video, multi-ecran et restauration.

## Roles

| Role | Responsabilite |
|---|---|
| Responsable technique | Valide le poste, les ecrans, le son, le reseau et le plan de repli. |
| Operateur projection | Pilote ImpactParoleLive, valide toute suggestion IA avant projection. |
| Referent audio | Fournit la source micro/console, controle gain et absence de saturation. |
| Backup | Garde une Bible papier/PDF, les paroles et les medias en copie locale. |

## Checklist J-7

| Point | Attendu | Statut |
|---|---|---|
| Poste cible | Windows a jour, alimentation secteur, veille desactivee. | A remplir |
| Version application | Build installe depuis `npm run dist` ou artefact valide. | A remplir |
| Donnees | Bibles, chants, medias, deroule et sauvegarde disponibles. | A remplir |
| OpenAI | `OPENAI_API_KEY` configuree si IA audio/images utilisees. | A remplir |
| Reseau | Internet testé pour IA ; Wi-Fi local privé et pare-feu testés pour sondages ; mode hors-ligne testé. | A remplir |
| Ecrans | Projection + retour pasteur detectes et nommes. | A remplir |

## Checklist J-1

1. Lancer `npm run preflight`.
2. Lancer `npm run bench:core` et conserver les p95.
3. Ouvrir l'application et tester `Jean 3:16`, `amour`, un chant, une image et une video.
4. Tester le micro dans IA Audio : Autoriser, Actualiser, selection source, Tester.
5. Tester Enregistrer OpenAI avec une phrase courte si la cle est active.
6. Tester ecran noir, ecran vide, masquer, retour au contenu.
7. Ouvrir un sondage de test, scanner le QR sur deux téléphones, vérifier double-vote, clôture et résultat final.
8. Faire une sauvegarde de la base apres preparation du deroule.

## Checklist T-60 minutes

| Point | Attendu |
|---|---|
| Application | Demarree, aucun message bloquant dans le terminal. |
| Sorties | Projection affectee au bon moniteur, retour pasteur visible si utilise. |
| Contenu | Deroule complet, premiers elements projetes en apercu. |
| Bible | Recherche reference et mots cles fonctionnelles. |
| Chants | Sections principales previsualisees et ajoutables au deroule. |
| Medias | Videos locales lisibles, volume/muet/pause testes. |
| IA Audio | Source micro selectionnee, vumetre actif, repli connu si Web Speech echoue. |
| Sondages | Téléphones sur le même Wi-Fi privé, QR scanné, vote reçu, export de test relu. |
| Repli | Fichiers de secours accessibles hors application. |

## Pendant le direct

- Toujours utiliser Apercu avant Projeter pour les suggestions IA et les recherches rapides.
- Pour les sermons, garder IA Audio en mode suggestion : aucune projection automatique.
- Pour une video, lancer un test silencieux en apercu avant projection.
- En cas de doute, utiliser ecran noir ou ecran vide puis reprendre depuis le deroule.
- Noter chaque incident avec heure, action tentee, resultat et impact public.

## Incidents et repli

| Incident | Diagnostic rapide | Action primaire | Repli public |
|---|---|---|---|
| OpenAI indisponible | `OPENAI_API_KEY absent`, erreur reseau ou quota. | Desactiver usage IA, utiliser recherche manuelle Bible/medias. | Continuer hors-ligne. |
| Web Speech `network` | L'ecoute navigateur s'arrete immediatement. | Si OpenAI est configure, l'enregistrement OpenAI demarre automatiquement, masque l'erreur navigateur et affiche le niveau du flux enregistre jusqu'au clic sur Arreter OpenAI. | Utiliser Enregistrer OpenAI manuellement ou coller/saisir le texte entendu. |
| Micro bloque | Pas de niveau au vumetre. | Autoriser, Actualiser, choisir autre source, verifier Windows Son. | Utiliser micro console ou saisie texte. |
| Audio sature | Vumetre bloque en haut, transcription incoherente. | Baisser gain cote Windows/table, tester 5 secondes. | Saisie manuelle des references. |
| Ecran perdu | Projection absente ou sur mauvais moniteur. | Rechoisir sortie, basculer Windows `Win+P`, relancer projection. | Lire depuis poste backup. |
| Video muette | Image OK, pas de son. | Verifier muet/volume app, sortie Windows, table de mixage. | Passer image fixe + son via autre lecteur. |
| Video saccadee | CPU/disque eleves, fichier lourd. | Copier localement, fermer apps, utiliser fichier 1080p plus leger. | Image/poster + lecture externe. |
| QR inaccessible | Téléphone isolé, mauvais Wi-Fi ou pare-feu Windows. | Rejoindre le réseau privé du poste, désactiver l’isolation clients ou autoriser l’application sur ce profil. | Saisir les votes manuellement en régie et projeter le compteur/résultat. |
| Votes non synchronisés | Wi-Fi saturé ou téléphone déconnecté. | Fermer la collecte, vérifier le total en régie puis rouvrir un nouveau sondage si nécessaire. | Conserver le résultat manuel ; ne pas annoncer de données incertaines. |
| Base corrompue | Lancement impossible ou donnees absentes. | Restaurer la derniere sauvegarde testee. | Utiliser exports PDF/texte. |

## Go / No-go

Le direct est autorise si :

- les scenarios bloquants REC-001 a REC-008, REC-013, REC-016, REC-017 et REC-018 passent ;
- `npm run preflight` ne remonte aucun FAIL ;
- le poste tient 10 minutes de video locale sans blocage visible ;
- une sauvegarde recente est presente et restaurable sur copie de test ;
- l'equipe sait quel repli utiliser si IA ou micro echouent.

## Preuves a archiver

- Capture ou note de `npm run preflight`.
- Resultats `npm run bench:core`.
- Rapport de recette pilote multi-ecran.
- Liste des anomalies classees Bloquant / Important / Mineur.
- Copie de la sauvegarde validee.
