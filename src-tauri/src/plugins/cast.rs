use tauri::State;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Runtime, generate_handler};

use crate::libs::cast::{
    CastPackSummary, ConnectionGraphData, MusicBrainzArtistDna, PackImportSummary,
    ResolvedTrackCast, SongDnaCatalog, UnitFontProfile, compile_pack_into_db,
    delete_pack as db_delete_pack, get_connection_graph,
    get_song_dna_catalog as db_get_song_dna_catalog, list_packs as db_list_packs,
    list_unit_font_profiles as db_list_unit_font_profiles, reset_user_override, resolve_musicbrainz_artist as db_resolve_mb_artist,
    resolve_track_cast, save_user_override, set_track_offset,
};
use crate::libs::error::AnyResult;
use crate::plugins::db::DBState;

#[tauri::command]
async fn import_pack(
    db_state: State<'_, DBState>,
    pack_json: String,
    pack_priority: Option<i32>,
) -> AnyResult<PackImportSummary> {
    let mut conn = db_state.pool().acquire().await?;
    compile_pack_into_db(&mut conn, &pack_json, pack_priority).await
}

#[tauri::command]
async fn list_packs(db_state: State<'_, DBState>) -> AnyResult<Vec<CastPackSummary>> {
    let mut conn = db_state.pool().acquire().await?;
    db_list_packs(&mut conn).await
}

#[tauri::command]
async fn resolve_track(
    db_state: State<'_, DBState>,
    track_id: String,
) -> AnyResult<ResolvedTrackCast> {
    let db = db_state.db();
    resolve_track_cast(&db, &track_id).await
}

#[tauri::command]
async fn save_override(
    db_state: State<'_, DBState>,
    track_id: String,
    user_cast_json: String,
) -> AnyResult<ResolvedTrackCast> {
    let db = db_state.db();
    save_user_override(&db, &track_id, &user_cast_json).await
}

#[tauri::command]
async fn reset_override(
    db_state: State<'_, DBState>,
    track_id: String,
) -> AnyResult<ResolvedTrackCast> {
    let db = db_state.db();
    reset_user_override(&db, &track_id).await
}

#[tauri::command]
async fn set_offset(
    db_state: State<'_, DBState>,
    track_id: String,
    offset_ms: i32,
) -> AnyResult<ResolvedTrackCast> {
    let db = db_state.db();
    set_track_offset(&db, &track_id, offset_ms).await
}

#[tauri::command]
async fn get_graph(db_state: State<'_, DBState>) -> AnyResult<ConnectionGraphData> {
    let mut conn = db_state.pool().acquire().await?;
    get_connection_graph(&mut conn).await
}

#[tauri::command]
async fn list_unit_font_profiles(
    db_state: State<'_, DBState>,
) -> AnyResult<Vec<UnitFontProfile>> {
    let mut conn = db_state.pool().acquire().await?;
    db_list_unit_font_profiles(&mut conn).await
}

#[tauri::command]
async fn delete_pack(db_state: State<'_, DBState>, pack_id: String) -> AnyResult<()> {
    let mut conn = db_state.pool().acquire().await?;
    db_delete_pack(&mut conn, &pack_id).await
}

#[tauri::command]
async fn get_song_dna_catalog(db_state: State<'_, DBState>) -> AnyResult<SongDnaCatalog> {
    let mut conn = db_state.pool().acquire().await?;
    db_get_song_dna_catalog(&mut conn).await
}

#[tauri::command]
async fn resolve_musicbrainz_artist(
    db_state: State<'_, DBState>,
    artist_name: String,
    allow_network: Option<bool>,
) -> AnyResult<Option<MusicBrainzArtistDna>> {
    db_resolve_mb_artist(db_state.pool(), &artist_name, allow_network.unwrap_or(true)).await
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::<R>::new("cast")
        .invoke_handler(generate_handler![
            import_pack,
            list_packs,
            resolve_track,
            save_override,
            reset_override,
            set_offset,
            get_graph,
            list_unit_font_profiles,
            delete_pack,
            get_song_dna_catalog,
            resolve_musicbrainz_artist,
        ])
        .build()
}
