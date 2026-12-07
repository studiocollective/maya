//! The channel end to end over the fixture: no network, an in-memory store.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::defs::{ChatSnapshot, Voice};
use super::turn::{clean_title, parse_confidence, parse_related};
use crate::context::AppState;
use crate::dispatch::dispatch;

fn call(state: &Arc<AppState>, name: &str, params: Value) -> Value {
    dispatch(state, name, &params).unwrap_or_else(|| panic!("{name} is not a command"))
}

/// Waits for every turn to end.
fn settle(state: &AppState) {
    let deadline = Instant::now() + Duration::from_secs(10);
    while !state.runs.lock().unwrap().is_empty() {
        assert!(Instant::now() < deadline, "a turn never ended");
        std::thread::sleep(Duration::from_millis(5));
    }
}

fn snapshot(state: &Arc<AppState>, chat_id: &str) -> ChatSnapshot {
    let value = call(state, "maya.open_chat", json!({ "chatId": chat_id }));
    let field = |name: &str| value[name].clone();
    ChatSnapshot {
        chat: serde_json::from_value(field("chat")).unwrap(),
        messages: serde_json::from_value(field("messages")).unwrap(),
        insights: serde_json::from_value(field("insights")).unwrap(),
        working: serde_json::from_value(field("working")).unwrap(),
    }
}

/// The names of the pushes a state emits, in order.
fn record(state: &AppState) -> Arc<Mutex<Vec<String>>> {
    let seen = Arc::new(Mutex::new(Vec::new()));
    let sink = seen.clone();
    state.events.set_sink(Box::new(move |event| sink.lock().unwrap().push(event.name.clone())));
    seen
}

#[test]
fn a_message_gets_a_streamed_reply_a_confidence_and_a_title() {
    let state = AppState::new_in_memory();
    let seen = record(&state);
    let sent = call(&state, "maya.send", json!({ "text": "  why is the sky blue?  " }));
    let chat_id = sent["chatId"].as_str().expect("a chat id").to_string();
    settle(&state);

    let chat = snapshot(&state, &chat_id);
    assert_eq!(chat.chat.title, "Fixture topic");
    assert!(chat.working.is_empty());
    let voices: Vec<Voice> = chat.messages.iter().map(|m| m.voice).collect();
    assert_eq!(voices, [Voice::User, Voice::Maya]);
    assert_eq!(chat.messages[0].content, "why is the sky blue?");
    assert_eq!(chat.messages[1].content, "You asked: why is the sky blue?");
    assert_eq!(chat.messages[1].confidence, Some(82));

    let seen = seen.lock().unwrap();
    assert!(seen.iter().any(|name| name == "maya:chunk"));
    assert_eq!(seen.first().map(String::as_str), Some("maya:chat"));
    assert_eq!(seen.last().map(String::as_str), Some("maya:working"));

    let listed = call(&state, "maya.list_chats", json!({}));
    assert_eq!(listed["chats"][0]["chatId"], chat_id);
}

#[test]
fn points_of_view_are_made_once_and_the_thread_can_be_talked_in() {
    let state = AppState::new_in_memory();
    let chat_id = call(&state, "maya.send", json!({ "text": "is coffee good for you?" }))["chatId"].as_str().unwrap().to_string();
    settle(&state);
    let reply = snapshot(&state, &chat_id).messages[1].message_id.clone();

    assert_eq!(call(&state, "maya.points_of_view", json!({ "messageId": reply }))["started"], true);
    settle(&state);
    assert_eq!(call(&state, "maya.points_of_view", json!({ "messageId": reply }))["started"], false);

    let chat = snapshot(&state, &chat_id);
    let thread: Vec<Voice> = chat.messages.iter().filter(|m| m.thread.as_deref() == Some(&reply)).map(|m| m.voice).collect();
    assert_eq!(thread, [Voice::Contrarian, Voice::Third]);
    assert_eq!(chat.insights.len(), 1);
    assert_eq!(chat.insights[0].related.len(), 3);
    assert_eq!(chat.insights[0].results[0].title, "About: is coffee good for you?");

    call(&state, "maya.send", json!({ "chatId": chat_id, "thread": reply, "text": "say more" }));
    settle(&state);
    let chat = snapshot(&state, &chat_id);
    let thread: Vec<Voice> = chat.messages.iter().filter(|m| m.thread.as_deref() == Some(&reply)).map(|m| m.voice).collect();
    assert_eq!(thread.len(), 5);
    assert_eq!(thread[2..4], [Voice::User, Voice::Maya]);
    assert!(matches!(thread[4], Voice::Contrarian | Voice::Third));
    assert_eq!(chat.messages.iter().filter(|m| m.thread.is_none()).count(), 2);
}

#[test]
fn bad_sends_are_refused() {
    let state = AppState::new_in_memory();
    assert!(call(&state, "maya.send", json!({ "text": "   " }))["error"].is_string());
    assert!(call(&state, "maya.send", json!({ "chatId": "nope", "text": "hi" }))["error"].is_string());
    let chat_id = call(&state, "maya.send", json!({ "text": "hi" }))["chatId"].as_str().unwrap().to_string();
    settle(&state);
    let question = snapshot(&state, &chat_id).messages[0].message_id.clone();
    assert!(call(&state, "maya.points_of_view", json!({ "messageId": question }))["error"].is_string());
}

#[test]
fn a_deleted_chat_is_gone() {
    let state = AppState::new_in_memory();
    let chat_id = call(&state, "maya.send", json!({ "text": "hi" }))["chatId"].as_str().unwrap().to_string();
    settle(&state);
    call(&state, "maya.delete_chat", json!({ "chatId": chat_id }));
    assert_eq!(call(&state, "maya.list_chats", json!({}))["chats"], json!([]));
}

#[test]
fn keys_are_saved_but_never_read_back() {
    let state = AppState::new_in_memory();
    let status = call(&state, "maya.set_key", json!({ "provider": "exa", "key": " secret " }));
    assert_eq!(status["exa"], true);
    assert_eq!(state.keys().exa.as_deref(), Some("secret"));
    assert!(call(&state, "settings.load_preference", json!({ "key": "exa-api-key" }))["error"].is_string());
    assert!(call(&state, "maya.set_key", json!({ "provider": "other", "key": "k" }))["error"].is_string());

    call(&state, "settings.save_preference", json!({ "key": "readAloud", "value": "1" }));
    assert_eq!(call(&state, "settings.load_preference", json!({ "key": "readAloud" }))["value"], "1");
}

#[test]
fn a_recording_comes_back_as_its_words() {
    let state = AppState::new_in_memory();
    assert_eq!(call(&state, "maya.transcribe", json!({ "audio": "UklGRg==" }))["text"], "what is the tallest mountain");
    assert!(call(&state, "maya.transcribe", json!({ "audio": "" }))["error"].is_string());
}

#[test]
fn model_answers_are_read_loosely() {
    assert_eq!(parse_confidence("82"), Some(82));
    assert_eq!(parse_confidence("About 73% sure"), Some(73));
    assert_eq!(parse_confidence("250"), Some(100));
    assert_eq!(parse_confidence("no idea"), None);
    assert_eq!(parse_related(" A? | \"B?\" |C? | D?"), ["A?", "B?", "C?"]);
    assert_eq!(clean_title("\"Sky colour.\"\nmore"), "Sky colour");
}
