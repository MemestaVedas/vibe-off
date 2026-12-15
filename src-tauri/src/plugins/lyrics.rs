use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime, State};

use crate::libs::error::AnyResult;
use crate::libs::lyrics::{
    LyricsCacheStats, LyricsCandidate, LyricsRuntimeState, MetadataRomajiEnrichResult,
    ResolvedLyrics, RomajiResult, TranslationResult, clear_lyrics_cache as db_clear_lyrics_cache,
    enrich_library_metadata_romaji, get_lyrics_cache_stats as db_get_lyrics_cache_stats,
    get_or_fetch_romaji, get_or_fetch_translation, resolve_lyrics_for_track,
    save_user_lyrics_override, save_user_romaji as db_save_user_romaji,
    search_candidates_for_track,
};
use crate::plugins::config::ConfigManager;
use crate::plugins::db::DBState;

#[tauri::command]
async fn resolve_lyrics(
    db_state: State<'_, DBState>,
    config_manager: State<'_, ConfigManager>,
    runtime_state: State<'_, LyricsRuntimeState>,
    track_id: String,
    allow_network: Option<bool>,
) -> AnyResult<Option<ResolvedLyrics>> {
    let db = db_state.db();
    let Some(track) = db.get_track(&track_id).await? else {
        return Ok(None);
    };
    let config = config_manager.get()?;
    resolve_lyrics_for_track(
        &db,
        &config,
        &runtime_state,
        &track,
        allow_network.unwrap_or(true),
    )
    .await
}

#[tauri::command]
async fn search_lyrics_candidates(
    config_manager: State<'_, ConfigManager>,
    runtime_state: State<'_, LyricsRuntimeState>,
    title: String,
    artist: String,
    album: Option<String>,
    duration_secs: Option<f64>,
) -> AnyResult<Vec<LyricsCandidate>> {
    let config = config_manager.get()?;
    search_candidates_for_track(
        &config,
        &runtime_state,
        &title,
        &artist,
        album.as_deref().unwrap_or(""),
        duration_secs.unwrap_or(0.0),
    )
    .await
}

#[tauri::command]
async fn save_user_lyrics(
    db_state: State<'_, DBState>,
    track_id: String,
    text: String,
) -> AnyResult<ResolvedLyrics> {
    let db = db_state.db();
    save_user_lyrics_override(&db, &track_id, &text).await
}

#[tauri::command]
async fn get_romaji(
    db_state: State<'_, DBState>,
    config_manager: State<'_, ConfigManager>,
    content_hash: String,
    lines: Vec<String>,
    allow_network: Option<bool>,
) -> AnyResult<Option<RomajiResult>> {
    let db = db_state.db();
    let config = config_manager.get()?;
    get_or_fetch_romaji(
        &db,
        &config,
        &content_hash,
        &lines,
        allow_network.unwrap_or(true),
    )
    .await
}

#[tauri::command]
async fn save_user_romaji(
    db_state: State<'_, DBState>,
    content_hash: String,
    lines: Vec<String>,
) -> AnyResult<RomajiResult> {
    let db = db_state.db();
    db_save_user_romaji(&db, &content_hash, &lines).await
}

#[tauri::command]
async fn get_translation(
    db_state: State<'_, DBState>,
    config_manager: State<'_, ConfigManager>,
    content_hash: String,
    original_lines: Vec<String>,
    target_lang: Option<String>,
    allow_network: Option<bool>,
) -> AnyResult<Option<TranslationResult>> {
    let db = db_state.db();
    let config = config_manager.get()?;
    get_or_fetch_translation(
        &db,
        &config,
        &content_hash,
        &original_lines,
        target_lang.as_deref(),
        allow_network.unwrap_or(true),
    )
    .await
}

#[tauri::command]
async fn get_lyrics_cache_stats(db_state: State<'_, DBState>) -> AnyResult<LyricsCacheStats> {
    db_get_lyrics_cache_stats(db_state.pool()).await
}

#[tauri::command]
async fn clear_lyrics_cache(db_state: State<'_, DBState>) -> AnyResult<()> {
    db_clear_lyrics_cache(db_state.pool()).await
}

#[tauri::command]
fn get_disabled_providers(runtime_state: State<'_, LyricsRuntimeState>) -> Vec<String> {
    runtime_state.list_disabled()
}

#[tauri::command]
fn reset_disabled_providers(runtime_state: State<'_, LyricsRuntimeState>) {
    runtime_state.reset();
}

#[tauri::command]
async fn enrich_metadata_romaji(
    db_state: State<'_, DBState>,
    config_manager: State<'_, ConfigManager>,
    allow_network: Option<bool>,
    max_unique: Option<u32>,
) -> AnyResult<MetadataRomajiEnrichResult> {
    let db = db_state.db();
    let config = config_manager.get()?;
    enrich_library_metadata_romaji(
        &db,
        &config,
        allow_network.unwrap_or(true),
        max_unique.unwrap_or(240) as usize,
    )
    .await
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::<R>::new("lyrics")
        .invoke_handler(tauri::generate_handler![
            resolve_lyrics,
            search_lyrics_candidates,
            save_user_lyrics,
            get_romaji,
            save_user_romaji,
            get_translation,
            get_lyrics_cache_stats,
            clear_lyrics_cache,
            get_disabled_providers,
            reset_disabled_providers,
            enrich_metadata_romaji,
        ])
        .setup(|app_handle, _api| {
            app_handle.manage(LyricsRuntimeState::default());
            Ok(())
        })
        .build()
}
