-- =====================================================================
-- ImpactParoleLive — Schéma SQL V1 (MVP)
-- Cible : SQLite 3 (via better-sqlite3 / node:sqlite). Encodage UTF-8.
-- Périmètre : §23.1 du cahier des charges (projection hors-ligne).
-- Hors périmètre V1 (donc absents ici) : sondages, IA images générées,
--   IA audio, captation/enregistrement, embeddings → V2/V3.
-- Données de référence (versions, livres canoniques) : voir db/seed_v1.sql
-- =====================================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- ---------------------------------------------------------------------
-- 0. Versionnement de schéma (§19.19)
-- ---------------------------------------------------------------------
CREATE TABLE schema_migrations (
  version    INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 1. Utilisateurs et rôles (§19.15)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  display_name  TEXT    NOT NULL,
  username      TEXT    UNIQUE,
  password_hash TEXT,                         -- argon2/bcrypt ; jamais en clair
  role          TEXT    NOT NULL DEFAULT 'operator'
                        CHECK (role IN ('admin','operator','pastor','viewer')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  last_login_at TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 2. Bible — livres canoniques (référentiel indépendant des versions, §19.2)
-- ---------------------------------------------------------------------
CREATE TABLE canonical_books (
  id              INTEGER PRIMARY KEY,
  osis_code       TEXT    NOT NULL UNIQUE,    -- ex. GEN, PSA, JHN, 1CO
  default_name_fr TEXT    NOT NULL,
  default_name_en TEXT    NOT NULL,
  testament       TEXT    NOT NULL CHECK (testament IN ('AT','NT')),
  canonical_order INTEGER NOT NULL UNIQUE
);

-- ---------------------------------------------------------------------
-- 3. Bible — versions (§19.1)
-- ---------------------------------------------------------------------
CREATE TABLE bible_versions (
  id           INTEGER PRIMARY KEY,
  name         TEXT    NOT NULL,
  code         TEXT    NOT NULL UNIQUE,       -- ex. LSG, KJV
  language     TEXT    NOT NULL CHECK (language IN ('fr','en')),
  copyright    TEXT,
  license_type TEXT    NOT NULL DEFAULT 'public_domain'
                       CHECK (license_type IN ('public_domain','licensed','user_imported')),
  source       TEXT,
  access_mode  TEXT    NOT NULL DEFAULT 'embedded'
                       CHECK (access_mode IN ('embedded','api','user_imported')),  -- §6.4
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  is_default   INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 4. Bible — livres par version (§19.2)
-- ---------------------------------------------------------------------
CREATE TABLE bible_books (
  id                INTEGER PRIMARY KEY,
  version_id        INTEGER NOT NULL REFERENCES bible_versions(id)  ON DELETE CASCADE,
  canonical_book_id INTEGER NOT NULL REFERENCES canonical_books(id) ON DELETE RESTRICT,
  book_number       INTEGER NOT NULL,         -- ordre dans CETTE version
  name              TEXT    NOT NULL,
  short_name        TEXT,
  aliases           TEXT,                      -- JSON : abréviations/variantes FR-EN (parsing §5.1)
  testament         TEXT    NOT NULL CHECK (testament IN ('AT','NT')),
  UNIQUE (version_id, canonical_book_id)
);
CREATE INDEX idx_bible_books_version ON bible_books(version_id);
CREATE INDEX idx_bible_books_canon   ON bible_books(canonical_book_id);

-- ---------------------------------------------------------------------
-- 5. Bible — versets (§19.3)
-- ---------------------------------------------------------------------
CREATE TABLE bible_verses (
  id              INTEGER PRIMARY KEY,
  version_id      INTEGER NOT NULL REFERENCES bible_versions(id) ON DELETE CASCADE,
  book_id         INTEGER NOT NULL REFERENCES bible_books(id)    ON DELETE CASCADE,
  chapter         INTEGER NOT NULL,
  verse           INTEGER NOT NULL,
  text            TEXT    NOT NULL,
  normalized_text TEXT    NOT NULL,            -- minuscule, sans accents/ponctuation (§20.1)
  UNIQUE (version_id, book_id, chapter, verse)
);
-- L'index unique ci-dessus (sqlite_autoindex_bible_verses_1) sert toutes les lectures par
-- référence : pas d'index supplémentaire sur les mêmes colonnes (il doublait le coût de l'import).

-- 5b. Index plein texte FTS5 (contenu externe, §19.4). Seule normalized_text est indexée : les
-- requêtes sont normalisées de la même façon (minuscules ASCII), la colonne text n'ajoutait aucun
-- résultat. Tokenizer « remove_diacritics 2 » : recherche insensible aux accents.
-- Mêmes définitions que ftsTableSql / BIBLE_FTS_TRIGGERS_SQL (src/main/bibleImport.ts),
-- qui migrent les profils créés avec l'ancien index à deux colonnes.
CREATE VIRTUAL TABLE bible_verses_fts USING fts5(
  normalized_text,
  content      = 'bible_verses',
  content_rowid= 'id',
  tokenize     = "unicode61 remove_diacritics 2"
);

-- 5c. Triggers de synchronisation FTS
CREATE TRIGGER bible_verses_ai AFTER INSERT ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(rowid, normalized_text)
  VALUES (new.id, new.normalized_text);
END;
CREATE TRIGGER bible_verses_ad AFTER DELETE ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(bible_verses_fts, rowid, normalized_text)
  VALUES ('delete', old.id, old.normalized_text);
END;
CREATE TRIGGER bible_verses_au AFTER UPDATE ON bible_verses BEGIN
  INSERT INTO bible_verses_fts(bible_verses_fts, rowid, normalized_text)
  VALUES ('delete', old.id, old.normalized_text);
  INSERT INTO bible_verses_fts(rowid, normalized_text)
  VALUES (new.id, new.normalized_text);
END;

-- ---------------------------------------------------------------------
-- 6. Thèmes d'affichage (§19.10, §15)
-- ---------------------------------------------------------------------
CREATE TABLE themes (
  id                  INTEGER PRIMARY KEY,
  name                TEXT    NOT NULL,
  font_family         TEXT,
  font_size           INTEGER,
  text_color          TEXT,
  background_color    TEXT,
  background_media_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL,
  alignment           TEXT    CHECK (alignment IN ('left','center','right')),
  position            TEXT,
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 7. Médias (§19.7)
-- ---------------------------------------------------------------------
CREATE TABLE media_files (
  id             INTEGER PRIMARY KEY,
  type           TEXT    NOT NULL CHECK (type IN ('image','video')),
  title          TEXT,
  file_path      TEXT    NOT NULL,
  thumbnail_path TEXT,
  duration       REAL,                          -- vidéos (secondes)
  width          INTEGER,
  height         INTEGER,
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_media_type ON media_files(type);
-- Plafond des identifiants déjà attribués (« media_files » : plus grand id jamais donné à un média).
-- media_files.id n'a pas AUTOINCREMENT : sans ce plafond, SQLite réattribuerait l'id du dernier
-- média supprimé, et un élément du déroulé (media://m/<id>) projetterait une autre image.
CREATE TABLE id_high_water (
  name  TEXT    PRIMARY KEY,
  value INTEGER NOT NULL
);

-- ---------------------------------------------------------------------
-- 8. Logos (§19.8)
-- ---------------------------------------------------------------------
CREATE TABLE logos (
  id               INTEGER PRIMARY KEY,
  name             TEXT    NOT NULL,
  file_path        TEXT    NOT NULL,
  width            INTEGER,
  height           INTEGER,
  default_position TEXT,
  default_opacity  REAL    DEFAULT 1.0,
  is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 9. Images de la médiathèque (images importées — §19.8, V1 sans IA)
-- ---------------------------------------------------------------------
CREATE TABLE image_assets (
  id             INTEGER PRIMARY KEY,
  media_file_id  INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
  title          TEXT,
  description    TEXT,
  category       TEXT,                          -- annonces, fonds, événements, prédication
  theme          TEXT,
  orientation    TEXT CHECK (orientation IN ('landscape','portrait','square')),
  license_status TEXT,
  source         TEXT,
  author         TEXT,
  asset_origin   TEXT NOT NULL DEFAULT 'imported'
                      CHECK (asset_origin IN ('imported','logo','reference_image')),  -- V1
  is_favorite    INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0,1)),
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_image_assets_media ON image_assets(media_file_id);
CREATE INDEX idx_image_assets_cat   ON image_assets(category);

CREATE TABLE image_tags (
  id             INTEGER PRIMARY KEY,
  image_asset_id INTEGER NOT NULL REFERENCES image_assets(id) ON DELETE CASCADE,
  tag            TEXT    NOT NULL,
  language       TEXT
);
CREATE INDEX idx_image_tags_asset ON image_tags(image_asset_id);

CREATE TABLE image_collections (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE image_collection_items (
  id             INTEGER PRIMARY KEY,
  collection_id  INTEGER NOT NULL REFERENCES image_collections(id) ON DELETE CASCADE,
  image_asset_id INTEGER NOT NULL REFERENCES image_assets(id)      ON DELETE CASCADE,
  display_order  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (collection_id, image_asset_id)
);

-- ---------------------------------------------------------------------
-- 10. Annonces (§19.16)
-- ---------------------------------------------------------------------
CREATE TABLE announcements (
  id                  INTEGER PRIMARY KEY,
  title               TEXT NOT NULL,
  body_text           TEXT,
  background_media_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL,
  theme_id            INTEGER REFERENCES themes(id)      ON DELETE SET NULL,
  start_date          TEXT,
  end_date            TEXT,
  is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 11. Chants (§19.5 / §19.6)
-- ---------------------------------------------------------------------
CREATE TABLE songs (
  id          INTEGER PRIMARY KEY,
  title       TEXT NOT NULL,
  language    TEXT,
  author      TEXT,
  copyright   TEXT,
  ccli_number TEXT,
  theme       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_songs_title ON songs(title);

CREATE TABLE song_sections (
  id            INTEGER PRIMARY KEY,
  song_id       INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  section_type  TEXT    NOT NULL,               -- couplet, refrain, pont...
  section_order INTEGER NOT NULL DEFAULT 0,
  lyrics        TEXT    NOT NULL
);
CREATE INDEX idx_song_sections_song ON song_sections(song_id);

-- Recueils de chants (collections) — un chant peut appartenir à plusieurs recueils.
CREATE TABLE song_collections (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE song_collection_items (
  id            INTEGER PRIMARY KEY,
  collection_id INTEGER NOT NULL REFERENCES song_collections(id) ON DELETE CASCADE,
  song_id       INTEGER NOT NULL REFERENCES songs(id)           ON DELETE CASCADE,
  display_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (collection_id, song_id)
);
CREATE INDEX idx_song_coll_items_coll ON song_collection_items(collection_id, display_order);

-- 11b. Recherche plein texte des chants (FTS5, §17.4)
CREATE VIRTUAL TABLE songs_fts USING fts5(
  title,
  lyrics,
  tokenize = "unicode61 remove_diacritics 2"
);

-- ---------------------------------------------------------------------
-- 12. Horloges et minuteurs (§19.11, §11)
-- ---------------------------------------------------------------------
CREATE TABLE timers (
  id                        INTEGER PRIMARY KEY,
  name                      TEXT NOT NULL,
  type                      TEXT NOT NULL
                                 CHECK (type IN ('clock','countdown_duration',
                                                 'countdown_until_time','stopwatch','speaker_timer')),
  duration_seconds          INTEGER,
  target_time               TEXT,
  display_mode              TEXT,
  warning_threshold_seconds INTEGER,
  end_message               TEXT,
  theme_id                  INTEGER REFERENCES themes(id) ON DELETE SET NULL,
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 13. Déroulés du culte (§19.9, §14)
-- ---------------------------------------------------------------------
CREATE TABLE services (
  id           INTEGER PRIMARY KEY,
  title        TEXT NOT NULL,
  service_date TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE service_items (
  id            INTEGER PRIMARY KEY,
  service_id    INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  item_type     TEXT    NOT NULL
                        CHECK (item_type IN ('verse','passage','song','image','video',
                                             'announcement','text','timer','black','blank')),
  item_ref_id   INTEGER,                        -- id de l'élément référencé selon item_type
  display_order INTEGER NOT NULL DEFAULT 0,
  notes         TEXT,
  payload       TEXT                            -- JSON du contenu projetable (ex. passage biblique) pour rejouer l'élément
);
CREATE INDEX idx_service_items_service ON service_items(service_id, display_order);

-- ---------------------------------------------------------------------
-- 14. Historique de projection (§19.17, §5.3)
-- ---------------------------------------------------------------------
CREATE TABLE projection_history (
  id               INTEGER PRIMARY KEY,
  item_type        TEXT NOT NULL
                        CHECK (item_type IN ('verse','song_section','image','video',
                                             'timer','announcement','text')),
  item_ref_id      INTEGER,
  bible_version_id INTEGER REFERENCES bible_versions(id) ON DELETE SET NULL,
  reference_label  TEXT,                         -- ex. "Jean 3:16 — LSG"
  service_id       INTEGER REFERENCES services(id) ON DELETE SET NULL,
  projected_by     INTEGER REFERENCES users(id)   ON DELETE SET NULL,
  projected_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ended_at         TEXT
);
CREATE INDEX idx_projection_history_service ON projection_history(service_id, projected_at);

CREATE TABLE audio_suggestion_history (
  id            INTEGER PRIMARY KEY,
  transcript    TEXT NOT NULL,
  reference     TEXT NOT NULL,
  version_code  TEXT NOT NULL,
  verse_text    TEXT NOT NULL,
  confidence    INTEGER NOT NULL CHECK (confidence BETWEEN 0 AND 100),
  match_kind    TEXT NOT NULL
                      CHECK (match_kind IN ('explicit_reference','exact_fragment','keyword_match')),
  matched_query TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'detected'
                      CHECK (status IN ('detected','previewed','queued','projected','ignored')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_audio_suggestion_history_created
  ON audio_suggestion_history(created_at DESC, id DESC);

-- ---------------------------------------------------------------------
-- 15. Paramètres application (§19.13) — ligne unique id = 1
-- ---------------------------------------------------------------------
CREATE TABLE tts_voice_samples (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  file_name  TEXT NOT NULL,
  file_path  TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE tts_generations (
  id            INTEGER PRIMARY KEY,
  provider      TEXT NOT NULL DEFAULT 'elevenlabs' CHECK (provider IN ('local','elevenlabs')),
  text          TEXT NOT NULL,
  voice_id      TEXT NOT NULL,
  voice_name    TEXT NOT NULL,
  model_id      TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  file_path     TEXT NOT NULL UNIQUE,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_tts_generations_created
  ON tts_generations(created_at DESC, id DESC);

CREATE TABLE app_settings (
  id                       INTEGER PRIMARY KEY CHECK (id = 1),
  app_language             TEXT NOT NULL DEFAULT 'fr' CHECK (app_language IN ('fr','en')),
  default_bible_language   TEXT NOT NULL DEFAULT 'fr' CHECK (default_bible_language IN ('fr','en')),
  default_bible_version_id INTEGER REFERENCES bible_versions(id) ON DELETE SET NULL,
  visible_bible_version_codes TEXT,                    -- JSON : codes affichés dans la barre Bible
  media_folder_path        TEXT,
  backup_folder_path       TEXT,
    active_theme_id          INTEGER REFERENCES themes(id) ON DELETE SET NULL,
    default_projection_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL,
    default_projection_scrim REAL NOT NULL DEFAULT 0.45 CHECK (default_projection_scrim >= 0 AND default_projection_scrim <= 1),
    default_home_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL,
    default_home_scrim REAL NOT NULL DEFAULT 0.45 CHECK (default_home_scrim >= 0 AND default_home_scrim <= 1),
    default_return_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL,
    default_return_scrim REAL NOT NULL DEFAULT 0.45 CHECK (default_return_scrim >= 0 AND default_return_scrim <= 1),
    default_return_home_background_id INTEGER REFERENCES media_files(id) ON DELETE SET NULL,
    default_return_home_scrim REAL NOT NULL DEFAULT 0.45 CHECK (default_return_home_scrim >= 0 AND default_return_home_scrim <= 1),
  verse_line_break        INTEGER NOT NULL DEFAULT 0 CHECK (verse_line_break IN (0,1)),
  projection_display_id    TEXT,                 -- moniteur affecté à la projection (§4.4)
  mirror_display_ids       TEXT,                 -- JSON : moniteurs supplémentaires en miroir
  return_display_id        TEXT,                 -- moniteur de l'écran de retour pasteur (optionnel)
  created_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
