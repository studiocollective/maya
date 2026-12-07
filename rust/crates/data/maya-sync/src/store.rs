//! Where chats live. `Storage` is the one interface; `SqliteStore` is the
//! device's own (`maya.db`, JSON rows), and the sync Worker's store will be
//! the second implementation.

use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Deserialize, Serialize};

use crate::channels::maya::defs::{ChatSummary, Insights, MayaMessage};

/// A chat as stored: its summary row plus the context kept for the models.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ChatRecord {
    pub chat_id: String,
    pub title: String,
    pub created_at: i64,
    pub updated_at: i64,
    /// The summary that stands in for the main line up to `summarized_through`.
    pub context_summary: Option<String>,
    /// `created_at` of the last message the summary covers.
    pub summarized_through: Option<i64>,
}

impl ChatRecord {
    pub fn summary(&self) -> ChatSummary {
        ChatSummary { chat_id: self.chat_id.clone(), title: self.title.clone(), updated_at: self.updated_at }
    }
}

pub type Result<T> = std::result::Result<T, String>;

pub trait Storage: Send {
    /// Newest first.
    fn chats(&self) -> Result<Vec<ChatRecord>>;
    fn chat(&self, chat_id: &str) -> Result<Option<ChatRecord>>;
    fn save_chat(&self, chat: &ChatRecord) -> Result<()>;
    /// The chat with its messages and insights.
    fn delete_chat(&self, chat_id: &str) -> Result<()>;
    /// Oldest first, side threads included.
    fn messages(&self, chat_id: &str) -> Result<Vec<MayaMessage>>;
    fn message(&self, message_id: &str) -> Result<Option<MayaMessage>>;
    fn save_message(&self, message: &MayaMessage) -> Result<()>;
    fn insights(&self, chat_id: &str) -> Result<Vec<Insights>>;
    fn save_insights(&self, chat_id: &str, insights: &Insights) -> Result<()>;
    fn preference(&self, key: &str) -> Result<Option<String>>;
    /// `None` removes it.
    fn save_preference(&self, key: &str, value: Option<&str>) -> Result<()>;
}

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, created_at INTEGER NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS messages_by_chat ON messages (chat_id, created_at);
CREATE TABLE IF NOT EXISTS insights (message_id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
";

pub struct SqliteStore {
    db: Connection,
}

fn text(e: impl std::fmt::Display) -> String {
    e.to_string()
}

impl SqliteStore {
    pub fn open(path: &Path) -> Result<Self> {
        Self::with(Connection::open(path).map_err(text)?)
    }

    pub fn in_memory() -> Result<Self> {
        Self::with(Connection::open_in_memory().map_err(text)?)
    }

    fn with(db: Connection) -> Result<Self> {
        db.execute_batch(SCHEMA).map_err(text)?;
        Ok(Self { db })
    }

    fn rows<T: DeserializeOwned>(&self, sql: &str, key: &str) -> Result<Vec<T>> {
        let mut statement = self.db.prepare(sql).map_err(text)?;
        let bodies = statement.query_map(params![key], |row| row.get::<_, String>(0)).map_err(text)?;
        bodies.map(|body| serde_json::from_str(&body.map_err(text)?).map_err(text)).collect()
    }

    fn row<T: DeserializeOwned>(&self, sql: &str, key: &str) -> Result<Option<T>> {
        let body: Option<String> = self.db.query_row(sql, params![key], |row| row.get(0)).optional().map_err(text)?;
        body.map(|body| serde_json::from_str(&body).map_err(text)).transpose()
    }
}

fn json(value: &impl Serialize) -> Result<String> {
    serde_json::to_string(value).map_err(text)
}

impl Storage for SqliteStore {
    fn chats(&self) -> Result<Vec<ChatRecord>> {
        // `?1 = ''` keeps the one-parameter shape `rows` takes.
        self.rows("SELECT body FROM chats WHERE ?1 = '' ORDER BY updated_at DESC", "")
    }

    fn chat(&self, chat_id: &str) -> Result<Option<ChatRecord>> {
        self.row("SELECT body FROM chats WHERE id = ?1", chat_id)
    }

    fn save_chat(&self, chat: &ChatRecord) -> Result<()> {
        self.db
            .execute(
                "INSERT INTO chats (id, updated_at, body) VALUES (?1, ?2, ?3)
                 ON CONFLICT(id) DO UPDATE SET updated_at = ?2, body = ?3",
                params![chat.chat_id, chat.updated_at, json(chat)?],
            )
            .map(drop)
            .map_err(text)
    }

    fn delete_chat(&self, chat_id: &str) -> Result<()> {
        for table in ["messages", "insights"] {
            self.db.execute(&format!("DELETE FROM {table} WHERE chat_id = ?1"), params![chat_id]).map_err(text)?;
        }
        self.db.execute("DELETE FROM chats WHERE id = ?1", params![chat_id]).map(drop).map_err(text)
    }

    fn messages(&self, chat_id: &str) -> Result<Vec<MayaMessage>> {
        self.rows("SELECT body FROM messages WHERE chat_id = ?1 ORDER BY created_at, rowid", chat_id)
    }

    fn message(&self, message_id: &str) -> Result<Option<MayaMessage>> {
        self.row("SELECT body FROM messages WHERE id = ?1", message_id)
    }

    fn save_message(&self, message: &MayaMessage) -> Result<()> {
        self.db
            .execute(
                "INSERT INTO messages (id, chat_id, created_at, body) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET body = ?4",
                params![message.message_id, message.chat_id, message.created_at, json(message)?],
            )
            .map(drop)
            .map_err(text)
    }

    fn insights(&self, chat_id: &str) -> Result<Vec<Insights>> {
        self.rows("SELECT body FROM insights WHERE chat_id = ?1", chat_id)
    }

    fn save_insights(&self, chat_id: &str, insights: &Insights) -> Result<()> {
        self.db
            .execute(
                "INSERT INTO insights (message_id, chat_id, body) VALUES (?1, ?2, ?3)
                 ON CONFLICT(message_id) DO UPDATE SET body = ?3",
                params![insights.message_id, chat_id, json(insights)?],
            )
            .map(drop)
            .map_err(text)
    }

    fn preference(&self, key: &str) -> Result<Option<String>> {
        self.db.query_row("SELECT value FROM preferences WHERE key = ?1", params![key], |row| row.get(0)).optional().map_err(text)
    }

    fn save_preference(&self, key: &str, value: Option<&str>) -> Result<()> {
        match value {
            Some(value) => self.db.execute(
                "INSERT INTO preferences (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2",
                params![key, value],
            ),
            None => self.db.execute("DELETE FROM preferences WHERE key = ?1", params![key]),
        }
        .map(drop)
        .map_err(text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::channels::maya::defs::Voice;

    fn message(id: &str, chat: &str, at: i64) -> MayaMessage {
        MayaMessage {
            message_id: id.into(),
            chat_id: chat.into(),
            thread: None,
            voice: Voice::User,
            content: id.into(),
            model: None,
            confidence: None,
            created_at: at,
        }
    }

    #[test]
    fn a_chat_round_trips_and_deletes_with_its_messages() {
        let store = SqliteStore::in_memory().unwrap();
        let chat = ChatRecord { chat_id: "c".into(), title: "T".into(), created_at: 1, updated_at: 2, ..Default::default() };
        store.save_chat(&chat).unwrap();
        store.save_message(&message("b", "c", 20)).unwrap();
        store.save_message(&message("a", "c", 10)).unwrap();
        store.save_insights("c", &Insights { message_id: "a".into(), related: vec!["q".into()], results: vec![] }).unwrap();

        assert_eq!(store.chats().unwrap(), vec![chat]);
        let ids: Vec<String> = store.messages("c").unwrap().into_iter().map(|m| m.message_id).collect();
        assert_eq!(ids, ["a", "b"]);
        assert_eq!(store.insights("c").unwrap().len(), 1);

        store.delete_chat("c").unwrap();
        assert!(store.chat("c").unwrap().is_none());
        assert!(store.messages("c").unwrap().is_empty());
        assert!(store.insights("c").unwrap().is_empty());
    }

    #[test]
    fn a_preference_is_saved_and_removed() {
        let store = SqliteStore::in_memory().unwrap();
        store.save_preference("k", Some("v")).unwrap();
        assert_eq!(store.preference("k").unwrap().as_deref(), Some("v"));
        store.save_preference("k", None).unwrap();
        assert_eq!(store.preference("k").unwrap(), None);
    }
}
