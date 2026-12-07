//! What answers a voice: OpenRouter through songbird's remote backend and
//! Exa for the web (`Live`), or canned replies with no network (`Fixture`,
//! for tests and `MAYA_FIXTURE=1`).

use serde_json::{json, Value};
use songbird_inference::backends::remote::{
    AudioAttachment, ChatCancelHandle, ChatMessage, ChatParams, ChatRole, ChatStreamEvent, RemoteBackend, RemoteConfig, RemoteProvider,
};
use songbird_inference::SamplingParams;

use super::defs::SearchResult;
use super::prompts;

const OPENROUTER_BASE_URL: &str = "https://openrouter.ai/api";
const EXA_SEARCH_URL: &str = "https://api.exa.ai/search";
const SEARCH_RESULTS: usize = 4;

#[derive(Debug, Clone, Default)]
pub struct Keys {
    pub openrouter: Option<String>,
    pub exa: Option<String>,
}

/// One line of the conversation handed to a model.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    pub from_user: bool,
    pub text: String,
}

/// One question to one model.
pub struct Ask<'a> {
    pub model: &'a str,
    /// Tried when `model` fails before saying anything.
    pub fallback: Option<&'a str>,
    pub system: &'a str,
    pub lines: &'a [Line],
    pub max_tokens: Option<u32>,
    /// The turn's cancel channel: `maya.cancel` ends the stream.
    pub cancel: &'a ChatCancelHandle,
}

pub struct Answer {
    pub text: String,
    pub model: String,
}

pub trait Models: Send + Sync {
    /// Streams the answer through `on_text` and returns it whole.
    fn ask(&self, keys: &Keys, ask: &Ask, on_text: &mut dyn FnMut(&str)) -> Result<Answer, String>;
    /// Web pages about `query`.
    fn search(&self, keys: &Keys, query: &str) -> Result<Vec<SearchResult>, String>;
    /// The words spoken in `audio`, a base64 WAV.
    fn transcribe(&self, keys: &Keys, audio: &str) -> Result<String, String>;
    fn is_fixture(&self) -> bool {
        false
    }
}

fn runtime() -> Result<tokio::runtime::Runtime, String> {
    tokio::runtime::Builder::new_current_thread().enable_all().build().map_err(|e| format!("runtime: {e}"))
}

pub struct Live;

fn openrouter(key: &str, model: &str) -> RemoteConfig {
    RemoteConfig {
        provider: RemoteProvider::OpenAi,
        api_key: key.to_string(),
        model: model.to_string(),
        base_url: Some(OPENROUTER_BASE_URL.to_string()),
    }
}

impl Live {
    async fn stream(key: &str, model: &str, ask: &Ask<'_>, on_text: &mut dyn FnMut(&str)) -> Result<Answer, String> {
        let backend = RemoteBackend::with_config_and_cancel(openrouter(key, model), ask.cancel.sender());
        let messages = ask
            .lines
            .iter()
            .map(|line| ChatMessage {
                role: if line.from_user { ChatRole::User } else { ChatRole::Assistant },
                content: line.text.clone(),
                ..Default::default()
            })
            .collect();
        let params = ChatParams {
            sampling: SamplingParams { max_tokens: ask.max_tokens, ..Default::default() },
            system_prompt: ask.system.to_string(),
            messages,
            ..Default::default()
        };
        let response = backend
            .stream_chat(&params, |event| {
                if let ChatStreamEvent::TextDelta(text) = event {
                    on_text(&text);
                }
            })
            .await
            .map_err(|e| e.to_string())?;
        match response.error {
            Some(error) => Err(error),
            None => Ok(Answer { text: response.content, model: model.to_string() }),
        }
    }
}

impl Models for Live {
    fn ask(&self, keys: &Keys, ask: &Ask, on_text: &mut dyn FnMut(&str)) -> Result<Answer, String> {
        let key = keys.openrouter.as_deref().ok_or("No OpenRouter key yet. Add one in Settings.")?;
        let runtime = runtime()?;
        let mut said = false;
        let mut heard = |text: &str| {
            said = true;
            on_text(text);
        };
        let first = runtime.block_on(Self::stream(key, ask.model, ask, &mut heard));
        match (first, ask.fallback) {
            (Err(error), Some(fallback)) if !said => {
                log::warn!("maya: {} failed ({error}); falling back to {fallback}", ask.model);
                runtime.block_on(Self::stream(key, fallback, ask, on_text))
            }
            (answer, _) => answer,
        }
    }

    fn search(&self, keys: &Keys, query: &str) -> Result<Vec<SearchResult>, String> {
        let key = keys.exa.as_deref().ok_or("no Exa key")?;
        let body = json!({ "query": query, "numResults": SEARCH_RESULTS, "type": "auto" });
        let answer: Value = runtime()?.block_on(async {
            let response = reqwest::Client::new()
                .post(EXA_SEARCH_URL)
                .header("x-api-key", key)
                .json(&body)
                .timeout(std::time::Duration::from_secs(20))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            let status = response.status();
            if !status.is_success() {
                return Err(format!("Exa answered {status}"));
            }
            response.json().await.map_err(|e| e.to_string())
        })?;
        Ok(parse_search(&answer))
    }

    fn transcribe(&self, keys: &Keys, audio: &str) -> Result<String, String> {
        let key = keys.openrouter.as_deref().ok_or("No OpenRouter key yet. Add one in Settings.")?;
        let backend = RemoteBackend::with_config(openrouter(key, prompts::MAYA_MODEL));
        let recording = ChatMessage {
            role: ChatRole::User,
            content: prompts::TRANSCRIBE.to_string(),
            audio: vec![AudioAttachment { data: audio.to_string(), mime_type: "audio/wav".to_string() }],
            ..Default::default()
        };
        let params = ChatParams { messages: vec![recording], ..Default::default() };
        let response = runtime()?.block_on(backend.stream_chat(&params, |_| {})).map_err(|e| e.to_string())?;
        match response.error {
            Some(error) => Err(error),
            None => Ok(response.content.trim().to_string()),
        }
    }
}

/// Exa's `results`, as title and url; a page with no title shows its url.
pub fn parse_search(answer: &Value) -> Vec<SearchResult> {
    let results = answer.get("results").and_then(Value::as_array).cloned().unwrap_or_default();
    results
        .iter()
        .filter_map(|result| {
            let url = result.get("url")?.as_str()?.to_string();
            let title = result.get("title").and_then(Value::as_str).filter(|title| !title.trim().is_empty()).unwrap_or(&url);
            Some(SearchResult { title: title.trim().to_string(), url })
        })
        .take(SEARCH_RESULTS)
        .collect()
}

/// Canned answers, one per prompt, streamed a word at a time.
pub struct Fixture;

impl Models for Fixture {
    fn ask(&self, _keys: &Keys, ask: &Ask, on_text: &mut dyn FnMut(&str)) -> Result<Answer, String> {
        let asked = ask.lines.iter().rev().find(|line| line.from_user).map(|line| line.text.as_str()).unwrap_or("");
        let text = match ask.system {
            prompts::CONFIDENCE => "82".to_string(),
            prompts::RELATED => "What came before it? | Who disagrees, and why? | What would change the answer?".to_string(),
            prompts::TITLE => "Fixture topic".to_string(),
            prompts::SUMMARY => "A summary of the conversation so far.".to_string(),
            prompts::CONTRARIAN => "Here is the other side of that.".to_string(),
            prompts::THIRD => "Here is a third way to see it, with some history.".to_string(),
            _ => format!("You asked: {asked}"),
        };
        for word in text.split_inclusive(' ') {
            on_text(word);
        }
        Ok(Answer { text, model: format!("fixture/{}", ask.model) })
    }

    fn search(&self, _keys: &Keys, query: &str) -> Result<Vec<SearchResult>, String> {
        Ok(vec![
            SearchResult { title: format!("About: {query}"), url: "https://example.com/one".into() },
            SearchResult { title: "A second page".into(), url: "https://example.com/two".into() },
        ])
    }

    fn transcribe(&self, _keys: &Keys, _audio: &str) -> Result<String, String> {
        Ok("what is the tallest mountain".to_string())
    }

    fn is_fixture(&self) -> bool {
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_results_keep_title_and_url_and_fall_back_to_the_url() {
        let answer = json!({ "results": [
            { "title": " A page ", "url": "https://a.example" },
            { "title": "", "url": "https://b.example" },
            { "title": "no url" },
        ] });
        assert_eq!(
            parse_search(&answer),
            vec![
                SearchResult { title: "A page".into(), url: "https://a.example".into() },
                SearchResult { title: "https://b.example".into(), url: "https://b.example".into() },
            ]
        );
    }
}
