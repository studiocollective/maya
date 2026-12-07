//! What a model is shown of a chat: the main line (its summary standing in
//! for what was summarised) and, inside a side thread, the main line up to
//! the reply the thread hangs off, then the thread.

use super::defs::{MayaMessage, Voice};
use super::models::Line;
use crate::store::ChatRecord;

fn line(message: &MayaMessage) -> Line {
    Line { from_user: message.voice == Voice::User, text: message.content.clone() }
}

/// The main line up to and including `through` (a message id; `None`: all of it).
pub fn main_line(chat: &ChatRecord, messages: &[MayaMessage], through: Option<&str>) -> Vec<Line> {
    let mut lines = Vec::new();
    if let Some(summary) = &chat.context_summary {
        lines.push(Line { from_user: true, text: format!("A summary of our conversation so far: {summary}") });
    }
    for message in messages.iter().filter(|m| m.thread.is_none()) {
        if chat.summarized_through.is_none_or(|at| message.created_at > at) {
            lines.push(line(message));
        }
        if through == Some(message.message_id.as_str()) {
            break;
        }
    }
    lines
}

/// The main line through `root`, then `root`'s side thread.
pub fn thread(chat: &ChatRecord, messages: &[MayaMessage], root: &str) -> Vec<Line> {
    let mut lines = main_line(chat, messages, Some(root));
    lines.extend(messages.iter().filter(|m| m.thread.as_deref() == Some(root)).map(line));
    lines
}

/// A rough token count: four characters a token.
pub fn tokens(lines: &[Line]) -> usize {
    lines.iter().map(|line| line.text.len()).sum::<usize>() / 4
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(id: &str, voice: Voice, thread: Option<&str>, at: i64) -> MayaMessage {
        MayaMessage {
            message_id: id.into(),
            chat_id: "c".into(),
            thread: thread.map(str::to_string),
            voice,
            content: id.into(),
            model: None,
            confidence: None,
            created_at: at,
        }
    }

    fn texts(lines: &[Line]) -> Vec<&str> {
        lines.iter().map(|line| line.text.as_str()).collect()
    }

    #[test]
    fn a_thread_sees_the_main_line_through_its_reply_then_itself() {
        let chat = ChatRecord::default();
        let messages = vec![
            message("q1", Voice::User, None, 1),
            message("a1", Voice::Maya, None, 2),
            message("q2", Voice::User, None, 3),
            message("a2", Voice::Maya, None, 4),
            message("contra", Voice::Contrarian, Some("a1"), 5),
            message("other", Voice::Third, Some("a2"), 6),
        ];
        assert_eq!(texts(&main_line(&chat, &messages, None)), ["q1", "a1", "q2", "a2"]);
        let lines = thread(&chat, &messages, "a1");
        assert_eq!(texts(&lines), ["q1", "a1", "contra"]);
        assert_eq!(lines.iter().map(|l| l.from_user).collect::<Vec<_>>(), [true, false, false]);
    }

    #[test]
    fn a_summary_stands_in_for_what_it_covers() {
        let chat = ChatRecord { context_summary: Some("we talked".into()), summarized_through: Some(2), ..Default::default() };
        let messages = vec![message("q1", Voice::User, None, 1), message("a1", Voice::Maya, None, 2), message("q2", Voice::User, None, 3)];
        assert_eq!(texts(&main_line(&chat, &messages, None)), ["A summary of our conversation so far: we talked", "q2"]);
    }
}
