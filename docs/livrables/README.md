# Livrables - Objectifs principaux

Ce dossier consolide les livrables de pilotage pour les 16 objectifs principaux du cahier des charges ImpactParoleLive. La version applicative courante est `2.0.0-alpha.5`.

**Revue documentaire : 2026-10-20.** Le rapport de couverture porte le bilan des contrôles locaux ; les recettes pilote restent à exécuter et à renseigner.

## Documents

Dernier lot **ACT-127** : passe d'optimisation de la [revue du code et du design](14-revue-code-design-v2.md) —
import des Bibles environ 2,5 fois plus rapide, régie plus fluide, messages d'erreur en français,
design et accessibilité retouchés, tests 2,5 fois plus rapides. Lot **ACT-126** : identité de
l'église et thème du mois sur la projection.
**1 540 tests / 138 fichiers, 78 comparaisons visuelles et 6 parcours Electron réussis.**

Lot précédent **ACT-125** : vague 3 de la [revue du code et du design](14-revue-code-design-v2.md) —
thème généré depuis le fond le plus utilisé, 13 modèles et éditeur de thèmes, 7 styles réglables
pour la référence biblique, l'horloge et le minuteur pasteur.
**1 320 tests / 123 fichiers, 61 comparaisons visuelles et 6 parcours Electron réussis.**

Lot précédent **ACT-124** : vague 2 de la [revue du code et du design](14-revue-code-design-v2.md) —
console ouverte en 3,5 s au premier lancement, processus principal découpé et IPC validé,
écrans IA découpés, finitions de l'entête et de la recherche Bible.
**1 036 tests / 105 fichiers, 50 comparaisons visuelles et 6 parcours Electron réussis.**

Lot précédent **ACT-123** : [revue du code et du design](14-revue-code-design-v2.md) sur la branche
`develop_v2` — audit vérifié, 9 lots fusionnés, revue finale, police Archivo appliquée et
contrastes AA. **839 tests / 88 fichiers, 50 comparaisons visuelles et 5 parcours Electron réussis.**

Lot précédent **ACT-121** : [brouillons et longues strophes](13-chants-brouillons-pagination.md).
Les brouillons restent disponibles entre onglets pendant la session ; les
pages de projection conservent les strophes et leur surlignage. **517 tests
dans 61 fichiers, 38 comparaisons visuelles et 4 parcours Electron réussis** ;
preuves et limites dans le livrable.

Lot précédent **ACT-120** : [revue des 13 écrans](12-revue-fonctionnelle.md),
réponses périmées et ressources audio sécurisées, suivi des sondages hors onglet,
cibles de projection respectées et modèles de descriptions visuelles.
**473 tests / 58 fichiers** et **35 comparaisons visuelles** réussis ;
résultats Electron et limites détaillés dans le rapport du lot.

Lot précédent **ACT-119** : décompteur fiabilisé, rattrapage du temps écoulé et
continuité en arrière-plan. **389 tests**, parcours Electron avec console masquée
et blocage simulé, **2 comparaisons visuelles ciblées** réussis ; preuves dans le rapport.

Lot précédent **ACT-118** : démarrage optimisé (SQL, premier import et écrans à la
demande), réception initiale et recharge des sorties fiabilisées. **373 tests,
3 parcours Electron, 33 comparaisons visuelles réussis** ; couverture limitée aux
26 modules inclus. Les mesures avant/après et la cible de 5 s encore ouverte
figurent au livrable 07.

| Fichier | Usage |
|---|---|
| [01-rapport-couverture-objectifs.md](01-rapport-couverture-objectifs.md) | Etat objectif par objectif : statut, preuves dans le code, niveau de couverture, ecarts restants. |
| [02-recette-objectifs-principaux.md](02-recette-objectifs-principaux.md) | Cahier de recette fonctionnelle : scenarios, resultats attendus, preuves a collecter. |
| [03-backlog-cloture-v2-v3.md](03-backlog-cloture-v2-v3.md) | Backlog priorise pour transformer les fonctions partielles en livraison complete V2/V3. |
| [04-runbook-live-p0.md](04-runbook-live-p0.md) | Runbook operateur pour repetition, direct, go/no-go et incidents. |
| [05-recette-pilote-multi-ecran.md](05-recette-pilote-multi-ecran.md) | Rapport de recette a remplir sur poste cible avec projection + retour pasteur. |
| [06-packaging-distribution.md](06-packaging-distribution.md) | Procedure de build, packaging, installation et validation machine vierge. |
| [07-performance-preflight.md](07-performance-preflight.md) | Cibles de performance, interpretation `preflight` et `bench:core`. |
| [08-procedure-incident-repli.md](08-procedure-incident-repli.md) | Fiche courte de repli pour l'operateur pendant le direct. |
| [09-decision-transcription-offline.md](09-decision-transcription-offline.md) | Décision BL-014 : moteur local candidat, contraintes de distribution et gate avant intégration. |
| [10-inventaire-exigences.md](10-inventaire-exigences.md) | Inventaire reproductible des identifiants et correspondance du doublon médias corrigé (ACT-112). |
| [11-atelier-visuels.md](11-atelier-visuels.md) | Références, retouche, variantes, composition texte/logo, historique et limites de validation. |
| [12-revue-fonctionnelle.md](12-revue-fonctionnelle.md) | Revue des 13 écrans du 20 octobre, corrections ACT-120, contrôles exécutés et limites restantes. |
| [13-chants-brouillons-pagination.md](13-chants-brouillons-pagination.md) | Brouillons entre onglets, conflits de sauvegarde, pages de longues strophes, ajustement des sorties et limites ACT-121. |
| [14-revue-code-design-v2.md](14-revue-code-design-v2.md) | Revue du code et du design de `develop_v2` : démarche, correctifs, vérifications et reports. |

## Lecture rapide

- **13 objectifs** sont livrés dans le périmètre décrit par le rapport : 1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14 et 15, sans équivalence avec une recette terrain complète.
- L'objectif 5 dispose d'un scoring explicable, d'un historique SQLite, d'un corpus initial et d'un prototype Realtime/WebRTC ; la cible p95 terrain et la recherche sémantique restent à traiter.
- Les objectifs 3 et 12 sont vérifiés par le lot du 19 octobre : mots-clés dès un mot de deux caractères, modèles nommés et copies intégrales indépendantes du déroulé, sélection du service persistée. Bilan : 299 tests, typage/build, parcours Electron et 31 scénarios visuels avec références revues ; détails et limites dans le rapport.
- Les objectifs 5, 9 et 16 restent partiels à l'échelle du cahier complet : audio réel, extensions avancées d'image et fiabilité terrain. Le noyau de l'atelier visuels est désormais implémenté ; la qualité d'une génération cloud réelle reste à qualifier.
- Le lot suivant livre les variantes/références/retouches et la composition locale des visuels, les posters vidéo persistants et les libellés FR/EN étendus : **352 tests, 3 parcours Electron et 33 comparaisons visuelles réussis**. Le banc mesure jusqu'au rendu ; le démarrage dépasse encore sa cible. Un ZIP portable est disponible, l'installateur NSIS reste à finaliser. Voir les preuves des livrables 01, 06 et 07.
- Le Text to Speech alpha.5 est livré hors du périmètre initial des 16 objectifs : le mode local utilise les MP3/WAV comme modèles vocaux sans clé API ; il reste à qualifier sur le poste cible avec les voix autorisées. ElevenLabs demeure optionnel.
- Les écarts les plus structurants sont : qualification réelle de l'IA, charge/latence des sondages sur site, réponses libres/modération, packaging signé et recette pilote sur poste cible.
- Le lot P0 dispose de `preflight`, `bench:core`, `bench:electron` et `test:packaged`. Le banc Electron mesure les événements jusqu'au rendu ; ses limites et les résultats sont détaillés dans le livrable 07. La recette matérielle du site reste distincte.
