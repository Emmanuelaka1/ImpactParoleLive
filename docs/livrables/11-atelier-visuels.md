# Atelier visuels — références, variantes et composition

Livraison du 19 octobre 2026, complétée le 20 octobre par les modèles de
description. Application `2.0.0-alpha.5`, version inchangée. Périmètre initial :
BL-030 à BL-035.

## Parcours opérateur

1. Dans **IA Visuels**, décrire le visuel ou partir d'un **Modèle de description**, puis choisir le style, le format et une à quatre variantes.
2. Avec OpenAI configuré, ouvrir **Images de référence**. Choisir jusqu'à quatre images de la médiathèque ou les importer, puis indiquer leur rôle : style, couleurs ou image à retoucher. Une seule base à retoucher est autorisée. Confirmer les droits et l'envoi des références avant Générer.
3. Sélectionner une proposition dans l'historique. **Retoucher avec l'IA** prépare une nouvelle demande avec cette image comme base ; l'original reste disponible.
4. **Composer** ouvre l'éditeur local : texte, couleur, taille, position, format, zoom et cadrage. Le logo est choisi dans les médias, ajouté sans déformation, avec taille, position et opacité réglables. Il reste local ; sélectionner explicitement une image comme référence constitue un autre parcours qui l'envoie à OpenAI.
5. Confirmer les droits du logo puis **Enregistrer une copie**. L'aperçu et le fichier enregistré utilisent le même PNG. Un texte trop long bloque l'enregistrement au lieu de disparaître hors cadre.
6. Vérifier le visuel puis utiliser Aperçu, Déroulé ou Projeter. Aucune génération ne déclenche de projection automatique.

Sans clé OpenAI, un générateur graphique local déterministe reste disponible. Ses variantes changent la palette ; elles ne sont pas présentées comme des créations IA. Les compositions locales et leur historique fonctionnent hors ligne.

## Modèles de description — 20 octobre

Le bloc repliable **Modèles de description** propose trois points de départ :

| Modèle | Style appliqué | Format |
|---|---|---|
| Accueil de l'assemblée | Lumineux | 16:9 |
| Fond de prédication | Sobre | 16:9 |
| Annonce d'un événement | Abstrait | 1:1 |

Choisir un modèle affiche sa description. **Appliquer ce modèle** remplit le
texte, le style et le format, puis place le curseur dans la description pour
la personnaliser. **Restaurer ma description** retrouve les trois valeurs
présentes avant cette application. Le nombre de variantes et les références
choisies restent disponibles.

Les descriptions existent en français et en anglais : la langue d'interface
au moment de l'application détermine celle du modèle inséré. Changer ensuite
la langue d'interface conserve le brouillon, y compris les modifications
personnelles. Les modèles décrivent des fonds laissant de l'espace au texte ;
l'éditeur local permet ensuite d'ajouter les mots et le logo précisément.

L'application ou la restauration d'un modèle ne génère aucun fichier, ne
déclenche aucun appel IA et ne projette rien. La génération reste une action
distincte après vérification de la description.

Les **10 tests ciblés** de `test/IAImagesScreen.test.tsx` ont réussi le
20 octobre, dont deux nouveaux scénarios : application/restauration explicites
et changement FR/EN sans écrasement du brouillon. Les générations et la
composition y sont simulées.

## Conservation et limites

- Les PNG sont stockés dans `userData/generated-images`, référencés dans la médiathèque ; l'historique SQLite `visual_history` conserve le prompt, modèle, date UTC, format, opération, parent, sources et droits déclarés. Les réglages du texte et du logo sont enregistrés avec la composition.
- Retirer une proposition de l'historique la masque sans effacer son média ni son fichier. Un déroulé qui l'utilise continue de fonctionner. Cette action n'est pas une purge physique.
- Les copies sont des PNG aplatis. Réouvrir une copie permet de composer par-dessus ; revenir à l'original pour ajuster séparément une composition précédente.
- Les fichiers source manquants sont signalés ; la retouche et la composition sont bloquées jusqu'à leur réimportation. Références acceptées : PNG, JPEG et WebP, au maximum 20 Mo par fichier. Un fichier renommé en image doit pouvoir être décodé avant tout envoi.
- Les sorties sont normalisées sans étirement : 1 280 × 720, 720 × 1 280 ou 1 024 × 1 024. Le cadrage automatique initial peut rogner les bords d'une génération au format natif du fournisseur.
- L'historique trace les droits déclarés par l'opérateur ; il ne constitue pas une autorisation juridique ni une garantie de fidélité de la génération.

## Contrat fournisseur et validation

Le modèle configuré reste `gpt-image-1-mini` par défaut. Les demandes textuelles utilisent `/images/generations` ; les références et retouches utilisent `/images/edits` en multipart (`image[]`). Le nombre de variantes est borné de 1 à 4 et un lot incomplet est signalé. Les clés restent dans le processus principal. Le contrat a été vérifié dans le [guide officiel de génération d'images](https://developers.openai.com/api/docs/guides/image-generation) et la [fiche du modèle](https://developers.openai.com/api/docs/models/gpt-image-1-mini).

Les tests `imageStudio.test.ts`, `IAImagesScreen.test.tsx`, `imageComposition.test.ts` et `e2e/image-studio.spec.ts` couvrent la validation, le contrat JSON/multipart, la conservation des variantes, les erreurs, les PNG et la persistance après redémarrage. Le serveur OpenAI de la recette automatisée est simulé localement : ces contrôles ne consomment pas de crédits et ne qualifient pas la qualité artistique d'une réponse réelle. Les résultats exécutés sont consignés dans le rapport de couverture.
