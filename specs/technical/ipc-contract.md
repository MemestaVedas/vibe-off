# IPC Contract

Status: `active`

Rules for every command and event that crosses the Tauri boundary.

## Naming

- Command: `<domain>_<verb>`, for example `library_scan`, `stats_top_tracks`,
  `lyrics_fetch`.
- Event: PascalCase and in the past or the present, for example
  `LibraryScanProgress`, `PlaybackStart`.
- Bridge file: `src/lib/bridge-<domain>.ts`.
- TS type: generated. No hand-written duplicate.

## Command list by domain (target)

| Domain   | Commands                                                                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| library  | `library_scan`, `library_cancel_scan`, `library_add_folder`, `library_remove_folder`, `library_search`, `library_get_tracks`                                                                      |
| track    | `track_update`, `track_get_lyrics`, `track_set_rating`, `track_set_favourite`                                                                                                                     |
| playlist | `playlist_create`, `playlist_rename`, `playlist_delete`, `playlist_add_tracks`, `playlist_import_m3u`, `playlist_export_m3u`                                                                      |
| smart    | `smart_list_save`, `smart_list_preview`, `smart_list_delete`                                                                                                                                      |
| audio    | `audio_get_devices`, `audio_set_device`, `audio_set_eq`, `audio_get_gain`, `audio_scan_gain`                                                                                                      |
| cover    | `cover_get_palette`, `cover_refresh`                                                                                                                                                              |
| stats    | `stats_overview`, `stats_history`, `stats_clear`                                                                                                                                                  |
| lyrics   | `lyrics_lookup`, `lyrics_save`                                                                                                                                                                    |
| backup   | `backup_create`, `backup_restore`, `backup_list`                                                                                                                                                  |
| shell    | `window_minimise`, `window_maximise_restore`, `window_close`, `window_open_mini`, `app_popup_menu`, `sleep_timer_set`                                                                             |
| cast     | `cast_get_roster`, `cast_save_member`, `cast_save_ensemble`, `cast_get_timeline`, `cast_save_timeline`, `cast_import_sidecar`, `cast_export_sidecar`, `cast_analyze_track`, `cast_cancel_analyze` |

## Rules

1. A command returns `Result<T, String>`. Errors are already readable.
2. Large reads are paged: `limit` and `offset`, default 100.
3. A command that takes longer than 100 ms returns at once and reports through
   events (`job_id` in the payload).
4. Every new command is added to `build.rs` and allowed in
   `capabilities/main.json` in the same change.
5. A struct that crosses the boundary derives the ts-rs export. Run
   `vp run gen:types`.
6. No command takes a raw SQL string.
7. Validate every path in Rust. Never trust a path from the webview.
8. The capability file gets the narrowest permission that works. No wildcard.

## Event payloads

- `LibraryScanProgress`: `{ current, total, path }`
- `PlaybackStart`: `{ track_id }`
- `Toast`: `{ kind: 'info'|'success'|'error', message }`
- `JobProgress`: `{ job_id, done, total }`

## Checklist for a boundary change

- [ ] Plugin function and registration
- [ ] `build.rs`
- [ ] `capabilities/main.json`
- [ ] bridge helper with a typed return
- [ ] `vp run gen:types` if a struct changed
- [ ] `cargo test` in `src-tauri`
- [ ] `vp check`
