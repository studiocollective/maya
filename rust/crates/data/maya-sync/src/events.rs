//! Backend → frontend pushes. Handlers publish here; the shell's sink
//! (a Tauri emit) carries them to the page. Writer's `EventBus` without
//! the long-poll log: Maya has no HTTP frontend yet.

use std::sync::Mutex;

use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub seq: u64,
    pub name: String,
    pub payload: Value,
}

pub type Sink = Box<dyn Fn(&Event) + Send + Sync>;

#[derive(Default)]
pub struct EventBus {
    seq: Mutex<u64>,
    sink: Mutex<Option<Sink>>,
}

impl EventBus {
    pub fn set_sink(&self, sink: Sink) {
        *self.sink.lock().expect("sink lock") = Some(sink);
    }

    /// Publish a typed push (a `sync_engine_definition! { event … }`
    /// variant): its `event` tag is the name, the rest the payload.
    pub fn emit<E: Serialize>(&self, event: &E) {
        let Ok(Value::Object(mut fields)) = serde_json::to_value(event) else { return };
        let Some(Value::String(name)) = fields.remove("event") else { return };
        let seq = {
            let mut seq = self.seq.lock().expect("event seq");
            *seq += 1;
            *seq
        };
        if let Some(sink) = self.sink.lock().expect("sink lock").as_ref() {
            sink(&Event { seq, name, payload: Value::Object(fields) });
        }
    }
}
