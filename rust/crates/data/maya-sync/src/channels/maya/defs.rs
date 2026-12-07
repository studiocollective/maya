//! Wire types for the `maya.*` channel, generated to
//! `lit_ui/data/sync/channels/maya/defs.ts`. `[local]`: a chat is this
//! device's until the sync Worker lands.
//!
//! A chat is a main line of messages. Any reply can grow a side thread,
//! its points of view: `thread` on a message is the id of the reply it
//! hangs off, absent on the main line.

use serde::{Deserialize, Serialize};
use tivra_sync::sync_engine_definition;
use ts_rs::TS;

sync_engine_definition! {
    /// JS → Rust.
    command "maya/defs.ts" [local] => pub enum MayaCommand {
        /// Which keys are set (`MayaStatus`). Never the keys.
        "maya.status" => Status {},
        /// Every chat, newest first (`ChatSummary[]` under `chats`).
        "maya.list_chats" => ListChats {},
        /// One chat with its messages and insights (`ChatSnapshot`).
        "maya.open_chat" => OpenChat { chat_id: String },
        /// Says `text`. No `chatId` starts a chat; `thread` (a reply's id)
        /// says it in that reply's side thread. Answers `{ chatId,
        /// messageId }` at once; the replies arrive as `maya:*` pushes.
        "maya.send" => Send {
            #[serde(default)] chat_id: Option<String>,
            #[serde(default)] thread: Option<String>,
            text: String,
        },
        /// Stops what is streaming on the main line, or in `thread`.
        "maya.cancel" => Cancel { chat_id: String, #[serde(default)] thread: Option<String> },
        /// The points of view on a reply: a contrarian view, a third view,
        /// three related questions and web results. Made once per reply;
        /// answers `{ started }`.
        "maya.points_of_view" => PointsOfView { message_id: String },
        "maya.delete_chat" => DeleteChat { chat_id: String },
        /// Saves a key (`provider`: `openrouter` | `exa`); empty removes it.
        /// Answers `MayaStatus`.
        "maya.set_key" => SetKey { provider: String, key: String },
        /// The words of a recording: `audio` is a base64 WAV (16 kHz mono
        /// 16-bit is what the UI records). Answers `{ text }`.
        "maya.transcribe" => Transcribe { audio: String },
    }
}

/// Who wrote a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "maya/defs.ts")]
#[serde(rename_all = "lowercase")]
pub enum Voice {
    User,
    Maya,
    Contrarian,
    Third,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "maya/defs.ts")]
#[serde(rename_all = "camelCase")]
pub struct MayaMessage {
    pub message_id: String,
    pub chat_id: String,
    /// The reply this message's side thread hangs off; absent on the main line.
    pub thread: Option<String>,
    pub voice: Voice,
    pub content: String,
    /// The OpenRouter model that wrote it.
    pub model: Option<String>,
    /// How sure the reply is, 0-100, rated by a second model.
    pub confidence: Option<u8>,
    /// Epoch ms.
    #[ts(type = "number")]
    pub created_at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "maya/defs.ts")]
#[serde(rename_all = "camelCase")]
pub struct ChatSummary {
    pub chat_id: String,
    /// Empty until the first reply names the topic.
    pub title: String,
    #[ts(type = "number")]
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "maya/defs.ts")]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub title: String,
    pub url: String,
}

/// What points of view adds to a reply besides the side thread's messages.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "maya/defs.ts")]
#[serde(rename_all = "camelCase")]
pub struct Insights {
    pub message_id: String,
    pub related: Vec<String>,
    pub results: Vec<SearchResult>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "maya/defs.ts")]
#[serde(rename_all = "camelCase")]
pub struct ChatSnapshot {
    pub chat: ChatSummary,
    pub messages: Vec<MayaMessage>,
    pub insights: Vec<Insights>,
    /// The threads streaming now: `""` is the main line, else a reply's id.
    pub working: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "maya/defs.ts")]
#[serde(rename_all = "camelCase")]
pub struct MayaStatus {
    /// An OpenRouter key was found (saved here, `~/.tivra/settings.json` or the environment).
    pub openrouter: bool,
    /// An Exa key was found; without it points of view has no web results.
    pub exa: bool,
    /// Canned replies, no network (`MAYA_FIXTURE=1`).
    pub fixture: bool,
}

sync_engine_definition! {
    /// Rust → JS.
    event "maya/defs.ts" => pub enum MayaEvent {
        /// A chat was made, named or written in.
        "maya:chat" => Chat { chat: ChatSummary },
        "maya:chat_deleted" => ChatDeleted { chat_id: String },
        /// A message as it is now: new, finished or rated. A reply first
        /// arrives empty and fills through `maya:chunk`.
        "maya:message" => Message { message: MayaMessage },
        "maya:chunk" => Chunk { chat_id: String, message_id: String, text: String },
        "maya:insights" => InsightsReady { chat_id: String, insights: Insights },
        /// `thread` starts or stops streaming (absent: the main line).
        "maya:working" => Working { chat_id: String, thread: Option<String>, working: bool },
        /// A reply failed; `messageId` is its empty message, when one was shown.
        "maya:error" => Error { chat_id: String, message_id: Option<String>, error: String },
    }
}
