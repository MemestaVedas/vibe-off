use log::{info, warn};
use rayon::iter::{IntoParallelRefIterator, ParallelIterator};
use serde::{Deserialize, Serialize};
use sqlx::sqlite::{SqliteAutoVacuum, SqliteConnectOptions, SqliteJournalMode};
use sqlx::{Connection, SqliteConnection};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use tauri::Emitter;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime, State};
use tauri_plugin_dialog::{DialogExt, FilePath};
use tokio::sync::{Mutex, MutexGuard};
use ts_rs::TS;

use crate::libs::database::{
    AppCacheEntry, AppCacheEntryInput, DB, FavouriteArtist, FavouriteTrack, PlaybackSession,
    PlaybackSessionInput, SUPPORTED_PLAYLISTS_EXTENSIONS, SUPPORTED_TRACKS_EXTENSIONS,
};
use crate::libs::error::{AnyResult, MuseeksError, handle_fatal_error};
use crate::libs::events::IPCEvent;
use crate::libs::playlist::Playlist;
use crate::libs::track::{
    Track, TrackGroup, TrackLyrics, get_track_from_file, get_track_id_for_path,
    resolve_track_lyrics,
};
use crate::libs::utils::{TimeLogger, scan_dirs};

use super::config::get_storage_dir;

// Connection is mutable, so we must wrap the state in a mutex to make sure there
// are no concurrency issues
pub struct DBState(Mutex<DB>);

impl DBState {
    pub async fn get_lock(&self) -> MutexGuard<'_, DB> {
        self.0.lock().await
    }
}

pub struct ScanCancelState(Arc<AtomicBool>);

/**
 * Database setup
 */
async fn setup() -> AnyResult<DB> {
    let database_path = get_storage_dir().join("museeks.db");

    info!("Opening connection to database: {:?}", database_path);

    let options = SqliteConnectOptions::new()
        .filename(&database_path)
        .create_if_missing(true)
        .optimize_on_close(true, None)
        .auto_vacuum(SqliteAutoVacuum::Incremental)
        .journal_mode(SqliteJournalMode::Wal);

    let mut connection = SqliteConnection::connect_with(&options).await?;

    // Clear Journal
    sqlx::query("PRAGMA  wal_checkpoint(TRUNCATE)")
        .execute(&mut connection)
        .await?;

    info!("Run possible migrations");

    sqlx::migrate!("src/migrations")
        .run_direct(&mut connection)
        .await?;

    Ok(DB { connection })
}

/**
 * Scan progress
 */
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct ScanProgress {
    current: usize,
    total: usize,
}

#[derive(Default, Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct ScanResult {
    track_count: usize,
    track_failures: usize,
    playlist_count: usize,
    playlist_failures: usize,
}

// ----------------------------------------------------------------------------
// Commands
// ----------------------------------------------------------------------------

/**
 * Scan the selected folders, extract all ID3 tags from it, and update the DB
 * accordingly.
 * TODO: move that to libs/database
 */
#[tauri::command]
async fn scan_library<R: Runtime>(
    window: tauri::Window<R>,
    db_state: State<'_, DBState>,
    cancel_state: State<'_, ScanCancelState>,
    import_paths: Vec<PathBuf>,
    refresh: bool,
) -> AnyResult<ScanResult> {
    cancel_state.0.store(false, Ordering::SeqCst);
    let cancel_flag = Arc::clone(&cancel_state.0);
    let mut db = db_state.get_lock().await;

    let webview_window = window.get_webview_window("main").unwrap();

    info!("Importing paths to library:");
    for path in &import_paths {
        info!("  - {:?}", path)
    }

    let mut scan_result = ScanResult::default();

    // Scan all directories for valid files to be scanned and imported
    let mut track_paths = scan_dirs(&import_paths, &SUPPORTED_TRACKS_EXTENSIONS);
    let scanned_paths_count = track_paths.len();

    // Remove files that are already in the DB (speedup scan + prevent duplicate errors)
    if !refresh {
        let existing_paths = db
            .get_all_track_paths()
            .await?
            .into_iter()
            .map(PathBuf::from)
            .collect::<HashSet<_>>();

        info!(
            "Skipping {} files that are already in the library",
            existing_paths.len()
        );
        track_paths.retain(|path| !existing_paths.contains(path));
    }

    info!("Found {} files to import", track_paths.len());
    info!(
        "{} tracks already imported (they will be skipped)",
        scanned_paths_count - track_paths.len()
    );

    // Setup progress tracking for the UI
    let progress = Arc::new(AtomicUsize::new(1));
    let total = track_paths.len();

    webview_window
        .emit(
            IPCEvent::LibraryScanProgress.as_ref(),
            ScanProgress { current: 0, total },
        )
        .unwrap();

    // Let's get all tracks ID3
    info!("Importing ID3 tags from {} files", total);
    let scan_logger = TimeLogger::new("Scanned all id3 tags".into());

    let tracks = track_paths
        .par_iter()
        .map(|path| -> AnyResult<Track> {
            if cancel_flag.load(Ordering::Relaxed) {
                return Err(MuseeksError::LibraryScanCancelled);
            }

            let p_current = progress.fetch_add(1, Ordering::SeqCst);

            if p_current.is_multiple_of(200) || p_current == total {
                info!("Processing tracks {:?}/{:?}", p_current, total);
                webview_window
                    .emit(
                        IPCEvent::LibraryScanProgress.as_ref(),
                        ScanProgress {
                            current: p_current,
                            total,
                        },
                    )
                    .unwrap();
            }

            get_track_from_file(path)
        })
        .filter_map(Result::ok)
        .collect::<Vec<Track>>();

    let was_cancelled = cancel_flag.load(Ordering::Relaxed);
    let track_failures = if was_cancelled {
        0
    } else {
        track_paths.len() - tracks.len()
    };
    scan_result.track_count = tracks.len();
    scan_result.track_failures = track_failures;
    info!("{} tracks successfully scanned", tracks.len());
    info!("{} tracks failed to be scanned", track_failures);

    scan_logger.complete();

    // Insert all tracks in the DB, we'are kind of assuming it cannot fail
    // (regarding scan progress information), but it technically could.
    let db_insert_logger: TimeLogger = TimeLogger::new("Inserted tracks".into());

    if refresh {
        db.update_tracks(tracks).await?;
    } else {
        db.insert_tracks(tracks).await?;
    }

    db_insert_logger.complete();

    if was_cancelled {
        info!("Library scan cancelled by user; partial results preserved");
        return Ok(scan_result);
    }

    // Now that all tracks are inserted, let's scan for playlists, and import them
    let mut playlist_paths = scan_dirs(&import_paths, &SUPPORTED_PLAYLISTS_EXTENSIONS);

    // Ignore playlists that are already in the DB (speedup scan + prevent duplicate errors)
    let existing_playlists_paths = db
        .get_all_playlists()
        .await?
        .iter()
        .filter_map(move |playlist| playlist.import_path.to_owned())
        .map(PathBuf::from)
        .collect::<HashSet<_>>();

    playlist_paths.retain(|path| !existing_playlists_paths.contains(path));

    info!("Found {} playlist(s) to import", playlist_paths.len());

    // Start scanning the content of the playlists and adding them to the DB
    for playlist_path in playlist_paths {
        let res = {
            let mut reader = m3u::Reader::open(&playlist_path).unwrap();
            let playlist_dir_path = playlist_path.parent().unwrap();

            let track_paths: Vec<PathBuf> = reader
                .entries()
                .filter_map(|entry| {
                    let Ok(entry) = entry else {
                        return None;
                    };

                    match entry {
                        m3u::Entry::Path(path) => Some(playlist_dir_path.join(path)),
                        _ => None, // We don't support (yet?) URLs in playlists
                    }
                })
                .collect();

            // Ok, this is sketchy. To avoid having to create a TrackByPath DB View,
            // let's guess the ID of the track with UUID::v3
            let track_ids = track_paths
                .iter()
                .flat_map(get_track_id_for_path)
                .collect::<Vec<String>>();

            let playlist_name = playlist_path
                .file_stem()
                .unwrap()
                .to_str()
                .unwrap_or("unknown playlist")
                .to_owned();

            let tracks = db.get_tracks(&track_ids).await?;

            if tracks.len() != track_ids.len() {
                warn!(
                    "Playlist track mismatch ({} from playlist, {} from library)",
                    track_paths.len(),
                    tracks.len()
                );
            }

            info!(
                r#"Creating playlist "{}" ({} tracks)"#,
                &playlist_name,
                &track_ids.len()
            );

            db.create_playlist(playlist_name, track_ids, Some(playlist_path))
                .await?;
            Ok::<(), MuseeksError>(())
        };

        match res {
            Ok(_) => {
                scan_result.playlist_count += 1;
            }
            Err(err) => {
                warn!("Failed to import playlist: {}", err);
                scan_result.playlist_failures += 1;
            }
        }
    }

    // All good :]
    Ok(scan_result)
}

#[tauri::command]
async fn cancel_scan(cancel_state: State<'_, ScanCancelState>) -> AnyResult<()> {
    cancel_state.0.store(true, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
async fn get_all_tracks(db_state: State<'_, DBState>) -> AnyResult<Vec<Track>> {
    db_state.get_lock().await.get_all_tracks().await
}

#[tauri::command]
async fn get_tracks(db_state: State<'_, DBState>, ids: Vec<String>) -> AnyResult<Vec<Track>> {
    db_state.get_lock().await.get_tracks(&ids).await
}

#[tauri::command]
async fn search_tracks(
    db_state: State<'_, DBState>,
    query: String,
    limit: Option<u32>,
) -> AnyResult<Vec<Track>> {
    let limit = limit.unwrap_or(100).clamp(1, 500);
    db_state.get_lock().await.search_tracks(&query, limit).await
}

#[tauri::command]
async fn get_track(db_state: State<'_, DBState>, id: String) -> AnyResult<Option<Track>> {
    db_state.get_lock().await.get_track(&id).await
}

#[tauri::command]
async fn get_track_lyrics(
    db_state: State<'_, DBState>,
    track_id: String,
) -> AnyResult<Option<TrackLyrics>> {
    let track = db_state.get_lock().await.get_track(&track_id).await?;
    Ok(track.as_ref().and_then(resolve_track_lyrics))
}

#[tauri::command]
async fn update_track(db_state: State<'_, DBState>, track: Track) -> AnyResult<Track> {
    db_state.get_lock().await.update_track(track).await
}

#[tauri::command]
async fn remove_tracks(db_state: State<'_, DBState>, ids: Vec<String>) -> AnyResult<()> {
    db_state.get_lock().await.remove_tracks(&ids).await
}

#[tauri::command]
async fn get_artists(db_state: State<'_, DBState>) -> AnyResult<Vec<String>> {
    db_state.get_lock().await.get_artists().await
}

#[tauri::command]
async fn get_artist_tracks(
    db_state: State<'_, DBState>,
    artist: String,
) -> AnyResult<Vec<TrackGroup>> {
    db_state.get_lock().await.get_artist_tracks(artist).await
}

#[tauri::command]
async fn get_compilation_albums(db_state: State<'_, DBState>) -> AnyResult<Vec<TrackGroup>> {
    db_state.get_lock().await.get_compilation_albums().await
}

#[tauri::command]
async fn has_compilations(db_state: State<'_, DBState>) -> AnyResult<bool> {
    db_state.get_lock().await.has_compilations().await
}

#[tauri::command]
async fn get_all_playlists(db_state: State<'_, DBState>) -> AnyResult<Vec<Playlist>> {
    db_state.get_lock().await.get_all_playlists().await
}

#[tauri::command]
async fn get_playlist(db_state: State<'_, DBState>, id: String) -> AnyResult<Playlist> {
    match db_state.get_lock().await.get_playlist(&id).await {
        Ok(Some(playlist)) => Ok(playlist),
        Ok(None) => Err(MuseeksError::PlaylistNotFound),
        Err(err) => Err(err),
    }
}

#[tauri::command]
async fn create_playlist(
    db_state: State<'_, DBState>,
    name: String,
    ids: Vec<String>,
    import_path: Option<PathBuf>,
) -> AnyResult<Playlist> {
    db_state
        .get_lock()
        .await
        .create_playlist(name, ids, import_path)
        .await
}

#[tauri::command]
async fn rename_playlist(
    db_state: State<'_, DBState>,
    id: String,
    name: String,
) -> AnyResult<Playlist> {
    db_state.get_lock().await.rename_playlist(&id, name).await
}

#[tauri::command]
async fn set_playlist_tracks(
    db_state: State<'_, DBState>,
    id: String,
    tracks: Vec<String>,
) -> AnyResult<Playlist> {
    db_state
        .get_lock()
        .await
        .set_playlist_tracks(&id, tracks)
        .await
}

#[tauri::command]
async fn export_playlist<R: Runtime>(
    window: tauri::Window<R>,
    db_state: State<'_, DBState>,
    id: String,
) -> AnyResult<()> {
    let mut db = db_state.get_lock().await;

    let Some(playlist) = db.get_playlist(&id).await? else {
        return Ok(());
    };

    let tracks = db.get_tracks(&playlist.tracks).await?;

    window
        .dialog()
        .file()
        .add_filter("playlist", &SUPPORTED_PLAYLISTS_EXTENSIONS)
        .save_file(move |maybe_playlist_path| {
            let playlist_path = match maybe_playlist_path {
                // We don't support FilePath::Url
                Some(FilePath::Path(path)) => path,
                _ => return,
            };

            let playlist_dir_path = playlist_path.parent().unwrap();

            let playlist = tracks
                .iter()
                .map(|track| {
                    let relative_path =
                        pathdiff::diff_paths(&track.path, playlist_dir_path).unwrap();
                    m3u::path_entry(relative_path)
                })
                .collect::<Vec<m3u::Entry>>();

            let mut file = std::fs::File::create(playlist_path).unwrap();
            let mut writer = m3u::Writer::new(&mut file);
            for entry in &playlist {
                writer.write_entry(entry).unwrap();
            }
        });

    Ok(())
}

#[tauri::command]
async fn delete_playlist(db_state: State<'_, DBState>, id: String) -> AnyResult<()> {
    db_state.get_lock().await.delete_playlist(&id).await
}

#[tauri::command]
async fn get_favourite_tracks(db_state: State<'_, DBState>) -> AnyResult<Vec<FavouriteTrack>> {
    db_state.get_lock().await.get_favourite_tracks().await
}

#[tauri::command]
async fn toggle_favourite_track(
    db_state: State<'_, DBState>,
    track_id: String,
) -> AnyResult<bool> {
    db_state
        .get_lock()
        .await
        .toggle_favourite_track(&track_id)
        .await
}

#[tauri::command]
async fn get_favourite_artists(db_state: State<'_, DBState>) -> AnyResult<Vec<FavouriteArtist>> {
    db_state.get_lock().await.get_favourite_artists().await
}

#[tauri::command]
async fn toggle_favourite_artist(
    db_state: State<'_, DBState>,
    artist_name: String,
) -> AnyResult<bool> {
    db_state
        .get_lock()
        .await
        .toggle_favourite_artist(&artist_name)
        .await
}

#[tauri::command]
async fn mark_artist_cached(db_state: State<'_, DBState>, artist_name: String) -> AnyResult<()> {
    db_state
        .get_lock()
        .await
        .mark_artist_cached(&artist_name)
        .await
}

#[tauri::command]
async fn get_app_cache(db_state: State<'_, DBState>) -> AnyResult<Vec<AppCacheEntry>> {
    db_state.get_lock().await.get_app_cache().await
}

#[tauri::command]
async fn upsert_app_cache_batch(
    db_state: State<'_, DBState>,
    entries: Vec<AppCacheEntryInput>,
) -> AnyResult<()> {
    db_state
        .get_lock()
        .await
        .upsert_app_cache_batch(entries)
        .await
}

#[tauri::command]
async fn clear_app_cache(db_state: State<'_, DBState>) -> AnyResult<()> {
    db_state.get_lock().await.clear_app_cache().await
}

#[tauri::command]
async fn get_playback_session(db_state: State<'_, DBState>) -> AnyResult<Option<PlaybackSession>> {
    db_state.get_lock().await.get_playback_session().await
}

#[tauri::command]
async fn save_playback_session(
    db_state: State<'_, DBState>,
    session: PlaybackSessionInput,
) -> AnyResult<()> {
    db_state
        .get_lock()
        .await
        .save_playback_session(session)
        .await
}

#[tauri::command]
async fn reset(db_state: State<'_, DBState>) -> AnyResult<()> {
    info!("Resetting DB...");

    let mut db = db_state.get_lock().await;

    sqlx::query("DELETE FROM tracks;")
        .execute(&mut db.connection)
        .await?;
    sqlx::query("DELETE FROM playlists;")
        .execute(&mut db.connection)
        .await?;
    sqlx::query("VACUUM;").execute(&mut db.connection).await?;

    Ok(())
}

/**
 * Database plugin, exposing commands and state
 */
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::<R>::new("database")
        .invoke_handler(tauri::generate_handler![
            get_all_tracks,
            get_tracks,
            search_tracks,
            get_track,
            get_track_lyrics,
            remove_tracks,
            update_track,
            get_artists,
            get_artist_tracks,
            get_compilation_albums,
            has_compilations,
            get_all_playlists,
            get_playlist,
            create_playlist,
            rename_playlist,
            set_playlist_tracks,
            export_playlist,
            delete_playlist,
            get_favourite_tracks,
            toggle_favourite_track,
            get_favourite_artists,
            toggle_favourite_artist,
            mark_artist_cached,
            get_app_cache,
            upsert_app_cache_batch,
            clear_app_cache,
            get_playback_session,
            save_playback_session,
            reset,
            scan_library,
            cancel_scan,
        ])
        .setup(|app_handle, _api| {
            let app_handle = app_handle.clone();
            app_handle.manage(ScanCancelState(Arc::new(AtomicBool::new(false))));

            tauri::async_runtime::spawn(async move {
                let db = match setup().await {
                    Ok(db) => db,
                    Err(err) => {
                        handle_fatal_error(&app_handle, err);
                        return;
                    }
                };

                app_handle.manage(DBState(Mutex::new(db)));
            });

            Ok(())
        })
        .build()
}
