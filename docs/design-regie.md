# Design de la console de régie

La console suit une logique d'outil opérationnel : l'état de diffusion doit se
lire avant la décoration. La navigation, l'entête et le dock des moniteurs
forment les trois niveaux stables de l'interface.

## Hiérarchie

- la navigation affiche l'état global de la régie : prête ou en projection ;
- l'entête associe une icône au titre de la vue et regroupe les commandes
  immédiates de projection ;
- le dock « Aperçu et direct » présente une seule cible à la fois, Assemblée ou
  Pasteur, afin de conserver de la place pour le contenu métier ;
- le bleu identifie la sélection et l'action, le vert signale une sortie en
  direct, l'ambre une alerte et le rouge une erreur ou une suppression.

La seconde passe rend également les sélections plus discrètes que les actions
primaires. Dans le déroulé, les badges « En direct » et « À suivre » permettent
de retrouver immédiatement la position du culte.

## États vides et médias

Les grands panneaux sans contenu utilisent un état vide commun : icône, titre,
explication et action contextuelle lorsque l'opérateur peut résoudre la
situation. Cette présentation est utilisée dans la médiathèque, IA Audio, IA
Visuels et Captation.

Les tuiles de la médiathèque conservent leur titre visible, même sans survol.
La sélection combine bordure, couleur, coche et attribut d'état ; la suppression
reste une action secondaire affichée au survol ou au focus.

La Captation regroupe le statut du microphone, la durée, un niveau visuel et
l'action principale dans une console dédiée. IA Audio sépare désormais la
configuration du micro, le texte détecté et les suggestions validées.

## Sorties assemblée et pasteur

La référence biblique reste rattachée au texte dans un badge sobre et lisible,
identique sur la projection, le retour pasteur et les miniatures. La typographie
manuscrite décorative n'est plus utilisée. Sur le retour pasteur, l'horloge est
isolée dans un rail distinct afin de ne plus rivaliser avec le verset.

## Lisibilité et accessibilité

Les polices variables Archivo et JetBrains Mono sont intégrées au bundle. Le
rendu reste donc identique hors ligne, dans Electron et dans les tests visuels.
Les textes secondaires utilisent des tons suffisamment clairs sur les surfaces
sombres et les contrôles disposent d'un anneau de focus visible.

Le redimensionnement de la navigation accepte les flèches gauche et droite,
`Maj` pour un pas plus important, puis `Début` et `Fin` pour les bornes. En mode
de mise en valeur, chaque mot devient un bouton clavier avec son état annoncé.

## Adaptation à la largeur

Les ruptures de colonnes sont pilotées par la largeur réelle de l'espace de
travail, et non par celle de la fenêtre. Une navigation élargie ne peut donc
plus comprimer silencieusement les cartes ou les moniteurs. Les popovers sont
bornés par la fenêtre et la navigation peut défiler verticalement.

## Validation visuelle

Les goldens couvrent l'état au repos, une projection réellement active et le
dock Pasteur. Chaque capture de la console cible la racine `.op` et vérifie au
préalable la présence du logo, de la navigation et de la barre supérieure.
