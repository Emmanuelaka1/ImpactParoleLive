# Chants : brouillons et longues strophes

Lot **ACT-121**, 20 octobre 2026. Version applicative inchangée : `2.0.0-alpha.5`.

## Brouillons conservés

Changer d'onglet conserve le chant sélectionné, son titre, son auteur, son CCLI,
les paroles exactes et le mode Texte complet/Sections. Le brouillon appartient
à la fenêtre opérateur ; le démontage de l'écran Chants ne le détruit plus.
Les confirmations pour abandonner une édition dans le module restent présentes.

Une sauvegarde en cours continue après navigation. Au retour, une sauvegarde
réussie affiche le chant enregistré ; un échec laisse le brouillon disponible.
Avant écriture, le chant courant est relu et comparé à la version de départ.
S'il a changé ou a été supprimé, **Enregistrer une copie** préserve le brouillon
sans remplacer l'autre version. Une copie dont l'écriture échoue peut être
réessayée sans créer une deuxième copie.

**Limite :** la conservation est en mémoire pendant la session. Fermer ou
recharger la fenêtre ne conserve pas le brouillon. **Enregistrer** reste
nécessaire pour conserver les modifications dans la bibliothèque SQLite.

## Pages de projection

Les strophes restent les blocs séparés par une ligne vide. Une longue strophe
est divisée en pages d'affichage, sans changement de ses paroles enregistrées.
Un indicateur annonce le nombre de pages dans le lecteur de chants.

- Budget de six lignes estimées, avec quarante-quatre graphèmes par ligne.
  Le découpage privilégie les lignes complètes, puis les frontières de mots.
  Un mot exceptionnellement long peut être réparti sans séparer ses graphèmes.
- Les titres affichent la strophe et `i/n`. Les boutons de transport et
  **PageUp/PageDown** parcourent ses pages, puis les autres strophes du chant.
- L'aperçu peut être feuilleté sans modifier le direct. Projeter ou envoyer au
  pasteur utilise la page préparée. Préparer un autre chant ne remplace pas
  le navigateur du chant actuellement projeté.
- Les mots surlignés gardent leur position source et leur couleur sur chaque
  page. L'ajout au Déroulé conserve la strophe entière ; son rejeu retrouve
  automatiquement les mêmes pages.
- Lorsqu'un élément du Déroulé est chargé pour modifier son surlignage, le
  projeter puis parcourir ses pages conserve **Mettre à jour** et son identifiant.
  Préparer une autre source retire ce lien, même si ses paroles sont identiques.
- Projection et retour ajustent la taille du texte à la largeur et à la
  hauteur disponibles, en réservant le titre et le bandeau horloge/minuteur.
  L'ajustement est refait après redimensionnement, chargement de police et
  changement de thème.

Le sélecteur Versets/page ne change pas la page d'un chant. Réafficher le texte
depuis l'écran Projection conserve son navigateur de pages.

## Vérifications

- Typages main/web et build réussis : `artifacts/songs-typecheck.log`,
  `artifacts/songs-build.log`.
- **517 tests dans 61 fichiers réussis**, en 84,10 s :
  `artifacts/songs-unit-final.log`. Les 44 tests supplémentaires couvrent
  les brouillons, les conflits, la pagination, l'emphase, les transports
  et l'ajustement des deux sorties.
- Couverture des **32 modules explicitement inclus** : **98,02 % lignes et
  instructions, 91,77 % branches, 98,11 % fonctions**. Ce pourcentage ne
  mesure pas l'ensemble des écrans ou de l'application.
- **4 parcours Electron réussis** : régie, atelier visuels, posters vidéo,
  puis chants relancé seul après correction du redimensionnement Windows
  dans le test. Journaux : `artifacts/songs-electron-final.log` et
  `artifacts/songs-electron-workflow.log` (chants : 14,7 s).
- **38 comparaisons visuelles réussies sans actualisation en 1,0 min** :
  `artifacts/songs-golden-final.log`, après revue de trois nouvelles références
  et du message de brouillon dans l'éditeur. Les **3 vues Chants** repassent
  après le dernier correctif d'édition en 17,0 s :
  `artifacts/songs-golden-workflow.log`.
- Captures réelles des deux sorties contrôlées en 1024 × 768 et 1280 × 720,
  avec minuteur actif : `artifacts/song-projection-{1024,1280}.png` et
  `artifacts/song-return-{1024,1280}.png`. Les contrôles de géométrie vérifient
  le texte dans la zone visible et une police d'au moins 32 px sur ces exemples.

Les résultats finaux des parcours Electron et comparaisons de référence sont
consignés dans [Tests Electron](../tests-electron.md) et
[Tests visuels](../tests-visuels.md).

## Limites et suite

Le budget de pagination est une estimation, complétée par la mesure réelle des
sorties. Les polices personnalisées, titres extrêmes et configurations physiques
doivent rester vérifiés en répétition. Le minimum de secours du redimensionnement
est de 18 px ; ce seuil ne constitue pas une garantie de lisibilité en salle.
Les textes libres et versets individuels immenses ne reçoivent pas la pagination
des chants dans ce lot.

La recherche de chants présente une asymétrie préexistante sur les accents :
la requête est normalisée, mais les colonnes SQLite ne sont que mises en
minuscules. **BL-047** suit cette correction séparément.
Les tests utilisent un profil isolé, sans modifier le profil utilisateur
ni appeler de fournisseur IA. Aucun paquet de distribution ni commit créé.

La version construite est ouverte en mode développement le 20 octobre à
13 h 35 min 58 s (Europe/Paris), PID 892. L'ancienne instance inactive a été
fermée ; les 13 éléments du Déroulé utilisateur sont présents.
L'application est laissée sur Chants, sans contenu de test ajouté au profil.
