CREATE TABLE IF NOT EXISTS cover_track_index (
  track_path TEXT PRIMARY KEY,
  file_size INTEGER NOT NULL,
  mtime INTEGER NOT NULL,
  art_hash TEXT,
  raw_ext TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cover_art_meta (
  art_hash TEXT PRIMARY KEY,
  width INTEGER,
  height INTEGER,
  seed_hex TEXT,
  updated_at INTEGER NOT NULL
);
