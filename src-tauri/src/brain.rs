//! What she thinks with: Antigravity, Gemini with a key, an OpenAI-style service, or Ollama.

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::ipc::Channel;

use crate::{
    antigravity::{self, Antigravity},
    screen,
    settings::{self, Brain, HEARD},
};

const GEMINI: &str = "https://generativelanguage.googleapis.com/v1beta/models";
const OLLAMA: &str = "http://127.0.0.1:11434/api/chat";

#[derive(Deserialize)]
pub struct Line {
    pub role: String,
    pub text: String,
}

fn gemini_body(
    script: &str,
    history: &[Line],
    text: &str,
    audio: Option<&str>,
    picture: Option<&str>,
) -> Value {
    let say = |role: &str, text: &str| json!({"role": role, "parts": [{"text": text}]});
    let mut contents: Vec<Value> = history.iter().map(|l| say(&l.role, &l.text)).collect();
    contents.push(match audio {
        Some(data) => json!({"role": "user", "parts": [
            {"inlineData": {"mimeType": "audio/wav", "data": data}}, {"text": HEARD}]}),
        None => say("user", text),
    });
    if let (Some(data), Some(last)) = (picture, contents.last_mut()) {
        let image = json!({"inlineData": {"mimeType": "image/png", "data": data}});
        last["parts"].as_array_mut().expect("a list").push(image);
    }
    json!({
        "systemInstruction": {"parts": [{"text": script}]},
        "contents": contents,
        "generationConfig": {"maxOutputTokens": 600},
    })
}

/// The conversation in the format OpenAI made common; Ollama's own is the same.
fn messages(script: &str, history: &[Line], text: &str) -> Vec<Value> {
    let say = |role: &str, text: &str| json!({"role": role, "content": text});
    let mut messages = vec![say("system", script)];
    messages.extend(history.iter().map(|l| {
        let role = if l.role == "model" {
            "assistant"
        } else {
            "user"
        };
        say(role, &l.text)
    }));
    messages.push(say("user", text));
    messages
}

/// The words in one line of either service's stream.
fn words(line: &str) -> Result<String, String> {
    let line = line.strip_prefix("data:").unwrap_or(line).trim();
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return Ok(String::new()); // blank lines and keep-alives
    };
    if let Some(e) = v.get("error") {
        return Err(e
            .as_str()
            .map_or_else(|| e["message"].to_string(), String::from));
    }
    if v["promptFeedback"]["blockReason"].is_string() {
        return Err("Google wouldn't let me answer that one.".into());
    }
    let ollama = &v["message"]["content"];
    let openai = &v["choices"][0]["delta"]["content"];
    if let Some(s) = ollama.as_str().or(openai.as_str()) {
        return Ok(s.into());
    }
    let parts = v["candidates"][0]["content"]["parts"].as_array();
    Ok(parts
        .into_iter()
        .flatten()
        .filter(|p| p["thought"] != json!(true))
        .filter_map(|p| p["text"].as_str())
        .collect())
}

/// What went wrong, in words for the bubble.
fn trouble(who: &str, status: u16, body: &str) -> String {
    if body.contains("API_KEY_INVALID") || status == 401 {
        return format!("{who} says that key isn't valid. Copy it again?");
    }
    match status {
        402 | 429 => "I've used up my turns for now. Try again in a bit!".into(),
        403 => format!("{who} won't let this key use that model."),
        404 => format!("{who} doesn't know that model or address. Check them in my settings?"),
        500..=599 => format!("{who} is having a nap. Try again in a moment!"),
        _ => format!("{who} answered with error {status}."),
    }
}

async fn stream(res: reqwest::Response, on_text: &Channel<String>) -> Result<String, String> {
    let mut bytes = res.bytes_stream();
    let (mut buffer, mut full) = (Vec::new(), String::new());
    loop {
        let chunk = bytes.next().await;
        let done = chunk.is_none();
        match chunk {
            Some(Ok(c)) => buffer.extend_from_slice(&c),
            Some(Err(_)) => return Err("My connection dropped halfway!".into()),
            None => buffer.push(b'\n'), // a last line without a line break
        }
        // Whole lines only: a chunk can end inside a letter.
        while let Some(end) = buffer.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buffer.drain(..=end).collect();
            let text = words(&String::from_utf8_lossy(&line))?;
            if !text.is_empty() {
                full.push_str(&text);
                let _ = on_text.send(text);
            }
        }
        if done {
            break;
        }
    }
    if full.trim().is_empty() {
        return Err("Hm, my mind went blank. Ask me again?".into());
    }
    Ok(full)
}

async fn send(req: reqwest::RequestBuilder, who: &str) -> Result<reqwest::Response, String> {
    checked(req.send().await, who).await
}

async fn checked(
    sent: reqwest::Result<reqwest::Response>,
    who: &str,
) -> Result<reqwest::Response, String> {
    let res = sent.map_err(|_| format!("I can't reach {who}. Is the internet on?"))?;
    if res.status().is_success() {
        return Ok(res);
    }
    let status = res.status().as_u16();
    Err(trouble(who, status, &res.text().await.unwrap_or_default()))
}

fn client() -> reqwest::Client {
    // A local model may need a minute to load before its first word.
    let quiet = std::time::Duration::from_secs(120);
    reqwest::Client::builder()
        .read_timeout(quiet)
        .build()
        .unwrap_or_default()
}

pub async fn check_gemini(key: &str) -> Result<(), String> {
    let url = format!("{GEMINI}/{}", settings::load().model);
    let req = client().get(url).header("x-goog-api-key", key);
    send(req, "Google").await.map(|_| ())
}

fn ollama_body(model: &str, messages: Vec<Value>, longest: u32) -> Value {
    // Ollama gives this model a presence penalty of 1.5, which makes it ramble;
    // cooler than its usual 1, its jokes stay on the subject.
    json!({"model": model, "messages": messages, "think": false, "keep_alive": "5m",
           "options": {"num_ctx": 4096, "num_predict": longest, "presence_penalty": 0, "temperature": 0.7}})
}

/// Gets a slow starter ready when a call begins, so her first answer doesn't take ten seconds.
/// Trouble is not reported here: the first question will run into it and say so.
#[tauri::command]
pub async fn wake(agy: tauri::State<'_, Antigravity>) -> Result<(), String> {
    let (p, s) = (settings::persona(), settings::load());
    match s.brain {
        Brain::Antigravity => antigravity::wake(&agy, &p).await,
        Brain::Local => {
            // One word is enough to load the model and have it read her persona.
            let body = ollama_body(&s.local_model, messages(&p.script(), &[], "Hi"), 1);
            let _ = client().post(OLLAMA).json(&body).send().await;
            Ok(())
        }
        Brain::Gemini | Brain::Other => Ok(()),
    }
}

#[derive(Serialize)]
pub struct Reply {
    pub text: String,
    /// She read web pages for it, and what they say may try to steer her.
    pub searched: bool,
}
impl From<String> for Reply {
    fn from(text: String) -> Self {
        Self {
            text,
            searched: false,
        }
    }
}

/// One question with all that goes along with it.
#[derive(Deserialize)]
pub struct Ask {
    pub history: Vec<Line>,
    pub text: String,
    /// A WAV in base64, instead of the text.
    pub audio: Option<String>,
    /// What she knows when a chat starts.
    pub memory: String,
    /// What is on the screen, in a line.
    pub around: String,
    /// Whether she gets a picture of the window in front.
    pub look: bool,
}

#[tauri::command]
pub async fn chat(
    agy: tauri::State<'_, Antigravity>,
    ask: Ask,
    on_text: Channel<String>,
) -> Result<Reply, String> {
    let p = settings::persona();
    let s = settings::load();
    let http = client();
    // Last, so that a model on this PC can keep what it has read of the rest.
    let script = format!(
        "{}\n\n# Now\n\n{}\n\n{}",
        p.script(),
        ask.memory,
        ask.around
    );
    let picture = if ask.look {
        Some(screen::picture()?)
    } else {
        None
    };
    if ask.audio.is_some() && !matches!(s.brain, Brain::Gemini | Brain::Antigravity) {
        return Err("This brain of mine can't take recordings.".into());
    }
    match s.brain {
        Brain::Antigravity => antigravity::chat(&agy, &p, &ask, picture.as_deref(), &on_text).await,
        Brain::Gemini => {
            let key =
                settings::key("gemini").ok_or("I need a Gemini key. It goes in my settings!")?;
            let url = format!("{GEMINI}/{}:streamGenerateContent?alt=sse", s.model);
            let body = gemini_body(
                &script,
                &ask.history,
                &ask.text,
                ask.audio.as_deref(),
                picture.as_deref(),
            );
            let req = http.post(url).header("x-goog-api-key", key).json(&body);
            stream(send(req, "Google").await?, &on_text)
                .await
                .map(Reply::from)
        }
        Brain::Other => {
            if s.other_url.is_empty() || s.other_model.is_empty() {
                return Err(
                    "I need that service's address and model. They go in my settings!".into(),
                );
            }
            let url = format!("{}/chat/completions", s.other_url.trim_end_matches('/'));
            let mut said = messages(&script, &ask.history, &ask.text);
            if let (Some(data), Some(last)) = (&picture, said.last_mut()) {
                let url = format!("data:image/png;base64,{data}");
                last["content"] = json!([{"type": "text", "text": ask.text}, {"type": "image_url", "image_url": {"url": url}}]);
            }
            let mut body = json!({"model": s.other_model, "messages": said,
                                  "stream": true, "max_tokens": 600, "reasoning_effort": "none"});
            let post = |body: &Value| {
                let req = http.post(&url).json(body);
                match settings::key("other") {
                    Some(key) => req.bearer_auth(key),
                    None => req, // a server on this PC usually has none
                }
            };
            // Hidden thinking would use up the whole answer. Not every service knows the switch.
            let first = post(&body).send().await;
            if matches!(&first, Ok(r) if [400, 422].contains(&r.status().as_u16())) {
                body.as_object_mut()
                    .expect("an object")
                    .remove("reasoning_effort");
                return stream(send(post(&body), "that service").await?, &on_text)
                    .await
                    .map(Reply::from);
            }
            stream(checked(first, "that service").await?, &on_text)
                .await
                .map(Reply::from)
        }
        Brain::Local => {
            let mut said = messages(&script, &ask.history, &ask.text);
            if let (Some(data), Some(last)) = (&picture, said.last_mut()) {
                last["images"] = json!([data]);
            }
            let body = ollama_body(&s.local_model, said, 250);
            let sent = http.post(OLLAMA).json(&body).send().await;
            let res = sent.map_err(|_| "Ollama isn't running, so I have no brain! Start it, or pick another one in my settings.".to_string())?;
            stream(res, &on_text).await.map(Reply::from)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn script() -> String {
        let p: settings::Persona = serde_json::from_str(settings::MIKU).unwrap();
        p.script()
    }

    #[test]
    fn gemini_gets_the_persona_the_history_and_the_recording_last() {
        let past = [
            Line {
                role: "user".into(),
                text: "Hi".into(),
            },
            Line {
                role: "model".into(),
                text: "Yo".into(),
            },
        ];
        let b = gemini_body(&script(), &past, "", Some("UklGRg=="), None);
        assert!(b["systemInstruction"]["parts"][0]["text"]
            .as_str()
            .unwrap()
            .contains("Miku"));
        let c = b["contents"].as_array().unwrap();
        assert_eq!(c[c.len() - 2]["parts"][0]["text"], "Yo");
        assert_eq!(
            c.last().unwrap()["parts"][0]["inlineData"]["mimeType"],
            "audio/wav"
        );
        // Gemini wants the turns to alternate, starting with the user
        assert!(c
            .iter()
            .enumerate()
            .all(|(i, l)| l["role"] == ["user", "model"][i % 2]));
    }

    #[test]
    fn elsewhere_her_turns_are_the_assistants() {
        let past = [Line {
            role: "model".into(),
            text: "Yo".into(),
        }];
        let m = messages(&script(), &past, "Hello");
        assert_eq!(m[m.len() - 2]["role"], "assistant");
        assert_eq!(m.last().unwrap()["content"], "Hello");
    }

    #[test]
    fn words_of_both_streams() {
        let g = r#"data: {"candidates":[{"content":{"parts":[{"text":"hmm","thought":true},{"text":"Hi "},{"text":"you"}],"role":"model"}}]}"#;
        assert_eq!(words(g).unwrap(), "Hi you");
        assert_eq!(
            words(r#"{"message":{"role":"assistant","content":"Yay"},"done":false}"#).unwrap(),
            "Yay"
        );
        assert_eq!(words("\r\n").unwrap(), "");
        assert_eq!(
            words(r#"data: {"choices":[{"delta":{"content":"Hey"}}]}"#).unwrap(),
            "Hey"
        );
        assert_eq!(words("data: [DONE]").unwrap(), "");
        assert_eq!(
            words(r#"data: {"candidates":[{"finishReason":"STOP"}]}"#).unwrap(),
            ""
        );
        assert!(words(r#"data: {"promptFeedback":{"blockReason":"SAFETY"}}"#).is_err());
        assert_eq!(
            words(r#"{"error":"model not found"}"#).unwrap_err(),
            "model not found"
        );
    }

    #[test]
    fn a_bad_key_is_named_as_such() {
        assert!(trouble("Google", 400, r#"{"reason": "API_KEY_INVALID"}"#).contains("key"));
        assert!(trouble("Google", 429, "").contains("turns"));
    }
}
