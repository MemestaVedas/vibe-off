use indexmap::IndexMap;
use itertools::Itertools;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, SqlitePool};
use std::collections::HashSet;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use ts_rs::TS;

use super::error::AnyResult;
use super::playlist::Playlist;
use super::track::{Track, TrackGroup};

// Single source of truth for supported audio formats (extension, MIME type).
// KEEP IN SYNC with Tauri's file associations in tauri.conf.json
pub const SUPPORTED_AUDIO_FORMATS: [(&str, &str); 9] = [
    ("mp3", "audio/mpeg"), /* mp3 / mp4 */
    ("aac", "audio/aac"),
    ("m4a", "audio/mp4"),
    ("3gp", "audio/3gpp"),
    ("wav", "audio/wav"),
    ("ogg", "audio/ogg"), /* Opus */
    ("opus", "audio/opus"),
    ("flac", "audio/flac"), /* Flac */
    ("weba", "audio/webm"), /* Web media */
];

// Derived at compile time from SUPPORTED_AUDIO_FORMATS
pub const SUPPORTED_TRACKS_EXTENSIONS: [&str; 9] = {
    let mut exts = [""; 9];
    let mut i = 0;
    while i < 9 {
        exts[i] = SUPPORTED_AUDIO_FORMATS[i].0;
        i += 1;
    }
    exts
};

pub const SUPPORTED_PLAYLISTS_EXTENSIONS: [&str; 1] = ["m3u"];

/**
 * Turn user input into a safe FTS5 MATCH expression.
 *
 * Each word becomes a quoted prefix term, so `kimi no` matches "Kimi no Na wa"
 * and also "Kiminonawa". Punctuation is dropped, and every word must match.
 * Returns None when there is nothing left to search for.
 */
fn build_fts_query(query: &str) -> Option<String> {
    let terms = query
        .split_whitespace()
        .map(|term| term.replace('"', ""))
        .filter(|term| term.chars().any(char::is_alphanumeric))
        .map(|term| format!("\"{}\"*", term))
        .collect::<Vec<String>>();

    if terms.is_empty() {
        None
    } else {
        Some(terms.join(" "))
    }
}

// ----------------------------------------------------------------------------
// Databases - exposes databases for tracks and playlists
// ----------------------------------------------------------------------------

#[derive(Clone)]
pub struct DB {
    pub pool: SqlitePool,
}

impl DB {
    /**
     * Get only the file paths of all tracks in the database (cheaper than get_all_tracks)
     */
    pub async fn get_all_track_paths(&self) -> AnyResult<Vec<String>> {
        let paths = sqlx::query_scalar("SELECT path FROM tracks")
            .fetch_all(&self.pool)
            .await?;
        Ok(paths)
    }

    /**
     * Get all the tracks (without the heavy lyrics column) from the database.
     * Lyrics are lazy-loaded per track via `get_track` / `get_track_lyrics`.
     */
    pub async fn get_all_tracks(&self) -> AnyResult<Vec<Track>> {
        let tracks = sqlx::query_as::<_, Track>(
            r#"
            SELECT
                id, path, title, album, album_artist, artists, genres, year,
                duration, track_no, track_of, disk_no, disk_of, is_compilation,
                sample_rate, bit_depth, bitrate, format_label, is_lossless,
                is_hires, isrc, NULL AS lyrics,
                title_romaji, album_romaji, album_artist_romaji, artists_romaji
            FROM tracks
            "#,
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(tracks)
    }

    /**
     * Get tracks (and their content) given a set of document IDs
     */
    pub async fn get_tracks(&self, track_ids: &Vec<String>) -> AnyResult<Vec<Track>> {
        if track_ids.is_empty() {
            return Ok(vec![]);
        }

        // Construct `IN` clause with placeholders
        let in_placeholders = track_ids.iter().map(|_| "?").collect::<Vec<_>>().join(", ");

        // Construct `ORDER BY CASE` using bindable expressions like: CASE id WHEN ? THEN 0 ...
        let mut order_by_case = String::from("CASE id ");
        for index in 0..track_ids.len() {
            order_by_case.push_str("WHEN ? THEN ");
            order_by_case.push_str(&index.to_string());
            order_by_case.push(' ');
        }
        order_by_case.push_str("END");

        // Improve me once https://github.com/launchbadge/sqlx/issues/875 is fixed
        let sql = format!(
            "SELECT * FROM tracks WHERE id IN ({}) ORDER BY {}",
            in_placeholders, order_by_case
        );

        // Build query and bind all UUIDs twice (once for IN, once for ORDER BY CASE)
        let mut query = sqlx::query_as::<_, Track>(&sql);

        for id in track_ids {
            query = query.bind(id); // for IN (...)
        }

        for id in track_ids {
            query = query.bind(id); // for ORDER BY CASE
        }

        let tracks = query.fetch_all(&self.pool).await?;
        Ok(tracks)
    }

    /**
     * Search tracks by title, artists or album, using the FTS5 index.
     * Best matches come first. An empty or unsearchable query returns nothing.
     */
    pub async fn search_tracks(&self, query: &str, limit: u32) -> AnyResult<Vec<Track>> {
        let Some(match_query) = build_fts_query(query) else {
            return Ok(vec![]);
        };

        let tracks = sqlx::query_as::<_, Track>(
            r#"
            SELECT tracks.*
            FROM tracks
            JOIN tracks_fts ON tracks_fts.rowid = tracks.rowid
            WHERE tracks_fts MATCH ?
            ORDER BY bm25(tracks_fts, 10.0, 5.0, 2.0, 10.0, 5.0, 2.0), tracks.title COLLATE NOCASE
            LIMIT ?
            "#,
        )
        .bind(match_query)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        Ok(tracks)
    }

    /**
     * Get a single track by ID
     */
    pub async fn get_track(&self, track_id: &str) -> AnyResult<Option<Track>> {
        let track = sqlx::query_as::<_, Track>("SELECT * FROM tracks WHERE id = ?")
            .bind(track_id)
            .fetch_optional(&self.pool)
            .await?;

        Ok(track)
    }

    /**
     * Get tracks (and their content) given a set of document IDs
     */
    pub async fn update_track(&self, track: Track) -> AnyResult<Track> {
        sqlx::query(
            r#"
            UPDATE tracks SET
                path = ?,
                title = ?,
                album = ?,
                album_artist = ?,
                artists = ?,
                genres = ?,
                year = ?,
                duration = ?,
                track_no = ?,
                track_of = ?,
                disk_no = ?,
                disk_of = ?,
                is_compilation = ?,
                sample_rate = ?,
                bit_depth = ?,
                bitrate = ?,
                format_label = ?,
                is_lossless = ?,
                is_hires = ?,
                isrc = ?,
                lyrics = ?,
                title_romaji = ?,
                album_romaji = ?,
                album_artist_romaji = ?,
                artists_romaji = ?
            WHERE id = ?
            "#,
        )
        .bind(&track.path)
        .bind(&track.title)
        .bind(&track.album)
        .bind(&track.album_artist)
        .bind(json!(&track.artists))
        .bind(json!(&track.genres))
        .bind(track.year)
        .bind(track.duration)
        .bind(track.track_no)
        .bind(track.track_of)
        .bind(track.disk_no)
        .bind(track.disk_of)
        .bind(track.is_compilation)
        .bind(track.sample_rate)
        .bind(track.bit_depth)
        .bind(track.bitrate)
        .bind(&track.format_label)
        .bind(track.is_lossless)
        .bind(track.is_hires)
        .bind(&track.isrc)
        .bind(&track.lyrics)
        .bind(&track.title_romaji)
        .bind(&track.album_romaji)
        .bind(&track.album_artist_romaji)
        .bind(json!(&track.artists_romaji))
        .bind(&track.id)
        .execute(&self.pool)
        .await?;

        Ok(track)
    }

    /** Delete multiple tracks by ID */
    pub async fn remove_tracks(&self, track_ids: &Vec<String>) -> AnyResult<()> {
        let placeholders = track_ids.iter().map(|_| "?").collect::<Vec<_>>().join(", ");
        let query = format!("DELETE FROM tracks WHERE id IN ({})", placeholders);

        let mut query_builder = sqlx::query(&query);

        for id in track_ids {
            query_builder = query_builder.bind(id);
        }

        query_builder.execute(&self.pool).await?;

        Ok(())
    }

    /**
     * Insert multiple tracks in the DB, will fail in case there is a duplicate
     * unique key (like track.path)
     */
    pub async fn insert_tracks(&self, tracks: Vec<Track>) -> AnyResult<()> {
        let mut tx = self.pool.begin().await?;

        for track in tracks {
            sqlx::query(
                r#"
                INSERT INTO tracks (
                    id, path, title, album, album_artist, artists, genres, year,
                    duration, track_no, track_of, disk_no, disk_of, is_compilation,
                    sample_rate, bit_depth, bitrate, format_label, is_lossless,
                    is_hires, isrc, lyrics,
                    title_romaji, album_romaji, album_artist_romaji, artists_romaji
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                "#,
            )
            .bind(&track.id)
            .bind(&track.path)
            .bind(&track.title)
            .bind(&track.album)
            .bind(&track.album_artist)
            .bind(json!(&track.artists))
            .bind(json!(&track.genres))
            .bind(track.year)
            .bind(track.duration)
            .bind(track.track_no)
            .bind(track.track_of)
            .bind(track.disk_no)
            .bind(track.disk_of)
            .bind(track.is_compilation)
            .bind(track.sample_rate)
            .bind(track.bit_depth)
            .bind(track.bitrate)
            .bind(&track.format_label)
            .bind(track.is_lossless)
            .bind(track.is_hires)
            .bind(&track.isrc)
            .bind(&track.lyrics)
            .bind(&track.title_romaji)
            .bind(&track.album_romaji)
            .bind(&track.album_artist_romaji)
            .bind(json!(&track.artists_romaji))
            .execute(&mut *tx)
            .await?;
        }

        tx.commit().await?;
        Ok(())
    }

    /**
     * Update a list of tracks in the database by just overriding everything
     */
    pub async fn update_tracks(&self, tracks: Vec<Track>) -> AnyResult<()> {
        let mut tx = self.pool.begin().await?;

        for track in tracks {
            sqlx::query(
                r#"
                UPDATE tracks SET
                    path = ?,
                    title = ?,
                    album = ?,
                    album_artist = ?,
                    artists = ?,
                    genres = ?,
                    year = ?,
                    duration = ?,
                    track_no = ?,
                    track_of = ?,
                    disk_no = ?,
                    disk_of = ?,
                    is_compilation = ?,
                    sample_rate = ?,
                    bit_depth = ?,
                    bitrate = ?,
                    format_label = ?,
                    is_lossless = ?,
                    is_hires = ?,
                    isrc = ?,
                    lyrics = ?,
                    title_romaji = ?,
                    album_romaji = ?,
                    album_artist_romaji = ?,
                    artists_romaji = ?
                WHERE id = ?
                "#,
            )
            .bind(&track.path)
            .bind(&track.title)
            .bind(&track.album)
            .bind(&track.album_artist)
            .bind(json!(&track.artists))
            .bind(json!(&track.genres))
            .bind(track.year)
            .bind(track.duration)
            .bind(track.track_no)
            .bind(track.track_of)
            .bind(track.disk_no)
            .bind(track.disk_of)
            .bind(track.is_compilation)
            .bind(track.sample_rate)
            .bind(track.bit_depth)
            .bind(track.bitrate)
            .bind(&track.format_label)
            .bind(track.is_lossless)
            .bind(track.is_hires)
            .bind(&track.isrc)
            .bind(&track.lyrics)
            .bind(&track.title_romaji)
            .bind(&track.album_romaji)
            .bind(&track.album_artist_romaji)
            .bind(json!(&track.artists_romaji))
            .bind(&track.id)
            .execute(&mut *tx)
            .await?;
        }

        tx.commit().await?;
        Ok(())
    }

    /**
     * Get the list of artists registered in the database, excluding compilation tracks.
     */
    pub async fn get_artists(&self) -> AnyResult<Vec<String>> {
        let result: Vec<String> = sqlx::query_scalar(
            "SELECT DISTINCT album_artist
             FROM tracks
             WHERE is_compilation = 0
             ORDER BY
               CASE WHEN upper(substr(album_artist, 1, 1)) BETWEEN 'A' AND 'Z' THEN 0 ELSE 1 END,
               album_artist COLLATE NOCASE;",
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(result)
    }

    /**
     * Returns true if any tracks are flagged as compilations.
     */
    pub async fn has_compilations(&self) -> AnyResult<bool> {
        let result: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM tracks WHERE is_compilation = 1)")
                .fetch_one(&self.pool)
                .await?;

        Ok(result)
    }

    /**
     * Get all tracks for a given artist, excluding compilation tracks.
     */
    pub async fn get_artist_tracks(&self, artist: String) -> AnyResult<Vec<TrackGroup>> {
        let tracks = sqlx::query_as::<_, Track>(
            "SELECT * FROM tracks WHERE album_artist = ? AND is_compilation = 0 ORDER BY album, disk_no, track_no",
        )
        .bind(&artist)
        .fetch_all(&self.pool)
        .await?;

        let mut groups: IndexMap<String, Vec<Track>> = IndexMap::new();

        for item in tracks {
            groups.entry(item.album.clone()).or_default().push(item);
        }

        let mut track_groups = groups
            .into_iter()
            .map(|(album, tracks)| TrackGroup {
                label: album,
                genres: tracks
                    .iter()
                    .flat_map(|s| &s.genres)
                    .cloned()
                    .unique()
                    .collect(),
                duration: tracks.iter().map(|t| t.duration).sum(),
                year: tracks.first().and_then(|t| t.year),
                tracks,
            })
            .collect::<Vec<TrackGroup>>();

        // Sort by group year, we only use the first track's year and different
        // tracks can have different years. If no year is provided, put the group
        // at the end, as it's probably a library management issue, and we want
        // clean lists!
        track_groups.sort_by_key(|group| group.year.unwrap_or(u16::MAX));

        Ok(track_groups)
    }

    /**
     * Get all compilation albums, grouped by album name, sorted by year.
     */
    pub async fn get_compilation_albums(&self) -> AnyResult<Vec<TrackGroup>> {
        let tracks = sqlx::query_as::<_, Track>(
            "SELECT * FROM tracks WHERE is_compilation = 1 ORDER BY album, disk_no, track_no",
        )
        .fetch_all(&self.pool)
        .await?;

        let mut groups: IndexMap<String, Vec<Track>> = IndexMap::new();

        for item in tracks {
            groups.entry(item.album.clone()).or_default().push(item);
        }

        let mut track_groups = groups
            .into_iter()
            .map(|(album, tracks)| TrackGroup {
                label: album,
                genres: tracks
                    .iter()
                    .flat_map(|s| &s.genres)
                    .cloned()
                    .unique()
                    .collect(),
                duration: tracks.iter().map(|t| t.duration).sum(),
                year: tracks.first().and_then(|t| t.year),
                tracks,
            })
            .collect::<Vec<TrackGroup>>();

        track_groups.sort_by_key(|group| group.year.unwrap_or(u16::MAX));

        Ok(track_groups)
    }

    /** Get all the playlists (and their content) from the database */
    pub async fn get_all_playlists(&self) -> AnyResult<Vec<Playlist>> {
        let mut playlists = sqlx::query_as::<_, Playlist>("SELECT * FROM playlists ORDER BY name")
            .fetch_all(&self.pool)
            .await?;

        // Ensure the playlists are sorted alphabetically (case-insensitive) for better UX
        playlists.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

        Ok(playlists)
    }

    /** Get a single playlist by ID */
    pub async fn get_playlist(&self, playlist_id: &String) -> AnyResult<Option<Playlist>> {
        let playlist = sqlx::query_as::<_, Playlist>("SELECT * FROM playlists WHERE id = ?")
            .bind(playlist_id)
            .fetch_optional(&self.pool)
            .await?;

        Ok(playlist)
    }

    /** Create a playlist given a name and a set of track IDs */
    pub async fn create_playlist(
        &self,
        name: String,
        tracks_ids: Vec<String>,
        import_path: Option<PathBuf>,
    ) -> AnyResult<Playlist> {
        let playlist_path: Option<String> =
            import_path.map(|path| path.to_str().unwrap().to_string());

        let playlist = Playlist {
            id: uuid::Uuid::new_v4().to_string(),
            name,
            tracks: tracks_ids,
            import_path: playlist_path,
        };

        sqlx::query(
            r#"
            INSERT INTO playlists (id, name, tracks, import_path)
            VALUES (?, ?, ?, ?)
            "#,
        )
        .bind(&playlist.id)
        .bind(&playlist.name)
        .bind(json!(&playlist.tracks))
        .bind(&playlist.import_path)
        .execute(&self.pool)
        .await?;

        Ok(playlist)
    }

    /** Set the tracks of a playlist given its ID and tracks IDs */
    pub async fn set_playlist_tracks(
        &self,
        id: &String,
        tracks: Vec<String>,
    ) -> AnyResult<Playlist> {
        sqlx::query("UPDATE playlists SET tracks = ? WHERE id = ?")
            .bind(json!(&tracks))
            .bind(id)
            .execute(&self.pool)
            .await?;

        let playlist = sqlx::query_as::<_, Playlist>("SELECT * FROM playlists WHERE id = ?")
            .bind(id)
            .fetch_one(&self.pool)
            .await?;

        Ok(playlist)
    }

    /** Update a playlist name by ID */
    pub async fn rename_playlist(&self, id: &String, name: String) -> AnyResult<Playlist> {
        sqlx::query("UPDATE playlists SET name = ? WHERE id = ?")
            .bind(&name)
            .bind(id)
            .execute(&self.pool)
            .await?;

        let playlist = sqlx::query_as::<_, Playlist>("SELECT * FROM playlists WHERE id = ?")
            .bind(id)
            .fetch_one(&self.pool)
            .await?;

        Ok(playlist)
    }

    /** Delete a playlist by ID */
    pub async fn delete_playlist(&self, id: &String) -> AnyResult<()> {
        sqlx::query("DELETE FROM playlists WHERE id = ?")
            .bind(id)
            .execute(&self.pool)
            .await?;

        Ok(())
    }

    // ------------------------------------------------------------------------
    // Favourites, App Cache & Playback Session
    // ------------------------------------------------------------------------

    pub async fn get_favourite_tracks(&self) -> AnyResult<Vec<FavouriteTrack>> {
        let rows = sqlx::query_as::<_, FavouriteTrack>(
            "SELECT track_id, liked_at FROM favourite_tracks ORDER BY liked_at DESC",
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(rows)
    }

    pub async fn toggle_favourite_track(&self, track_id: &str) -> AnyResult<bool> {
        let existing: Option<(String,)> =
            sqlx::query_as("SELECT track_id FROM favourite_tracks WHERE track_id = ?")
                .bind(track_id)
                .fetch_optional(&self.pool)
                .await?;

        if existing.is_some() {
            sqlx::query("DELETE FROM favourite_tracks WHERE track_id = ?")
                .bind(track_id)
                .execute(&self.pool)
                .await?;
            Ok(false)
        } else {
            sqlx::query("INSERT INTO favourite_tracks (track_id, liked_at) VALUES (?, ?)")
                .bind(track_id)
                .bind(unix_now_secs())
                .execute(&self.pool)
                .await?;
            Ok(true)
        }
    }

    pub async fn get_favourite_artists(&self) -> AnyResult<Vec<FavouriteArtist>> {
        let rows = sqlx::query_as::<_, FavouriteArtist>(
            "SELECT artist_name, favourited_at, cached_at FROM favourite_artists ORDER BY favourited_at DESC",
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(rows)
    }

    pub async fn toggle_favourite_artist(&self, artist_name: &str) -> AnyResult<bool> {
        let existing: Option<(String,)> =
            sqlx::query_as("SELECT artist_name FROM favourite_artists WHERE artist_name = ?")
                .bind(artist_name)
                .fetch_optional(&self.pool)
                .await?;

        if existing.is_some() {
            sqlx::query("DELETE FROM favourite_artists WHERE artist_name = ?")
                .bind(artist_name)
                .execute(&self.pool)
                .await?;
            Ok(false)
        } else {
            sqlx::query(
                "INSERT INTO favourite_artists (artist_name, favourited_at, cached_at) VALUES (?, ?, NULL)",
            )
            .bind(artist_name)
            .bind(unix_now_secs())
            .execute(&self.pool)
            .await?;
            Ok(true)
        }
    }

    pub async fn mark_artist_cached(&self, artist_name: &str) -> AnyResult<()> {
        let now = unix_now_secs();
        sqlx::query(
            r#"
            INSERT INTO favourite_artists (artist_name, favourited_at, cached_at)
            VALUES (?1, ?2, ?2)
            ON CONFLICT(artist_name) DO UPDATE SET cached_at = excluded.cached_at
            "#,
        )
        .bind(artist_name)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn get_app_cache(&self) -> AnyResult<Vec<AppCacheEntry>> {
        let rows = sqlx::query_as::<_, AppCacheEntry>(
            "SELECT cache_key, kind, value_json, updated_at FROM app_cache_entries",
        )
        .fetch_all(&self.pool)
        .await?;
        Ok(rows)
    }

    pub async fn upsert_app_cache_batch(
        &self,
        entries: Vec<AppCacheEntryInput>,
    ) -> AnyResult<()> {
        if entries.is_empty() {
            return Ok(());
        }
        let now = unix_now_secs();
        let mut tx = self.pool.begin().await?;
        for entry in entries {
            sqlx::query(
                r#"
                INSERT INTO app_cache_entries (cache_key, kind, value_json, updated_at)
                VALUES (?1, ?2, ?3, ?4)
                ON CONFLICT(cache_key) DO UPDATE SET
                  kind = excluded.kind,
                  value_json = excluded.value_json,
                  updated_at = excluded.updated_at
                "#,
            )
            .bind(&entry.cache_key)
            .bind(&entry.kind)
            .bind(&entry.value_json)
            .bind(now)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
        Ok(())
    }

    pub async fn clear_app_cache(&self) -> AnyResult<()> {
        sqlx::query("DELETE FROM app_cache_entries")
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn get_playback_session(&self) -> AnyResult<Option<PlaybackSession>> {
        #[derive(FromRow)]
        struct SessionRow {
            track_id: Option<String>,
            queue_ids_json: String,
            queue_cursor: Option<i64>,
            position_secs: f64,
            palette_hex: Option<String>,
            updated_at: i64,
        }

        let row = sqlx::query_as::<_, SessionRow>(
            "SELECT track_id, queue_ids_json, queue_cursor, position_secs, palette_hex, updated_at FROM playback_session WHERE id = 1",
        )
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|r| PlaybackSession {
            track_id: r.track_id,
            queue_ids: serde_json::from_str(&r.queue_ids_json).unwrap_or_default(),
            queue_cursor: r.queue_cursor,
            position_secs: r.position_secs,
            palette_hex: r.palette_hex,
            updated_at: r.updated_at,
        }))
    }

    pub async fn save_playback_session(
        &self,
        session: PlaybackSessionInput,
    ) -> AnyResult<()> {
        let now = unix_now_secs();
        match session.queue_ids {
            Some(queue_ids) => {
                let queue_ids_json =
                    serde_json::to_string(&queue_ids).map_err(anyhow::Error::from)?;
                sqlx::query(
                    r#"
                    INSERT INTO playback_session (id, track_id, queue_ids_json, queue_cursor, position_secs, palette_hex, updated_at)
                    VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)
                    ON CONFLICT(id) DO UPDATE SET
                      track_id = excluded.track_id,
                      queue_ids_json = excluded.queue_ids_json,
                      queue_cursor = excluded.queue_cursor,
                      position_secs = excluded.position_secs,
                      palette_hex = excluded.palette_hex,
                      updated_at = excluded.updated_at
                    "#,
                )
                .bind(&session.track_id)
                .bind(&queue_ids_json)
                .bind(session.queue_cursor)
                .bind(session.position_secs)
                .bind(&session.palette_hex)
                .bind(now)
                .execute(&self.pool)
                .await?;
            }
            None => {
                let res = sqlx::query(
                    r#"
                    UPDATE playback_session SET
                      track_id = ?1,
                      queue_cursor = ?2,
                      position_secs = ?3,
                      palette_hex = ?4,
                      updated_at = ?5
                    WHERE id = 1
                    "#,
                )
                .bind(&session.track_id)
                .bind(session.queue_cursor)
                .bind(session.position_secs)
                .bind(&session.palette_hex)
                .bind(now)
                .execute(&self.pool)
                .await?;

                if res.rows_affected() == 0 {
                    sqlx::query(
                        r#"
                        INSERT INTO playback_session (id, track_id, queue_ids_json, queue_cursor, position_secs, palette_hex, updated_at)
                        VALUES (1, ?1, '[]', ?2, ?3, ?4, ?5)
                        "#,
                    )
                    .bind(&session.track_id)
                    .bind(session.queue_cursor)
                    .bind(session.position_secs)
                    .bind(&session.palette_hex)
                    .bind(now)
                    .execute(&self.pool)
                    .await?;
                }
            }
        }
        Ok(())
    }

    // ------------------------------------------------------------------------
    // Content-Addressed Cover Index & Metadata
    // ------------------------------------------------------------------------

    pub async fn get_cover_track_index(
        &self,
        track_path: &str,
    ) -> AnyResult<Option<CoverTrackIndexRow>> {
        let row = sqlx::query_as::<_, CoverTrackIndexRow>(
            "SELECT track_path, file_size, mtime, art_hash, raw_ext FROM cover_track_index WHERE track_path = ?1",
        )
        .bind(track_path)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row)
    }

    pub async fn upsert_cover_track_index(&self, row: &CoverTrackIndexRow) -> AnyResult<()> {
        let now = unix_now_secs();
        sqlx::query(
            r#"
            INSERT INTO cover_track_index (track_path, file_size, mtime, art_hash, raw_ext, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6)
            ON CONFLICT(track_path) DO UPDATE SET
              file_size = excluded.file_size,
              mtime = excluded.mtime,
              art_hash = excluded.art_hash,
              raw_ext = excluded.raw_ext,
              updated_at = excluded.updated_at
            "#,
        )
        .bind(&row.track_path)
        .bind(row.file_size)
        .bind(row.mtime)
        .bind(&row.art_hash)
        .bind(&row.raw_ext)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn get_cover_art_meta(&self, art_hash: &str) -> AnyResult<Option<CoverArtMetaRow>> {
        let row = sqlx::query_as::<_, CoverArtMetaRow>(
            "SELECT art_hash, width, height, seed_hex FROM cover_art_meta WHERE art_hash = ?1",
        )
        .bind(art_hash)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row)
    }

    pub async fn upsert_cover_art_meta(&self, row: &CoverArtMetaRow) -> AnyResult<()> {
        let now = unix_now_secs();
        sqlx::query(
            r#"
            INSERT INTO cover_art_meta (art_hash, width, height, seed_hex, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5)
            ON CONFLICT(art_hash) DO UPDATE SET
              width = COALESCE(excluded.width, cover_art_meta.width),
              height = COALESCE(excluded.height, cover_art_meta.height),
              seed_hex = COALESCE(excluded.seed_hex, cover_art_meta.seed_hex),
              updated_at = excluded.updated_at
            "#,
        )
        .bind(&row.art_hash)
        .bind(row.width)
        .bind(row.height)
        .bind(&row.seed_hex)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn clear_cover_index(&self) -> AnyResult<()> {
        sqlx::query("DELETE FROM cover_track_index")
            .execute(&self.pool)
            .await?;
        sqlx::query("DELETE FROM cover_art_meta")
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn get_pinned_art_hashes(&self) -> AnyResult<HashSet<String>> {
        let mut pinned = HashSet::new();

        let fav_hashes: Vec<String> = sqlx::query_scalar(
            r#"
            SELECT DISTINCT c.art_hash
            FROM cover_track_index c
            JOIN tracks t ON t.path = c.track_path
            JOIN favourite_artists fa ON fa.artist_name = t.album_artist
            WHERE c.art_hash IS NOT NULL
            "#,
        )
        .fetch_all(&self.pool)
        .await?;
        pinned.extend(fav_hashes);

        let queue_json: Option<String> =
            sqlx::query_scalar("SELECT queue_ids_json FROM playback_session WHERE id = 1")
                .fetch_optional(&self.pool)
                .await?;

        if let Some(raw_json) = queue_json
            && let Ok(queue_ids) = serde_json::from_str::<Vec<String>>(&raw_json)
        {
            for chunk in queue_ids.chunks(200) {
                if chunk.is_empty() {
                    continue;
                }
                let placeholders = chunk.iter().map(|_| "?").collect::<Vec<_>>().join(", ");
                let sql = format!(
                    "SELECT DISTINCT c.art_hash FROM cover_track_index c JOIN tracks t ON t.path = c.track_path WHERE t.id IN ({}) AND c.art_hash IS NOT NULL",
                    placeholders
                );
                let mut query = sqlx::query_scalar::<_, String>(&sql);
                for id in chunk {
                    query = query.bind(id);
                }
                if let Ok(rows) = query.fetch_all(&self.pool).await {
                    pinned.extend(rows);
                }
            }
        }

        Ok(pinned)
    }
}

fn unix_now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct FavouriteTrack {
    pub track_id: String,
    #[ts(type = "number")]
    pub liked_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct FavouriteArtist {
    pub artist_name: String,
    #[ts(type = "number")]
    pub favourited_at: i64,
    #[ts(type = "number | null")]
    pub cached_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct AppCacheEntry {
    pub cache_key: String,
    pub kind: String,
    pub value_json: String,
    #[ts(type = "number")]
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct AppCacheEntryInput {
    pub cache_key: String,
    pub kind: String,
    pub value_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct PlaybackSession {
    pub track_id: Option<String>,
    pub queue_ids: Vec<String>,
    #[ts(type = "number | null")]
    pub queue_cursor: Option<i64>,
    pub position_secs: f64,
    pub palette_hex: Option<String>,
    #[ts(type = "number")]
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct PlaybackSessionInput {
    pub track_id: Option<String>,
    pub queue_ids: Option<Vec<String>>,
    #[ts(type = "number | null")]
    pub queue_cursor: Option<i64>,
    pub position_secs: f64,
    pub palette_hex: Option<String>,
}

#[derive(Debug, Clone, FromRow)]
pub struct CoverTrackIndexRow {
    pub track_path: String,
    pub file_size: i64,
    pub mtime: i64,
    pub art_hash: Option<String>,
    pub raw_ext: Option<String>,
}

#[derive(Debug, Clone, FromRow)]
pub struct CoverArtMetaRow {
    pub art_hash: String,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub seed_hex: Option<String>,
}
