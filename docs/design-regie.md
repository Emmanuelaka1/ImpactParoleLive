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

## Passe de design des treize menus — 20 octobre 2026

La navigation utilise des icônes encadrées pour la destination sélectionnée.
L'entête sépare le titre et les sorties des commandes de projection, sur deux
lignes stables. Les titres de panneaux retrouvent une casse normale et un
contraste plus fort ; les actions secondaires, les champs et les séparateurs
suivent le même rythme. Les couleurs des thèmes existants restent utilisées.

| Menu | Ajustement principal |
|---|---|
| Bible | Versions et modes mieux séparés, titres lisibles, lecture et déroulé alignés. |
| Chants | Bibliothèque plus étroite, paroles plus larges, titre et métadonnées séparés, création clairement visible. |
| Médias | Noms sur deux lignes, métadonnées alignées et commande de projection explicite. |
| Déroulé | Actions de ligne alignées, bibliothèque de modèles et barre d'ajout organisées. |
| IA Audio | Commandes d'écoute séparées du titre, configuration micro regroupée et transcription étiquetée. |
| Text to Speech | Sélection des moteurs et modèles plus claire, bibliothèque et commandes vocales mieux espacées. |
| IA Visuels | Aperçu identifié dès l'état vide, formulaires et commande de génération distincts. |
| Captation | Console d'enregistrement compacte, compteur de prises et sections identifiables. |
| Sondages | Liste, question, participation et résultats hiérarchisés ; contrôles des réponses alignés. |
| Direct | Sources et aperçu côte à côte, statut et commandes regroupés. |
| Minuteurs | Rail de modes compact, chiffres stables, commandes principales et bibliothèque distinctes. |
| Projection | Galerie de fonds bornée à côté de l'aperçu ; tuiles d'actions sobres et lisibles. |
| Paramètres | Cinq sections avec titres et champs alignés ; pied d'enregistrement fixe, séparé de la zone de défilement. |

Le socle est dans `src/renderer/src/styles/operatorDesign.css`. Les ajustements
propres aux écrans sont dans `contentMenus.css`, `creationMenus.css` et
`liveMenus.css`, chargés ensuite par `main.tsx`. Ces feuilles ciblent la console
opérateur ; elles ne sont pas importées par les fenêtres assemblée et pasteur.
Les comportements de brouillon, pagination, décompteur et projection sont
conservés. Les modifications de structure ajoutent aussi des boutons clavier
pour les modes du minuteur et des états de sélection accessibles.

La revue en petite fenêtre a conduit à conserver les deux colonnes d'IA Audio
tant que l'espace utile dépasse 680 px, à raccourcir la console de Captation
et à garder les trois tuiles de Projection sur une ligne. Dans Paramètres,
seules les sections défilent : le bouton d'enregistrement reste accessible
sans recouvrir les champs. Les modèles de Déroulé utilisent un défilement
global du panneau ouvert, pour conserver l'accès au formulaire et à la liste.
Le focus du menu d'actions Déroulé et son retour à la ligne d'origine utilisent
`preventScroll` : leur déplacement ne doit pas déclencher le défilement qui
ferme ce menu. Le menu mémorise aussi la position de ses ancêtres à l'ouverture :
un événement de défilement déjà terminé, encore en attente de livraison, ne le
ferme pas. Un nouveau déplacement le ferme normalement. Ce cas est couvert par
un test de régression.

## Passe v2 — typographie, contrastes et focus (21 octobre 2026)

La police de marque n'était jamais appliquée : le CSS demandait `'Archivo'` alors que
`@fontsource-variable` déclare `'Archivo Variable'` (et `'JetBrains Mono Variable'`). Toute la
console et les sorties s'affichaient en police système ; `--font`, `--mono` et `--p-font` citent
désormais les familles embarquées (Sanctuary garde Georgia).

Les jetons couvrent les besoins des thèmes clairs : `--danger-ink` (texte sur fond danger),
`--focus-ring`, `--pastor`, `--highlight`, `--p-accent/--p-warn/--p-danger` pour les sorties et
`--color-scheme` par thème. Muted, hint, accent2, warn et danger atteignent 4,5:1 en Daylight et
Brume (tests `theme.test.ts`). Les textes sur leur propre teinte (badges) se rapprochent de
`--txt` (`color-mix(… 84%, var(--txt))`). L'anneau de focus passe à l'intérieur (`--focus-offset:
-2px`) dans les conteneurs qui rognent : livres et chapitres, liste multi-versets, résultats
mots-clés. Les règles de thème qui perdaient toujours dans la cascade sont supprimées, les
seuils de largeur suivent la zone de travail (`@container operator-workspace`).

Le dock « Aperçu et direct » se replie (préférence mémorisée) et reste plafonné sur les écrans
bas. En Contraste, seul « Projeter » garde le rouge « à l'antenne » ; les autres actions
principales passent en jaune. Détail et vérifications : [livrable 14](livrables/14-revue-code-design-v2.md).

## Passe v2, vague 2 — entête, accueil Bible et Captation (21 octobre 2026)

L'entête ne tronque plus le titre de l'écran (« Synthèse vocale » à 1440 px) : le nom du culte
et la date occupent deux lignes nettes, sans « · » orphelin, avec le texte complet en
infobulle. Quand la place manque, l'icône décorative du sélecteur de thème puis les touches
H/B/M (gardées en infobulle) s'effacent. Les seuils suivent la zone de travail, avec une
syntaxe d'intervalle robuste aux largeurs fractionnaires.

La recherche Bible sans requête affiche un accueil : exemples cliquables dans la langue de
la Bible active, dernières références trouvées sur ce poste (effaçables) et rappel des
raccourcis. Le thème mémorisé est appliqué avant le premier rendu des trois fenêtres. La
vague de Captation suit le niveau réel du micro (statique au repos, opacité seule en
mouvement réduit). Les états vides de Direct et de Captation partagent la même présentation
et les badges de direct passent à 11 px. Détail : [livrable 14](livrables/14-revue-code-design-v2.md).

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

Dans la recherche Bible par chapitre ou plage, le titre (par exemple
« Genèse 1 »), le nombre de versets, la plage et les trois actions sont réunis
sur un seul bandeau. Les boutons gardent leur largeur ; les libellés longs
s'abrègent visuellement avec leur texte complet en infobulle. En petite
fenêtre, la carte de lecture reçoit davantage de hauteur que le déroulé.
Validation : 25 tests Bible, typage web, build et contrôle visuel isolé avec
31 versets en 1440 × 1000 et 1024 × 768 (`artifacts/bible-header-*`).

Le même composant `BibleSelectionHeader` est aussi utilisé dans « Parcourir ».
L'ancien bandeau séparé pouvait se comprimer et laisser ses boutons déborder
sur le texte. Le nouveau garde sa hauteur ; seuls les versets défilent dans
la zone de lecture. Les trois actions conservent leur fonctionnement et
restent masquées pendant le chargement, en cas d'erreur ou sans sélection.
Validation : 29 tests Bible, typage web, build et deux scénarios visuels
1440 × 1000 / 1024 × 768 sur « 1 Samuel 1 », verset 2, avec aperçu, ajout
au déroulé et projection (`artifacts/bible-browser-fix-*`).

Dans « Parcourir », les colonnes Livres/Chapitre/Verset sont limitées à
180/80/80 px, puis 160/72/72 px en fenêtre compacte. La lecture reçoit
808 px sur une carte de 1150 px à 1440 px, et 440 px sur 746 px à 1024 px.
Sous 680 px utiles, les trois sélecteurs restent sur une rangée défilante
de 220 px de haut, au-dessus de la lecture sur toute la largeur.
Les livres utilisent des lignes compactes avec fond et bordure discrets,
des noms contrastés et un pictogramme coloré par famille biblique. Une coche
remplace ce pictogramme sur le livre choisi sans déplacer le libellé ;
les noms longs restent accessibles en infobulle. Sélection et focus sont
distincts. Les numéros s'alignent à côté du texte
de 15 px. Les deux colonnes de numéros préservent la navigation au clavier.
Build, deux comparaisons visuelles, dispositions 1440/1024/850 px et thèmes
Studio, Daylight, Contraste et Studio Vert vérifiés ; contrôles de largeur,
débordement et sélection clavier dans `artifacts/bible-columns-*`.
La révision des lignes de livres est validée par le typage, le build, les deux
comparaisons visuelles et les mêmes recettes de tailles/thèmes
(`artifacts/bible-books-*`).

La recherche elle-même utilise désormais un champ compact de 38 px, sans
titre visible redondant. Les exemples de plages/listes s'ouvrent avec le
bouton « Aide à la recherche » ; les indications de livre reconnu, de saisie
vide, de chargement et d'erreur restent visibles au moment utile. Le titre
est conservé pour les lecteurs d'écran. Cette réduction rend environ 75 px
à la lecture en petite fenêtre : 134 px de versets dans la recette à
1024 × 768, contre environ 58 px auparavant. Le contrôle isolé vérifie aussi
l'ouverture/fermeture de l'aide sans modifier la requête. Les 32 tests Bible
et i18n, le typage web, le build et les cinq scénarios visuels concernés
passent (`artifacts/bible-space-*`).

Le dock regroupe désormais ses commandes sur la ligne « Aperçu et direct » :
pagination, mise en valeur et couleurs, ajout/mise à jour du déroulé,
lecture vidéo et envois vers les deux écrans. Les actions apparaissent selon
le contenu chargé. Le mode de mise en valeur reste réservé à l'aperçu Assemblée.
Les deux cartes ne contiennent plus que leur libellé et leur contenu.

Lorsqu'un aperçu ou un direct est chargé, le dock passe à une hauteur de
230 à 300 px selon la fenêtre. Le texte s'ajuste automatiquement jusqu'à
16 px. Les vues au repos gardent leur hauteur compacte. Sous 680 px utiles,
les cartes empilées conservent chacune au moins 170 px.

L'entête reste sur une seule ligne. Sous 980 px utiles, les boutons d'envoi
utilisent leurs icônes avec infobulles et noms accessibles. Si toutes les
commandes ne tiennent plus, seule leur zone défile horizontalement ; le titre
et les onglets Assemblée/Pasteur restent fixes.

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

La passe du 20 octobre sur les treize menus couvre 48 scénarios, dont les
petites fenêtres, la navigation réduite et les thèmes Daylight et Contraste.
Les captures modifiées ont été relues avant la comparaison finale. Les
assertions vérifient aussi l'accès aux commandes de captation, projection,
IA Audio et sauvegarde des paramètres en petite fenêtre.

La suite unitaire complète réussit **517 tests dans 61 fichiers**
(`artifacts/design-unit.log`). Après les ajustements de disposition,
**62 tests ciblés dans cinq fichiers** repassent
(`artifacts/design-unit-refinements.log`). Le typage et la compilation finale
réussissent (`artifacts/design-typecheck-final.log`,
`artifacts/design-build-final.log`). La couverture des 32 modules inclus
reste de 98,02 % lignes/instructions, 91,77 % branches et 98,11 % fonctions ;
ce périmètre ne mesure pas la totalité des écrans React.

La comparaison finale réussit **48 scénarios visuels sans actualisation** en
1,3 min (`artifacts/design-golden-final.log`). Les sorties assemblée et pasteur
conservent leurs références de pixels.

Les **quatre parcours Electron** sont validés : trois dans
`artifacts/design-electron-final.log`, puis la régie dans
`artifacts/design-electron-regie-fixed.log`, après correction du menu Déroulé.
Les **22 tests Déroulé**, dont la nouvelle régression de défilement, passent
également (`artifacts/design-unit-deroule.log`). Le typage web et le build sont
revérifiés après ce correctif. Voir [les détails Electron](tests-electron.md).

Après le regroupement des commandes du dock, les **48 scénarios visuels**
réussissent avec actualisation des quatre captures actives concernées
(`artifacts/monitor-golden-update.log`). Les **six comparaisons ciblées sans
actualisation** repassent ensuite (`artifacts/monitor-golden-final.log`).
Les **11 tests de projection de chants**, le typage, le build et le parcours
Electron Chants sont réussis (`artifacts/monitor-unit.log`,
`artifacts/monitor-typecheck.log`, `artifacts/monitor-build.log`,
`artifacts/monitor-electron.log`). L'application reconstruite a été ouverte
et le dock contrôlé dans la fenêtre native avec Proverbes 20:20 en aperçu.
