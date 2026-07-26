# Décision BL-014 — transcription locale optionnelle

**Date :** 2026-07-25
**Version :** `2.0.0-alpha.2`
**Décision :** intégrer ultérieurement un moteur local optionnel fondé sur `whisper.cpp`, sans l’embarquer dans l’installateur standard tant que le corpus audio réel et le poste Windows cible ne sont pas qualifiés.

## Décision produit

- Le mode principal V2 est OpenAI Realtime, avec la transcription de fichier OpenAI et Web Speech comme replis existants.
- Le candidat hors ligne retenu est `whisper.cpp`, d’abord avec un modèle multilingue `base` ou `small` quantifié.
- Vosk reste un challenger de benchmark pour les machines modestes, mais n’est pas retenu comme moteur par défaut.
- Le binaire et le modèle local seront un composant optionnel téléchargé ou installé séparément. Ils ne doivent pas augmenter silencieusement la taille de l’installateur principal.
- L’intégration est reportée après la campagne audio réelle : la décision d’architecture est prise, mais le moteur n’est pas annoncé comme livré.

## Éléments comparés

| Critère | whisper.cpp | Vosk |
|---|---|---|
| Windows / exécution locale | Windows, CPU, Vulkan et NVIDIA pris en charge ; VAD disponible. | API continue hors ligne, bindings Node et serveur WebSocket disponibles. |
| Empreinte indicative | `base` : 142 MiB disque / ~388 MiB mémoire ; `small` : 466 MiB / ~852 MiB avant quantification. | Modèle FR léger : 41 MiB ; modèle FR serveur : 1,4 GiB. |
| Français | Modèles Whisper multilingues ; qualité à mesurer sur sermons et références bibliques. | WER publié du modèle FR léger : 23,95 % Common Voice, 19,30 % mTEDx et 27,25 % podcast ; modèle serveur plus précis mais beaucoup plus lourd. |
| Intégration Electron | Sous-processus natif isolable, format de modèle unique, pas de Python requis en production. | Binding Node ou service local ; dépendance Kaldi plus structurante pour les gros modèles. |
| Choix | Candidat principal pour la qualité et la portabilité. | Challenger faible empreinte / faible latence. |

Sources primaires consultées :

- [whisper.cpp — plateformes, accélérations, VAD et empreinte des modèles](https://github.com/ggml-org/whisper.cpp/blob/master/README.md)
- [Vosk API — transcription continue hors ligne et bindings](https://github.com/alphacep/vosk-api)
- [Modèles Vosk français — tailles, licences et WER publiés](https://alphacephei.com/vosk/models)

## Architecture prévue

Le futur adaptateur local devra respecter le même contrat fonctionnel que Realtime :

1. capture micro 16 kHz mono ;
2. traitement dans un sous-processus isolé ;
3. émission de texte partiel puis final ;
4. passage du texte final au moteur de suggestions existant ;
5. arrêt forcé et repli manuel si le processus dépasse son budget mémoire ou cesse de répondre.

Aucun texte produit par le moteur local ne sera projeté directement : les références continueront d’être résolues dans la Bible SQLite puis validées par l’opérateur.

## Gate avant intégration

L’intégration peut démarrer quand les quatre conditions suivantes sont réunies :

- au moins 60 extraits audio réels et consentis, couvrant micros, accents, bruit et références bibliques ;
- comparaison WER, taux de bonne référence et faux positifs entre Realtime, `whisper.cpp base/small` et Vosk FR ;
- latence fin de phrase → suggestion p95 inférieure à 2 secondes sur le poste Windows cible ;
- validation de la distribution des modèles, de leurs licences et d’un budget maximal de 1 Go de mémoire pour le mode recommandé.

Si `whisper.cpp small` ne respecte pas le budget, tester `base` quantifié. Si aucun candidat ne respecte simultanément qualité et latence, conserver le mode cloud et reporter le hors ligne à la V3.
