-- Add romaji display & dual-script search fields to tracks (plus deduplicated cache)
ALTER TABLE tracks ADD COLUMN title_romaji TEXT NOT NULL DEFAULT '';
ALTER TABLE tracks ADD COLUMN album_romaji TEXT NOT NULL DEFAULT '';
ALTER TABLE tracks ADD COLUMN album_artist_romaji TEXT NOT NULL DEFAULT '';
ALTER TABLE tracks ADD COLUMN artists_romaji TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS metadata_romaji_cache (
  original_text TEXT PRIMARY KEY NOT NULL,
  romaji_text TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'auto',
  updated_at INTEGER NOT NULL
);

-- Rebuild external-content FTS5 index so both original Japanese and romaji match queries
DROP TRIGGER IF EXISTS tracks_fts_ai;
DROP TRIGGER IF EXISTS tracks_fts_ad;
DROP TRIGGER IF EXISTS tracks_fts_au;
DROP TABLE IF EXISTS tracks_fts;

CREATE VIRTUAL TABLE tracks_fts USING fts5(
  title,
  artists,
  album,
  title_romaji,
  artists_romaji,
  album_romaji,
  content = 'tracks',
  content_rowid = 'rowid',
  tokenize = "unicode61 remove_diacritics 2"
);

INSERT INTO tracks_fts(tracks_fts) VALUES ('rebuild');

CREATE TRIGGER tracks_fts_ai AFTER INSERT ON tracks BEGIN
  INSERT INTO tracks_fts(rowid, title, artists, album, title_romaji, artists_romaji, album_romaji)
  VALUES (new.rowid, new.title, new.artists, new.album, new.title_romaji, new.artists_romaji, new.album_romaji);
END;

CREATE TRIGGER tracks_fts_ad AFTER DELETE ON tracks BEGIN
  INSERT INTO tracks_fts(tracks_fts, rowid, title, artists, album, title_romaji, artists_romaji, album_romaji)
  VALUES ('delete', old.rowid, old.title, old.artists, old.album, old.title_romaji, old.artists_romaji, old.album_romaji);
END;

CREATE TRIGGER tracks_fts_au AFTER UPDATE ON tracks BEGIN
  INSERT INTO tracks_fts(tracks_fts, rowid, title, artists, album, title_romaji, artists_romaji, album_romaji)
  VALUES ('delete', old.rowid, old.title, old.artists, old.album, old.title_romaji, old.artists_romaji, old.album_romaji);
  INSERT INTO tracks_fts(rowid, title, artists, album, title_romaji, artists_romaji, album_romaji)
  VALUES (new.rowid, new.title, new.artists, new.album, new.title_romaji, new.artists_romaji, new.album_romaji);
END;
