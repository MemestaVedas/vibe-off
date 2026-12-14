use tauri::State;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Runtime, generate_handler};

use crate::libs::cast::{
    CastPackSummary, ConnectionGraphData, PackImportSummary, ResolvedTrackCast, UnitFontProfile,
    compile_pack_into_db, get_connection_graph, list_packs as db_list_packs,
    list_unit_font_profiles as db_list_unit_font_profiles, reset_user_override, resolve_track_cast,
    save_user_override, set_track_offset,
};
use crate::libs::error::AnyResult;
use crate::plugins::db::DBState;

#[tauri::command]
async fn import_pack(
    db_state: State<'_, DBState>,
    pack_json: String,
    pack_priority: Option<i32>,
) -> AnyResult<PackImportSummary> {
    let mut db = db_state.get_lock().await;
    compile_pack_into_db(&mut db.connection, &pack_json, pack_priority).await
}

#[tauri::command]
async fn list_packs(db_state: State<'_, DBState>) -> AnyResult<Vec<CastPackSummary>> {
    let mut db = db_state.get_lock().await;
    db_list_packs(&mut db.connection).await
}

#[tauri::command]
async fn resolve_track(
    db_state: State<'_, DBState>,
    track_id: String,
) -> AnyResult<ResolvedTrackCast> {
    let mut db = db_state.get_lock().await;
    resolve_track_cast(&mut db, &track_id).await
}

#[tauri::command]
async fn save_override(
    db_state: State<'_, DBState>,
    track_id: String,
    user_cast_json: String,
) -> AnyResult<ResolvedTrackCast> {
    let mut db = db_state.get_lock().await;
    save_user_override(&mut db, &track_id, &user_cast_json).await
}

#[tauri::command]
async fn reset_override(
    db_state: State<'_, DBState>,
    track_id: String,
) -> AnyResult<ResolvedTrackCast> {
    let mut db = db_state.get_lock().await;
    reset_user_override(&mut db, &track_id).await
}

#[tauri::command]
async fn set_offset(
    db_state: State<'_, DBState>,
    track_id: String,
    offset_ms: i32,
) -> AnyResult<ResolvedTrackCast> {
    let mut db = db_state.get_lock().await;
    set_track_offset(&mut db, &track_id, offset_ms).await
}

#[tauri::command]
async fn get_graph(db_state: State<'_, DBState>) -> AnyResult<ConnectionGraphData> {
    let mut db = db_state.get_lock().await;
    get_connection_graph(&mut db.connection).await
}

#[tauri::command]
async fn list_unit_font_profiles(
    db_state: State<'_, DBState>,
) -> AnyResult<Vec<UnitFontProfile>> {
    let mut db = db_state.get_lock().await;
    db_list_unit_font_profiles(&mut db.connection).await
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
        ])
        .build()
}
