ALTER TABLE cast_units ADD COLUMN font_axes_json TEXT;

CREATE TABLE IF NOT EXISTS favourite_tracks (
  track_id TEXT PRIMARY KEY,
  liked_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS favourite_artists (
  artist_name TEXT PRIMARY KEY,
  favourited_at INTEGER NOT NULL,
  cached_at INTEGER
);

CREATE TABLE IF NOT EXISTS app_cache_entries (
  cache_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_cache_kind ON app_cache_entries(kind);

CREATE TABLE IF NOT EXISTS playback_session (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  track_id TEXT,
  queue_ids_json TEXT NOT NULL,
  queue_cursor INTEGER,
  position_secs REAL NOT NULL DEFAULT 0,
  palette_hex TEXT,
  updated_at INTEGER NOT NULL
);
