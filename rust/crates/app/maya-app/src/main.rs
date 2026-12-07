//! Maya's desktop shell, the shape of Mail's and songbird-app: one
//! `#[tauri::command]` (`native_invoke`) that routes every frontend command
//! through `maya_sync::dispatch`. Command logic lives in
//! `maya-sync/src/channels/`.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::sync::Arc;

use maya_sync::context::AppState;
use maya_sync::dispatch::dispatch;
use tauri::{Emitter, Manager, State};

/// Every backend event reaches the webview as one Tauri event carrying
/// `{seq, name, payload}`; `lit_ui/data/sync/transports/bridge.ts` fans it out by `name`.
const EVENT_CHANNEL: &str = "maya:event";

/// `~/.tivra/maya`, or `MAYA_DIR`.
fn data_dir() -> PathBuf {
    std::env::var("MAYA_DIR").map(PathBuf::from).unwrap_or_else(|_| {
        let home = std::env::var("HOME").expect("HOME not set");
        PathBuf::from(home).join(".tivra").join("maya")
    })
}

// `async`: off the main thread, so a slow store read can't freeze the window.
#[tauri::command(async)]
fn native_invoke(
    state: State<Arc<AppState>>,
    name: String,
    params: serde_json::Value,
) -> Result<serde_json::Value, String> {
    dispatch(&state, &name, &params).ok_or_else(|| format!("unknown command {name}"))
}

/// Paint the window behind the page in the page's own background: the
/// strip a resize uncovers for a frame is then the page's colour (Mail's, TIV-1304).
#[tauri::command]
fn window_background(window: tauri::WebviewWindow, red: u8, green: u8, blue: u8) {
    let _ = window.set_background_color(Some(tauri::window::Color(red, green, blue, 255)));
}

fn main() {
    let state: Arc<AppState> = AppState::boot(&data_dir()).expect("boot state");

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![native_invoke, window_background])
        .setup(|app| {
            let handle = app.handle().clone();
            let state = app.state::<Arc<AppState>>();
            state.events.set_sink(Box::new(move |event| {
                let _ = handle.emit(EVENT_CHANNEL, event);
            }));
            // Dev builds answer the IDE's Screenshot button on this
            // checkout's capture socket; a release build opens nothing.
            tivra_capture::bridge::serve(app.handle().clone(), env!("CARGO_MANIFEST_DIR"));
            // Built here rather than by the config (its `create: false`) so a web
            // result's link opens in the system browser, not a second window.
            let config = app.config().app.windows.first().cloned().expect("a main window in tauri.conf.json");
            tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
                .on_new_window(|url, _features| {
                    if matches!(url.scheme(), "http" | "https") {
                        let _ = open::that_detached(url.as_str());
                    }
                    tauri::webview::NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running maya");
}
