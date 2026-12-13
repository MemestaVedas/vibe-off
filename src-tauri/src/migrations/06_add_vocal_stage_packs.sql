-- Compiled Vocal Stage & Idol Pack Runtime Tables (F11 / M1)

CREATE TABLE IF NOT EXISTS cast_packs (
  pack_id TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  franchise_id TEXT,
  attribution_json TEXT NOT NULL,
  pack_priority INTEGER NOT NULL DEFAULT 100,
  imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cast_members (
  id TEXT PRIMARY KEY,
  pack_id TEXT NOT NULL,
  pack_priority INTEGER NOT NULL DEFAULT 100,
  franchise_id TEXT NOT NULL,
  mbid TEXT,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  aliases_json TEXT NOT NULL,
  voice_actor_json TEXT,
  color_canonical TEXT NOT NULL,
  color_on_dark TEXT NOT NULL,
  color_on_light TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cast_units (
  id TEXT PRIMARY KEY,
  pack_id TEXT NOT NULL,
  pack_priority INTEGER NOT NULL DEFAULT 100,
  kind TEXT NOT NULL,
  parent_id TEXT,
  mbid TEXT,
  name TEXT NOT NULL,
  aliases_json TEXT NOT NULL,
  color_canonical TEXT,
  color_on_dark TEXT,
  color_on_light TEXT,
  FOREIGN KEY (parent_id) REFERENCES cast_units(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS cast_unit_memberships (
  unit_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  joined TEXT NOT NULL,
  left TEXT,
  pack_id TEXT NOT NULL,
  PRIMARY KEY (unit_id, member_id, joined),
  FOREIGN KEY (unit_id) REFERENCES cast_units(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES cast_members(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cast_works (
  id TEXT PRIMARY KEY,
  pack_id TEXT NOT NULL,
  pack_priority INTEGER NOT NULL DEFAULT 100,
  franchise_id TEXT NOT NULL,
  mbid TEXT,
  title TEXT NOT NULL,
  aliases_json TEXT NOT NULL,
  original_version_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cast_versions (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  pack_priority INTEGER NOT NULL DEFAULT 100,
  mbid TEXT,
  isrc TEXT,
  kind TEXT NOT NULL,
  unit_id TEXT,
  credit_kind TEXT NOT NULL,
  member_ids_json TEXT NOT NULL,
  release_date TEXT,
  expected_duration_ms INTEGER,
  default_cast_json TEXT,
  FOREIGN KEY (work_id) REFERENCES cast_works(id) ON DELETE CASCADE
);

CREATE VIRTUAL TABLE IF NOT EXISTS cast_entities_fts USING fts5(
  entity_id UNINDEXED,
  entity_kind UNINDEXED,
  franchise_id UNINDEXED,
  searchable_text
);

CREATE TABLE IF NOT EXISTS graph_edges (
  member_a TEXT NOT NULL,
  member_b TEXT NOT NULL,
  w_group REAL NOT NULL DEFAULT 0,
  w_subunit REAL NOT NULL DEFAULT 0,
  w_duet REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (member_a, member_b)
);

CREATE TABLE IF NOT EXISTS graph_edge_works (
  member_a TEXT NOT NULL,
  member_b TEXT NOT NULL,
  work_id TEXT NOT NULL,
  category TEXT NOT NULL,
  weight REAL NOT NULL,
  PRIMARY KEY (member_a, member_b, work_id)
);

CREATE TABLE IF NOT EXISTS track_cast_bindings (
  track_id TEXT PRIMARY KEY,
  version_id TEXT,
  stream_identity TEXT,
  offset_ms INTEGER NOT NULL DEFAULT 0,
  pack_cast_json TEXT,
  user_cast_json TEXT,
  base_pack_crc32 INTEGER,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_aliases (
  raw_name TEXT PRIMARY KEY,
  target_id TEXT NOT NULL,
  target_kind TEXT NOT NULL,
  created_at TEXT NOT NULL
);
