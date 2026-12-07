//! The backend state every command handler reads: Writer's and Mail's
//! `AppState`, for Maya.

use std::cell::RefCell;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use crate::channels::maya::models::{Fixture, Keys, Live, Models};
use crate::events::EventBus;
use crate::store::{SqliteStore, Storage};

pub const OPENROUTER_KEY_PREF: &str = "openrouter-api-key";
pub const EXA_KEY_PREF: &str = "exa-api-key";

pub struct AppState {
    pub store: Mutex<Box<dyn Storage>>,
    pub events: EventBus,
    /// What answers: OpenRouter and Exa, or the fixture.
    pub models: Box<dyn Models>,
    /// The threads streaming now, by run key (`turn::run_key`).
    pub runs: Mutex<BTreeSet<String>>,
    /// Tivra's shared `settings.json`, read for keys and never written.
    shared_settings: Option<PathBuf>,
}

impl AppState {
    /// Boot from the app's data folder: open (or create) `maya.db`.
    /// `MAYA_FIXTURE=1` answers from canned replies, with no network.
    pub fn boot(dir: &Path) -> Result<Arc<Self>, String> {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let store = SqliteStore::open(&dir.join("maya.db"))?;
        let fixture = std::env::var("MAYA_FIXTURE").is_ok_and(|v| !v.is_empty() && v != "0");
        let models: Box<dyn Models> = if fixture { Box::new(Fixture) } else { Box::new(Live) };
        let home = std::env::var_os("HOME").map(PathBuf::from);
        Ok(Self::with(Box::new(store), models, home.map(|home| home.join(".tivra").join("settings.json"))))
    }

    /// Tests: an in-memory store and the fixture.
    pub fn new_in_memory() -> Arc<Self> {
        Self::with(Box::new(SqliteStore::in_memory().expect("in-memory store")), Box::new(Fixture), None)
    }

    fn with(store: Box<dyn Storage>, models: Box<dyn Models>, shared_settings: Option<PathBuf>) -> Arc<Self> {
        Arc::new(Self { store: Mutex::new(store), events: EventBus::default(), models, runs: Mutex::default(), shared_settings })
    }

    pub fn store(&self) -> std::sync::MutexGuard<'_, Box<dyn Storage>> {
        self.store.lock().expect("store lock")
    }

    /// A key saved in the app, else Tivra's `settings.json`, else the environment.
    fn key(&self, pref: &str, env: &str) -> Option<String> {
        let filled = |key: String| Some(key).filter(|key| !key.trim().is_empty());
        self.store()
            .preference(pref)
            .ok()
            .flatten()
            .and_then(filled)
            .or_else(|| {
                let text = std::fs::read_to_string(self.shared_settings.as_ref()?).ok()?;
                let settings: serde_json::Value = serde_json::from_str(&text).ok()?;
                settings.get(pref)?.as_str().map(str::to_string).and_then(filled)
            })
            .or_else(|| std::env::var(env).ok().and_then(filled))
    }

    pub fn keys(&self) -> Keys {
        Keys { openrouter: self.key(OPENROUTER_KEY_PREF, "OPENROUTER_API_KEY"), exa: self.key(EXA_KEY_PREF, "EXA_API_KEY") }
    }
}

thread_local! {
    static CURRENT: RefCell<Vec<Arc<AppState>>> = const { RefCell::new(Vec::new()) };
}

/// Run `f` with `state` as this thread's [`AppState`]: `tivra_sync::route`
/// dispatches through plain `fn(name, params)` pointers, so the state a
/// handler needs is scoped here for one dispatch. Writer's mechanism.
pub fn with_state<R>(state: &Arc<AppState>, f: impl FnOnce() -> R) -> R {
    CURRENT.with(|c| c.borrow_mut().push(state.clone()));
    struct Pop;
    impl Drop for Pop {
        fn drop(&mut self) {
            CURRENT.with(|c| {
                c.borrow_mut().pop();
            });
        }
    }
    let _pop = Pop;
    f()
}

/// The [`AppState`] of the dispatch in progress on this thread. Panics
/// outside [`with_state`]: handlers are only entered through `dispatch`.
pub fn current_state() -> Arc<AppState> {
    CURRENT.with(|c| c.borrow().last().cloned().expect("channel handler entered outside maya_sync::dispatch::dispatch"))
}
