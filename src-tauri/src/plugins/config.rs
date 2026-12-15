/**
 * Module in charge of persisting and returning the config to/from the filesystem
 */
use home_config::HomeConfig;
use log::info;
use serde::{Deserialize, Serialize};
use std::fmt::Display;
use std::{path::PathBuf, sync::RwLock};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime, State};
use ts_rs::TS;

use crate::libs::error::{AnyResult, MuseeksError};

#[derive(Serialize, Deserialize, Debug, Clone, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub enum Repeat {
    All,
    One,
    None,
}

#[derive(Serialize, Deserialize, Debug, Clone, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub enum SortBy {
    Artist,
    Album,
    Title,
    Duration,
    Genre,
}

#[derive(Serialize, Deserialize, Debug, Clone, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub enum SortOrder {
    Asc,
    Dsc,
}

#[derive(Serialize, Deserialize, Debug, Clone, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub enum DefaultView {
    Library,
    Artists,
    Playlists,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq, Default, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
#[serde(rename_all = "snake_case")]
pub enum MetadataDisplayMode {
    Original,
    Romaji,
    #[default]
    OriginalRomaji,
}

#[derive(Serialize, Deserialize, Debug, Clone, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
#[serde(rename_all = "lowercase")]
pub enum TrackViewDensity {
    Normal,
    Compact,
}

fn default_true() -> bool {
    true
}

fn default_zoom() -> f32 {
    1.0
}

fn default_provider_order() -> Vec<String> {
    vec![
        "lrclib".to_string(),
        "netease".to_string(),
        "fandom".to_string(),
    ]
}

fn default_disabled_providers() -> Vec<String> {
    vec!["fandom".to_string()]
}

fn default_lyrics_timeout_ms() -> u32 {
    4000
}

fn default_lyrics_cache_max_mb() -> u32 {
    100
}

fn default_lyrics_display_mode() -> String {
    "original".to_string()
}

fn default_translation_target_lang() -> String {
    "en".to_string()
}

#[derive(Serialize, Deserialize, Debug, Clone, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
#[serde(default)]
pub struct Config {
    pub language: String,
    pub theme: String,
    pub ui_accent_color: Option<String>,
    pub audio_volume: f32,
    pub audio_playback_rate: Option<f32>,
    pub audio_follow_playing_track: bool,
    pub audio_muted: bool,
    pub audio_shuffle: bool,
    pub audio_repeat: Repeat,
    pub default_view: DefaultView,
    pub library_sort_by: SortBy,
    pub library_sort_order: SortOrder,
    pub library_folders: Vec<PathBuf>,
    pub library_autorefresh: bool,
    pub sleepblocker: bool,
    pub auto_update_checker: bool,
    pub notifications: bool,
    pub track_view_density: TrackViewDensity,
    #[serde(default)]
    pub menu_bar_visible: bool,
    #[serde(default = "default_true")]
    pub quick_search_mic_enabled: bool,
    #[serde(default)]
    pub quick_search_hint_seen: bool,
    pub ui_smooth_scrolling: bool,
    #[serde(default = "default_true")]
    pub ui_remember_position: bool,
    #[serde(default = "default_zoom")]
    pub ui_zoom: f32,
    #[serde(default = "default_true")]
    pub ui_cover_upscaling: bool,
    #[serde(default)]
    pub queue_exclude_off_vocal: bool,
    #[serde(default)]
    pub ui_reduced_motion: bool,
    #[serde(default = "default_true")]
    pub lyrics_network_enabled: bool,
    #[serde(default = "default_provider_order")]
    pub lyrics_provider_order: Vec<String>,
    #[serde(default = "default_disabled_providers")]
    pub lyrics_disabled_providers: Vec<String>,
    #[serde(default = "default_lyrics_timeout_ms")]
    pub lyrics_timeout_ms: u32,
    #[serde(default = "default_true")]
    pub lyrics_cache_lyrics: bool,
    #[serde(default = "default_true")]
    pub lyrics_cache_romaji: bool,
    #[serde(default = "default_true")]
    pub lyrics_cache_translation: bool,
    #[serde(default = "default_lyrics_cache_max_mb")]
    pub lyrics_cache_max_mb: u32,
    #[serde(default = "default_lyrics_display_mode")]
    pub lyrics_display_mode: String,
    #[serde(default = "default_translation_target_lang")]
    pub translation_target_lang: String,
    #[serde(default)]
    pub translation_google_api_key: Option<String>,
    #[serde(default)]
    pub translation_custom_endpoint: Option<String>,
    #[serde(default)]
    pub romaji_endpoint: Option<String>,
    #[serde(default = "default_true")]
    pub song_dna_musicbrainz_enabled: bool,
    #[serde(default)]
    pub metadata_display_mode: MetadataDisplayMode,
}

pub const SYSTEM_THEME: &str = "__system";

impl Default for Config {
    fn default() -> Self {
        Config {
            language: "en".to_owned(),
            theme: SYSTEM_THEME.to_owned(),
            ui_accent_color: None,
            audio_volume: 1.0,
            audio_playback_rate: Some(1.0),
            audio_follow_playing_track: false,
            audio_muted: false,
            audio_shuffle: false,
            audio_repeat: Repeat::None,
            default_view: DefaultView::Library,
            library_sort_by: SortBy::Artist,
            library_sort_order: SortOrder::Asc,
            library_folders: vec![],
            library_autorefresh: false,
            sleepblocker: false,
            auto_update_checker: true,
            notifications: false,
            track_view_density: TrackViewDensity::Normal,
            menu_bar_visible: false,
            quick_search_mic_enabled: true,
            quick_search_hint_seen: false,
            ui_smooth_scrolling: true,
            ui_remember_position: true,
            ui_zoom: 1.0,
            ui_cover_upscaling: true,
            queue_exclude_off_vocal: false,
            ui_reduced_motion: false,
            lyrics_network_enabled: true,
            lyrics_provider_order: default_provider_order(),
            lyrics_disabled_providers: default_disabled_providers(),
            lyrics_timeout_ms: default_lyrics_timeout_ms(),
            lyrics_cache_lyrics: true,
            lyrics_cache_romaji: true,
            lyrics_cache_translation: true,
            lyrics_cache_max_mb: default_lyrics_cache_max_mb(),
            lyrics_display_mode: default_lyrics_display_mode(),
            translation_target_lang: default_translation_target_lang(),
            translation_google_api_key: None,
            translation_custom_endpoint: None,
            romaji_endpoint: None,
            song_dna_musicbrainz_enabled: true,
            metadata_display_mode: MetadataDisplayMode::OriginalRomaji,
        }
    }
}

#[derive(Debug)]
pub struct ConfigManager {
    manager: HomeConfig,
    pub data: RwLock<Config>,
}

impl ConfigManager {
    pub fn new(manager: HomeConfig, config: Config) -> Self {
        Self {
            manager,
            data: RwLock::new(config),
        }
    }
}

fn config_err<T: Display>(err: T) -> MuseeksError {
    MuseeksError::Config(format!("{}", err))
}

impl ConfigManager {
    pub fn get(&self) -> AnyResult<Config> {
        let lock = self.data.read().map_err(config_err)?;
        Ok(lock.clone())
    }

    pub fn update(&self, config: Config) -> AnyResult<()> {
        let mut writer = self.data.write().map_err(config_err)?;
        *writer = config;
        std::mem::drop(writer);
        self.save()
    }

    pub fn set_sleepblocker(&self, sleepblocker: bool) -> AnyResult<()> {
        let mut writer = self.data.write().map_err(config_err)?;
        writer.sleepblocker = sleepblocker;
        std::mem::drop(writer);
        self.save()
    }

    pub fn set_menu_bar_visible(&self, visible: bool) -> AnyResult<()> {
        let mut writer = self.data.write().map_err(config_err)?;
        writer.menu_bar_visible = visible;
        std::mem::drop(writer);
        self.save()
    }

    pub fn set_default_view(&self, default_view: DefaultView) -> AnyResult<()> {
        let mut writer = self.data.write().map_err(config_err)?;
        writer.default_view = default_view;
        std::mem::drop(writer);
        self.save()
    }

    fn save(&self) -> AnyResult<()> {
        let config = self.data.read().map_err(config_err)?;
        self.manager.save_toml(config.clone()).unwrap();
        info!("Config updated");
        Ok(())
    }
}

/**
 * Get the app configuration/storage directory
 */
#[tauri::command]
pub fn get_storage_dir() -> PathBuf {
    // TODO: Replace with PathResolver::app_config_dir() + app identifier, somehow
    let path = dirs::config_dir().expect("Get config dir");
    path.join("museeks")
}

/**
 * Get the app-local cache directory (never inside user music folders)
 */
#[tauri::command]
pub fn get_cache_dir() -> PathBuf {
    let dir = get_storage_dir().join("cache");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

#[tauri::command]
pub fn get_config(config_manager: State<ConfigManager>) -> AnyResult<Config> {
    config_manager.get()
}

#[tauri::command]
pub fn set_config(config_manager: State<ConfigManager>, config: Config) -> AnyResult<()> {
    config_manager.update(config)
}

pub fn init<R: Runtime>(config: ConfigManager) -> TauriPlugin<R> {
    // We need to inject the initial state of the config to the window object of
    // our webview, because some of our front-end modules are instantiated at
    // parsing time and require data that would otherwise only load-able asynchronously
    let initial_config_script = format!(
        r#"
            window.__MUSEEKS_INITIAL_CONFIG = {};
        "#,
        serde_json::to_string(&config.get().unwrap()).unwrap()
    );

    Builder::<R>::new("config")
        .invoke_handler(tauri::generate_handler![
            get_storage_dir,
            get_cache_dir,
            get_config,
            set_config,
        ])
        .js_init_script(initial_config_script)
        .setup(|app_handle, _api| {
            app_handle.manage(config);
            Ok(())
        })
        .build()
}
