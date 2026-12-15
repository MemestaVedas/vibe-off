use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::sqlite;
use std::path::PathBuf;

use super::database::{
    AppCacheEntryInput, CoverArtMetaRow, CoverTrackIndexRow, DB, PlaybackSessionInput,
};
use super::track::Track;

// ----------------------------------------------------------------------------
// Test data
// ----------------------------------------------------------------------------

fn sample_track_1() -> Track {
    Track {
        id: "1".to_string(),
        path: "/music/artist1/album1/track1.mp3".to_string(),
        title: "Song One".to_string(),
        album: "Album One".to_string(),
        album_artist: "Artist One".to_string(),
        artists: vec!["Artist One".to_string()],
        genres: vec!["Pop".to_string(), "Rock".to_string()],
        year: Some(2023),
        duration: 210,
        track_no: Some(1),
        track_of: Some(10),
        disk_no: Some(1),
        disk_of: Some(1),
        is_compilation: false,
        sample_rate: Some(48_000),
        bit_depth: Some(24),
        bitrate: None,
        format_label: "FLAC · 24-bit / 48.0 kHz".to_string(),
        is_lossless: true,
        is_hires: true,
        isrc: Some("JPXX02400001".to_string()),
        lyrics: Some("[00:01.00]Hello world".to_string()),
        title_romaji: String::new(),
        album_romaji: String::new(),
        album_artist_romaji: String::new(),
        artists_romaji: vec![],
    }
}

fn sample_track_2() -> Track {
    Track {
        id: "2".to_string(),
        path: "/music/artist2/album2/track2.mp3".to_string(),
        title: "Song Two".to_string(),
        album: "Album Two".to_string(),
        album_artist: "Artist Two".to_string(),
        artists: vec!["Artist Two".to_string()],
        genres: vec!["Jazz".to_string()],
        year: None,
        duration: 180,
        track_no: None,
        track_of: None,
        disk_no: None,
        disk_of: None,
        is_compilation: false,
        sample_rate: Some(44_100),
        bit_depth: None,
        bitrate: Some(320),
        format_label: "MP3 · 320 kbps".to_string(),
        is_lossless: false,
        is_hires: false,
        isrc: None,
        lyrics: None,
        title_romaji: String::new(),
        album_romaji: String::new(),
        album_artist_romaji: String::new(),
        artists_romaji: vec![],
    }
}

fn sample_track_3() -> Track {
    Track {
        id: "3".to_string(),
        path: "/music/artist3/album3/track3.mp3".to_string(),
        title: "Song Three".to_string(),
        album: "Album Three".to_string(),
        album_artist: "Artist Three".to_string(),
        artists: vec!["Artist Three".to_string(), "Artist Four".to_string()],
        genres: vec!["Hip-Hop".to_string()],
        year: Some(2022),
        duration: 240,
        track_no: Some(3),
        track_of: Some(12),
        disk_no: Some(1),
        disk_of: Some(2),
        is_compilation: false,
        sample_rate: Some(44_100),
        bit_depth: None,
        bitrate: Some(192),
        format_label: "MP3 · 192 kbps".to_string(),
        is_lossless: false,
        is_hires: false,
        isrc: None,
        lyrics: None,
        title_romaji: String::new(),
        album_romaji: String::new(),
        album_artist_romaji: String::new(),
        artists_romaji: vec![],
    }
}

async fn get_test_db() -> DB {
    let options = SqliteConnectOptions::new()
        .in_memory(true)
        .auto_vacuum(sqlite::SqliteAutoVacuum::Incremental);

    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await
        .unwrap();

    sqlx::migrate!("src/migrations")
        .run(&pool)
        .await
        .expect("Failed to run migrations");

    DB { pool }
}

/** ----------------------------------------------------------------------------
 * Integration Test - Tracks
 * -------------------------------------------------------------------------- */

#[tokio::test]
async fn test_tracks_db() {
    let db = get_test_db().await;

    // Table should be empty by default
    let mut all_tracks = db.get_all_tracks().await.unwrap();
    assert!(all_tracks.is_empty());

    // Testing insertion of tracks in the DB
    db.insert_tracks(vec![sample_track_1(), sample_track_2(), sample_track_3()])
        .await
        .unwrap();
    all_tracks = db.get_all_tracks().await.unwrap();
    assert!(all_tracks.len() == 3);
    // get_all_tracks omits heavy lyrics column; get_track preserves it
    assert!(all_tracks.iter().all(|t| t.lyrics.is_none()));
    assert_eq!(
        db.get_track("1").await.unwrap().unwrap().lyrics,
        sample_track_1().lyrics
    );

    // Inserting a track with the same ID should fail
    assert!(db.insert_tracks(vec![sample_track_1()]).await.is_err());

    // DB.get_tracks should return the track ordered by IDs, and ignored inexisting tracks
    let mut tracks = db
        .get_tracks(&vec!["3".to_string(), "2".to_string()])
        .await
        .unwrap();
    assert_eq!(tracks, vec![sample_track_3(), sample_track_2()]);

    // Test update
    let mut track_to_update = sample_track_2();
    track_to_update.title = "Song Two Point Five".to_string();
    db.update_track(track_to_update).await.unwrap();
    tracks = db.get_tracks(&vec!["2".to_string()]).await.unwrap();
    assert_eq!(
        tracks,
        vec![Track {
            id: "2".to_string(),
            path: "/music/artist2/album2/track2.mp3".to_string(),
            title: "Song Two Point Five".to_string(),
            album: "Album Two".to_string(),
            album_artist: "Artist Two".to_string(),
            artists: vec!["Artist Two".to_string()],
            genres: vec!["Jazz".to_string()],
            year: None,
            duration: 180,
            track_no: None,
            track_of: None,
            disk_no: None,
            disk_of: None,
            is_compilation: false,
            sample_rate: Some(44_100),
            bit_depth: None,
            bitrate: Some(320),
            format_label: "MP3 · 320 kbps".to_string(),
            is_lossless: false,
            is_hires: false,
            isrc: None,
            lyrics: None,
            title_romaji: String::new(),
            album_romaji: String::new(),
            album_artist_romaji: String::new(),
            artists_romaji: vec![],
        }]
    );

    // Test deletion
    db.remove_tracks(&vec!["2".to_string()]).await.unwrap();
    all_tracks = db.get_all_tracks().await.unwrap();
    let mut expected_1 = sample_track_1();
    expected_1.lyrics = None;
    assert_eq!(all_tracks, vec![expected_1, sample_track_3()]);
}

/** ----------------------------------------------------------------------------
 * Integration Test - Search
 * -------------------------------------------------------------------------- */

#[tokio::test]
async fn test_search_tracks_db() {
    let db = get_test_db().await;

    db.insert_tracks(vec![sample_track_1(), sample_track_2(), sample_track_3()])
        .await
        .unwrap();

    // Title match, case insensitive
    let mut results = db.search_tracks("song", 100).await.unwrap();
    assert_eq!(results.len(), 3);

    // Prefix match
    results = db.search_tracks("thr", 100).await.unwrap();
    assert_eq!(results, vec![sample_track_3()]);

    // Artist match, several words
    results = db.search_tracks("artist four", 100).await.unwrap();
    assert_eq!(results, vec![sample_track_3()]);

    // Album match, limited
    results = db.search_tracks("album", 2).await.unwrap();
    assert_eq!(results.len(), 2);

    // Diacritics are ignored
    let mut accented = sample_track_2();
    accented.id = "4".to_string();
    accented.path = "/music/artist2/album2/track4.mp3".to_string();
    accented.title = "Café del Mar".to_string();
    db.insert_tracks(vec![accented]).await.unwrap();
    results = db.search_tracks("cafe", 100).await.unwrap();
    assert_eq!(results.len(), 1);

    // Updates are re-indexed
    let mut updated = sample_track_2();
    updated.title = "Another Name".to_string();
    db.update_track(updated).await.unwrap();
    assert!(db.search_tracks("song two", 100).await.unwrap().is_empty());
    results = db.search_tracks("another", 100).await.unwrap();
    assert_eq!(
        results
            .iter()
            .map(|track| track.id.as_str())
            .collect::<Vec<_>>(),
        vec!["2"]
    );

    // Deletions leave the index
    db.remove_tracks(&vec!["3".to_string()]).await.unwrap();
    assert!(
        db.search_tracks("song three", 100)
            .await
            .unwrap()
            .is_empty()
    );

    // Nothing to search for returns nothing
    assert!(db.search_tracks("   ", 100).await.unwrap().is_empty());
    assert!(db.search_tracks("***", 100).await.unwrap().is_empty());

    // Japanese track matches both original script and romaji queries via FTS5
    let mut jp_track = sample_track_2();
    jp_track.id = "5".to_string();
    jp_track.path = "/music/lilywhite/onaji.flac".to_string();
    jp_track.title = "同じ星が見たい".to_string();
    jp_track.album = "μ's Complete BEST BOX".to_string();
    jp_track.album_artist = "lily white".to_string();
    jp_track.artists = vec!["lily white".to_string()];
    jp_track.title_romaji = "Onaji Hoshi ga Mitai".to_string();
    jp_track.album_romaji = "Muse Complete BEST BOX".to_string();
    jp_track.album_artist_romaji = String::new();
    jp_track.artists_romaji = vec![String::new()];
    db.insert_tracks(vec![jp_track]).await.unwrap();

    assert_eq!(db.search_tracks("同じ星", 10).await.unwrap().len(), 1);
    assert_eq!(db.search_tracks("Onaji Hoshi", 10).await.unwrap().len(), 1);
    assert_eq!(db.search_tracks("Hoshi", 10).await.unwrap().len(), 1);
}

/** ----------------------------------------------------------------------------
 * Integration Test - Playlists
 * -------------------------------------------------------------------------- */

#[tokio::test]
async fn test_playlists_db() {
    let db = get_test_db().await;

    // Tables should be empty by default
    let mut all_playlists = db.get_all_playlists().await.unwrap();
    assert!(all_playlists.is_empty());

    let all_tracks = db.get_all_tracks().await.unwrap();
    assert!(all_tracks.is_empty());
    db.insert_tracks(vec![sample_track_1(), sample_track_2(), sample_track_3()])
        .await
        .unwrap();

    // Test insertion + order
    let playlist_a = db
        .create_playlist(
            "Playlist A".to_string(),
            vec![
                sample_track_1().id,
                sample_track_3().id,
                sample_track_2().id,
                sample_track_1().id,
            ],
            Some(PathBuf::from("/tmp/playlist_a".to_string())),
        )
        .await
        .unwrap();
    db.create_playlist("Playlist b".to_string(), vec![], None)
        .await
        .unwrap();

    all_playlists = db.get_all_playlists().await.unwrap();
    assert_eq!(
        all_playlists
            .into_iter()
            .map(|playlist| playlist.name)
            .collect::<Vec<String>>(),
        vec!["Playlist A".to_string(), "Playlist b".to_string()]
    );

    // Test tracks update
    db.set_playlist_tracks(
        &playlist_a.id,
        vec![sample_track_3().id, sample_track_2().id],
    )
    .await
    .unwrap();
    let mut playlist = db.get_playlist(&playlist_a.id).await.unwrap();
    assert!(playlist.is_some());
    assert_eq!(
        playlist.unwrap().tracks,
        vec!["3".to_string(), "2".to_string()]
    );

    // Test rename
    db.rename_playlist(&playlist_a.id, "My Playlist".to_string())
        .await
        .unwrap();
    playlist = db.get_playlist(&playlist_a.id).await.unwrap();
    assert!(playlist.is_some());
    assert_eq!(playlist.unwrap().name, "My Playlist".to_string());

    // Test deletion
    db.delete_playlist(&playlist_a.id).await.unwrap();
    all_playlists = db.get_all_playlists().await.unwrap();
    assert_eq!(
        all_playlists
            .into_iter()
            .map(|playlist| playlist.name)
            .collect::<Vec<String>>(),
        vec!["Playlist b".to_string()]
    );
}

#[tokio::test]
async fn test_favourites_cache_and_session_db() {
    let db = get_test_db().await;

    // Favourite tracks toggle round-trip
    assert!(db.get_favourite_tracks().await.unwrap().is_empty());
    assert!(db.toggle_favourite_track("track-1").await.unwrap());
    let fav_tracks = db.get_favourite_tracks().await.unwrap();
    assert_eq!(fav_tracks.len(), 1);
    assert_eq!(fav_tracks[0].track_id, "track-1");
    assert!(!db.toggle_favourite_track("track-1").await.unwrap());
    assert!(db.get_favourite_tracks().await.unwrap().is_empty());

    // Favourite artists + mark_artist_cached
    assert!(db.toggle_favourite_artist("AZALEA").await.unwrap());
    db.mark_artist_cached("AZALEA").await.unwrap();
    let fav_artists = db.get_favourite_artists().await.unwrap();
    assert_eq!(fav_artists.len(), 1);
    assert_eq!(fav_artists[0].artist_name, "AZALEA");
    assert!(fav_artists[0].cached_at.is_some());
    assert!(!db.toggle_favourite_artist("AZALEA").await.unwrap());

    // App cache batch upsert / read / clear
    db.upsert_app_cache_batch(vec![
        AppCacheEntryInput {
            cache_key: "palette:cover1".to_string(),
            kind: "palette".to_string(),
            value_json: "{\"seed\":\"#ff69b4\"}".to_string(),
        },
        AppCacheEntryInput {
            cache_key: "font:Printemps".to_string(),
            kind: "font".to_string(),
            value_json: "{\"rond\":100}".to_string(),
        },
    ])
    .await
    .unwrap();
    let cached = db.get_app_cache().await.unwrap();
    assert_eq!(cached.len(), 2);
    db.clear_app_cache().await.unwrap();
    assert!(db.get_app_cache().await.unwrap().is_empty());

    // Playback session save & restore
    assert!(db.get_playback_session().await.unwrap().is_none());
    db.save_playback_session(PlaybackSessionInput {
        track_id: Some("track-42".to_string()),
        queue_ids: Some(vec!["track-41".to_string(), "track-42".to_string()]),
        queue_cursor: Some(1),
        position_secs: 123.5,
        palette_hex: Some("#00aeef".to_string()),
    })
    .await
    .unwrap();
    let session = db.get_playback_session().await.unwrap().unwrap();
    assert_eq!(session.track_id.as_deref(), Some("track-42"));
    assert_eq!(session.queue_ids, vec!["track-41", "track-42"]);
    assert_eq!(session.queue_cursor, Some(1));
    assert!((session.position_secs - 123.5).abs() < f64::EPSILON);
    assert_eq!(session.palette_hex.as_deref(), Some("#00aeef"));

    // Updating position without queue_ids preserves existing queue_ids_json
    db.save_playback_session(PlaybackSessionInput {
        track_id: Some("track-42".to_string()),
        queue_ids: None,
        queue_cursor: Some(1),
        position_secs: 150.0,
        palette_hex: Some("#00aeef".to_string()),
    })
    .await
    .unwrap();
    let updated_session = db.get_playback_session().await.unwrap().unwrap();
    assert_eq!(updated_session.queue_ids, vec!["track-41", "track-42"]);
    assert!((updated_session.position_secs - 150.0).abs() < f64::EPSILON);

    // Cover track index & art meta round-trip (including negative cache)
    db.upsert_cover_track_index(&CoverTrackIndexRow {
        track_path: "/music/a.flac".to_string(),
        file_size: 1024,
        mtime: 999,
        art_hash: Some("deadbeef".to_string()),
        raw_ext: Some("jpg".to_string()),
    })
    .await
    .unwrap();
    db.upsert_cover_track_index(&CoverTrackIndexRow {
        track_path: "/music/no_cover.mp3".to_string(),
        file_size: 512,
        mtime: 888,
        art_hash: None,
        raw_ext: None,
    })
    .await
    .unwrap();
    db.upsert_cover_art_meta(&CoverArtMetaRow {
        art_hash: "deadbeef".to_string(),
        width: Some(1200),
        height: Some(1200),
        seed_hex: Some("#336699".to_string()),
    })
    .await
    .unwrap();

    let hit = db
        .get_cover_track_index("/music/a.flac")
        .await
        .unwrap()
        .unwrap();
    assert_eq!(hit.art_hash.as_deref(), Some("deadbeef"));
    let neg = db
        .get_cover_track_index("/music/no_cover.mp3")
        .await
        .unwrap()
        .unwrap();
    assert!(neg.art_hash.is_none());
    let meta = db.get_cover_art_meta("deadbeef").await.unwrap().unwrap();
    assert_eq!(meta.seed_hex.as_deref(), Some("#336699"));
}
