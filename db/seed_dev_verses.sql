-- =====================================================================
-- Versets de DÉVELOPPEMENT (LSG — domaine public) pour la tranche
-- verticale du scaffold. NON exhaustif : à remplacer par l'import réel
-- des versions complètes (ACT-022). Chargé après schema + seed_v1.
-- =====================================================================

INSERT INTO bible_books (id, version_id, canonical_book_id, book_number, name, short_name, testament) VALUES
  (1, 1, 43, 43, 'Jean',        'Jn',  'NT'),
  (2, 1, 19, 19, 'Psaumes',     'Ps',  'AT'),
  (3, 1, 40, 40, 'Matthieu',    'Mt',  'NT'),
  (4, 1, 45, 45, 'Romains',     'Rm',  'NT'),
  (5, 1, 50, 50, 'Philippiens', 'Ph',  'NT');

INSERT INTO bible_verses (version_id, book_id, chapter, verse, text, normalized_text) VALUES
  (1, 1, 3, 16, 'Car Dieu a tant aimé le monde qu''il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu''il ait la vie éternelle.',
                'car dieu a tant aime le monde qu il a donne son fils unique afin que quiconque croit en lui ne perisse point mais qu il ait la vie eternelle'),
  (1, 1, 14, 6, 'Jésus lui dit: Je suis le chemin, la vérité, et la vie. Nul ne vient au Père que par moi.',
                'jesus lui dit je suis le chemin la verite et la vie nul ne vient au pere que par moi'),
  (1, 2, 23, 1, 'L''Éternel est mon berger: je ne manquerai de rien.',
                'l eternel est mon berger je ne manquerai de rien'),
  (1, 2, 23, 4, 'Quand je marche dans la vallée de l''ombre de la mort, je ne crains aucun mal, car tu es avec moi: ta houlette et ton bâton me rassurent.',
                'quand je marche dans la vallee de l ombre de la mort je ne crains aucun mal car tu es avec moi ta houlette et ton baton me rassurent'),
  (1, 3, 5, 9, 'Heureux ceux qui procurent la paix, car ils seront appelés fils de Dieu!',
               'heureux ceux qui procurent la paix car ils seront appeles fils de dieu'),
  (1, 3, 11, 28, 'Venez à moi, vous tous qui êtes fatigués et chargés, et je vous donnerai du repos.',
                 'venez a moi vous tous qui etes fatigues et charges et je vous donnerai du repos'),
  (1, 4, 8, 28, 'Nous savons, du reste, que toutes choses concourent au bien de ceux qui aiment Dieu, de ceux qui sont appelés selon son dessein.',
                'nous savons du reste que toutes choses concourent au bien de ceux qui aiment dieu de ceux qui sont appeles selon son dessein'),
  (1, 5, 4, 13, 'Je puis tout par celui qui me fortifie.',
                'je puis tout par celui qui me fortifie');
