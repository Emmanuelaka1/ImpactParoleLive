-- =====================================================================
-- Chants de DÉVELOPPEMENT pour la tranche verticale du module Chants.
-- (« À toi la gloire » : hymne du domaine public.) À remplacer par
-- l'import réel (OpenLyrics) en production. Chargé après schema + seed_v1.
-- Note : les paroles utilisent de vrais retours à la ligne (SQLite les
-- conserve dans les littéraux entre apostrophes).
-- =====================================================================

INSERT INTO songs (id, title, language, author, copyright, ccli_number, theme) VALUES
  (1, 'À toi la gloire', 'fr', 'Edmond Budry', 'Domaine public', '14800', 'Louange'),
  (2, 'Tu es digne',     'fr', NULL,           NULL,             NULL,    'Adoration');

INSERT INTO song_sections (song_id, section_type, section_order, lyrics) VALUES
  (1, 'Couplet 1', 1, 'À toi la gloire, ô Ressuscité !
À toi la victoire pour l''éternité !
Brillant de lumière, l''ange est descendu,
Il roule la pierre du tombeau vaincu.'),
  (1, 'Refrain', 2, 'À toi la gloire, ô Ressuscité !
À toi la victoire pour l''éternité !'),
  (1, 'Couplet 2', 3, 'Vois-le paraître : c''est lui, c''est Jésus,
Ton Sauveur, ton Maître ! Oh ! ne doute plus !
Sois dans l''allégresse, peuple du Seigneur,
Et redis sans cesse que Christ est vainqueur.'),
  (1, 'Couplet 3', 4, 'Craindrais-je encore ? Il vit à jamais,
Celui que j''adore, le Prince de paix ;
Il est ma victoire, mon puissant soutien,
Ma vie et ma gloire : non, je ne crains rien.'),
  (2, 'Couplet 1', 1, 'Tu es digne, Seigneur, de recevoir
La gloire, l''honneur et la louange.'),
  (2, 'Refrain', 2, 'Saint, saint, saint est le Seigneur,
Digne de toute adoration.');
