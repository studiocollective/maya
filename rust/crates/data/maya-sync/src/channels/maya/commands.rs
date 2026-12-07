//! `maya.*` command handlers. A turn runs on a worker thread (`turn.rs`):
//! `maya.send` answers at once and the UI follows the `maya:*` pushes.

use std::sync::Arc;

use serde_json::{json, Value};
use songbird_inference::backends::remote::signal_chat_cancel;
use tivra_sync::{parse_command, TypedParse};

use super::defs::{ChatSnapshot, MayaCommand, MayaEvent, MayaMessage, MayaStatus, Voice};
use super::turn::{self, new_id, now_ms, run_key, Work};
use crate::context::{current_state, AppState, EXA_KEY_PREF, OPENROUTER_KEY_PREF};
use crate::store::ChatRecord;

pub fn dispatch(name: &str, params: &Value) -> Option<Value> {
    match parse_command::<MayaCommand>(name, params, |_| {}) {
        TypedParse::NotOurs => None,
        TypedParse::Invalid(resp) => Some(resp),
        TypedParse::Cmd(cmd) => Some(handle(&current_state(), cmd).unwrap_or_else(|error| json!({ "error": error }))),
    }
}

fn to_value(value: impl serde::Serialize) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|e| e.to_string())
}

fn handle(state: &Arc<AppState>, cmd: MayaCommand) -> Result<Value, String> {
    match cmd {
        MayaCommand::Status {} => to_value(status(state)),
        MayaCommand::ListChats {} => {
            let chats: Vec<_> = state.store().chats()?.iter().map(ChatRecord::summary).collect();
            Ok(json!({ "chats": chats }))
        }
        MayaCommand::OpenChat { chat_id } => to_value(open_chat(state, &chat_id)?),
        MayaCommand::Send { chat_id, thread, text } => send(state, chat_id, thread, &text),
        MayaCommand::Cancel { chat_id, thread } => {
            signal_chat_cancel(Some(&run_key(&chat_id, thread.as_deref())));
            Ok(json!({}))
        }
        MayaCommand::PointsOfView { message_id } => points_of_view(state, &message_id),
        MayaCommand::DeleteChat { chat_id } => delete_chat(state, &chat_id),
        MayaCommand::Transcribe { audio } => {
            if audio.is_empty() {
                return Err("no recording".into());
            }
            Ok(json!({ "text": state.models.transcribe(&state.keys(), &audio)? }))
        }
        MayaCommand::SetKey { provider, key } => {
            let pref = match provider.as_str() {
                "openrouter" => OPENROUTER_KEY_PREF,
                "exa" => EXA_KEY_PREF,
                other => return Err(format!("unknown provider {other}")),
            };
            let key = key.trim();
            state.store().save_preference(pref, Some(key).filter(|key| !key.is_empty()))?;
            to_value(status(state))
        }
    }
}

fn status(state: &AppState) -> MayaStatus {
    let keys = state.keys();
    let fixture = state.models.is_fixture();
    MayaStatus { openrouter: fixture || keys.openrouter.is_some(), exa: fixture || keys.exa.is_some(), fixture }
}

/// The threads of `chat_id` streaming now: `""` for the main line, else the reply's id.
fn working(state: &AppState, chat_id: &str) -> Vec<String> {
    let prefix = format!("{chat_id}/");
    let runs = state.runs.lock().expect("runs lock");
    runs.iter().filter_map(|key| if key == chat_id { Some(String::new()) } else { key.strip_prefix(&prefix).map(str::to_string) }).collect()
}

fn open_chat(state: &AppState, chat_id: &str) -> Result<ChatSnapshot, String> {
    let store = state.store();
    let chat = store.chat(chat_id)?.ok_or("no such chat")?;
    let snapshot = ChatSnapshot { chat: chat.summary(), messages: store.messages(chat_id)?, insights: store.insights(chat_id)?, working: Vec::new() };
    drop(store);
    Ok(ChatSnapshot { working: working(state, chat_id), ..snapshot })
}

/// A main-line reply of this chat, the only thing a side thread hangs off.
fn thread_root(state: &AppState, message_id: &str) -> Result<MayaMessage, String> {
    let root = state.store().message(message_id)?.ok_or("no such reply")?;
    if root.thread.is_some() || root.voice == Voice::User {
        return Err("points of view open on a reply in the main chat".into());
    }
    Ok(root)
}

fn send(state: &Arc<AppState>, chat_id: Option<String>, thread: Option<String>, text: &str) -> Result<Value, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("empty message".into());
    }
    let now = now_ms();
    let mut chat = match (&chat_id, &thread) {
        (Some(chat_id), _) => state.store().chat(chat_id)?.ok_or("no such chat")?,
        (None, Some(_)) => return Err("a thread needs its chat".into()),
        (None, None) => ChatRecord { chat_id: new_id(), created_at: now, ..Default::default() },
    };
    if let Some(root) = &thread {
        if thread_root(state, root)?.chat_id != chat.chat_id {
            return Err("that reply is in another chat".into());
        }
    }
    if state.runs.lock().expect("runs lock").contains(&run_key(&chat.chat_id, thread.as_deref())) {
        return Err("Maya is still answering.".into());
    }
    chat.updated_at = now;
    let message = MayaMessage {
        message_id: new_id(),
        chat_id: chat.chat_id.clone(),
        thread: thread.clone(),
        voice: Voice::User,
        content: text.to_string(),
        model: None,
        confidence: None,
        created_at: now,
    };
    {
        let store = state.store();
        store.save_chat(&chat)?;
        store.save_message(&message)?;
    }
    state.events.emit(&MayaEvent::Chat { chat: chat.summary() });
    state.events.emit(&MayaEvent::Message { message: message.clone() });
    let work = if thread.is_some() { Work::ThreadReply } else { Work::Reply };
    turn::start(state, &chat.chat_id, thread.as_deref(), work);
    Ok(json!({ "chatId": chat.chat_id, "messageId": message.message_id }))
}

fn points_of_view(state: &Arc<AppState>, message_id: &str) -> Result<Value, String> {
    let root = thread_root(state, message_id)?;
    let made = {
        let store = state.store();
        store.messages(&root.chat_id)?.iter().any(|m| m.thread.as_deref() == Some(message_id))
            || store.insights(&root.chat_id)?.iter().any(|i| i.message_id == message_id)
    };
    let started = !made && turn::start(state, &root.chat_id, Some(message_id), Work::PointsOfView);
    Ok(json!({ "started": started }))
}

fn delete_chat(state: &AppState, chat_id: &str) -> Result<Value, String> {
    signal_chat_cancel(Some(chat_id));
    for thread in working(state, chat_id) {
        signal_chat_cancel(Some(&run_key(chat_id, Some(&thread).filter(|t| !t.is_empty()).map(String::as_str))));
    }
    state.store().delete_chat(chat_id)?;
    state.events.emit(&MayaEvent::ChatDeleted { chat_id: chat_id.to_string() });
    Ok(json!({}))
}
