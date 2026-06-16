# Recette fonctionnelle - Objectifs principaux

**Perimetre :** 16 objectifs du cahier des charges §2.  
**Environnement :** poste Windows cible, deux sorties video si possible, `npm run dev` pour recette de dev ou build installe pour recette pilote.  
**Preuves a collecter :** capture ecran operateur, capture projection, journal de test, anomalies.

## Prerequis

- Application lancee.
- Bible LSG active par defaut.
- Au moins une image et une video importees ou disponibles dans le mock navigateur.
- Pour OpenAI : `OPENAI_API_KEY` configuree dans le meme terminal que `npm run dev`.
- Pour audio : micro Windows autorise, source selectionnee dans IA Audio, test vumetre OK.

## Scenarios

| ID | Objectif | Scenario | Resultat attendu | Statut cible |
|---|---:|---|---|---|
| REC-001 | 1 | Rechercher `Jean 3:16`, cliquer Apercu puis Projeter. | Le verset apparait dans Apercu puis En direct/projection avec reference. | Bloquant |
| REC-002 | 2 | Saisir `Psaume 23`, puis `Jean 3:16-18`. | Resultats trouves ; passage groupe projetable avec badges numerotes. | Bloquant |
| REC-003 | 3 | Saisir `amour`, `foi`, `Dieu a tant aime`, `car dieu`. | Resultats classes avec score, reference, version, texte, boutons Apercu/Projeter. | Bloquant |
| REC-004 | 4 | Dans IA Audio, transcrire ou saisir `Jean chapitre trois verset seize`. | Suggestion `Jean 3:16 - LSG`, texte issu de la Bible embarquee. | Bloquant |
| REC-005 | 5 | Dans IA Audio, saisir `car dieu` puis `l'eternel est mon berger`. | Suggestions pertinentes dont `Jean 3:16` et `Psaumes 23:1`. | Bloquant |
| REC-006 | 6 | Depuis une suggestion IA Audio, cliquer Apercu puis Projeter. | Rien n'est projete automatiquement ; l'operateur valide l'action. | Bloquant |
| REC-007 | 7 | Ouvrir Chants, selectionner une section, projeter, ajouter au deroule. | Paroles visibles en projection ; element rejouable depuis le deroule. | Bloquant |
| REC-008 | 8 | Importer/selectionner une image puis une video ; projeter ; tester pause/seek/volume. | Image plein ecran ; video controlee depuis En direct. | Bloquant |
| REC-009 | 9 | Dans IA Visuels, generer un visuel texte avec OpenAI puis projeter. | PNG sauvegarde, visible en bibliotheque/media, projection apres validation. | Important |
| REC-010 | 9 | Tenter un flux avec logo/image de reference. | Ecart identifie : non livre complet, a traiter V2/V3. | Information |
| REC-011 | 10 | Creer un sondage, ajouter options, ouvrir, saisir votes operateur. | Votes et total mis a jour dans l'interface. | Important |
| REC-012 | 11 | Projeter les resultats du sondage ouvert puis ferme. | Barres + pourcentages + total votes projetes. | Important |
| REC-013 | 12 | Ajouter verset, chant, image, minuteur au deroule ; reordonner par glisser. | Ordre persiste ; clic sur ligne reprojette le contenu exact. | Bloquant |
| REC-014 | 13 | Comparer `Jean 3:16` dans les versions actives. | Plusieurs versions FR/EN affichees et projetables. | Bloquant |
| REC-015 | 14 | Passer l'interface en anglais puis revenir en francais. | Navigation et libelles principaux changent sans redemarrage. | Important |
| REC-016 | 15 | Tester horloge, countdown, heure cible, chronometre, decompteur parole. | Chaque mode affiche et projette correctement ; retour pasteur si configure. | Bloquant |
| REC-017 | 16 | Basculer ecran noir/vide pendant projection, puis revenir au contenu. | Reaction percue instantanee ; aucun blocage. | Bloquant |
| REC-018 | 16 | Deconnecter Internet et utiliser Bible/Chants/Medias/Minuteurs. | Projection manuelle continue ; les fonctions IA indiquent le repli ou l'indisponibilite. | Bloquant |
| REC-019 | 16 | Effectuer sauvegarde puis restauration sur copie de test. | Base sauvegardee/restauree ; redemarrage propre. | Important |
| REC-020 | 16 | Lecture video 10 minutes, changement de contenu, retour au deroule. | Pas de fuite visible, pas de blocage UI, controles coherents. | Important |

## Anomalies a ouvrir si echec

Chaque anomalie doit contenir :

- ID scenario.
- Etapes exactes.
- Resultat obtenu.
- Resultat attendu.
- Capture operateur et projection.
- Log terminal si Electron affiche une erreur.
- Priorite : Bloquant, Important, Mineur.

## Criteres d'acceptation globale

La livraison pilote est acceptable si :

- tous les scenarios bloquants passent ;
- les scenarios importants ont soit reussi, soit une decision d'acceptation explicite ;
- les ecarts V2/V3 sont visibles dans [03-backlog-cloture-v2-v3.md](03-backlog-cloture-v2-v3.md) ;
- une sauvegarde exploitable existe avant l'evenement ;
- l'operateur sait utiliser le repli manuel si IA/audio/reseau echoue.

