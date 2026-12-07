//! One turn: the replies a message sets off, on a worker thread of its
//! own. It reports through `state.events` and saves what finished.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use songbird_inference::backends::remote::{chat_cancel_requested, register_chat_cancel, ChatCancelHandle};

use super::defs::{Insights, MayaEvent, MayaMessage, Voice};
use super::history;
use super::models::{Ask, Keys, Line};
use super::prompts;
use crate::context::AppState;
use crate::store::ChatRecord;

pub fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or_default()
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

/// A thread's key in `state.runs` and the cancel registry.
pub fn run_key(chat_id: &str, thread: Option<&str>) -> String {
    match thread {
        Some(thread) => format!("{chat_id}/{thread}"),
        None => chat_id.to_string(),
    }
}

/// What a turn does once its thread starts.
pub enum Work {
    /// The user spoke on the main line.
    Reply,
    /// The user spoke in a side thread.
    ThreadReply,
    /// A reply's points of view, made the first time they are opened.
    PointsOfView,
}

pub struct Turn {
    state: Arc<AppState>,
    chat_id: String,
    thread: Option<String>,
    key: String,
    cancel: ChatCancelHandle,
    keys: Keys,
}

/// Marks the thread as streaming and runs `work` on a thread of its own.
/// `false` when that thread is already streaming.
pub fn start(state: &Arc<AppState>, chat_id: &str, thread: Option<&str>, work: Work) -> bool {
    let key = run_key(chat_id, thread);
    if !state.runs.lock().expect("runs lock").insert(key.clone()) {
        return false;
    }
    let turn = Turn {
        state: state.clone(),
        chat_id: chat_id.to_string(),
        thread: thread.map(str::to_string),
        cancel: register_chat_cancel(&key),
        keys: state.keys(),
        key,
    };
    turn.working(true);
    std::thread::Builder::new()
        .name(format!("maya-turn-{}", turn.key))
        .spawn(move || {
            match work {
                Work::Reply => turn.reply(),
                Work::ThreadReply => turn.thread_reply(),
                Work::PointsOfView => turn.points_of_view(),
            }
            turn.state.runs.lock().expect("runs lock").remove(&turn.key);
            turn.working(false);
        })
        .expect("spawn maya turn");
    true
}

impl Turn {
    fn emit(&self, event: MayaEvent) {
        self.state.events.emit(&event);
    }

    fn working(&self, working: bool) {
        self.emit(MayaEvent::Working { chat_id: self.chat_id.clone(), thread: self.thread.clone(), working });
    }

    fn stopped(&self) -> bool {
        chat_cancel_requested(&self.key)
    }

    fn chat(&self) -> ChatRecord {
        self.state.store().chat(&self.chat_id).ok().flatten().unwrap_or_default()
    }

    fn messages(&self) -> Vec<MayaMessage> {
        self.state.store().messages(&self.chat_id).unwrap_or_default()
    }

    /// The conversation as this turn's thread sees it now.
    fn lines(&self) -> Vec<Line> {
        let (chat, messages) = (self.chat(), self.messages());
        match &self.thread {
            Some(root) => history::thread(&chat, &messages, root),
            None => history::main_line(&chat, &messages, None),
        }
    }

    /// One voice's reply, streamed into a new message. The message is saved
    /// when it ends with text (a stopped reply keeps what it had); `None`
    /// when it said nothing.
    fn say(&self, voice: Voice, system: &str, model: &str, fallback: Option<&str>, lines: &[Line]) -> Option<MayaMessage> {
        let mut message = MayaMessage {
            message_id: new_id(),
            chat_id: self.chat_id.clone(),
            thread: self.thread.clone(),
            voice,
            content: String::new(),
            model: None,
            confidence: None,
            created_at: now_ms(),
        };
        self.emit(MayaEvent::Message { message: message.clone() });
        let mut heard = String::new();
        let ask = Ask { model, fallback, system, lines, max_tokens: None, cancel: &self.cancel };
        let answer = self.state.models.ask(&self.keys, &ask, &mut |text| {
            heard.push_str(text);
            self.emit(MayaEvent::Chunk { chat_id: self.chat_id.clone(), message_id: message.message_id.clone(), text: text.to_string() });
        });
        let failure = match answer {
            Ok(answer) => {
                message.model = Some(answer.model);
                heard = answer.text;
                None
            }
            Err(_) if self.stopped() => None,
            Err(error) => Some(error),
        };
        message.content = heard.trim().to_string();
        if message.content.is_empty() || failure.is_some() {
            let error = failure.unwrap_or_else(|| if self.stopped() { "stopped".into() } else { "The model said nothing.".into() });
            let message_id = message.content.is_empty().then(|| message.message_id.clone());
            self.emit(MayaEvent::Error { chat_id: self.chat_id.clone(), message_id, error });
            if message.content.is_empty() {
                return None;
            }
        }
        if let Err(error) = self.state.store().save_message(&message) {
            log::error!("maya: saving a reply failed: {error}");
        }
        self.emit(MayaEvent::Message { message: message.clone() });
        Some(message)
    }

    /// The small model's whole answer to `system`, unstreamed. `None` when it fails.
    fn quietly(&self, system: &str, lines: &[Line], max_tokens: u32) -> Option<String> {
        let ask = Ask { model: prompts::SMALL_MODEL, fallback: None, system, lines, max_tokens: Some(max_tokens), cancel: &self.cancel };
        match self.state.models.ask(&self.keys, &ask, &mut |_| {}) {
            Ok(answer) => Some(answer.text.trim().to_string()).filter(|text| !text.is_empty()),
            Err(error) => {
                log::warn!("maya: a background answer failed: {error}");
                None
            }
        }
    }

    fn reply(&self) {
        let lines = self.lines();
        let Some(reply) = self.say(Voice::Maya, prompts::MAYA, prompts::MAYA_MODEL, None, &lines) else { return };
        if self.stopped() {
            return;
        }
        let mut exchange = lines;
        exchange.push(Line { from_user: false, text: reply.content.clone() });
        let untitled = self.chat().title.is_empty();
        std::thread::scope(|scope| {
            scope.spawn(|| self.rate(&reply.message_id, &exchange));
            if untitled {
                scope.spawn(|| self.name(&exchange));
            }
        });
        self.summarize();
    }

    /// The reply's confidence, from a second model.
    fn rate(&self, message_id: &str, exchange: &[Line]) {
        let Some(confidence) = self.quietly(prompts::CONFIDENCE, exchange, 8).and_then(|text| parse_confidence(&text)) else { return };
        let store = self.state.store();
        let Ok(Some(mut message)) = store.message(message_id) else { return };
        message.confidence = Some(confidence);
        if store.save_message(&message).is_ok() {
            drop(store);
            self.emit(MayaEvent::Message { message });
        }
    }

    /// The chat's title: the topic of its first exchange.
    fn name(&self, exchange: &[Line]) {
        let Some(title) = self.quietly(prompts::TITLE, exchange, 16).map(|text| clean_title(&text)).filter(|t| !t.is_empty()) else { return };
        let store = self.state.store();
        let Ok(Some(mut chat)) = store.chat(&self.chat_id) else { return };
        chat.title = title;
        if store.save_chat(&chat).is_ok() {
            drop(store);
            self.emit(MayaEvent::Chat { chat: chat.summary() });
        }
    }

    /// Past `MAX_CONTEXT_TOKENS`, a summary replaces the main line the models see.
    fn summarize(&self) {
        let mut lines = self.lines();
        if history::tokens(&lines) <= prompts::MAX_CONTEXT_TOKENS {
            return;
        }
        lines.push(Line { from_user: true, text: prompts::SUMMARY.to_string() });
        let Some(summary) = self.quietly("", &lines, prompts::SUMMARY_TOKENS) else { return };
        let through = self.messages().iter().filter(|m| m.thread.is_none()).map(|m| m.created_at).max();
        let store = self.state.store();
        let Ok(Some(mut chat)) = store.chat(&self.chat_id) else { return };
        chat.context_summary = Some(summary);
        chat.summarized_through = through;
        let _ = store.save_chat(&chat);
    }

    fn contrarian(&self) -> Option<MayaMessage> {
        self.say(Voice::Contrarian, prompts::CONTRARIAN, prompts::CONTRARIAN_MODEL, Some(prompts::CONTRARIAN_FALLBACK), &self.lines())
    }

    fn third(&self) -> Option<MayaMessage> {
        self.say(Voice::Third, prompts::THIRD, prompts::THIRD_MODEL, Some(prompts::MAYA_MODEL), &self.lines())
    }

    fn points_of_view(&self) {
        std::thread::scope(|scope| {
            scope.spawn(|| {
                if self.contrarian().is_some() && !self.stopped() {
                    self.third();
                }
            });
            scope.spawn(|| self.insights());
        });
    }

    /// Three related questions and web results for the reply this thread hangs off.
    fn insights(&self) {
        let Some(root) = self.thread.clone() else { return };
        // The question and its reply, off the main line: the side thread fills while this runs.
        let main = history::main_line(&self.chat(), &self.messages(), Some(&root));
        let exchange: Vec<Line> = main.into_iter().rev().take(2).rev().collect();
        let question = exchange.iter().find(|line| line.from_user).or(exchange.last()).map(|line| line.text.clone()).unwrap_or_default();
        let (related, results) = std::thread::scope(|scope| {
            let related = scope.spawn(|| self.quietly(prompts::RELATED, &exchange, 120).map(|text| parse_related(&text)).unwrap_or_default());
            let results = scope.spawn(|| match self.state.models.search(&self.keys, &question) {
                Ok(results) => results,
                Err(error) => {
                    log::warn!("maya: web search failed: {error}");
                    Vec::new()
                }
            });
            (related.join().unwrap_or_default(), results.join().unwrap_or_default())
        });
        let insights = Insights { message_id: root, related, results };
        if self.state.store().save_insights(&self.chat_id, &insights).is_ok() {
            self.emit(MayaEvent::InsightsReady { chat_id: self.chat_id.clone(), insights });
        }
    }

    /// Maya answers in the thread, then one of the other two voices chimes in.
    fn thread_reply(&self) {
        if self.say(Voice::Maya, prompts::MAYA_IN_THREAD, prompts::MAYA_MODEL, None, &self.lines()).is_none() || self.stopped() {
            return;
        }
        if uuid::Uuid::new_v4().as_u128() & 1 == 0 {
            self.contrarian();
        } else {
            self.third();
        }
    }
}

/// The first number in the answer, capped at 100.
pub fn parse_confidence(text: &str) -> Option<u8> {
    let digits: String = text.chars().skip_while(|c| !c.is_ascii_digit()).take_while(char::is_ascii_digit).take(3).collect();
    digits.parse::<u32>().ok().map(|n| n.min(100) as u8)
}

/// `a | b | c`, as up to three questions.
pub fn parse_related(text: &str) -> Vec<String> {
    text.split('|').map(|q| q.trim().trim_matches('"').trim().to_string()).filter(|q| !q.is_empty()).take(3).collect()
}

/// A topic as a title: one line, no quotes or closing full stop, 60 characters at most.
pub fn clean_title(text: &str) -> String {
    let line = text.lines().next().unwrap_or("").trim().trim_matches(|c| c == '"' || c == '\'' || c == '*').trim_end_matches('.').trim();
    line.chars().take(60).collect()
}
