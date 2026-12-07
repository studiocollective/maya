//! Top-level command router, the shape of Writer's and Mail's. Every
//! frontend call (the shells' `native_invoke`) enters here and is routed
//! by channel prefix through the shared `tivra_sync::route`.
//!
//! `Some(value)` when a channel handled the command (`{"error": …}` for a
//! failure), `None` when nothing owns the name.

use std::sync::Arc;

use serde_json::Value;
use tivra_sync::{route, ChannelDispatch, Dispatched};

use crate::channels;
use crate::context::{with_state, AppState};

/// The channels Maya owns, by wire prefix.
pub const CHANNELS: &[(&str, ChannelDispatch)] = &[
    ("maya", channels::maya::commands::dispatch),
    ("settings", channels::settings::commands::dispatch),
];

pub fn dispatch(state: &Arc<AppState>, name: &str, params: &Value) -> Option<Value> {
    with_state(state, || match route(CHANNELS, name, params) {
        Dispatched::Handled(value) => Some(value),
        Dispatched::Unknown => None,
    })
}
