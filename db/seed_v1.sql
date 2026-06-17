-- =====================================================================
-- ImpactParoleLive — Données de référence V1 (seed)
-- À exécuter APRÈS db/schema_v1.sql.
-- Contenu : versions bibliques du domaine public (§6.5), 66 livres
--           canoniques (canon protestant), paramètres par défaut.
-- Les versets sont chargés séparément par l'import (OSIS/Zefania/USFM).
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- Versions bibliques embarquées (domaine public — §6.5)
-- ---------------------------------------------------------------------
-- Catalogue des versions prévues par l'architecture. Les versions sous licence
-- sont déclarées pour import utilisateur : aucun texte non fourni n'est inventé.
INSERT OR IGNORE INTO bible_versions (id, name, code, language, license_type, access_mode, copyright, is_active, is_default) VALUES
  (1,  'Louis Segond 1910',                              'LSG',   'fr', 'public_domain', 'embedded',      'Domaine public', 1, 1),
  (2,  'Bible du Semeur',                                'SEM',   'fr', 'licensed',      'user_imported', 'Licence requise', 1, 0),
  (3,  'Bible Segond 21',                                'S21',   'fr', 'licensed',      'embedded',      '2007 Société Biblique de Genève. Tous droits réservés.', 1, 0),
  (4,  'Colombe',                                        'CLB',   'fr', 'licensed',      'embedded',      'Alliance biblique française', 1, 0),
  (5,  'Darby',                                          'DRB',   'fr', 'public_domain', 'embedded',      'Domaine public', 1, 0),
  (6,  'Évangile de Saint Matthieu 1855, de Sacy',       'Sacy',  'fr', 'public_domain', 'user_imported', 'Domaine public', 1, 0),
  (7,  'Français courant',                               'FRC97', 'fr', 'licensed',      'embedded',      'French Bible Society', 1, 0),
  (8,  'La Bible du Semeur 2015',                        'BDS',   'fr', 'licensed',      'embedded',      'Copyright © 1992, 1999 by Biblica, Inc. Used by permission. All rights reserved worldwide.', 1, 0),
  (9,  'La Bible expliquée',                              'BEX',   'fr', 'licensed',      'user_imported', 'Licence requise', 1, 0),
  (10, 'Lou Saint Evaindgile Suvant Saint Maitthieu 1864','THU',   'fr', 'public_domain', 'user_imported', 'Domaine public', 1, 0),
  (11, 'Martin 1744',                                    'FMAR',  'fr', 'public_domain', 'embedded',      'Domaine public', 1, 0),
  (12, 'Nouvelle Bible Segond',                          'NBS',   'fr', 'licensed',      'embedded',      'Alliance biblique française', 1, 0),
  (13, 'Nouvelle Édition de Genève 1979',                'NEG79', 'fr', 'licensed',      'user_imported', 'Licence requise', 1, 0),
  (14, 'Nouvelle Français courant',                      'NFC',   'fr', 'licensed',      'user_imported', 'Licence requise', 1, 0),
  (15, 'Ostervald 1996',                                 'OST',   'fr', 'public_domain', 'embedded',      'Domaine public', 1, 0),
  (16, 'Parole de Vie',                                  'PDV',   'fr', 'licensed',      'embedded',      'Alliance biblique française', 1, 0),
  (17, 'Parole Vivante',                                 'PV',    'fr', 'licensed',      'user_imported', 'Licence requise', 1, 0),
  (18, 'Traduction Française de Modèle',                 'TFM',   'fr', 'licensed',      'user_imported', 'Licence requise', 1, 0),
  (19, 'Traduction Œcuménique de la Bible',              'TOB',   'fr', 'licensed',      'embedded',      'Alliance biblique française', 1, 0),
  (20, 'King James Version',                             'KJV',   'en', 'public_domain', 'embedded',      'Public domain',  1, 0),
  (21, 'World English Bible',                            'WEB',   'en', 'public_domain', 'embedded',      'Public domain',  1, 0),
  (22, 'American Standard Version 1901',                 'ASV',   'en', 'public_domain', 'embedded',      'Public domain',  1, 0);

-- Bloc legacy conservé en fallback idempotent pour les anciens seeds.
INSERT OR IGNORE INTO bible_versions (id, name, code, language, license_type, access_mode, copyright, is_active, is_default) VALUES
  (1, 'Louis Segond 1910',              'LSG',  'fr', 'public_domain', 'embedded', 'Domaine public', 1, 1),
  (2, 'Darby (français)',               'DRB',  'fr', 'public_domain', 'embedded', 'Domaine public', 1, 0),
  (3, 'Ostervald 1877/1881',            'OST',  'fr', 'public_domain', 'embedded', 'Domaine public', 1, 0),
  (4, 'Martin 1744',                    'FMAR', 'fr', 'public_domain', 'embedded', 'Domaine public', 1, 0),
  (5, 'King James Version',             'KJV',  'en', 'public_domain', 'embedded', 'Public domain',  1, 0),
  (6, 'World English Bible',            'WEB',  'en', 'public_domain', 'embedded', 'Public domain',  1, 0),
  (7, 'American Standard Version 1901', 'ASV',  'en', 'public_domain', 'embedded', 'Public domain',  1, 0);

-- ---------------------------------------------------------------------
-- Livres canoniques (canon protestant — 66 livres)
-- (id, osis_code, nom FR, nom EN, testament, ordre)
-- ---------------------------------------------------------------------
INSERT INTO canonical_books (id, osis_code, default_name_fr, default_name_en, testament, canonical_order) VALUES
  (1,'GEN','Genèse','Genesis','AT',1),
  (2,'EXO','Exode','Exodus','AT',2),
  (3,'LEV','Lévitique','Leviticus','AT',3),
  (4,'NUM','Nombres','Numbers','AT',4),
  (5,'DEU','Deutéronome','Deuteronomy','AT',5),
  (6,'JOS','Josué','Joshua','AT',6),
  (7,'JDG','Juges','Judges','AT',7),
  (8,'RUT','Ruth','Ruth','AT',8),
  (9,'1SA','1 Samuel','1 Samuel','AT',9),
  (10,'2SA','2 Samuel','2 Samuel','AT',10),
  (11,'1KI','1 Rois','1 Kings','AT',11),
  (12,'2KI','2 Rois','2 Kings','AT',12),
  (13,'1CH','1 Chroniques','1 Chronicles','AT',13),
  (14,'2CH','2 Chroniques','2 Chronicles','AT',14),
  (15,'EZR','Esdras','Ezra','AT',15),
  (16,'NEH','Néhémie','Nehemiah','AT',16),
  (17,'EST','Esther','Esther','AT',17),
  (18,'JOB','Job','Job','AT',18),
  (19,'PSA','Psaumes','Psalms','AT',19),
  (20,'PRO','Proverbes','Proverbs','AT',20),
  (21,'ECC','Ecclésiaste','Ecclesiastes','AT',21),
  (22,'SNG','Cantique des cantiques','Song of Songs','AT',22),
  (23,'ISA','Ésaïe','Isaiah','AT',23),
  (24,'JER','Jérémie','Jeremiah','AT',24),
  (25,'LAM','Lamentations','Lamentations','AT',25),
  (26,'EZK','Ézéchiel','Ezekiel','AT',26),
  (27,'DAN','Daniel','Daniel','AT',27),
  (28,'HOS','Osée','Hosea','AT',28),
  (29,'JOL','Joël','Joel','AT',29),
  (30,'AMO','Amos','Amos','AT',30),
  (31,'OBA','Abdias','Obadiah','AT',31),
  (32,'JON','Jonas','Jonah','AT',32),
  (33,'MIC','Michée','Micah','AT',33),
  (34,'NAM','Nahum','Nahum','AT',34),
  (35,'HAB','Habacuc','Habakkuk','AT',35),
  (36,'ZEP','Sophonie','Zephaniah','AT',36),
  (37,'HAG','Aggée','Haggai','AT',37),
  (38,'ZEC','Zacharie','Zechariah','AT',38),
  (39,'MAL','Malachie','Malachi','AT',39),
  (40,'MAT','Matthieu','Matthew','NT',40),
  (41,'MRK','Marc','Mark','NT',41),
  (42,'LUK','Luc','Luke','NT',42),
  (43,'JHN','Jean','John','NT',43),
  (44,'ACT','Actes','Acts','NT',44),
  (45,'ROM','Romains','Romans','NT',45),
  (46,'1CO','1 Corinthiens','1 Corinthians','NT',46),
  (47,'2CO','2 Corinthiens','2 Corinthians','NT',47),
  (48,'GAL','Galates','Galatians','NT',48),
  (49,'EPH','Éphésiens','Ephesians','NT',49),
  (50,'PHP','Philippiens','Philippians','NT',50),
  (51,'COL','Colossiens','Colossians','NT',51),
  (52,'1TH','1 Thessaloniciens','1 Thessalonians','NT',52),
  (53,'2TH','2 Thessaloniciens','2 Thessalonians','NT',53),
  (54,'1TI','1 Timothée','1 Timothy','NT',54),
  (55,'2TI','2 Timothée','2 Timothy','NT',55),
  (56,'TIT','Tite','Titus','NT',56),
  (57,'PHM','Philémon','Philemon','NT',57),
  (58,'HEB','Hébreux','Hebrews','NT',58),
  (59,'JAS','Jacques','James','NT',59),
  (60,'1PE','1 Pierre','1 Peter','NT',60),
  (61,'2PE','2 Pierre','2 Peter','NT',61),
  (62,'1JN','1 Jean','1 John','NT',62),
  (63,'2JN','2 Jean','2 John','NT',63),
  (64,'3JN','3 Jean','3 John','NT',64),
  (65,'JUD','Jude','Jude','NT',65),
  (66,'REV','Apocalypse','Revelation','NT',66);

-- ---------------------------------------------------------------------
-- Paramètres par défaut (ligne unique) — Bible par défaut = LSG (§6.5)
-- ---------------------------------------------------------------------
INSERT INTO app_settings (id, app_language, default_bible_language, default_bible_version_id) VALUES
  (1, 'fr', 'fr', 1);

-- ---------------------------------------------------------------------
-- Migration initiale
-- ---------------------------------------------------------------------
INSERT INTO schema_migrations (version) VALUES (1);
