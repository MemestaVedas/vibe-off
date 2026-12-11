# Data Model

Status: `planned`, partly built · Related: F01, F02, F06, F07, F08, F09.

## Principles

- One row per audio file. `path` is unique.
- Migrations are append-only. New columns get `DEFAULT`.
- User data (ratings, plays, lyrics edits) never dies because a file moved:
  it keys on a stable track identity.

## Tables

### Core (exists, extend)

`tracks` — id, path, title, artists, album, album_artist, genres (JSON),
year, track_no, track_of, disk_no, disk_of, is_compilation, duration.
New: sample_rate, bit_depth, bitrate, format_label, is_lossless, is_hires,
isrc, cover_path, format_label.

`playlists` — id, name, import_path.
`playlist_tracks` — playlist_id, track_id, position.

### New

| Table             | Columns                                                               | Feature |
| ----------------- | --------------------------------------------------------------------- | ------- |
| `tracks_fts`      | virtual FTS5 over title, artists, album                               | F01     |
| `scan_cache`      | path, mtime, size, scanned_at                                         | F01     |
| `track_meta`      | path_key, hash, favourite, rating, updated_at                         | F06     |
| `smart_playlists` | id, name, rules (JSON), sort, limit                                   | F06     |
| `track_gain`      | track_id, gain_db, peak, album_gain_db, album_peak, scanned_at        | F04     |
| `cover_palette`   | cover_key, dominant, muted, accent, computed_at                       | F05     |
| `engagement`      | track_id, play_count, seconds_heard, last_played                      | F07     |
| `listen_segments` | id, track_id, start_at, from_sec, to_sec, seconds                     | F07     |
| `play_events`     | id, track_id, played_at, seconds, completed, skipped                  | F07     |
| `lyrics`          | track_id, source (embedded/lrc/lrclib/user), text, synced, updated_at | F08     |
| `settings_backup` | created_at, path, size, kind                                          | F09     |

## Indices

- `tracks(path)` unique
- `tracks(album, disk_no, track_no)` for album order
- `track_meta(path_key)`
- `engagement(track_id)`, `play_events(played_at)`
- FTS5 handles search; no extra index on title.

## Identity across a rescan

1. Match by path first.
2. If the path is gone, match by (title, artist, duration within 1 s).
3. Only then treat it as a new track.

Store the result in `track_meta` so a rename keeps the rating.

## Size estimate

100 000 tracks: about 60 MB. FTS index adds about 20 %. Acceptable.

## Rules for changes

- Add a migration file under `src-tauri/src/migrations`, never edit an old one.
- Every new table gets a `created_at`.
- Deleting a track row must not delete user data. Use a soft reference.
- Query plans: an EXPLAIN check for any query used on the library screen.
