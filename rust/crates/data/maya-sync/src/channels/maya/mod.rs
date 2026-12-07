//! `maya.*`: the chats. A message gets Maya's streamed reply, a confidence
//! score from a second model and, on the first exchange, a topic for the
//! chat's title. Any reply can open its points of view: a contrarian view
//! and a third view in a side thread the user can keep talking in, three
//! related questions and web results. Ported from the old Python backend
//! (`the-oracle`: `maya/discussions/perspectives`).

pub mod commands;
pub mod defs;
pub mod history;
pub mod models;
pub mod prompts;
mod turn;

#[cfg(test)]
mod tests;
