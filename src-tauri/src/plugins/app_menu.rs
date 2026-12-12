use std::path::PathBuf;
use tauri::Emitter;
use tauri::image::Image;
use tauri::{
    Manager, PhysicalPosition, Runtime, State,
    menu::{AboutMetadataBuilder, ContextMenu, MenuBuilder, MenuId, MenuItemBuilder, SubmenuBuilder},
    plugin::{Builder, TauriPlugin},
};
use tauri_plugin_opener::OpenerExt;

use crate::libs::error::AnyResult;
use crate::libs::events::IPCEvent;
use crate::plugins::config::ConfigManager;

#[tauri::command]
pub async fn show<R: Runtime>(
    window: tauri::Window<R>,
    config_manager: State<'_, ConfigManager>,
) -> AnyResult<()> {
    window.show_menu()?;
    config_manager.set_menu_bar_visible(true)?;

    Ok(())
}

#[tauri::command]
pub async fn hide<R: Runtime>(
    window: tauri::Window<R>,
    config_manager: State<'_, ConfigManager>,
) -> AnyResult<()> {
    window.hide_menu()?;
    config_manager.set_menu_bar_visible(false)?;

    Ok(())
}

/// Open the app menu as a popup at the cursor position.
///
/// The native menu bar cannot be drawn on an undecorated window, so the custom
/// title bar opens the same menu as a popup instead.
#[tauri::command]
pub async fn popup<R: Runtime>(window: tauri::Window<R>) -> AnyResult<()> {
    let Some(menu) = window.menu() else {
        return Ok(());
    };

    let cursor = window.cursor_position()?;
    let position = PhysicalPosition::new(cursor.x as i32, cursor.y as i32);

    menu.popup_at(window.clone(), position)?;

    Ok(())
}

/// Show the window and apply the persisted menu visibility in one call.
#[tauri::command]
pub async fn show_window<R: Runtime>(
    window: tauri::Window<R>,
    config_manager: State<'_, ConfigManager>,
) -> AnyResult<()> {
    window.show()?;

    let menu_visible = config_manager
        .get()
        .map(|c| c.menu_bar_visible)
        .unwrap_or(false);

    if menu_visible {
        window.show_menu()?;
    } else {
        window.hide_menu()?;
    }

    Ok(())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("app-menu")
        .invoke_handler(tauri::generate_handler![show, hide, show_window, popup])
        .on_window_ready(|window| {
            let app_handle = window.app_handle();

            // -----------------------------------------------------------------
            // X-menu
            // -----------------------------------------------------------------
            let package_info = app_handle.package_info();
            let version = package_info.version.to_string().into();
            let resource_path: PathBuf = app_handle.path().resource_dir().unwrap();
            let icon_path = resource_path.join("icons").join("icon.png");
            let icon = Image::from_path(&icon_path)
                .unwrap_or_else(|_| panic!("Failed to load icon from path: {:?}", &icon_path));

            let about_metadata = AboutMetadataBuilder::new()
                .version(version)
                .authors(Some(vec![package_info.authors.to_string()]))
                .license("MIT".into())
                .website("https://github.com/MemestaVedas/vibe-off".into())
                .website_label("github.com/MemestaVedas/vibe-off".into())
                .icon(Some(icon))
                .build();

            // -----------------------------------------------------------------
            // Edit sub-menu
            // -----------------------------------------------------------------
            let edit_menu = SubmenuBuilder::new(app_handle, "Edit")
                .undo()
                .redo()
                .separator()
                .cut()
                .copy()
                .paste()
                .select_all()
                .build()
                .unwrap();

            // -----------------------------------------------------------------
            // View sub-menu
            // -----------------------------------------------------------------
            let view_menu = SubmenuBuilder::new(app_handle, "View")
                .item(
                    &MenuItemBuilder::new("Jump to playing track")
                        .id(MenuId::new("jump_to_playing_track"))
                        .accelerator("CmdOrCtrl+T")
                        .build(app_handle)
                        .unwrap(),
                )
                .separator()
                .item(
                    &MenuItemBuilder::new("Go to library")
                        .id(MenuId::new("go_to_library"))
                        .accelerator("CmdOrCtrl+L")
                        .build(app_handle)
                        .unwrap(),
                )
                .item(
                    &MenuItemBuilder::new("Go to playlists")
                        .id(MenuId::new("go_to_playlists"))
                        .accelerator("CmdOrCtrl+P")
                        .build(app_handle)
                        .unwrap(),
                )
                .item(
                    &MenuItemBuilder::new("Go to settings")
                        .id(MenuId::new("go_to_settings"))
                        .accelerator("CmdOrCtrl+,")
                        .build(app_handle)
                        .unwrap(),
                )
                .separator()
                .item(
                    &MenuItemBuilder::new("Reload")
                        .id(MenuId::new("reload"))
                        .accelerator("CmdOrCtrl+R")
                        .build(app_handle)
                        .unwrap(),
                )
                .item(
                    &MenuItemBuilder::new("Toggle Developer Tools")
                        .id(MenuId::new("toggle_devtools"))
                        .accelerator("CmdOrCtrl+Alt+I")
                        .build(app_handle)
                        .unwrap(),
                )
                .build()
                .unwrap();

            // -----------------------------------------------------------------
            // Window sub-menu
            // -----------------------------------------------------------------
            let window_menu: tauri::menu::Submenu<R> = SubmenuBuilder::new(app_handle, "Window")
                .item(
                    &MenuItemBuilder::new("Minimize")
                        .id("minimize")
                        .accelerator("CmdOrCtrl+M")
                        .build(app_handle)
                        .unwrap(),
                )
                .build()
                .unwrap();

            // -----------------------------------------------------------------
            // Help sub-menu
            // -----------------------------------------------------------------
            let help_menu = SubmenuBuilder::new(app_handle, "Help")
                .about(Some(about_metadata))
                .item(
                    &MenuItemBuilder::new("Report an issue")
                        .id("report_an_issue")
                        .build(app_handle)
                        .unwrap(),
                )
                .build()
                .unwrap();

            // -----------------------------------------------------------------
            // Assembled menu + listeners
            // -----------------------------------------------------------------
            // The app menu wastes vertical space, so we hide it by default.
            // The menu gets toggle-able by pressing Alt.
            let menu = MenuBuilder::new(app_handle)
                .items(&[&edit_menu, &view_menu, &window_menu, &help_menu])
                .build()
                .unwrap();

            window.set_menu(menu).unwrap();
            window.hide_menu().unwrap();

            window.on_menu_event(|win, event| match event.id.as_ref() {
                "jump_to_playing_track" => {
                    win.emit(IPCEvent::JumpToPlayingTrack.as_ref(), ()).unwrap();
                }
                "go_to_library" => {
                    win.emit(IPCEvent::GoToLibrary.as_ref(), ()).unwrap();
                }
                "go_to_playlists" => {
                    win.emit(IPCEvent::GoToPlaylists.as_ref(), ()).unwrap();
                }
                "go_to_settings" => {
                    win.emit(IPCEvent::GoToSettings.as_ref(), ()).unwrap();
                }
                "reload" => {
                    let webview = win.get_webview_window("main").unwrap();
                    webview
                        .navigate(webview.url().expect("webview should havea a URL"))
                        .unwrap();
                }
                "toggle_devtools" => {
                    let webview = win.get_webview_window("main").unwrap();
                    match webview.is_devtools_open() {
                        true => webview.close_devtools(),
                        false => webview.open_devtools(),
                    }
                }
                "minimize" => {
                    win.minimize().unwrap();
                }
                "report_an_issue" => {
                    win.app_handle()
                        .opener()
                        .open_url(
                            "https://github.com/MemestaVedas/vibe-off/issues",
                            None::<&str>,
                        )
                        .unwrap();
                }
                _ => {}
            });
        })
        .build()
}
