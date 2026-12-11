-- Full-text search over the library (F01, T-104)
-- External content table: the text lives in `tracks`, the index lives here.
CREATE VIRTUAL TABLE IF NOT EXISTS tracks_fts USING fts5(
  title,
  artists,
  album,
  content = 'tracks',
  content_rowid = 'rowid',
  tokenize = "unicode61 remove_diacritics 2"
);

-- Index the rows that already exist
INSERT INTO tracks_fts(tracks_fts) VALUES ('rebuild');

-- Keep the index in sync without touching the application code
CREATE TRIGGER IF NOT EXISTS tracks_fts_ai AFTER INSERT ON tracks BEGIN
  INSERT INTO tracks_fts(rowid, title, artists, album)
  VALUES (new.rowid, new.title, new.artists, new.album);
END;

CREATE TRIGGER IF NOT EXISTS tracks_fts_ad AFTER DELETE ON tracks BEGIN
  INSERT INTO tracks_fts(tracks_fts, rowid, title, artists, album)
  VALUES ('delete', old.rowid, old.title, old.artists, old.album);
END;

CREATE TRIGGER IF NOT EXISTS tracks_fts_au AFTER UPDATE ON tracks BEGIN
  INSERT INTO tracks_fts(tracks_fts, rowid, title, artists, album)
  VALUES ('delete', old.rowid, old.title, old.artists, old.album);
  INSERT INTO tracks_fts(rowid, title, artists, album)
  VALUES (new.rowid, new.title, new.artists, new.album);
END;
