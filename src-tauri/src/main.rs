// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod libs;
mod plugins;

use libs::init::init;
use libs::utils::get_theme_from_name;
use log::{LevelFilter, info};
use plugins::config::{ConfigManager, get_storage_dir};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_log::fern::colors::ColoredLevelConfig;
use tauri_plugin_log::{Target, TargetKind};
use tauri_plugin_prevent_default::Flags;
use tauri_plugin_window_state::StateFlags;

/**
 * The beast
 */
fn main() {
    let config = match init() {
        Ok(config) => {
            println!("[init] Initialization successful");
            config
        }
        Err(e) => {
            println!("[init] Error during initialization: {}", e);
            std::process::exit(1);
        }
    };

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        // Logging must be setup first, otherwise the logs won't be captured
        // while setting up the other plugins.
        .plugin(
            tauri_plugin_log::Builder::default()
                .targets([
                    Target::new(TargetKind::Stdout),
                    Target::new(TargetKind::Webview),
                    Target::new(TargetKind::Folder {
                        path: get_storage_dir(),
                        file_name: Some("museeks".into()),
                    }),
                ])
                .level(LevelFilter::Info)
                // Prevent noisy logs from logging
                .level_for("lofty", LevelFilter::Error)
                .with_colors(ColoredLevelConfig::default())
                .max_file_size(50_000)
                .build(),
        )
        // Ensure a single instance of the app is running, if needed, play opened files
        .plugin(tauri_plugin_single_instance::init(|app_handle, args, _| {
            // Focus on the already running app in case the app is opened again
            let window = app_handle.get_webview_window("main").unwrap();
            window.set_focus().unwrap();

            plugins::file_associations::handle_opened_files(app_handle, args);
        }))
        // Custom integrations
        .plugin(plugins::config::init(config))
        .plugin(plugins::app_menu::init())
        .plugin(plugins::cast::init())
        .plugin(plugins::cover::init())
        .plugin(plugins::db::init())
        .plugin(plugins::debug::init())
        .plugin(plugins::default_view::init())
        .plugin(plugins::file_associations::init())
        .plugin(plugins::lyrics::init())
        .plugin(plugins::sleepblocker::init())
        // Tauri integrations with the Operating System
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .plugin(
            tauri_plugin_prevent_default::Builder::new()
                .with_flags(Flags::all().difference(Flags::FOCUS_MOVE))
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    // Museeks manages its visible state by itself, and it draws its
                    // own title bar: restoring DECORATIONS brings back a thin
                    // native frame above it.
                    StateFlags::all() & !StateFlags::VISIBLE & !StateFlags::DECORATIONS,
                )
                .build(),
        );

    builder
        .setup(|app| {
            let config_manager = app.state::<ConfigManager>();
            let conf = config_manager.get()?;

            // We intentionally create the window ourselves to set the window theme to the right value
            let window_builder =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("vibe-off")
                    .visible(false)
                    .theme(get_theme_from_name(&conf.theme))
                    .inner_size(900.0, 550.0)
                    .min_inner_size(900.0, 550.0)
                    .fullscreen(false)
                    .resizable(true)
                    // The app draws its own title bar (see src/components/TitleBar.tsx)
                    .decorations(false)
                    .zoom_hotkeys_enabled(true);

            // TODO: Windows drag-n-drop on windows does not work :|
            // https://github.com/tauri-apps/wry/issues/904
            window_builder.disable_drag_drop_handler().build()?;

            info!("Main window built");

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|_app_handle, _event| {});
}
