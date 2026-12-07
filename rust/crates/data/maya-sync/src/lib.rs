//! Maya's engine, on songbird's architecture and Writer's layout: one
//! dispatch is the only path between a frontend and the backend, commands
//! are `"channel.action"` strings with camelCase JSON payloads, and each
//! channel owns its `defs.rs` / `commands.rs` pair on the shared
//! `tivra-sync` macro and router.

pub mod channels;
pub mod context;
pub mod dispatch;
pub mod events;
pub mod store;

#[cfg(test)]
mod ts_export_test;
