# Recette fonctionnelle - Objectifs principaux

**Perimetre :** 16 objectifs du cahier des charges §2.  
**Environnement :** poste Windows cible, deux sorties video si possible, `npm run dev` pour recette de dev ou build installe pour recette pilote.  
**Preuves a collecter :** capture ecran operateur, capture projection, journal de test, anomalies.

## Prerequis

- Application lancee.
- Bible LSG active par defaut.
- Au moins une image et une video importees ou disponibles dans le mock navigateur.
- Pour OpenAI : `OPENAI_API_KEY` configuree dans le meme terminal que `npm run dev`.
- Pour Text to Speech local : exécuter `npm run tts:local:setup`, disposer d’un MP3/WAV dont l’utilisation est autorisée et accepter la confirmation des droits. Internet n’est requis que lors du téléchargement initial du moteur et de ses poids.
- Pour Text to Speech ElevenLabs, uniquement si ce fournisseur optionnel est testé : `ELEVENLABS_API_KEY` configurée et au moins une voix accessible dans le compte cible.
- Pour audio : micro Windows autorise, source selectionnee dans IA Audio, test vumetre OK.
- Pour sondages : poste et au moins deux téléphones sur le même Wi-Fi privé ; pare-feu Windows autorisé pour ImpactParoleLive.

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
| REC-011 | 10 | Créer un sondage, ouvrir la collecte, projeter le QR puis scanner depuis un téléphone. | La page mobile affiche la question et confirme le vote ; le total régie est mis à jour. | Bloquant V2 |
| REC-012 | 11 | Projeter successivement question, QR, compteur, résultats live puis résultat final après fermeture. | Chaque mode révèle uniquement l’information choisie ; barres, pourcentages et total sont cohérents. | Bloquant V2 |
| REC-013 | 12 | Ajouter verset, chant, image, minuteur au deroule ; reordonner par glisser. | Ordre persiste ; clic sur ligne reprojette le contenu exact. | Bloquant |
| REC-014 | 13 | Comparer `Jean 3:16` dans les versions actives. | Plusieurs versions FR/EN affichees et projetables. | Bloquant |
| REC-015 | 14 | Passer l'interface en anglais puis revenir en francais. | Navigation et libelles principaux changent sans redemarrage. | Important |
| REC-016 | 15 | Tester horloge, countdown, heure cible, chronometre, decompteur parole. | Chaque mode affiche et projette correctement ; retour pasteur si configure. | Bloquant |
| REC-017 | 16 | Basculer ecran noir/vide pendant projection, puis revenir au contenu. | Reaction percue instantanee ; aucun blocage. | Bloquant |
| REC-018 | 16 | Deconnecter Internet et utiliser Bible/Chants/Medias/Minuteurs. | Projection manuelle continue ; les fonctions IA indiquent le repli ou l'indisponibilite. | Bloquant |
| REC-019 | 16 | Effectuer sauvegarde puis restauration sur copie de test. | Base sauvegardee/restauree ; redemarrage propre. | Important |
| REC-020 | 16 | Lecture video 10 minutes, changement de contenu, retour au deroule. | Pas de fuite visible, pas de blocage UI, controles coherents. | Important |
| REC-021 | 5, 6 | Dans IA Audio, saisir `Jean 3:16`, puis `car Dieu a tant aimé`. | Chaque suggestion affiche une confiance et une preuve compréhensible : référence explicite ou fragment exact. | Bloquant V2 |
| REC-022 | 5, 6, 16 | Prévisualiser, ajouter au déroulé, projeter puis ignorer des suggestions ; redémarrer l'application. | L'onglet Historique conserve les entrées, leur date et leur statut ; la purge demande confirmation. | Important V2 |
| REC-023 | 4, 5, 16 | Avec une clé OpenAI et un micro réel, lancer Direct Realtime, prononcer 20 phrases du corpus puis arrêter. | Le texte partiel apparaît, chaque fin de phrase produit une suggestion sans projection automatique, aucune clé longue n'est exposée au renderer et le p95 affiché est inférieur à 2 s. | Bloquant V2 terrain |
| REC-024 | 10, 16 | Après un premier vote mobile, recharger la page puis tenter une autre option dans le même navigateur. | Le second vote est refusé ; le total ne change pas et aucun profil participant n’apparaît dans la régie. | Bloquant V2 |
| REC-025 | 10, 11, 16 | Fermer le sondage, exporter CSV puis JSON, ouvrir l’archive et la supprimer depuis la régie. | Les fichiers sont relisibles, ne contiennent que les résultats agrégés et l’archive supprimée n’est pas recréée à l’arrêt. | Important V2 |
| REC-026 | 10, 11, 16 | Faire voter simultanément les téléphones prévus pour l’événement sur le Wi-Fi du site. | Aucun vote perdu ; la mise à jour régie/projection est perçue en moins de 500 ms au p95. | Bloquant V2 terrain |
| REC-027 | Extension TTS | En mode Local, importer un MP3/WAV autorisé, le sélectionner comme modèle, confirmer les droits puis générer un court texte français. | Un WAV lisible est généré avec le timbre de référence, sans clé API ni téléversement ; l’historique indique le fournisseur local. | Bloquant V2 terrain |
| REC-028 | Extension TTS | Redémarrer l'application, relire la génération puis l'exporter et supprimer l'exemplaire géré par l'application. | L'historique SQLite est conservé, l'export reste lisible et la suppression ne touche pas l'export externe. | Important V2 |
| REC-029 | Extension TTS | Importer les trois exports fournis, utiliser chacun comme modèle vocal après confirmation des droits, puis en supprimer un de la bibliothèque locale. | Les références restent privées et les originaux ne sont ni téléversés ni supprimés ; aucun modèle n’est utilisé sans sélection et consentement explicites. | Important V2 |
| REC-030 | Extension TTS | Basculer vers ElevenLabs sans clé, puis avec une clé de test et une voix du compte. | Sans clé, le mode cloud est indisponible sans bloquer le local ; avec clé, le catalogue et la génération MP3 fonctionnent sans exposer le secret au renderer. | Important V2 optionnel |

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
