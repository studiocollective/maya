//! Mobile twin of `maya-app/src/main.rs`, the shape of Mail's. Songbird's
//! shared `tivra-mobile` (platforms/) owns the app folder and the WebView
//! fixes every Tivra app's iOS shell needs; what stays here is Maya's
//! engine and its command bridge.

use std::sync::Arc;

use maya_sync::context::AppState;
use maya_sync::dispatch::dispatch;
use serde_json::Value;
use tauri::{Emitter, Manager, State};
use tivra_mobile::app_dir::{app_dir, AppDir};
use tivra_mobile::shell;

const EVENT_CHANNEL: &str = "maya:event";

#[tauri::command(async)]
fn native_invoke(state: State<'_, Arc<AppState>>, name: String, params: Value) -> Result<Value, String> {
    dispatch(&state, &name, &params).ok_or_else(|| format!("unknown command {name}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![native_invoke])
        .setup(|app| {
            let dir = app_dir(app, AppDir::Data)?;
            let state = AppState::boot(&dir).map_err(std::io::Error::other)?;
            app.manage(state.clone());
            let handle = app.handle().clone();
            state.events.set_sink(Box::new(move |event| {
                let _ = handle.emit(EVENT_CHANNEL, event);
            }));
            // Built here rather than by the config (its `create: false`) so a
            // web result's link leaves for Safari instead of replacing the app's page.
            let config = app.config().app.windows.first().cloned().expect("a main window in tauri.conf.json");
            let window = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
                .on_new_window(|url, _features| {
                    shell::open_in_browser(url.as_str());
                    tauri::webview::NewWindowResponse::Deny
                })
                .build()?;
            shell::fill_safe_areas(&window)?;
            shell::hide_form_accessory_bar();
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Maya mobile");
}
