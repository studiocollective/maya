//! `settings.*` handlers: preferences in the store. The API keys live in
//! the same table and are never read or written from here (`maya.set_key`).

use serde_json::{json, Value};
use tivra_sync::{parse_command, TypedParse};

use super::defs::SettingsCommand;
use crate::context::current_state;

fn is_secret(key: &str) -> bool {
    key.ends_with("-api-key")
}

pub fn dispatch(name: &str, params: &Value) -> Option<Value> {
    let cmd = match parse_command::<SettingsCommand>(name, params, |_| {}) {
        TypedParse::NotOurs => return None,
        TypedParse::Invalid(resp) => return Some(resp),
        TypedParse::Cmd(cmd) => cmd,
    };
    let state = current_state();
    let answer = match cmd {
        SettingsCommand::LoadPreference { key } | SettingsCommand::SavePreference { key, .. } if is_secret(&key) => {
            Err(format!("{key} is not a preference"))
        }
        SettingsCommand::LoadPreference { key } => state.store().preference(&key).map(|value| json!({ "value": value })),
        SettingsCommand::SavePreference { key, value } => state.store().save_preference(&key, Some(&value)).map(|()| json!({})),
    };
    Some(answer.unwrap_or_else(|error| json!({ "error": error })))
}
