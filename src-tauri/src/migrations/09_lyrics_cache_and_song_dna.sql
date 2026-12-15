-- Lyrics, Romaji, Translation LRU Caches & MusicBrainz Song DNA Cache

CREATE TABLE IF NOT EXISTS lyrics_cache (
  norm_artist TEXT NOT NULL,
  norm_title TEXT NOT NULL,
  duration_bucket INTEGER NOT NULL,
  version TEXT NOT NULL,
  provider TEXT NOT NULL,
  format TEXT NOT NULL,
  text TEXT NOT NULL,
  synced INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  is_user_edited INTEGER NOT NULL DEFAULT 0,
  byte_size INTEGER NOT NULL,
  last_accessed_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (norm_artist, norm_title, duration_bucket, version)
);
CREATE INDEX IF NOT EXISTS idx_lyrics_cache_lru ON lyrics_cache(last_accessed_at);

CREATE TABLE IF NOT EXISTS track_lyrics_overrides (
  track_id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  synced INTEGER NOT NULL,
  format TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS romaji_cache (
  content_hash TEXT NOT NULL,
  romaniser_version TEXT NOT NULL,
  lines_json TEXT NOT NULL,
  is_user_edited INTEGER NOT NULL DEFAULT 0,
  byte_size INTEGER NOT NULL,
  last_accessed_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (content_hash, romaniser_version)
);
CREATE INDEX IF NOT EXISTS idx_romaji_cache_lru ON romaji_cache(last_accessed_at);

CREATE TABLE IF NOT EXISTS translation_cache (
  content_hash TEXT NOT NULL,
  target_lang TEXT NOT NULL,
  translator TEXT NOT NULL,
  lines_json TEXT NOT NULL,
  is_user_edited INTEGER NOT NULL DEFAULT 0,
  byte_size INTEGER NOT NULL,
  last_accessed_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (content_hash, target_lang, translator)
);
CREATE INDEX IF NOT EXISTS idx_translation_cache_lru ON translation_cache(last_accessed_at);

CREATE TABLE IF NOT EXISTS song_dna_mb_cache (
  norm_artist TEXT PRIMARY KEY,
  mbid TEXT,
  artist_name TEXT NOT NULL,
  relations_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
