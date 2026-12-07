//! Wire types for the `settings.*` channel, generated to
//! `lit_ui/data/sync/channels/settings/defs.ts`.

use tivra_sync::sync_engine_definition;

sync_engine_definition! {
    command "settings/defs.ts" [local] => pub enum SettingsCommand {
        /// Answers `{ value }`, `null` when unset.
        "settings.load_preference" => LoadPreference { key: String },
        "settings.save_preference" => SavePreference { key: String, value: String },
    }
}
